import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError, now } from './errors.js';
import { audit } from './db.js';
import { localTransaction } from './sale-events.js';

export const openShiftSchema = z.object({ openingFloat: z.number().int().min(0).max(100000000), note: z.string().trim().max(250).optional().default('') }).strict();
export const closeShiftSchema = z.object({ closingCash: z.number().int().min(0).max(1000000000), note: z.string().trim().max(250).optional().default('') }).strict();
export const cashMovementSchema = z.object({ type: z.enum(['in', 'out']), amount: z.number().int().min(1).max(100000000), reason: z.string().trim().min(3).max(250) }).strict();

export class ShiftService {
  constructor(db, config) { this.db = db; this.config = config; }
  current(userId) {
    const row = this.db.prepare("SELECT * FROM shifts WHERE user_id=? AND status='open' ORDER BY opened_at DESC LIMIT 1").get(userId);
    return row ? this.view(row) : null;
  }
  requireOpen(userId) {
    const shift = this.current(userId);
    if (!shift) throw new AppError('Open a shift before preparing a sale.', 409, 'SHIFT_REQUIRED');
    return shift;
  }
  get(id, user) {
    const row = this.db.prepare('SELECT * FROM shifts WHERE id=?').get(id);
    if (!row) throw new AppError('Shift not found.', 404);
    if (user.role === 'cashier' && row.user_id !== user.id) throw new AppError('You can only view your own shifts.', 403);
    return row;
  }
  expectedCash(shiftId) {
    const shift = this.db.prepare('SELECT * FROM shifts WHERE id=?').get(shiftId);
    if (!shift) return 0;
    if (shift.status !== 'open') return shift.expected_cash ?? 0;
    // Woo refunds and later review flags are NOT evidence that cash left the
    // drawer. Keep previously confirmed cash in its original shift even if a
    // remote discrepancy moves the sale from paid to needs_reconciliation.
    // Only a separately recorded, reviewed cash-out reduces the drawer.
    const sales = this.db.prepare(`SELECT COALESCE(SUM(total),0) AS total FROM sales WHERE shift_id=? AND payment_method='cash'
      AND (status IN ('paid','partially_refunded','refunded') OR (status='needs_reconciliation' AND paid_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.cash_accepted'))`).get(shiftId).total;
    const movements = this.db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END),0) AS total FROM cash_movements WHERE shift_id=?").get(shiftId).total;
    // The physical-store collection shares the counted POS cash drawer, but
    // never shares WooCommerce sales, inventory, or the online reports.
    const inStore = this.db.prepare('SELECT COALESCE(SUM(total),0) AS total FROM instore_sales WHERE shift_id=?').get(shiftId).total;
    return shift.opening_float + sales + inStore + movements;
  }
  unresolvedCashIntentCount(shiftId) {
    // A sale status, including a stale "paid" or "failed", cannot erase an
    // append-only cash-intent event. Only the entire observed cash/payment
    // sequence allows the originating physical drawer to close.
    return this.db.prepare(`SELECT COUNT(*) AS n FROM sales WHERE shift_id=?
      AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.cash_intent_started')
      AND NOT (status IN ('paid','partially_refunded','refunded') AND paid_at IS NOT NULL
        AND payment_method='cash'
        AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.cash_accepted')
        AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.payment_verified'))`)
      .get(shiftId).n;
  }
  summary(shiftId) {
    const online = this.db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total - refunded),0) AS net,
      COALESCE(SUM(status='needs_reconciliation'),0) AS reviewRequiredOrders,
      COALESCE(SUM(CASE WHEN payment_method='cash' THEN total ELSE 0 END),0) AS cash,
      COALESCE(SUM(CASE WHEN payment_method='cash' THEN refunded ELSE 0 END),0) AS observedCashRefunds,
      COALESCE(SUM(CASE WHEN payment_method='momo' THEN total - refunded ELSE 0 END),0) AS momo,
      COALESCE(SUM(CASE WHEN payment_method='bank' THEN total - refunded ELSE 0 END),0) AS bank,
      COALESCE(SUM(CASE WHEN payment_method='card' THEN total - refunded ELSE 0 END),0) AS card
      FROM sales WHERE shift_id=? AND (status IN ('paid','partially_refunded','refunded')
        OR (status='needs_reconciliation' AND paid_at IS NOT NULL))`).get(shiftId);
    // Physical custody is a drawer liability even if the remote payment is
    // unresolved. It is counted once, NOT reported as a paid order or refund.
    const custody = this.db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS cash FROM sales
      WHERE shift_id=? AND payment_method='cash' AND paid_at IS NULL
      AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.cash_accepted')`).get(shiftId);
    const inStore = this.db.prepare('SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS cash FROM instore_sales WHERE shift_id=?').get(shiftId);
    // A POS return that recorded its cash-out on a shift IS evidence of the
    // payout, so only refunds made elsewhere (in WooCommerce) stay unproven.
    const hasReturns = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='customer_returns'").get();
    const posCashRefunds = hasReturns ? this.db.prepare(`SELECT COALESCE(SUM(r.refund_total),0) AS total FROM customer_returns r
      JOIN sales s ON s.id=r.sale_id WHERE s.shift_id=? AND s.payment_method='cash' AND r.cash_recorded=1`).get(shiftId).total : 0;
    return { orders: online.orders + inStore.orders, net: online.net + inStore.cash,
      cash: online.cash + custody.cash + inStore.cash, pendingCash: custody.cash, pendingCashOrders: custody.orders,
      pendingCashIntentOrders: this.unresolvedCashIntentCount(shiftId),
      reviewRequiredOrders: online.reviewRequiredOrders,
      observedCashRefunds: Math.max(0, online.observedCashRefunds - posCashRefunds),
      momo: online.momo, bank: online.bank, card: online.card,
      inStoreOrders: inStore.orders, inStoreCash: inStore.cash };
  }
  view(row) {
    const expected = this.expectedCash(row.id);
    const summary = row.status === 'closed' && row.summary_json
      ? { inStoreOrders: 0, inStoreCash: 0, ...JSON.parse(row.summary_json) }
      : this.summary(row.id);
    const movements = this.db.prepare('SELECT * FROM cash_movements WHERE shift_id=? ORDER BY created_at').all(row.id);
    return {
      id: row.id, userId: row.user_id, userName: row.user_name, status: row.status,
      openingFloat: row.opening_float, closingCash: row.closing_cash, expectedCash: row.status === 'open' ? expected : row.expected_cash,
      variance: row.variance, note: row.note, openedAt: row.opened_at, closedAt: row.closed_at,
      summary, movements: movements.map(m => ({ id: m.id, type: m.type, amount: m.amount, reason: m.reason, createdAt: m.created_at })),
    };
  }
  open(user, input) {
    return localTransaction(this.db, () => {
      if (this.current(user.id)) throw new AppError('You already have an open shift. Close it before opening another.', 409);
      const id = randomUUID();
      this.db.prepare('INSERT INTO shifts(id,user_id,user_name,opening_float,note,opened_at) VALUES (?,?,?,?,?,?)')
        .run(id, user.id, user.name, input.openingFloat, input.note, now());
      audit(this.db, user.id, 'shift.opened', id);
      return this.view(this.db.prepare('SELECT * FROM shifts WHERE id=?').get(id));
    });
  }
  close(user, id, input) {
    return localTransaction(this.db, () => {
      const row = this.get(id, user);
      if (row.user_id !== user.id && user.role !== 'owner') throw new AppError('Only the cashier who opened the shift, or an owner, can close it.', 403);
      if (row.status !== 'open') throw new AppError('This shift is already closed.', 409);
      const pending = this.db.prepare(`SELECT COUNT(*) AS n FROM sales WHERE shift_id=? AND
        (status IN ('creating','awaiting_payment','needs_reconciliation') OR
          (paid_at IS NULL AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.cash_accepted')))`)
        .get(id).n;
      if (pending) throw new AppError(`${pending} sale(s) or cash liabilities still need reconciliation. Resolve them before closing the shift.`, 409);
      // A cash return started on this drawer pays its cash out when it
      // finishes. Closing first would leave that payout off the count.
      const hasReturns = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='customer_returns'").get();
      const openReturns = hasReturns ? this.db.prepare(`SELECT COUNT(*) AS n FROM customer_returns
        WHERE shift_id=? AND payment_method='cash' AND refund_total>0 AND status IN ('refunding','refunded')`).get(id).n : 0;
      if (openReturns) throw new AppError(`${openReturns} cash return(s) on this drawer are not finished. Finish them in Customer returns, History, before closing the shift.`, 409, 'RETURN_UNFINISHED');
      const intentCount = this.unresolvedCashIntentCount(id);
      if (intentCount) throw new AppError(`${intentCount} original Woo cash-intent attempt(s) have incomplete local cash/payment evidence. Review the original order before closing this drawer.`, 409, 'RECONCILIATION_REQUIRED');
      const expected = this.expectedCash(id);
      const variance = input.closingCash - expected;
      const summary = this.summary(id);
      this.db.prepare("UPDATE shifts SET status='closed',closing_cash=?,expected_cash=?,variance=?,note=?,closed_at=?,summary_json=? WHERE id=?")
        .run(input.closingCash, expected, variance, input.note || row.note, now(), JSON.stringify(summary), id);
      audit(this.db, user.id, 'shift.closed', `${id}:variance=${variance}`);
      return this.view(this.db.prepare('SELECT * FROM shifts WHERE id=?').get(id));
    });
  }
  movement(user, id, input) {
    return localTransaction(this.db, () => {
      const row = this.get(id, user);
      if (row.status !== 'open') throw new AppError('Cash movements can only be recorded against an open shift.', 409);
      if (row.user_id !== user.id && user.role !== 'owner') throw new AppError('You can only record cash movements for your own shift.', 403);
      if (input.type === 'out' && this.expectedCash(id) < input.amount) throw new AppError('Cash out cannot exceed the expected drawer cash.', 400);
      const movementId = randomUUID();
      this.db.prepare('INSERT INTO cash_movements(id,shift_id,user_id,type,amount,reason,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(movementId, id, user.id, input.type, input.amount, input.reason, now());
      audit(this.db, user.id, `shift.cash_${input.type}`, `${id}:${input.amount}`);
      return this.view(this.db.prepare('SELECT * FROM shifts WHERE id=?').get(id));
    });
  }
  list(user, days = 7) {
    // A drawer that is still open stays listed however long ago it opened,
    // so a forgotten shift cannot drop out of the owner's view.
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const rows = user.role === 'cashier'
      ? this.db.prepare("SELECT * FROM shifts WHERE user_id=? AND (opened_at>=? OR status='open') ORDER BY opened_at DESC LIMIT 200").all(user.id, since)
      : this.db.prepare("SELECT * FROM shifts WHERE opened_at>=? OR status='open' ORDER BY opened_at DESC LIMIT 200").all(since);
    return rows.map(row => this.view(row));
  }
}
