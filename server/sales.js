import { createHash, randomUUID } from 'node:crypto';
import { AppError, now } from './errors.js';
import { audit, saleView } from './db.js';
import { validateAvailability } from './catalog.js';
import { ShiftService } from './shifts.js';
import { payOnDeliveryAllowed } from './config.js';
import { locationOf, normalizeItems, normalizePhone, withLocation } from './sale-inputs.js';
import { localTransaction, saleEvent } from './sale-events.js';

export { prepareSchema, paymentSchema, deliverySchema, normalizeItems } from './sale-inputs.js';
const methodNames = { cash: 'Cash', momo: 'Mobile Money (external)', bank: 'Bank transfer (external)', card: 'Card (external terminal)' };
const methodCodes = { cash: 'pos_cash', momo: 'pos_momo', bank: 'pos_bank', card: 'pos_card' };
const money = value => Math.round(Number(value || 0) * 100);
export const isSettled = status => ['paid', 'partially_refunded', 'refunded'].includes(status);
// Goods are out with the customer and unpaid. Never counted as a sale until
// the money is recorded.
export const ON_DELIVERY = 'pay_on_delivery';
const RECOVERY_WINDOW_MS = 15 * 60000;

const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fingerprint = (items, note = '', saleType = 'retail', buyerId = '', buyerName = '', buyerPhone = '') => sha256(saleType === 'wholesale'
  // Preserve the old ID-based fingerprint so interrupted named-buyer orders
  // retain their idempotency keys. New name-only and unnamed orders include
  // the exact normalized optional name in their own fingerprint. Buyer phone
  // (v10) and retail buyer details join only when present, so carts without
  // them keep their earlier fingerprints.
  ? { saleType, buyerId, ...(!buyerId ? { buyerName } : {}), ...(buyerPhone ? { buyerPhone } : {}), items: normalizeItems(items), note: String(note || '').trim() }
  : { items: normalizeItems(items), note: String(note || '').trim(), ...(buyerName ? { buyerName } : {}), ...(buyerPhone ? { buyerPhone } : {}) });
const quoteHash = (row, items) => sha256({ buyerId: row.buyer_id, buyerName: row.buyer_name, approvedBy: row.trade_approved_by_id, items });
const lineKey = item => `${item.productId ?? item.product_id}:${item.variationId ?? item.variation_id ?? 0}`;
const cents = value => value == null || value === '' || !Number.isFinite(Number(value)) ? NaN : Math.round(Number(value) * 100);
const asDecimal = value => (value / 100).toFixed(2);

// An approved wholesale unit amount includes all applicable tax. Woo's REST
// API accepts order-line totals *excluding* tax, so verify its calculation.
// Historical orders used `trade` metadata; accept those exact identities for
// reconciliation without permitting new legacy trade submissions.
function wholesaleLayout(row, order) {
  let quote;
  try { quote = JSON.parse(row.trade_quote_json || '[]'); } catch { quote = []; }
  if (!Array.isArray(quote) || !quote.length) return { problem: 'The agreed wholesale quote is missing. Review the sale.' };
  if (!Array.isArray(order.meta_data)) return { problem: 'WooCommerce order approval metadata is missing. Review the wholesale order.' };
  const meta = key => order.meta_data.find(entry => entry.key === key)?.value;
  const kind = meta('_mansu_pos_sale_type');
  const prefix = kind === 'trade' ? '_mansu_pos_trade_' : '_mansu_pos_wholesale_';
  const approvalKeys = ['_mansu_pos_sale_type', '_mansu_pos_quote_hash',
    ...['buyer_id', 'buyer', 'approver', 'approver_name', 'approved_at'].map(key => `${prefix}${key}`)];
  if (approvalKeys.some(key => order.meta_data.filter(entry => entry.key === key).length > 1) ||
      !['wholesale', 'trade'].includes(kind) ||
    (row.buyer_id ? meta(`${prefix}buyer_id`) !== row.buyer_id : Boolean(meta(`${prefix}buyer_id`))) ||
    (row.buyer_name ? meta(`${prefix}buyer`) !== row.buyer_name : Boolean(meta(`${prefix}buyer`))) ||
    meta(`${prefix}approver`) !== row.trade_approved_by_id ||
    meta(`${prefix}approver_name`) !== row.trade_approved_by_name ||
    meta(`${prefix}approved_at`) !== row.trade_approved_at || meta('_mansu_pos_quote_hash') !== quoteHash(row, quote)) {
    return { problem: 'WooCommerce does not match the approved wholesale quote details. Review the order.' };
  }
  if ((order.billing?.first_name ?? '') !== row.buyer_name || !Array.isArray(order.line_items) || order.line_items.length !== quote.length ||
    ['fee_lines', 'coupon_lines', 'shipping_lines'].some(key => !Array.isArray(order[key]) || order[key].length) ||
    cents(order.shipping_total) !== 0 || cents(order.discount_total) !== 0) {
    return { problem: 'WooCommerce changed the wholesale name, lines, fees, discounts, or shipping. Review the order.' };
  }
  const lines = new Map();
  for (const item of order.line_items) {
    const key = lineKey(item);
    if (lines.has(key) || !Number.isInteger(Number(item.id)) || Number(item.id) <= 0) return { problem: 'WooCommerce returned ambiguous wholesale order lines. Review the order.' };
    lines.set(key, item);
  }
  const pairs = [];
  for (const agreed of quote) {
    const item = lines.get(lineKey(agreed));
    if (!item || Number(item.quantity) !== agreed.quantity) return { problem: 'WooCommerce changed a wholesale product, option, or quantity. Review the order.' };
    const itemMeta = key => Array.isArray(item.meta_data) ? item.meta_data.filter(entry => entry.key === key) : [];
    const agreedNotes = itemMeta('Mansu agreed unit gross (GHS)');
    const catalogueNotes = itemMeta('Mansu catalogue unit (GHS)');
    if (agreedNotes.length !== 1 || agreedNotes[0].value !== asDecimal(agreed.agreedUnitPrice) ||
      catalogueNotes.length !== 1 || catalogueNotes[0].value !== asDecimal(agreed.catalogueUnitPrice)) {
      return { problem: 'WooCommerce line price notes do not match the approved wholesale quote. Review the order.' };
    }
    pairs.push({ agreed, item });
  }
  return { pairs };
}
function wholesaleOrderProblem(row, order) {
  const layout = wholesaleLayout(row, order);
  if (layout.problem) return layout.problem;
  let gross = 0, tax = 0;
  for (const { agreed, item } of layout.pairs) {
    const net = cents(item.total), itemTax = cents(item.total_tax), subtotal = cents(item.subtotal);
    if (![net, itemTax, subtotal].every(Number.isSafeInteger) || net < 0 || itemTax < 0 || net !== subtotal || net + itemTax !== agreed.agreedUnitPrice * agreed.quantity) {
      return 'WooCommerce line prices or tax do not match the agreed tax-inclusive wholesale prices. Review the order.';
    }
    gross += net + itemTax; tax += itemTax;
  }
  if (gross !== cents(order.total) || tax !== cents(order.total_tax) || !Array.isArray(order.tax_lines) ||
    order.tax_lines.some(line => !Number.isSafeInteger(cents(line.tax_total)) || cents(line.shipping_tax_total) !== 0) ||
    order.tax_lines.reduce((sum, line) => sum + cents(line.tax_total), 0) !== tax) {
    return 'WooCommerce total or tax does not match the agreed wholesale quote. Review the order.';
  }
  return '';
}
function remotePaidAt(order) {
  const raw = order.date_paid_gmt || order.date_paid;
  if (!raw) return null;
  const text = String(raw);
  const date = /(?:Z|[+-]\d{2}:?\d{2})$/.test(text) ? new Date(text) : new Date(`${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
function remoteRefunded(order) {
  if (order.refunds != null && !Array.isArray(order.refunds)) return NaN;
  let refunded = 0;
  for (const refund of order.refunds || []) {
    const amount = cents(refund?.total);
    // Woo's refund totals are negative amounts against the order. A missing,
    // positive, or malformed entry must not silently erase a prior observation.
    if (!Number.isSafeInteger(amount) || amount > 0) return NaN;
    refunded -= amount;
  }
  return refunded;
}
function remotePaid(order) {
  return Boolean(remotePaidAt(order)) && ['processing', 'completed', 'refunded'].includes(order.status);
}
// Goods this POS sent out, for which it has not recorded the money. Staff often
// mark such an order Completed in WooCommerce when it arrives; Woo then stamps
// it paid, but nobody has said yet how the money came in or into which drawer.
const deliveryOwed = order => order.payment_method === 'cod' && remoteRefunded(order) === 0 &&
  ['on-hold', 'processing', 'completed'].includes(order.status);
const wholesaleVerifiedSnapshot = order => JSON.stringify(order.line_items.map(item => ({
  key: lineKey(item), net: cents(item.total), tax: cents(item.total_tax),
})).sort((a, b) => a.key.localeCompare(b.key)));
function wholesalePaymentProblem(row, order) {
  if (!remotePaid(order)) return row.payment_method ? 'A wholesale payment recording was interrupted. Verify the external payment and Woo order before retrying.' : '';
  const records = Array.isArray(order.meta_data) ? order.meta_data.filter(meta => meta.key === '_mansu_pos_payment_recorded') : [];
  if (records.length !== 1 || records[0].value !== 'externally-collected' ||
    !methodCodes[row.payment_method] || order.payment_method !== methodCodes[row.payment_method] ||
    !Number.isSafeInteger(row.tendered) || row.tendered < cents(order.total) ||
    (row.payment_method !== 'cash' && (order.transaction_id || '') !== (row.payment_reference || ''))) {
    return 'The paid wholesale order has no matching, fully verified POS payment record. Do not release goods; review it first.';
  }
  return '';
}
function assertOrderIdentity(row, order) {
  if (!order || !Number.isSafeInteger(Number(order.id)) || Number(order.id) < 1) throw new AppError('WooCommerce returned an invalid order identity.', 502, 'RECONCILIATION_REQUIRED');
  if (row.woo_order_id && Number(order.id) !== Number(row.woo_order_id)) throw new AppError('WooCommerce order identity did not match this sale.', 409, 'RECONCILIATION_REQUIRED');
  const keys = order.meta_data?.filter(meta => meta.key === '_mansu_pos_key') || [];
  if (keys.length !== 1 || keys[0].value !== row.idempotency_key) throw new AppError('WooCommerce order identity did not match this checkout.', 409, 'RECONCILIATION_REQUIRED');
}

function retailOrderProblem(row, order) {
  let expected;
  try { expected = JSON.parse(row.items_json); } catch { expected = null; }
  if (!Array.isArray(expected) || !expected.length || !Array.isArray(order.line_items) || order.line_items.length !== expected.length) {
    return 'WooCommerce order lines do not match the saved retail cart. Review the order.';
  }
  if (['fee_lines', 'coupon_lines', 'shipping_lines'].some(key => order[key] != null && (!Array.isArray(order[key]) || order[key].length)) ||
      (order.shipping_total != null && cents(order.shipping_total) !== 0) ||
      (order.discount_total != null && cents(order.discount_total) !== 0)) {
    return 'WooCommerce added a fee, discount, or shipping to the POS order. Review the total.';
  }
  const lines = new Map();
  let gross = 0;
  for (const item of order.line_items) {
    const key = lineKey(item);
    const net = cents(item.total), tax = cents(item.total_tax), subtotal = cents(item.subtotal);
    if (lines.has(key) || !Number.isSafeInteger(Number(item.product_id)) || Number(item.product_id) < 1 ||
        !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1 ||
        ![net, tax, subtotal].every(Number.isSafeInteger) || net < 0 || tax < 0 || subtotal !== net) {
      return 'WooCommerce returned ambiguous retail product, option, quantity, or price. Review the order.';
    }
    lines.set(key, item);
    gross += net + tax;
  }
  const taxTotal = order.line_items.reduce((sum, item) => sum + cents(item.total_tax), 0);
  if (expected.some(item => {
    const remote = lines.get(lineKey(item));
    return Number(remote?.quantity) !== item.quantity ||
      (item.total != null && item.total !== cents(remote.total)) ||
      (item.tax != null && item.tax !== cents(remote.total_tax));
  }) || !Number.isSafeInteger(gross) || gross !== cents(order.total) ||
      !Number.isSafeInteger(taxTotal) || taxTotal !== cents(order.total_tax)) {
    return 'WooCommerce changed the saved retail product, option, quantity, tax, or total. Review the order.';
  }
  return '';
}

function retailPaymentProblem(row, order) {
  if (!remotePaid(order)) return '';
  const records = order.meta_data?.filter(meta => meta.key === '_mansu_pos_payment_recorded') || [];
  if (records.length !== 1 || records[0].value !== 'externally-collected' ||
      !methodCodes[row.payment_method] || order.payment_method !== methodCodes[row.payment_method] ||
      !Number.isSafeInteger(row.tendered) || row.tendered < cents(order.total) ||
      (row.payment_method !== 'cash' && (order.transaction_id || '') !== (row.payment_reference || ''))) {
    return 'The paid WooCommerce order has no matching POS payment intent and verified payment record. Do not release goods; review it first.';
  }
  return '';
}

export class SalesService {
  constructor(db, catalog, api, config) { this.db = db; this.catalog = catalog; this.api = api; this.config = config; this.locks = new Set(); this.shifts = new ShiftService(db, config); }
  isOnlineSale(id) { return Boolean(this.db.prepare("SELECT 1 FROM sale_events WHERE sale_id=? AND event='online.intent' LIMIT 1").get(id)); }
  hasOnlineHistory() { return Boolean(this.db.prepare("SELECT 1 FROM sale_events WHERE event='online.intent' LIMIT 1").get()); }
  assertLegacySale(id, { readOnly = false } = {}) {
    if (this.isOnlineSale(id)) throw new AppError('This sale belongs to the separately gated online reservation bridge. Never use legacy Woo writes on it.', 403, 'CHECKOUT_LOCKED');
    if (this.config.onlineBridgeEnabled || !readOnly && (this.config.onlineBridgeQuarantined || this.hasOnlineHistory())) {
      throw new AppError('Legacy Woo checkout is locked while online bridge attempts share this ledger.', 403, 'CHECKOUT_LOCKED');
    }
  }
  assertRemoteIdentity(row, order) {
    assertOrderIdentity(row, order);
    // A v9 sale has a durable local prepare event even if the process stopped
    // BEFORE the create intent. Never link a found order if this POS did not
    // record the remote-create intent first. Older v8 rows have no journal;
    // accept absent legacy markers there, but never conflicting ones.
    const newSale = this.db.prepare("SELECT 1 FROM sale_events WHERE sale_id=? AND event='sale.prepare_intent' LIMIT 1").get(row.id);
    const createStarted = this.db.prepare("SELECT 1 FROM sale_events WHERE sale_id=? AND event='woo.create_started' LIMIT 1").get(row.id);
    if (newSale && !createStarted) throw new AppError('No POS WooCommerce create intent exists for this checkout. Manual reconciliation required.', 409, 'RECONCILIATION_REQUIRED');
    for (const [key, expected] of [['_mansu_pos_channel', 'mansu-pos'], ['_mansu_pos_cashier', row.cashier_id]]) {
      const values = order.meta_data?.filter(meta => meta.key === key) || [];
      if (values.length > 1 || (newSale && values.length !== 1) || (values.length === 1 && values[0].value !== expected)) {
        throw new AppError('WooCommerce order origin/cashier identity does not match this POS sale. Manual reconciliation required.', 409, 'RECONCILIATION_REQUIRED');
      }
    }
  }
  // 'started' before the remote write, 'confirmed' once WooCommerce holds the
  // order for delivery. The journal survives an interrupted response.
  deliveryStage(id) {
    const seen = this.db.prepare("SELECT MAX(event='delivery.confirmed') AS confirmed FROM sale_events WHERE sale_id=? AND event IN ('delivery.started','delivery.confirmed')").get(id).confirmed;
    return seen == null ? null : seen ? 'confirmed' : 'started';
  }
  get(id, user) {
    const row = this.db.prepare('SELECT * FROM sales WHERE id=?').get(id);
    if (!row) throw new AppError('Sale not found.', 404);
    if (user.role === 'cashier' && row.cashier_id !== user.id) throw new AppError('You can only view your own sales.', 403);
    return row;
  }
  list(user, limit = 250) {
    const rows = user.role === 'cashier'
      ? this.db.prepare(`SELECT sales.*, EXISTS (SELECT 1 FROM sale_events AS events
          WHERE events.sale_id=sales.id AND events.event='online.intent') AS online_bridge
          FROM sales WHERE cashier_id=? ORDER BY created_at DESC, id DESC LIMIT ?`).all(user.id, limit)
      : this.db.prepare(`SELECT sales.*, EXISTS (SELECT 1 FROM sale_events AS events
          WHERE events.sale_id=sales.id AND events.event='online.intent') AS online_bridge
          FROM sales ORDER BY created_at DESC, id DESC LIMIT ?`).all(limit);
    return rows.map(saleView);
  }
  listPage(user, { limit = 250, cursor = '', q = '' } = {}) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 250));
    let after = null;
    if (cursor) {
      try { after = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8')); } catch { throw new AppError('Invalid sales cursor.', 400); }
      if (!after?.createdAt || !after?.id) throw new AppError('Invalid sales cursor.', 400);
    }
    const where = [];
    const params = [];
    if (user.role === 'cashier') { where.push('cashier_id=?'); params.push(user.id); }
    // The unsettled count covers every sale this user can see, so the Orders
    // banner never says "nothing waiting" because an older one is not loaded.
    const unsettled = this.db.prepare(`SELECT COUNT(*) AS n FROM sales WHERE status IN ('creating','awaiting_payment','needs_reconciliation')
      ${user.role === 'cashier' ? 'AND cashier_id=?' : ''}`).get(...(user.role === 'cashier' ? [user.id] : [])).n;
    // Goods out with customers and the money still owed for them.
    const onDelivery = this.db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS total FROM sales WHERE status='${ON_DELIVERY}'
      ${user.role === 'cashier' ? 'AND cashier_id=?' : ''}`).get(...(user.role === 'cashier' ? [user.id] : []));
    // Search runs over every sale, not just the loaded page: receipt or Woo
    // order number, buyer, phone, staff, payment reference or product name.
    const text = String(q || '').trim().slice(0, 80);
    if (text) {
      const like = `%${text.replace(/[\\%_]/g, ch => `\\${ch}`)}%`;
      const digits = text.replace(/\D/g, '');
      where.push(`(number LIKE ? ESCAPE '\\' OR CAST(woo_order_id AS TEXT) LIKE ? ESCAPE '\\' OR buyer_name LIKE ? ESCAPE '\\' OR cashier_name LIKE ? ESCAPE '\\'
        OR payment_reference LIKE ? ESCAPE '\\' OR trade_approved_by_name LIKE ? ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(sales.items_json) THEN sales.items_json ELSE '[]' END) AS line WHERE json_extract(line.value,'$.name') LIKE ? ESCAPE '\\')
        ${digits.length >= 4 ? "OR replace(buyer_phone,'+','') LIKE ?" : ''})`);
      params.push(like, like, like, like, like, like, like, ...(digits.length >= 4 ? [`%${digits.replace(/^0/, '')}%`] : []));
    }
    if (after) { where.push('(created_at < ? OR (created_at = ? AND id < ?))'); params.push(after.createdAt, after.createdAt, after.id); }
    const sql = `SELECT sales.*, EXISTS (SELECT 1 FROM sale_events AS events
      WHERE events.sale_id=sales.id AND events.event='online.intent') AS online_bridge
      FROM sales ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id DESC LIMIT ?`;
    const rows = this.db.prepare(sql).all(...params, safeLimit + 1);
    const hasMore = rows.length > safeLimit;
    const page = rows.slice(0, safeLimit);
    const last = page.at(-1);
    return { sales: page.map(saleView), unsettled, onDelivery: { ...onDelivery }, hasMore, nextCursor: hasMore && last ? Buffer.from(JSON.stringify({ createdAt: last.created_at, id: last.id })).toString('base64url') : null };
  }
  async exclusive(key, fn) {
    if (this.locks.has(key)) throw new AppError('This sale is already being processed. Please wait.', 409, 'SALE_BUSY');
    this.locks.add(key);
    try { return await fn(); } finally { this.locks.delete(key); }
  }
  // reconcile_attempts counts consecutive failed checks, so the background
  // timer can back off a sale that keeps failing (see reconcilePending).
  markReconcileAttempt(id, ok = false) {
    this.db.prepare(`UPDATE sales SET last_reconciled_at=?, reconcile_attempts=${ok ? '0' : 'COALESCE(reconcile_attempts,0)+1'} WHERE id=?`).run(now(), id);
  }
  // Only an unverified quote whose Woo order is still unpaid and pending, with
  // the approved lines and price notes intact, may be repriced on reconcile.
  // A quote already verified once and then changed stays in owner review.
  shouldRetryWholesaleReprice(row, order) {
    if (row.sale_type !== 'trade' || row.trade_verified_json || isSettled(row.status)) return false;
    if (!this.config.writesEnabled || !this.config.wholesaleWritesEnabled) return false;
    if (Number(order.id) !== Number(row.woo_order_id) || order.status !== 'pending' || remotePaid(order) || remotePaidAt(order)) return false;
    if (order.currency !== this.config.currency) return false;
    return !wholesaleLayout(row, order).problem && Boolean(wholesaleOrderProblem(row, order));
  }
  async repriceWholesaleOrder(row, created) {
    let order = created;
    for (let attempt = 0; attempt < 4; attempt++) {
      this.assertRemoteIdentity(row, order);
      if (order.currency !== this.config.currency || order.status !== 'pending' || remotePaid(order)) throw new AppError('The store did not return an unpaid GHS wholesale order. Review it before collecting payment.', 409, 'RECONCILIATION_REQUIRED');
      const layout = wholesaleLayout(row, order);
      if (layout.problem) throw new AppError(layout.problem, 409, 'RECONCILIATION_REQUIRED');
      const problem = wholesaleOrderProblem(row, order);
      if (!problem) return order;
      const updates = [];
      for (const { agreed, item } of layout.pairs) {
        const net = cents(item.total), tax = cents(item.total_tax), target = agreed.agreedUnitPrice * agreed.quantity;
        if (![net, tax].every(Number.isSafeInteger) || net < 0 || tax < 0) throw new AppError(problem, 409, 'RECONCILIATION_REQUIRED');
        const gross = net + tax;
        if (gross === target) continue;
        // The Woo calculation supplies the effective rate and tax class for this
        // exact product/location. Recalculate there; never guess the tax in JS.
        let nextNet = gross > 0 && net > 0 ? Math.round(net * target / gross) : target;
        if (nextNet === net) nextNet += Math.sign(target - gross);
        if (!Number.isSafeInteger(nextNet) || nextNet < 1 || nextNet > 100000000) throw new AppError(problem, 409, 'RECONCILIATION_REQUIRED');
        updates.push({ id: item.id, subtotal: asDecimal(nextNet), total: asDecimal(nextNet) });
      }
      if (!updates.length) throw new AppError(problem, 409, 'RECONCILIATION_REQUIRED');
      saleEvent(this.db, row.id, 'woo.wholesale_reprice_started', row.trade_approved_by_id || 'system', { wooOrderId: row.woo_order_id, details: { attempt: attempt + 1 } });
      order = await this.api.updateOrder(row.woo_order_id, { line_items: updates });
      this.assertRemoteIdentity(row, order);
      saleEvent(this.db, row.id, 'woo.wholesale_reprice_observed', row.trade_approved_by_id || 'system', { wooOrderId: row.woo_order_id });
    }
    throw new AppError('WooCommerce could not reproduce the agreed tax-inclusive wholesale price exactly. Leave the order unpaid and review tax settings.', 409, 'RECONCILIATION_REQUIRED');
  }
  saveRemote(row, order, actorId = 'system') {
    this.assertRemoteIdentity(row, order);
    const linked = this.db.prepare('SELECT id FROM sales WHERE woo_order_id=? AND id<>?').get(Number(order.id), row.id);
    if (linked) throw new AppError('WooCommerce order is already linked to another POS sale. Review both receipts; do not collect payment.', 409, 'RECONCILIATION_REQUIRED');
    const total = cents(order.total);
    const refunded = remoteRefunded(order);
    if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(refunded) || refunded > total) {
      throw new AppError('WooCommerce returned an invalid order/refund total. Review the order.', 409, 'RECONCILIATION_REQUIRED');
    }
    const paid = remotePaid(order);
    const delivery = this.deliveryStage(row.id);
    const currency = order.currency || '';
    let status;
    let error = null;
    if (currency !== this.config.currency) {
      status = 'needs_reconciliation';
      error = `The connected store returned ${currency || 'no currency'}, not ${this.config.currency}. Review the WooCommerce order before recording payment.`;
    } else if (delivery && !row.payment_method && !isSettled(row.status) && deliveryOwed(order)) {
      // WooCommerce has taken the stock and the customer pays on delivery. Any
      // other on-hold order is reviewed.
      status = ON_DELIVERY;
    } else if (paid) {
      status = refunded >= total ? 'refunded' : refunded > 0 ? 'partially_refunded' : 'paid';
      if (order.status === 'refunded' && refunded === 0) {
        status = 'needs_reconciliation';
        error = 'WooCommerce says this order is refunded but returned no refund amounts. Review Woo and any actual cash payout.';
      }
    } else if (['cancelled', 'trash', 'failed'].includes(order.status)) {
      status = 'cancelled';
    } else if (order.status === 'pending' && !remotePaidAt(order) && delivery === 'confirmed') {
      status = 'needs_reconciliation';
      error = 'This order is out for delivery, but WooCommerce was set back to pending payment, which returns its items to stock. Set it to On hold in WooCommerce, then reconcile.';
    } else if (order.status === 'pending' && !remotePaidAt(order)) {
      status = 'awaiting_payment';
    } else {
      // A REST-created POS order is not automatically protected by Woo's
      // checkout hold/cancellation hooks. Unpaid on-hold is not permission to
      // collect cash, cancel remotely or release goods.
      status = 'needs_reconciliation';
      error = 'WooCommerce did not return an unpaid pending order or a confirmed paid order. Review its status before collecting payment or releasing goods.';
    }
    let verified = row.trade_verified_json;
    let lineProblem;
    if (row.sale_type === 'trade') {
      const problem = wholesaleOrderProblem(row, order);
      const snapshot = !problem ? wholesaleVerifiedSnapshot(order) : null;
      const mismatch = verified && snapshot && verified !== snapshot;
      const paymentProblem = wholesalePaymentProblem(row, order);
      lineProblem = problem || (mismatch ? 'WooCommerce line tax or net amount changed after the approved wholesale quote was verified. Review the order.' : '');
      if (lineProblem || paymentProblem || (paid && !verified)) {
        status = 'needs_reconciliation';
        error = lineProblem || paymentProblem || 'The wholesale quote was not verified before payment. Review the order.';
      } else if (status === 'awaiting_payment' && !verified) {
        verified = snapshot;
      }
    } else {
      lineProblem = retailOrderProblem(row, order);
      const paymentProblem = status === ON_DELIVERY ? '' : retailPaymentProblem(row, order);
      if (lineProblem || paymentProblem) {
        status = 'needs_reconciliation';
        error = lineProblem || paymentProblem;
      }
    }
    if (isSettled(row.status) && !paid) {
      status = 'needs_reconciliation';
      error = 'A previously paid POS sale is no longer paid in WooCommerce. Review both records and the physical cash before changing anything.';
    }
    if (!isSettled(row.status) && refunded > 0) {
      status = 'needs_reconciliation';
      error = 'WooCommerce shows a refund before POS payment was confirmed. Review the external payment and cash before releasing goods.';
    }
    if (refunded < row.refunded) {
      status = 'needs_reconciliation';
      error = 'The WooCommerce refund total decreased. Review the original refund and cash payout before changing the POS record.';
    }
    if (row.prepared_total > 0 && total !== row.prepared_total) {
      status = 'needs_reconciliation';
      error = 'The WooCommerce gross total changed after preparation. Preserve the original receipt and review the order before further payment or fulfilment.';
    }
    const paidAt = paid ? remotePaidAt(order) : null;
    if (row.paid_at && paidAt && paidAt !== row.paid_at) {
      status = 'needs_reconciliation';
      error = 'The WooCommerce payment timestamp changed after the POS receipt was recorded. Review both histories before changing the sale.';
    }
    if (!paid && row.payment_method) {
      status = 'needs_reconciliation';
      error = 'A previous POS payment attempt is not confirmed paid in WooCommerce. Review cash and the remote order before another attempt, even if Woo cancelled the order.';
    }
    const originals = JSON.parse(row.items_json || '[]');
    const items = (order.line_items || []).map(item => {
      const original = originals.find(i => i.productId === item.product_id && i.variationId === (item.variation_id || 0));
      return { productId: item.product_id, variationId: item.variation_id || 0, name: item.name, label: item.meta_data?.find(m => ['Size', 'size'].includes(m.key))?.value || original?.label || '', sku: item.sku || '', image: original?.image || '', price: money(item.price), quantity: item.quantity, total: money(item.total), tax: money(item.total_tax) };
    });
    // A Woo refund can disappear or change remotely. Never lower an amount
    // already observed in the POS ledger without a separately reviewed repair.
    const recordedRefund = Math.max(row.refunded, refunded);
    // The first verified Woo order snapshots the receipt. A later Woo edit or
    // uncertain state must not silently replace its gross, lines, tax, number
    // or original paid timestamp (especially after the sale shift has closed).
    const preserveReceipt = Boolean(row.woo_order_id && row.total > 0 &&
      (row.paid_at || isSettled(row.status) || status === 'needs_reconciliation'));
    const recordedTotal = preserveReceipt ? row.total : total;
    const changed = row.woo_order_id !== Number(order.id) || row.status !== status || row.total !== recordedTotal || row.refunded !== recordedRefund || row.error !== error;
    localTransaction(this.db, () => {
      this.db.prepare('UPDATE sales SET woo_order_id=?,number=?,status=?,total=?,tax=?,subtotal=?,refunded=?,currency=?,items_json=?,trade_verified_json=?,prepared_total=?,updated_at=?,paid_at=?,error=? WHERE id=?')
        .run(Number(order.id), preserveReceipt ? row.number : `${this.config.mode === 'live' ? 'WC' : 'STG'}-${order.number || order.id}`,
          status, recordedTotal, preserveReceipt ? row.tax : money(order.total_tax),
          preserveReceipt ? row.subtotal : (order.line_items || []).reduce((sum, i) => sum + money(i.subtotal), 0),
          recordedRefund, preserveReceipt ? row.currency : currency,
          preserveReceipt || status === 'needs_reconciliation' ? row.items_json : JSON.stringify(items), verified,
          status === 'awaiting_payment' && !row.prepared_total && (row.sale_type !== 'trade' || verified) ? total : row.prepared_total,
          now(), row.paid_at || (isSettled(status) ? paidAt : null), error, row.id);
      if (changed) saleEvent(this.db, row.id, 'woo.state_observed', actorId, { wooOrderId: Number(order.id), details: {
        status, remoteStatus: ['pending', 'processing', 'completed', 'refunded', 'cancelled', 'failed', 'trash'].includes(order.status) ? order.status : 'other',
        remoteTotalCents: total, remoteCurrency: /^[A-Z]{3}$/.test(currency) ? currency : 'invalid',
      } });
      if (status === ON_DELIVERY && delivery !== 'confirmed') saleEvent(this.db, row.id, 'delivery.confirmed', actorId, { wooOrderId: Number(order.id), amountCents: total });
      if (refunded > row.refunded) saleEvent(this.db, row.id, 'refund.observed', actorId, { wooOrderId: Number(order.id), amountCents: refunded - row.refunded,
        details: { totalRefundedCents: refunded, originalShiftId: row.shift_id || null, cashPayoutUnverified: row.payment_method === 'cash' } });
      if (refunded < row.refunded && changed) saleEvent(this.db, row.id, 'refund.decreased_remotely', actorId, { wooOrderId: Number(order.id),
        details: { remoteRefundedCents: refunded, preservedRefundedCents: row.refunded } });
    });
    // Woo stock moves when an order is paid, sent out unpaid, or comes back.
    if (paid && status !== ON_DELIVERY || isSettled(status) || status !== row.status && [status, row.status].includes(ON_DELIVERY)) this.catalog.invalidate();
    return this.get(row.id, { role: 'owner' });
  }
  async recoverExisting(user, existing) {
    if (this.config.mode === 'demo') throw new AppError('This demo checkout needs review before another attempt.', 409, 'RECONCILIATION_REQUIRED');
    try {
      const recovered = await this.reconcile(user, existing.id);
      if (['awaiting_payment', ON_DELIVERY].includes(recovered.status) || isSettled(recovered.status)) return recovered;
      if (recovered.status === 'cancelled') throw new AppError('The previous checkout was cancelled. Start a new sale.', 409, 'CHECKOUT_CLOSED');
      throw new AppError('This sale needs reconciliation before another attempt.', 409, 'RECONCILIATION_REQUIRED');
    } catch (error) {
      if (error instanceof AppError && ['CHECKOUT_CLOSED', 'RECONCILIATION_REQUIRED'].includes(error.code)) throw error;
      throw new AppError('Checkout was interrupted. Do not create another order; reconcile this sale from Sales first.', 502, 'RECONCILIATION_REQUIRED');
    }
  }
  // Direct live retail cash has no atomic Woo reservation. When this sale would
  // take the LAST units of a stock pool, refuse while any unpaid website or POS
  // order created within the Woo hold window contains the same pool: Woo holds
  // those units for the online shopper without lowering stock_quantity yet.
  // Fails closed if the order list cannot be read completely.
  async assertNoOpenHolds(lines, excludeOrderId = null) {
    if (!this.config.liveRetailCashDirect) return;
    // Shared stock only works if Woo counts it. An untracked item would sell
    // without limit and never lower website stock, so the live till refuses it.
    const untracked = lines.find(line => !line.manageStock);
    if (untracked) {
      throw new AppError(`${untracked.name}${untracked.label ? ` (${untracked.label})` : ''} has no stock count in WooCommerce. Turn on Manage stock and enter the real quantity before selling it here.`, 409, 'STOCK_NOT_TRACKED');
    }
    const wanted = new Map();
    for (const line of lines) wanted.set(line.stockKey, (wanted.get(line.stockKey) || 0) + line.quantity);
    const lastUnits = new Map();
    for (const line of lines) {
      if (!line.manageStock || !Number.isFinite(Number(line.stock))) continue;
      if (Number(line.stock) - wanted.get(line.stockKey) <= 0) lastUnits.set(line.stockKey, line);
    }
    if (!lastUnits.size) return;
    let result;
    try {
      result = await this.api.recentOrders(new Date(Date.now() - this.config.websiteHoldMinutes * 60000).toISOString());
    } catch {
      throw new AppError('Could not check WooCommerce for unpaid orders holding the last unit. Do not take cash; try again or check WooCommerce first.', 503, 'LAST_UNIT_UNVERIFIED');
    }
    if (!Array.isArray(result?.data) || result.paginationKnown === false || result.pages > 1 || result.data.length >= 100) {
      throw new AppError('Too many recent WooCommerce orders to confirm the last unit is free. Check WooCommerce before selling it.', 409, 'LAST_UNIT_UNVERIFIED');
    }
    const open = new Set(['pending', 'on-hold', 'checkout-draft']);
    // Our own pay-on-delivery orders already lowered the stock count, so they
    // do not hold any of the units still shown.
    const outForDelivery = new Set(this.db.prepare(`SELECT woo_order_id AS id FROM sales WHERE woo_order_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='delivery.started')`).all().map(row => Number(row.id)));
    for (const order of result.data) {
      if (!open.has(order.status) || Number(order.id) === Number(excludeOrderId)) continue;
      if (order.status === 'on-hold' && outForDelivery.has(Number(order.id))) continue;
      for (const item of order.line_items || []) {
        for (const [key, line] of lastUnits) {
          const [productId, variationId] = key.split(':').map(Number);
          const sameProduct = Number(item.product_id) === productId;
          if (sameProduct && (variationId === 0 || Number(item.variation_id) === variationId)) {
            throw new AppError(`The last ${line.name}${line.label ? ` (${line.label})` : ''} is held by unpaid order #${order.number || order.id}. Do not take cash; check that order in WooCommerce first.`, 409, 'LAST_UNIT_HELD');
          }
        }
      }
    }
  }
  async prepare(user, input) {
    if (this.config.onlineBridgeEnabled || this.config.onlineBridgeQuarantined || this.hasOnlineHistory()) {
      throw new AppError('Legacy Woo checkout cannot create unreserved orders in this online-bridge ledger.', 403, 'CHECKOUT_LOCKED');
    }
    if (this.config.mode !== 'demo' && !this.config.writesEnabled) throw new AppError('Checkout is locked. Complete the documented acceptance checks and approved server-side write gate first.', 403, 'CHECKOUT_LOCKED');
    const saleType = input.saleType || 'retail';
    if (saleType === 'wholesale' && !['owner', 'manager'].includes(user.role)) throw new AppError('Only an owner or manager can agree a wholesale price.', 403, 'WHOLESALE_ROLE_REQUIRED');
    if (saleType === 'wholesale' && !this.config.wholesaleWritesEnabled) throw new AppError('Wholesale checkout is locked. Live sales require separately documented tax/total acceptance and written owner approval.', 403, 'WHOLESALE_CHECKOUT_LOCKED');
    const items = normalizeItems(input.items);
    const buyer = saleType === 'wholesale' && input.buyerId ? this.db.prepare('SELECT id,name FROM trade_buyers WHERE id=?').get(input.buyerId) : null;
    if (input.buyerId && !buyer) throw new AppError('That saved wholesale buyer no longer exists. Review Sales before retrying.', 400);
    const buyerName = buyer?.name || (input.buyerName || '').replace(/\s+/g, ' ');
    const buyerPhone = normalizePhone(input.buyerPhone) || '';
    const agreedTotal = saleType === 'wholesale' ? items.reduce((sum, item) => sum + item.agreedUnitPrice * item.quantity, 0) : 0;
    if (saleType === 'wholesale' && (!Number.isSafeInteger(agreedTotal) || agreedTotal < 1 || agreedTotal > 100000000)) throw new AppError('The agreed wholesale total must be between GH₵0.01 and GH₵1,000,000.00.', 400);
    const note = withLocation(input.note, input.buyerLocation);
    const location = locationOf(note);
    const hash = fingerprint(items, note, saleType, buyer?.id, buyerName, buyerPhone);
    const cartSignature = saleType === 'wholesale'
      ? JSON.stringify(items.map(({ productId, variationId, quantity }) => ({ productId, variationId, quantity }))) : '';
    const prepareOrder = () => this.exclusive(`prepare:${input.idempotencyKey}`, async () => {
      const existing = this.db.prepare('SELECT * FROM sales WHERE idempotency_key=?').get(input.idempotencyKey);
      if (existing) {
        this.assertLegacySale(existing.id);
        if (existing.fingerprint !== hash || existing.cashier_id !== user.id) throw new AppError('This checkout key belongs to a different cart.', 409);
        if (['awaiting_payment', ON_DELIVERY].includes(existing.status) || isSettled(existing.status)) return saleView(existing);
        if (['cancelled', 'failed'].includes(existing.status)) throw new AppError('The previous checkout is closed. Adjust the cart to start a new sale.', 409, 'CHECKOUT_CLOSED');
        return this.recoverExisting(user, existing);
      }
      const recentDuplicate = this.db.prepare(`SELECT id FROM sales WHERE cashier_id=? AND fingerprint=? AND status IN ('creating','needs_reconciliation','awaiting_payment') AND created_at>=? ORDER BY created_at DESC LIMIT 1`)
        .get(user.id, hash, new Date(Date.now() - RECOVERY_WINDOW_MS).toISOString());
      if (recentDuplicate) throw new AppError('An unpaid checkout for this cart already exists. Review Sales before creating another order.', 409, 'RECONCILIATION_REQUIRED');
      if (saleType === 'wholesale') {
        // After an uncertain response the name, approver, price and note can
        // all change. Do not create another Woo order with the same goods while
        // ANY matching wholesale quote remains pending, even after 15 minutes.
        const pending = this.db.prepare(`SELECT trade_quote_json FROM sales WHERE sale_type='trade' AND status IN ('creating','needs_reconciliation','awaiting_payment')`).all();
        if (pending.some(row => JSON.stringify(JSON.parse(row.trade_quote_json || '[]').map(({ productId, variationId, quantity }) => ({ productId, variationId, quantity }))) === cartSignature)) {
          throw new AppError('An unpaid wholesale order for these goods may already exist. Review or resolve it in Sales before creating another order, even for a different buyer.', 409, 'RECONCILIATION_REQUIRED');
        }
      }
      const shift = this.config.requireShift && this.config.mode !== 'demo' ? this.shifts.requireOpen(user.id) : this.shifts.current(user.id);
      const id = randomUUID();
      const time = now();
      const number = `DEMO-${id.slice(0, 8).toUpperCase()}`;
      localTransaction(this.db, () => {
        this.db.prepare('INSERT INTO sales(id,idempotency_key,fingerprint,number,status,currency,cashier_id,cashier_name,note,created_at,updated_at,shift_id,sale_type,buyer_id,buyer_name,buyer_phone,trade_quote_json,trade_approved_by_id,trade_approved_by_name,trade_approved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(id, input.idempotencyKey, hash, number, 'creating', this.config.currency, user.id, user.name, note, time, time, shift?.id || null,
            // v4's CHECK constraint uses `trade` for historical Wholesale.
            saleType === 'wholesale' ? 'trade' : 'retail', buyer?.id || null, buyerName, buyerPhone, saleType === 'wholesale' ? JSON.stringify(items) : null,
            saleType === 'wholesale' ? user.id : null, saleType === 'wholesale' ? user.name : null, saleType === 'wholesale' ? time : null);
        saleEvent(this.db, id, 'sale.prepare_intent', user.id, { amountCents: agreedTotal || null,
          details: { saleType, shiftId: shift?.id || null, lineCount: items.length } });
      });
      let remoteAttempted = false;
      try {
        const lines = await this.catalog.fresh(items);
        validateAvailability(lines);
        await this.assertNoOpenHolds(lines);
        if (saleType === 'retail' && lines.some(line => !Number.isSafeInteger(line.price) || line.price < 1)) {
          throw new AppError('A retail item has no positive WooCommerce price. Review it before preparing a cash order.', 409, 'PRICE_UNAVAILABLE');
        }
        const quote = saleType === 'wholesale' ? items.map((item, index) => ({ ...item, catalogueUnitPrice: lines[index].price })) : null;
        if (quote?.some(item => !Number.isSafeInteger(item.catalogueUnitPrice) || item.catalogueUnitPrice < 0)) {
          throw new AppError('The current catalogue price could not be verified. Refresh the product before preparing a wholesale order.', 409);
        }
        const draft = lines.map(line => ({ productId: line.productId, variationId: line.variationId, quantity: line.quantity,
          name: line.name, label: line.label, sku: line.sku, image: line.image, price: line.price, cataloguePrice: line.price }));
        // Save the catalogue snapshot and agreement before any remote write, so
        // an interrupted Woo response still has the exact approved terms.
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET items_json=?,trade_quote_json=? WHERE id=?').run(JSON.stringify(draft), quote ? JSON.stringify(quote) : null, id);
          saleEvent(this.db, id, 'sale.cart_verified', user.id, { details: { lineCount: draft.length } });
        });
        if (this.config.mode === 'demo') {
          const agreed = new Map(quote?.map(item => [lineKey(item), item.agreedUnitPrice]));
          const savedLines = draft.map(line => ({ ...line, total: (saleType === 'wholesale' ? agreed.get(lineKey(line)) : line.price) * line.quantity, tax: 0 }));
          const total = savedLines.reduce((sum, line) => sum + line.total, 0);
          localTransaction(this.db, () => {
            this.db.prepare('UPDATE sales SET status=?,total=?,prepared_total=?,subtotal=?,items_json=? WHERE id=?').run('awaiting_payment', total, total, total, JSON.stringify(savedLines), id);
            saleEvent(this.db, id, 'sale.prepared', user.id, { amountCents: total, details: { mode: 'demo' } });
          });
        } else {
          const row = this.get(id, user);
          const meta = [{ key: '_mansu_pos_key', value: input.idempotencyKey }, { key: '_mansu_pos_channel', value: 'mansu-pos' }, { key: '_mansu_pos_cashier', value: user.id }];
          if (quote) meta.push(
            { key: '_mansu_pos_sale_type', value: 'wholesale' },
            ...(buyer?.id ? [{ key: '_mansu_pos_wholesale_buyer_id', value: buyer.id }] : []),
            ...(buyerName ? [{ key: '_mansu_pos_wholesale_buyer', value: buyerName }] : []),
            { key: '_mansu_pos_wholesale_approver', value: user.id },
            { key: '_mansu_pos_wholesale_approver_name', value: user.name },
            { key: '_mansu_pos_wholesale_approved_at', value: time },
            { key: '_mansu_pos_quote_hash', value: quoteHash(row, quote) },
          );
          saleEvent(this.db, id, 'woo.create_started', user.id, { details: { saleType } });
          remoteAttempted = true;
          const created = await this.api.createOrder({
            status: 'pending', payment_method: '', payment_method_title: 'In-store payment pending',
            ...(buyerName || buyerPhone || location ? { billing: { ...(buyerName ? { first_name: buyerName } : {}), ...(buyerPhone ? { phone: buyerPhone } : {}), ...(location ? { address_1: location } : {}) } } : {}),
            line_items: items.map((i, index) => ({ product_id: i.productId, ...(i.variationId ? { variation_id: i.variationId } : {}), quantity: i.quantity,
              ...(quote ? { meta_data: [
                { key: 'Mansu agreed unit gross (GHS)', value: asDecimal(quote[index].agreedUnitPrice) },
                { key: 'Mansu catalogue unit (GHS)', value: asDecimal(quote[index].catalogueUnitPrice) },
              ] } : {}) })),
            shipping: [], customer_note: note, meta_data: meta,
          });
          this.assertRemoteIdentity(row, created);
          localTransaction(this.db, () => {
            this.db.prepare('UPDATE sales SET woo_order_id=? WHERE id=?').run(Number(created.id), id);
            saleEvent(this.db, id, 'woo.create_observed', user.id, { wooOrderId: Number(created.id) });
          });
          const order = saleType === 'wholesale' ? await this.repriceWholesaleOrder(this.get(id, user), created) : created;
          const saved = this.saveRemote(this.get(id, user), order, user.id);
          if (saved.status !== 'awaiting_payment') throw new AppError(saved.error || 'WooCommerce did not return a payable pending order. Review Sales before retrying.', 409, 'RECONCILIATION_REQUIRED');
        }
        localTransaction(this.db, () => {
          audit(this.db, user.id, saleType === 'wholesale' ? 'sale.wholesale_prepared' : 'sale.prepared', id);
          if (this.config.mode !== 'demo') saleEvent(this.db, id, 'sale.prepared', user.id, { wooOrderId: this.get(id, user).woo_order_id });
        });
        return saleView(this.get(id, user));
      } catch (error) {
        const mayExistRemotely = remoteAttempted || Boolean(this.get(id, user).woo_order_id);
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET status=?,error=?,updated_at=? WHERE id=?').run(mayExistRemotely ? 'needs_reconciliation' : 'failed', error.message, now(), id);
          saleEvent(this.db, id, mayExistRemotely ? 'woo.create_uncertain' : 'sale.prepare_failed', user.id,
            { details: { code: error.code || 'ERROR', remoteAttempted } });
        });
        if (error instanceof AppError && !mayExistRemotely) throw error;
        throw new AppError('Checkout was interrupted. Do not create another order; reconcile this sale from Sales first.', 502, 'RECONCILIATION_REQUIRED');
      }
    });
    // Serialize matching goods across names and approvers as well as keys,
    // so simultaneous submissions cannot race past the pending-order check.
    return saleType === 'wholesale' ? this.exclusive(`wholesale-cart:${cartSignature}`, prepareOrder) : prepareOrder();
  }
  // The shift the sale was rung up on must still be open to finish it there.
  requireSaleShift(row) {
    if (!this.config.requireShift || this.config.mode === 'demo') return;
    const shift = row.shift_id ? this.db.prepare('SELECT status FROM shifts WHERE id=?').get(row.shift_id) : null;
    if (!shift || shift.status !== 'open') throw new AppError('The shift for this sale is closed. Ask an owner to review it before recording payment.', 409, 'SHIFT_CLOSED');
  }
  moveDemoStock(row, direction) {
    for (const item of JSON.parse(row.items_json)) {
      const key = `${item.productId}:${item.variationId || 0}`;
      const stock = this.db.prepare('SELECT stock FROM demo_stock WHERE line_key=?').get(key);
      if (!stock || (direction < 0 && stock.stock < item.quantity)) throw new AppError(`Demo stock changed for ${item.name}. Prepare a new sale.`, 409);
      this.db.prepare('UPDATE demo_stock SET stock=stock+? WHERE line_key=?').run(direction * item.quantity, key);
    }
  }
  // Payment on delivery: the goods leave now and the money comes later. The
  // Woo order goes ON HOLD, which takes its items out of stock but, unlike
  // Processing, does not stamp the order as paid. Nothing is counted as a sale
  // here; complete() records the real payment when the money arrives.
  async sendForDelivery(user, id, input) {
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id);
      if (row.status === ON_DELIVERY) return saleView(row);
      if (!payOnDeliveryAllowed(this.config)) throw new AppError('Payment on delivery is not available on this POS.', 403, 'PAYMENT_METHOD_LOCKED');
      if (this.config.mode !== 'demo' && !this.config.writesEnabled) throw new AppError('Checkout writes are locked. Do not release goods.', 403, 'CHECKOUT_LOCKED');
      if (row.sale_type !== 'retail') throw new AppError('Payment on delivery is for retail sales. Wholesale goods leave only after full payment.', 403, 'PAYMENT_METHOD_LOCKED');
      if (row.status !== 'awaiting_payment' || row.payment_method) throw new AppError('This sale cannot be sent out for payment on delivery. Reconcile or review it first.', 409, 'RECONCILIATION_REQUIRED');
      this.requireSaleShift(row);
      const buyerPhone = normalizePhone(input.buyerPhone);
      const buyerName = input.buyerName.replace(/\s+/g, ' ');
      const note = withLocation(row.note, input.address);
      const saveCustomer = () => this.db.prepare('UPDATE sales SET buyer_name=?,buyer_phone=?,note=?,updated_at=? WHERE id=?').run(buyerName, buyerPhone, note, now(), id);
      if (this.config.mode === 'demo') {
        localTransaction(this.db, () => {
          this.moveDemoStock(row, -1);
          saveCustomer();
          this.db.prepare('UPDATE sales SET status=?,error=NULL WHERE id=?').run(ON_DELIVERY, id);
          saleEvent(this.db, id, 'delivery.started', user.id);
          saleEvent(this.db, id, 'delivery.confirmed', user.id, { amountCents: row.total, details: { mode: 'demo' } });
          audit(this.db, user.id, 'sale.sent_for_delivery', id);
        });
        return saleView(this.get(id, user));
      }
      // Until 'delivery.started' nothing has changed anywhere, so a failure
      // here leaves the sale payable and it can simply be tried again.
      let current;
      try { current = await this.api.order(row.woo_order_id); } catch { throw new AppError('Could not read the WooCommerce order. Nothing was changed; keep the goods and try again.', 503, 'DELIVERY_NOT_STARTED'); }
      this.assertRemoteIdentity(row, current);
      if (current.status !== 'pending' || remotePaidAt(current) || current.currency !== this.config.currency ||
          cents(current.total) !== row.total || retailOrderProblem(row, current)) {
        this.saveRemote(row, current, user.id);
        throw new AppError('The WooCommerce order changed after this sale was prepared. Keep the goods and reconcile the sale first.', 409, 'RECONCILIATION_REQUIRED');
      }
      const lines = await this.catalog.fresh(JSON.parse(row.items_json).map(i => ({ productId: i.productId, variationId: i.variationId, quantity: i.quantity })));
      validateAvailability(lines);
      await this.assertNoOpenHolds(lines, row.woo_order_id);
      localTransaction(this.db, () => {
        saveCustomer();
        saleEvent(this.db, id, 'delivery.started', user.id, { wooOrderId: row.woo_order_id, amountCents: row.total, details: { shiftId: row.shift_id || null } });
      });
      try {
        const order = await this.api.updateOrder(row.woo_order_id, {
          status: 'on-hold', payment_method: 'cod', payment_method_title: 'Payment on delivery',
          billing: { first_name: buyerName, phone: buyerPhone, address_1: locationOf(note) }, customer_note: note,
        });
        const saved = this.saveRemote(this.get(id, user), order, user.id);
        if (saved.status !== ON_DELIVERY) throw new AppError(saved.error || 'WooCommerce did not put the order on hold.', 409, 'RECONCILIATION_REQUIRED');
        audit(this.db, user.id, 'sale.sent_for_delivery', id);
        return saleView(saved);
      } catch (error) {
        const latest = this.get(id, user);
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET status=?,error=?,updated_at=? WHERE id=?').run('needs_reconciliation',
            latest.status === 'needs_reconciliation' && latest.error || 'WooCommerce did not confirm the payment-on-delivery order. Keep the goods and reconcile this sale.', now(), id);
          saleEvent(this.db, id, 'delivery.uncertain', user.id, { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR' } });
        });
        throw new AppError('WooCommerce did not confirm the order. Keep the goods and reconcile this sale in Sales; do not start another one.', 502, 'RECONCILIATION_REQUIRED');
      }
    });
  }
  async complete(user, id, payment) {
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id);
      if (!this.config.paymentMethods.includes(payment.method)) {
        throw new AppError('This payment method is not enabled for this POS. Do not record it under another method.', 403, 'PAYMENT_METHOD_LOCKED');
      }
      if (isSettled(row.status)) return saleView(row);
      if (this.config.mode !== 'demo' && !this.config.writesEnabled) throw new AppError('Checkout writes are locked. Do not collect payment or release goods.', 403, 'CHECKOUT_LOCKED');
      if (row.sale_type === 'trade' && !this.config.wholesaleWritesEnabled) throw new AppError('Wholesale checkout is locked. Do not collect payment or release goods.', 403, 'WHOLESALE_CHECKOUT_LOCKED');
      const onDelivery = row.status === ON_DELIVERY;
      if (row.status !== 'awaiting_payment' && !onDelivery) throw new AppError('This sale is not ready to record payment. Reconcile or review it first.', 409);
      if (!onDelivery) this.requireSaleShift(row);
      // Money for a delivery goes into the drawer of whoever takes it in, often
      // days after the shift that sent the goods out was counted and closed.
      const drawer = onDelivery ? this.shifts.current(user.id) : null;
      if (onDelivery && !drawer && this.config.requireShift && this.config.mode !== 'demo') throw new AppError('Open a shift before recording this payment.', 409, 'SHIFT_REQUIRED');
      const shiftId = onDelivery ? drawer?.id || null : row.shift_id;
      const total = row.total;
      if (payment.method === 'cash' && (payment.tendered == null || payment.tendered < total)) throw new AppError('Cash received must cover the WooCommerce order total.', 400);
      const tendered = payment.method === 'cash' ? payment.tendered : total;
      const reference = payment.method === 'cash' ? '' : payment.reference;
      const finish = () => {
        this.db.prepare('UPDATE sales SET status=?,payment_method=?,payment_reference=?,tendered=?,change_due=?,paid_at=?,updated_at=?,shift_id=?,error=NULL WHERE id=?')
          .run('paid', payment.method, reference, tendered, tendered - total, now(), now(), shiftId, id);
        audit(this.db, user.id, 'sale.paid', `${id}:${payment.method}`);
        saleEvent(this.db, id, 'payment.verified', user.id, { amountCents: total, details: { method: payment.method, mode: 'demo' } });
        return saleView(this.get(id, user));
      };
      if (this.config.mode === 'demo') {
        this.db.exec('BEGIN IMMEDIATE');
        try {
          // Goods sent for payment on delivery left the stock count back then.
          if (!onDelivery) this.moveDemoStock(row, -1);
          const result = finish();
          this.db.exec('COMMIT');
          return result;
        } catch (error) { this.db.exec('ROLLBACK'); throw error; }
      }
      let remoteAttempted = false;
      try {
        if (!row.woo_order_id) throw new AppError('This sale has no WooCommerce order to pay.', 409, 'RECONCILIATION_REQUIRED');
        const current = await this.api.order(row.woo_order_id);
        this.assertRemoteIdentity(row, current);
        if (current.currency !== this.config.currency) {
          this.saveRemote(row, current, user.id);
          throw new AppError(`The connected store returned ${current.currency}, not ${this.config.currency}. Reconcile this sale before recording payment.`, 409, 'RECONCILIATION_REQUIRED');
        }
        if (['cancelled', 'trash', 'failed'].includes(current.status)) {
          this.saveRemote(row, current, user.id);
          throw new AppError('WooCommerce shows this order as cancelled or failed. Do not record payment against it.', 409, 'ORDER_CANCELLED');
        }
        const owed = onDelivery && deliveryOwed(current);
        if (remotePaid(current) && !owed) {
          // Never manufacture a POS cash intent merely because someone else
          // marked a Woo order paid. A prior saved intent + POS marker must
          // match before an interrupted payment can be considered recovered.
          const saved = this.saveRemote(row, current, user.id);
          if (!isSettled(saved.status)) throw new AppError('WooCommerce payment has no matching prior POS intent. Review the actual cash before release.', 409, 'RECONCILIATION_REQUIRED');
          localTransaction(this.db, () => {
            saleEvent(this.db, id, 'payment.verified', user.id, { wooOrderId: row.woo_order_id, amountCents: saved.total, details: { recovered: true } });
            audit(this.db, user.id, 'sale.paid', `${id}:${saved.payment_method}`);
          });
          return saleView(saved);
        }
        if (onDelivery ? !owed : current.status !== 'pending' || remotePaidAt(current)) {
          this.saveRemote(row, current, user.id);
          throw new AppError('WooCommerce does not show an unpaid pending order. Do not collect cash or release goods; review this order in WooCommerce.', 409, 'ORDER_NOT_PAYABLE');
        }
        const currentTotal = cents(current.total);
        if (!Number.isSafeInteger(currentTotal) || currentTotal !== total) {
          if (Number.isSafeInteger(currentTotal)) this.saveRemote(row, current, user.id);
          throw new AppError('The WooCommerce total changed after preparation. Reconcile this sale before recording payment.', 409, 'TOTAL_CHANGED');
        }
        if (row.sale_type !== 'trade' && retailOrderProblem(row, current)) {
          this.saveRemote(row, current, user.id);
          throw new AppError('The WooCommerce product, option, or quantity changed. Do not collect payment.', 409, 'RETAIL_ORDER_CHANGED');
        }
        if (row.sale_type === 'trade' && (current.status !== 'pending' || !row.trade_verified_json ||
          wholesaleOrderProblem(row, current) || wholesaleVerifiedSnapshot(current) !== row.trade_verified_json || cents(current.total_tax) !== row.tax)) {
          this.saveRemote(row, current, user.id);
          throw new AppError('The wholesale order changed after price approval. Do not collect payment; reconcile it first.', 409, 'WHOLESALE_QUOTE_CHANGED');
        }
        if (!onDelivery) {
          const freshLines = await this.catalog.fresh(JSON.parse(row.items_json).map(i => ({ productId: i.productId, variationId: i.variationId, quantity: i.quantity })));
          validateAvailability(freshLines);
          await this.assertNoOpenHolds(freshLines, row.woo_order_id);
        }
        if (payment.method === 'cash' && payment.tendered < currentTotal) throw new AppError('Cash received must cover the WooCommerce order total.', 400);
        // Persist intent BEFORE the remote write. Do not overwrite a previous
        // interrupted intent with different method, amount or reference.
        if (row.payment_method && (row.payment_method !== payment.method || row.payment_reference !== reference || row.tendered !== tendered)) {
          throw new AppError('A different payment attempt is already recorded. Review it before another payment.', 409, 'PAYMENT_INTENT_MISMATCH');
        }
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET payment_method=?,payment_reference=?,tendered=?,change_due=?,shift_id=? WHERE id=?').run(payment.method, reference, tendered, tendered - currentTotal, shiftId, id);
          saleEvent(this.db, id, 'payment.intent', user.id, { wooOrderId: row.woo_order_id, amountCents: currentTotal,
            details: { method: payment.method, shiftId: shiftId || null, ...(onDelivery ? { onDelivery: true, sentOnShiftId: row.shift_id || null } : {}) } });
          saleEvent(this.db, id, 'woo.payment_started', user.id, { wooOrderId: row.woo_order_id });
        });
        remoteAttempted = true;
        const order = await this.api.updateOrder(row.woo_order_id, {
          status: remotePaid(current) ? current.status : this.config.orderStatus, set_paid: true,
          payment_method: methodCodes[payment.method], payment_method_title: methodNames[payment.method],
          transaction_id: reference,
          meta_data: [{ key: '_mansu_pos_payment_recorded', value: 'externally-collected' }, { key: '_mansu_pos_paid_at', value: now() }],
        });
        this.assertRemoteIdentity(row, order);
        const saved = this.saveRemote(this.get(id, user), order, user.id);
        if (saved.currency !== this.config.currency || saved.total !== currentTotal || (payment.method === 'cash' && saved.tendered < saved.total)) {
          throw new AppError('Payment confirmation needs reconciliation. Do not collect a second payment or create a new order.', 502, 'RECONCILIATION_REQUIRED');
        }
        if (!isSettled(saved.status)) throw new AppError('WooCommerce has not confirmed payment. Reconcile this sale before retrying.', 409, 'RECONCILIATION_REQUIRED');
        localTransaction(this.db, () => {
          saleEvent(this.db, id, 'payment.verified', user.id, { wooOrderId: row.woo_order_id, amountCents: saved.total, details: { method: payment.method } });
          audit(this.db, user.id, 'sale.paid', `${id}:${payment.method}`);
        });
        return saleView(saved);
      } catch (error) {
        // A held/unverifiable last unit is checked before any payment intent or
        // remote write: keep the order payable so staff can retry or cancel it.
        if (!remoteAttempted && ['LAST_UNIT_HELD', 'LAST_UNIT_UNVERIFIED', 'STOCK_NOT_TRACKED'].includes(error.code) && !this.get(id, user).payment_method) throw error;
        const latest = this.get(id, user);
        // Nothing was written and nothing looks wrong with the order: goods
        // already out for delivery simply stay there, still to be paid.
        if (!remoteAttempted && latest.status === ON_DELIVERY && !latest.payment_method && error.code !== 'RECONCILIATION_REQUIRED') {
          throw error.status >= 500 ? new AppError('Could not read the WooCommerce order. Nothing was recorded; try again.', 503, 'PAYMENT_NOT_STARTED') : error;
        }
        const hasPaymentIntent = Boolean(latest.payment_method);
        const status = error.code === 'ORDER_CANCELLED' && !hasPaymentIntent && !remoteAttempted ? 'cancelled' : 'needs_reconciliation';
        // saveRemote may already have recorded a more precise discrepancy. Do
        // not replace it with a generic payment error on the same request.
        const reviewError = latest.status === 'needs_reconciliation' && latest.error ? latest.error : error.message;
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET status=?,error=?,updated_at=? WHERE id=?').run(status, reviewError || 'Payment confirmation was interrupted. Check the WooCommerce order before taking another payment.', now(), id);
          saleEvent(this.db, id, remoteAttempted ? 'woo.payment_uncertain' : 'payment.review_required', user.id,
            { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR', remoteAttempted } });
        });
        if (error instanceof AppError && ['TOTAL_CHANGED', 'ORDER_CANCELLED', 'WHOLESALE_QUOTE_CHANGED', 'RETAIL_ORDER_CHANGED', 'PAYMENT_INTENT_MISMATCH'].includes(error.code)) throw error;
        if (error instanceof AppError && !error.uncertain && error.code !== 'WOOCOMMERCE_ERROR' && error.code !== 'RECONCILIATION_REQUIRED') throw error;
        throw new AppError('Payment confirmation needs reconciliation. Do not collect a second payment or create a new order.', 502, 'RECONCILIATION_REQUIRED');
      }
    });
  }
  // Owner decision after checking WooCommerce: an order that was edited there
  // after the sale (size swap, quantity or price change) becomes the POS
  // record. Only line/total differences can be accepted. Payment, refund,
  // currency, status and paid-time problems still block, and the old and new
  // amounts plus the owner's reason are kept in the sale history and audit log.
  async acceptRemoteVersion(user, id, reason) {
    const why = String(reason || '').replace(/\s+/g, ' ').trim();
    if (why.length < 10 || why.length > 300) throw new AppError('Give a reason of 10 to 300 characters, e.g. what changed and that the cash was checked.', 400);
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id, { readOnly: true });
      if (this.config.mode === 'demo') throw new AppError('Demo sales do not connect to WooCommerce.', 400);
      if (this.config.liveReadOnly) throw new AppError('The catalogue pilot cannot change sale records.', 403, 'CHECKOUT_LOCKED');
      if (row.sale_type !== 'retail') throw new AppError('Only retail sales can take the WooCommerce version. Review wholesale orders against the approved quote.', 409);
      if (row.status !== 'needs_reconciliation' || !row.woo_order_id) throw new AppError('Only a sale that needs review and is linked to a WooCommerce order can take its version.', 409);
      let order;
      try { order = await this.api.order(row.woo_order_id); } catch { throw new AppError('Could not read the WooCommerce order. Nothing was changed; try again.', 503); }
      this.assertRemoteIdentity(row, order);
      if (order.currency !== this.config.currency) throw new AppError('The WooCommerce order is not in the store currency. Nothing was changed.', 409, 'RECONCILIATION_REQUIRED');
      const total = cents(order.total);
      if (!Number.isSafeInteger(total) || total < 1) throw new AppError('WooCommerce returned an invalid order total. Nothing was changed.', 409, 'RECONCILIATION_REQUIRED');
      const originals = JSON.parse(row.items_json || '[]');
      const items = (order.line_items || []).map(item => {
        const original = originals.find(i => i.productId === item.product_id && i.variationId === (item.variation_id || 0));
        return { productId: item.product_id, variationId: item.variation_id || 0, name: item.name, label: item.meta_data?.find(m => ['Size', 'size'].includes(m.key))?.value || original?.label || '', sku: item.sku || '', image: original?.image || '', price: money(item.price), quantity: item.quantity, total: money(item.total), tax: money(item.total_tax) };
      });
      const lineProblem = retailOrderProblem(row, order);
      const totalChanged = row.prepared_total > 0 && total !== row.prepared_total;
      if (!lineProblem && !totalChanged) throw new AppError('The POS record already matches WooCommerce lines and total. Use Reconcile to see what still needs review.', 409);
      const candidate = { ...row, items_json: JSON.stringify(items), prepared_total: row.prepared_total > 0 ? total : row.prepared_total };
      const remaining = retailOrderProblem(candidate, order) || retailPaymentProblem(candidate, order);
      if (remaining) throw new AppError(`Cannot take this WooCommerce version: ${remaining}`, 409, 'RECONCILIATION_REQUIRED');
      const tax = money(order.total_tax);
      const subtotal = (order.line_items || []).reduce((sum, i) => sum + money(i.subtotal), 0);
      localTransaction(this.db, () => {
        this.db.prepare('UPDATE sales SET items_json=?,prepared_total=?,total=?,tax=?,subtotal=?,updated_at=? WHERE id=?')
          .run(candidate.items_json, candidate.prepared_total, total, tax, subtotal, now(), id);
        const compact = list => list.map(item => [item.productId, item.variationId, item.quantity, item.total]);
        let details = { reason: why, previousTotalCents: row.total, newTotalCents: total, shiftId: row.shift_id || null,
          previousItems: compact(originals), newItems: compact(items) };
        if (JSON.stringify(details).length > 1000) details = { ...details, previousItems: originals.length, newItems: items.length };
        saleEvent(this.db, id, 'sale.remote_version_accepted', user.id, { wooOrderId: row.woo_order_id, amountCents: total, details });
        audit(this.db, user.id, 'sale.remote_version_accepted', id);
      });
      return saleView(this.saveRemote(this.get(id, user), order, user.id));
    });
  }
  // Owner decision for a payment that was recorded in the POS but never
  // confirmed paid in WooCommerce (connection lost during "Record payment").
  // Reconcile cannot settle it, because Woo has no POS payment record. After
  // checking the cash or MoMo statement the owner either finishes it (Woo is
  // marked paid exactly as a normal payment would) or closes it unpaid (the
  // unpaid Woo order is cancelled so its stock is released). The order is
  // re-read first; a paid, refunded or changed order is never touched.
  async resolvePayment(user, id, { outcome, reference, reason } = {}) {
    const why = String(reason || '').replace(/\s+/g, ' ').trim();
    if (!['received', 'not_received'].includes(outcome)) throw new AppError('Choose whether the payment was received.', 400);
    if (why.length < 10 || why.length > 300) throw new AppError('Give a reason of 10 to 300 characters, e.g. what you checked in the MoMo statement or drawer.', 400);
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id);
      if (this.config.mode === 'demo') throw new AppError('Demo sales do not connect to WooCommerce.', 400);
      if (this.config.liveReadOnly || !this.config.writesEnabled) throw new AppError('WooCommerce writes are locked. Review this order in WooCommerce.', 403, 'CHECKOUT_LOCKED');
      if (row.sale_type !== 'retail') throw new AppError('Only retail payments can be resolved here. Review wholesale orders against the approved quote.', 409);
      if (row.status !== 'needs_reconciliation' || !row.woo_order_id || !row.payment_method) {
        throw new AppError('Only a sale in review with a recorded but unconfirmed payment can be resolved here. Press Reconcile first.', 409);
      }
      const method = row.payment_method;
      const ref = method === 'cash' ? '' : String(reference ?? '').trim();
      if (outcome === 'received' && method !== 'cash' && (ref.length < 3 || ref.length > 100)) {
        throw new AppError('Enter the payment reference from the MoMo, bank or card record (3 to 100 characters).', 400);
      }
      let order;
      try { order = await this.api.order(row.woo_order_id); } catch { throw new AppError('Could not read the WooCommerce order. Nothing was changed; try again.', 503); }
      this.assertRemoteIdentity(row, order);
      if (order.currency !== this.config.currency) throw new AppError('The WooCommerce order is not in the store currency. Nothing was changed.', 409, 'RECONCILIATION_REQUIRED');
      const owed = Boolean(this.deliveryStage(id)) && deliveryOwed(order);
      if (remotePaid(order) && !owed) throw new AppError('WooCommerce already shows this order as paid. Press Reconcile; if it still needs review, check the order in WooCommerce.', 409, 'ORDER_ALREADY_PAID');
      if (remoteRefunded(order) > 0) throw new AppError('WooCommerce shows a refund on this unpaid order. Review it in WooCommerce first.', 409, 'RECONCILIATION_REQUIRED');
      const total = cents(order.total);
      const cancelled = ['cancelled', 'trash', 'failed'].includes(order.status);
      const details = { outcome, reason: why, method, previousReference: row.payment_reference || '', wooStatus: order.status };
      if (outcome === 'received') {
        if (cancelled) throw new AppError('WooCommerce has cancelled this order, so its stock was released. Start a new sale for these items and record this payment there, then resolve this one as not received.', 409, 'ORDER_CANCELLED');
        if (!owed && (!['pending', 'on-hold'].includes(order.status) || remotePaidAt(order))) throw new AppError(`WooCommerce shows this order as ${order.status}. Review it in WooCommerce first.`, 409, 'ORDER_NOT_PAYABLE');
        const problem = retailOrderProblem(row, order);
        if (problem) throw new AppError(problem, 409, 'RETAIL_ORDER_CHANGED');
        if (!Number.isSafeInteger(total) || total !== row.total || (method === 'cash' && row.tendered < total)) {
          throw new AppError('The WooCommerce total no longer matches the payment recorded in the POS. Review the order in WooCommerce first.', 409, 'TOTAL_CHANGED');
        }
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET payment_reference=?,tendered=?,change_due=?,updated_at=? WHERE id=?')
            .run(ref, method === 'cash' ? row.tendered : total, method === 'cash' ? row.tendered - total : 0, now(), id);
          saleEvent(this.db, id, 'payment.resolve_started', user.id, { wooOrderId: row.woo_order_id, amountCents: total, details });
        });
        const has = key => (order.meta_data || []).some(meta => meta.key === key);
        const meta = [['_mansu_pos_payment_recorded', 'externally-collected'], ['_mansu_pos_paid_at', now()]]
          .filter(([key]) => !has(key)).map(([key, value]) => ({ key, value }));
        let saved;
        try {
          const updated = await this.api.updateOrder(row.woo_order_id, {
            status: remotePaid(order) ? order.status : this.config.orderStatus, set_paid: true,
            payment_method: methodCodes[method], payment_method_title: methodNames[method], transaction_id: ref,
            ...(meta.length ? { meta_data: meta } : {}),
          });
          this.assertRemoteIdentity(row, updated);
          saved = this.saveRemote(this.get(id, user), updated, user.id);
        } catch (error) {
          localTransaction(this.db, () => {
            this.db.prepare('UPDATE sales SET error=?,updated_at=? WHERE id=?').run('Resolving the payment was interrupted. Press Reconcile to see whether WooCommerce recorded it before trying again.', now(), id);
            saleEvent(this.db, id, 'woo.payment_uncertain', user.id, { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR', resolve: true } });
          });
          throw new AppError('WooCommerce did not confirm the payment. Press Reconcile before trying again; do not take the money a second time.', 502, 'RECONCILIATION_REQUIRED');
        }
        if (!isSettled(saved.status)) throw new AppError(`WooCommerce did not confirm the payment: ${saved.error || 'the order is still unpaid'}`, 409, 'RECONCILIATION_REQUIRED');
        localTransaction(this.db, () => {
          saleEvent(this.db, id, 'payment.verified', user.id, { wooOrderId: row.woo_order_id, amountCents: saved.total, details: { method, resolvedByOwner: true } });
          audit(this.db, user.id, 'sale.payment_resolved', `${id}:received`);
        });
        return saleView(saved);
      }
      // Not received, but the goods are still out with the customer: go back to
      // waiting for payment on delivery instead of putting them into stock.
      if (owed) {
        localTransaction(this.db, () => {
          this.db.prepare('UPDATE sales SET payment_method=NULL,payment_reference=NULL,tendered=NULL,change_due=NULL,error=NULL,updated_at=? WHERE id=?').run(now(), id);
          saleEvent(this.db, id, 'sale.payment_not_received', user.id, { wooOrderId: row.woo_order_id, amountCents: row.total, details });
          audit(this.db, user.id, 'sale.payment_resolved', `${id}:not_received`);
        });
        return saleView(this.saveRemote(this.get(id, user), order, user.id));
      }
      // Not received: cancel the unpaid Woo order (if still open) and close.
      if (!cancelled) {
        if (!['pending', 'on-hold'].includes(order.status) || remotePaidAt(order)) throw new AppError(`WooCommerce shows this order as ${order.status}. Review it in WooCommerce first.`, 409, 'ORDER_NOT_CANCELLABLE');
        saleEvent(this.db, id, 'woo.cancel_started', user.id, { wooOrderId: row.woo_order_id, details: { resolve: true } });
        let observed;
        try {
          observed = await this.api.updateOrder(row.woo_order_id, { status: 'cancelled' });
          this.assertRemoteIdentity(row, observed);
        } catch (error) {
          saleEvent(this.db, id, 'woo.cancel_uncertain', user.id, { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR', resolve: true } });
          throw new AppError('WooCommerce did not confirm the cancellation. Press Reconcile, then try again.', 502, 'RECONCILIATION_REQUIRED');
        }
        if (observed.status !== 'cancelled' || remotePaid(observed)) throw new AppError('WooCommerce did not confirm the cancellation. Review the order in WooCommerce.', 409, 'RECONCILIATION_REQUIRED');
      }
      localTransaction(this.db, () => {
        this.db.prepare("UPDATE sales SET status='cancelled',payment_method=NULL,payment_reference=NULL,tendered=NULL,change_due=NULL,error=NULL,updated_at=? WHERE id=?").run(now(), id);
        saleEvent(this.db, id, 'sale.payment_not_received', user.id, { wooOrderId: row.woo_order_id, amountCents: row.total, details });
        audit(this.db, user.id, 'sale.payment_resolved', `${id}:not_received`);
      });
      return saleView(this.get(id, user));
    });
  }
  // Owner decision for a checkout that never reached WooCommerce: no Woo order
  // is linked, no payment was recorded, and a complete search by the POS
  // checkout key still finds no order. The sale is closed locally (no Woo
  // write) so it stops blocking new orders for the same goods. Any order that
  // turns up in the search is refused here and must go through Reconcile.
  async closeUnplaced(user, id, reason) {
    const why = String(reason || '').replace(/\s+/g, ' ').trim();
    if (why.length < 10 || why.length > 300) throw new AppError('Give a reason of 10 to 300 characters, e.g. that you checked WooCommerce and no order exists.', 400);
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id, { readOnly: true });
      if (this.config.mode === 'demo') throw new AppError('Demo sales do not connect to WooCommerce.', 400);
      if (this.config.liveReadOnly) throw new AppError('The catalogue pilot cannot change sale records.', 403, 'CHECKOUT_LOCKED');
      if (!['needs_reconciliation', 'creating', 'failed'].includes(row.status)) throw new AppError('Only a sale that needs review and never reached WooCommerce can be closed here.', 409);
      if (row.woo_order_id) throw new AppError('This sale is linked to a WooCommerce order. Use Reconcile, or cancel the order in WooCommerce first.', 409);
      // A checkout still talking to Woo may create its order after this search.
      if (this.locks.has(`prepare:${row.idempotency_key}`) ||
          (row.status === 'creating' && Date.now() - new Date(row.created_at).getTime() < RECOVERY_WINDOW_MS)) {
        throw new AppError('This checkout may still be reaching WooCommerce. Wait 15 minutes, press Reconcile, then try again.', 409, 'SALE_BUSY');
      }
      if (row.payment_method || row.paid_at || row.tendered > 0) throw new AppError('A payment is recorded against this sale. Check the cash or MoMo evidence before closing it.', 409, 'RECONCILIATION_REQUIRED');
      let order;
      try { order = await this.api.findOrderByKey(row.idempotency_key, row.created_at); }
      catch (error) { throw new AppError(`WooCommerce could not be fully searched, so nothing was changed. ${error.message || ''}`.trim(), 503); }
      if (order) throw new AppError(`WooCommerce order #${order.number || order.id} uses this checkout. Nothing was closed; use Reconcile to link it.`, 409, 'RECONCILIATION_REQUIRED');
      localTransaction(this.db, () => {
        this.db.prepare('UPDATE sales SET status=?,error=NULL,updated_at=? WHERE id=?').run('cancelled', now(), id);
        saleEvent(this.db, id, 'sale.closed_no_remote_order', user.id, { details: { reason: why, previousStatus: row.status } });
        audit(this.db, user.id, 'sale.closed_no_remote_order', id);
      });
      return saleView(this.get(id, user));
    });
  }
  async reconcile(user, id) {
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id, { readOnly: true });
      if (this.config.mode === 'demo') throw new AppError('Demo sales do not connect to WooCommerce.', 400);
      if (this.config.liveReadOnly) throw new AppError('The catalogue pilot cannot inspect Woo orders or change sale records.', 403, 'CHECKOUT_LOCKED');
      let checked = false;
      try {
        let order = row.woo_order_id ? await this.api.order(row.woo_order_id) : await this.api.findOrderByKey(row.idempotency_key, row.created_at);
        if (!order) throw new AppError('No matching order found in the bounded search. Do not retry checkout until an owner has independently verified WooCommerce.', 409, 'RECONCILIATION_REQUIRED');
        if (this.shouldRetryWholesaleReprice(row, order)) {
          // Checkout stopped between creating the order at catalogue prices
          // and repricing it. Finish that same step now instead of leaving the
          // sale in review: the lines, quantities and price notes still match
          // the approved quote, and Woo shows the order unpaid and pending.
          order = await this.repriceWholesaleOrder(row, order);
        }
        const saved = saleView(this.saveRemote(row, order, user.id));
        if ((!isSettled(row.status) && isSettled(saved.status)) || user.id !== 'system') localTransaction(this.db, () => {
          if (!isSettled(row.status) && isSettled(saved.status)) {
            saleEvent(this.db, id, 'payment.verified', user.id, { wooOrderId: saved.wooOrderId, amountCents: saved.total, details: { recovered: true } });
            audit(this.db, user.id, 'sale.paid', `${id}:${saved.paymentMethod}`);
          }
          if (user.id !== 'system') {
            saleEvent(this.db, id, 'reconcile.checked', user.id, { wooOrderId: saved.wooOrderId, details: { status: saved.status } });
            audit(this.db, user.id, saved.status !== row.status ? 'sale.reconciled' : 'sale.reconcile_checked', id);
          }
        });
        checked = saved.status !== 'needs_reconciliation';
        // Say what WooCommerce shows, so a sale that stays in review explains why.
        return { ...saved, wooStatus: String(order.status || '') };
      } catch (error) {
        localTransaction(this.db, () => {
          // A failed read says nothing about goods already out for delivery.
          if (!isSettled(row.status) && row.status !== ON_DELIVERY || error.code === 'RECONCILIATION_REQUIRED') {
            this.db.prepare('UPDATE sales SET status=?,error=?,updated_at=? WHERE id=?')
              .run('needs_reconciliation', 'Remote order identity or state could not be verified. Owner review required before retrying.', now(), id);
          }
          if (user.id !== 'system' || !isSettled(row.status)) saleEvent(this.db, id, 'reconcile.failed', user.id,
            { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR' } });
        });
        throw error;
      } finally {
        this.markReconcileAttempt(id, checked);
      }
    });
  }
  // Cancel this till's own unpaid retail orders that nobody touched for
  // abandonedOrderMinutes: no payment attempt recorded, still awaiting payment.
  // Uses the same guarded cancel() as staff, so a paid or changed Woo order is
  // never cancelled; it is left for review instead.
  async cancelAbandoned(limit = 10) {
    if (!this.config.liveRetailCashDirect || !this.config.writesEnabled) return { checked: 0, cancelled: 0 };
    const system = { id: 'system', role: 'owner', name: 'System' };
    const before = new Date(Date.now() - this.config.abandonedOrderMinutes * 60000).toISOString();
    const rows = this.db.prepare(`SELECT id FROM sales WHERE status='awaiting_payment' AND sale_type IN ('retail','trade')
      AND payment_method IS NULL AND created_at < ? ORDER BY created_at LIMIT ?`).all(before, limit);
    let cancelled = 0;
    for (const { id } of rows) {
      try { if ((await this.cancel(system, id)).status === 'cancelled') cancelled++; } catch { /* left for staff review */ }
    }
    return { checked: rows.length, cancelled };
  }
  async reconcilePending(user = { id: 'system', role: 'owner', name: 'System' }, limit = 20) {
    // Neither the timer nor a manual bulk endpoint may fall through to legacy
    // Woo order inspection on a bridge ledger. Use individual, original-key
    // read-only reconciliation after separate owner review instead.
    if (this.config.mode === 'demo' || this.config.liveReadOnly || !this.config.configured ||
        this.config.onlineBridgeEnabled || this.config.onlineBridgeQuarantined || this.hasOnlineHistory()) {
      return { checked: 0, reconciled: 0, failed: 0 };
    }
    const paidBefore = new Date(Date.now() - 3600000).toISOString();
    const cooldown = new Date(Date.now() - 30000).toISOString();
    const candidates = this.db.prepare(`SELECT id, status, idempotency_key, last_reconciled_at, reconcile_attempts FROM sales WHERE (
        status IN ('creating','needs_reconciliation','awaiting_payment')
        OR (status IN ('paid','partially_refunded','refunded','pay_on_delivery') AND updated_at < ?)
      ) AND NOT EXISTS (SELECT 1 FROM sale_events WHERE sale_id=sales.id AND event='online.intent')
        AND (last_reconciled_at IS NULL OR last_reconciled_at < ?)
      ORDER BY CASE WHEN status='needs_reconciliation' THEN 0 WHEN status='creating' THEN 1 WHEN status='awaiting_payment' THEN 2 ELSE 3 END,
        COALESCE(last_reconciled_at,'0000') ASC, updated_at ASC LIMIT ?`)
      .all(paidBefore, cooldown, limit * 5);
    // A sale that keeps failing (for example one whose Woo order never
    // existed) waits longer each time: 2, 4, 8 ... minutes, at most 6 hours.
    // Otherwise it searched WooCommerce and logged a failure every minute,
    // forever. A checkout still being created is left to its own request.
    const rows = candidates.filter(row => {
      if (row.status === 'creating' && this.locks.has(`prepare:${row.idempotency_key}`)) return false;
      if (row.status !== 'needs_reconciliation' || !row.reconcile_attempts || !row.last_reconciled_at) return true;
      const wait = Math.min(6 * 3600000, 60000 * 2 ** Math.min(row.reconcile_attempts, 12));
      return Date.now() - new Date(row.last_reconciled_at).getTime() >= wait;
    }).slice(0, limit);
    let reconciled = 0, failed = 0;
    for (const row of rows) {
      try { await this.reconcile(user, row.id); reconciled++; }
      catch { failed++; }
    }
    if (rows.length) audit(this.db, user.id, 'sale.reconcile_pending', `checked=${rows.length};reconciled=${reconciled};failed=${failed}`);
    return { checked: rows.length, reconciled, failed };
  }
  async cancel(user, id) {
    return this.exclusive(`sale:${id}`, async () => {
      const row = this.get(id, user);
      this.assertLegacySale(id);
      if (row.status === 'cancelled') return saleView(row);
      const onDelivery = row.status === ON_DELIVERY;
      if (onDelivery && user.role === 'cashier') throw new AppError('Goods are out with the customer. An owner or manager must confirm they came back before this order is cancelled.', 403);
      if (!['awaiting_payment', 'failed', ON_DELIVERY].includes(row.status)) throw new AppError('Only an unpaid, known order can be cancelled here. Handle paid orders and refunds in WooCommerce.', 409);
      if (row.payment_method) throw new AppError('A POS payment attempt is recorded. Verify the Woo order and physical payment before cancelling.', 409, 'RECONCILIATION_REQUIRED');
      // Cancelling a pending Woo order is itself a remote write. Closing either
      // gate must not leave a path that still mutates the store.
      if (this.config.mode !== 'demo' && !this.config.writesEnabled) throw new AppError('WooCommerce writes are locked. Ask the owner to review the unpaid order in WooCommerce.', 403, 'CHECKOUT_LOCKED');
      if (row.sale_type === 'trade' && !this.config.wholesaleWritesEnabled) throw new AppError('Wholesale writes are locked. Ask the owner to review the unpaid order in WooCommerce.', 403, 'WHOLESALE_CHECKOUT_LOCKED');
      if (this.config.mode !== 'demo' && row.woo_order_id) {
        try {
          const current = await this.api.order(row.woo_order_id);
          this.assertRemoteIdentity(row, current);
          const cancellable = onDelivery ? deliveryOwed(current) : current.status === 'pending' && !remotePaidAt(current);
          if (remotePaid(current) && !cancellable) {
            this.saveRemote(row, current, user.id);
            throw new AppError('WooCommerce shows this order as paid. Handle refunds in WooCommerce instead of cancelling.', 409, 'ORDER_ALREADY_PAID');
          }
          if (!cancellable && current.status !== 'cancelled') {
            this.saveRemote(row, current, user.id);
            throw new AppError('WooCommerce does not show an unpaid pending order. Do not cancel it from the POS; review payment and fulfilment in WooCommerce.', 409, 'ORDER_NOT_CANCELLABLE');
          }
          let observed = current;
          if (cancellable) {
            saleEvent(this.db, id, 'woo.cancel_started', user.id, { wooOrderId: row.woo_order_id });
            observed = await this.api.updateOrder(row.woo_order_id, { status: 'cancelled' });
            this.assertRemoteIdentity(row, observed);
          }
          const saved = this.saveRemote(this.get(id, user), observed, user.id);
          if (observed.status !== 'cancelled' || saved.status !== 'cancelled') {
            throw new AppError('WooCommerce did not confirm an unchanged unpaid cancellation. Review the remote order before retrying.', 409, 'RECONCILIATION_REQUIRED');
          }
        } catch (error) {
          if (error instanceof AppError && ['ORDER_ALREADY_PAID', 'ORDER_NOT_CANCELLABLE'].includes(error.code)) throw error;
          localTransaction(this.db, () => {
            this.db.prepare('UPDATE sales SET status=?,error=?,updated_at=? WHERE id=?').run('needs_reconciliation', 'Cancellation was interrupted. Reconcile the WooCommerce order before taking payment or creating another order.', now(), id);
            saleEvent(this.db, id, 'woo.cancel_uncertain', user.id, { wooOrderId: row.woo_order_id, details: { code: error.code || 'ERROR' } });
          });
          throw new AppError('Cancellation needs reconciliation. Do not record payment against this sale until the remote order is verified.', 502, 'RECONCILIATION_REQUIRED');
        }
      }
      localTransaction(this.db, () => {
        if (onDelivery && this.config.mode === 'demo') this.moveDemoStock(row, 1);
        this.db.prepare('UPDATE sales SET status=?,updated_at=?,error=NULL WHERE id=?').run('cancelled', now(), id);
        saleEvent(this.db, id, 'sale.cancelled', user.id, { wooOrderId: row.woo_order_id, details: onDelivery ? { returnedFromDelivery: true } : {} });
        audit(this.db, user.id, 'sale.cancelled', id);
      });
      return saleView(this.get(id, user));
    });
  }
}
