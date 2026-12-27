import React, { useEffect, useRef, useState } from 'react';
import { Search, Download, ChevronLeft, ChevronRight, RefreshCw, ReceiptText, ShoppingBag, Banknote, TrendingUp, Package, CheckCircle2, PlugZap, ShieldCheck, ExternalLink, Users, Plus, LockKeyhole, Link2, Database, CircleHelp, ScanLine, Printer, Wifi, XCircle, RotateCcw, AlertTriangle, LoaderCircle, Truck } from 'lucide-react';
import { api, money, dateTime, methodLabel, authHeaders } from './api.js';
import { formatPhone } from './phone.js';
import { PageHeading, Stat, Empty, Badge, MethodBadge, StatusBadge, ProductImage, Modal, Notice, Spinner, IconButton, PaymentIcon, TableRegion, ConfirmDialog } from './components.jsx';
import { hasKnownStock, stockUnknown, onBackorder } from './stock.js';
import { wholesaleCents, wholesaleIdentity, matchingWholesalePrice } from './wholesale-pricing.js';
import { isoDay, periodRange, previousRange, validDay } from '../server/report-period.js';
import { WholesaleQuoteDetails } from './Checkout.jsx';

const wooStatusLabels = { pending: 'pending payment (unpaid)', 'on-hold': 'on hold (unpaid)', processing: 'processing (paid)', completed: 'completed (paid)', cancelled: 'cancelled', failed: 'failed', refunded: 'refunded', trash: 'deleted' };
const wooStatusLabel = status => wooStatusLabels[status] || status;

export function Sales({ sales, config, user, refresh, onReceipt, onPay, notify, hasMore = false, loadingMore = false, onLoadMore, view = 'sales', unsettledTotal = null, onDelivery = null }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [channel, setChannel] = useState('all');
  const [busy, setBusy] = useState('');
  const [quote, setQuote] = useState(null);
  const [detail, setDetail] = useState(null);
  const [accepting, setAccepting] = useState(null);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const [closing, setClosing] = useState(null);
  const [resolving, setResolving] = useState(null);
  const [outcome, setOutcome] = useState('');
  const [payRef, setPayRef] = useState('');
  // With older sales not yet loaded, a search also asks the server, so an
  // old receipt can be found without pressing "Load older sales" first.
  const [remote, setRemote] = useState(null);
  const searchText = query.trim();
  useEffect(() => {
    setRemote(null);
    if (!searchText || !hasMore) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      api(`/sales?q=${encodeURIComponent(searchText)}&limit=100`)
        .then(result => { if (current) setRemote({ text: searchText, sales: result.sales, more: result.hasMore }); })
        .catch(() => { if (current) setRemote({ text: searchText, sales: [], more: false, failed: true }); });
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [searchText, hasMore, sales]);
  async function closeUnplaced(event) {
    event.preventDefault();
    const sale = closing;
    setBusy(sale.id);
    try {
      await api(`/sales/${sale.id}/close-unplaced`, { method: 'POST', body: { reason } });
      setClosing(null);
      notify(`${sale.number} closed. WooCommerce has no order for it, so nothing was sent to the store.`, 'success');
      refresh();
    } catch (error) { notify(error.message, 'error'); refresh(); }
    finally { setBusy(''); }
  }
  async function resolvePayment(event) {
    event.preventDefault();
    const sale = resolving;
    setBusy(sale.id);
    try {
      const result = await api(`/sales/${sale.id}/resolve-payment`, { method: 'POST', body: { outcome, reference: payRef, reason } });
      setResolving(null);
      notify(outcome === 'received' ? `${sale.number} is now paid in WooCommerce. You can print the receipt.` : `${sale.number} closed unpaid. The WooCommerce order is cancelled and its items are back in stock.`, result.sale.status === 'needs_reconciliation' ? 'error' : 'success');
      refresh();
    } catch (error) { notify(error.message, 'error'); refresh(); }
    finally { setBusy(''); }
  }
  async function acceptRemote(event) {
    event.preventDefault();
    const sale = accepting;
    setBusy(sale.id);
    try {
      const result = await api(`/sales/${sale.id}/accept-remote`, { method: 'POST', body: { reason } });
      setAccepting(null);
      notify(result.sale.status === 'needs_reconciliation' ? 'WooCommerce version taken, but the sale still needs review: ' + (result.sale.error || 'see Details.') : `WooCommerce version accepted · now ${result.sale.status.replaceAll('_', ' ')} · ${money(result.sale.total)}`, result.sale.status === 'needs_reconciliation' ? 'error' : 'success');
      refresh();
    } catch (error) { notify(error.message, 'error'); refresh(); }
    finally { setBusy(''); }
  }
  const loadedIds = new Set(sales.map(s => s.id));
  const pool = remote?.text === searchText ? [...sales, ...remote.sales.filter(s => !loadedIds.has(s.id))] : sales;
  const filtered = pool.filter(s =>
    (status === 'all' || s.status === status) &&
    (channel === 'all' || (s.saleType || 'retail') === channel) &&
    `${s.number} ${s.cashierName} ${s.buyerName || ''} ${s.buyerPhone || ''} ${formatPhone(s.buyerPhone)} ${s.wholesaleApprovedByName || ''} ${s.paymentReference || ''} ${s.wooOrderId || ''} ${s.items.map(i => i.name).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()));
  const filteredOut = sales.length > 0 && (Boolean(query.trim()) || status !== 'all' || channel !== 'all');
  const unsettled = Number.isInteger(unsettledTotal) ? unsettledTotal : sales.filter(s => ['creating', 'awaiting_payment', 'needs_reconciliation'].includes(s.status)).length;
  // The details window follows the latest copy of its sale after a refresh.
  const shown = detail && (pool.find(s => s.id === detail.id) || detail);
  const bridgeMismatch = sale => Boolean(sale.onlineBridge) !== Boolean(config.onlineBridgeEnabled);
  // A payment recorded in the POS that WooCommerce never confirmed.
  const unconfirmedPayment = s => s.status === 'needs_reconciliation' && (s.saleType || 'retail') === 'retail' && Boolean(s.paymentMethod) && !s.paidAt && Boolean(s.wooOrderId) && user?.role === 'owner' && config.mode !== 'demo' && !s.onlineBridge;
  async function receiptFor(sale) {
    if (bridgeMismatch(sale)) { notify('This sale belongs to a different, disabled checkout path. Review the original attempt.', 'error'); return; }
    if (!sale.onlineBridge) { onReceipt(sale); return; }
    setBusy(sale.id);
    try {
      // A saved paid row is not current Woo payment evidence. Reconcile the
      // original mapping using remote GET before showing a test receipt.
      const result = await api(`/sales/${sale.id}/reconcile`, { method: 'POST', body: {} });
      refresh();
      if (result.sale.onlineBridge && result.sale.status === 'paid' && result.sale.paidAt) onReceipt(result.sale);
      else notify('Woo payment proof is no longer complete. Do not print or release goods; review this original sale.', 'error');
    } catch (error) { notify(error.message, 'error'); refresh(); }
    finally { setBusy(''); }
  }
  async function action(sale, type) {
    if (bridgeMismatch(sale)) { notify('This checkout path is disabled. Review the original Woo order without a POS write.', 'error'); return; }
    setBusy(sale.id);
    try {
      const result = await api(`/sales/${sale.id}/${type}`, { method: 'POST', body: {} });
      const stillReview = type === 'reconcile' && result.sale.status === 'needs_reconciliation';
      // A sale that stays in review looks unchanged, so say what WooCommerce shows and why.
      notify(type !== 'reconcile' ? 'Unpaid order cancelled.' : stillReview
        ? `Checked WooCommerce: still needs review.${result.sale.wooStatus ? ` WooCommerce shows the order as ${wooStatusLabel(result.sale.wooStatus)}.` : ''} ${result.sale.error || ''}`.trim()
        : `Order checked: ${result.sale.status.replaceAll('_', ' ')}`, stillReview ? 'error' : 'success');
      refresh();
    } catch (error) { notify(error.message, 'error'); refresh(); }
    finally { setBusy(''); }
  }
  const itemCount = sale => sale.items.reduce((n, i) => n + i.quantity, 0);
  const writesBlocked = s => busy === s.id || bridgeMismatch(s) || (config.mode !== 'demo' && !config.writesEnabled) || (s.saleType === 'wholesale' && !config.wholesaleWritesEnabled);
  const lockReason = s => bridgeMismatch(s) ? 'This checkout path is currently disabled.' : s.saleType === 'wholesale' && !config.wholesaleWritesEnabled ? 'Wholesale checkout is locked.' : config.mode !== 'demo' && !config.writesEnabled ? 'Checkout is locked.' : undefined;
  // DESIGN.md "Tables": the whole row opens its details; buttons inside keep their own action.
  const openRow = (event, sale) => { if (!event.target.closest('button, a, input, select, textarea')) setDetail(sale); };
  return <div className="sales-page records-page ds">
    <PageHeading eyebrow={view === 'orders' ? 'Operations / POS orders' : 'Operations / the ledger'} title={view === 'orders' ? 'Orders' : 'Sales history'} description={view === 'orders' ? 'Pending, paid and interrupted orders created by this POS. Website retail orders stay in WooCommerce and are not synced here.' : config.mode === 'live' ? 'WooCommerce-linked Retail and Wholesale POS orders. Legacy POS-only cash receipts remain in In-store collection.' : 'Receipts, payment records and orders created by this POS.'}>
      <button className="button secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true" />Refresh</button>
    </PageHeading>
    {config.onlineBridgeLocalTest && <Notice tone="warning"><strong>Isolated local development test only.</strong> This register and its Woo bridge are not approved for real cash, live stock, goods release or customer receipts. Website checkout and the live pilot remain unchanged.</Notice>}
    {view === 'orders' && <div className={`order-queue-banner ${unsettled ? 'attention' : ''}`} role="status">{unsettled ? <AlertTriangle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}<div><strong>{unsettled} unsettled POS {unsettled === 1 ? 'order' : 'orders'}</strong><p>{unsettled ? 'Do not release goods or retry an uncertain checkout until the same order is reconciled.' : 'Nothing is waiting for payment or review.'} Website orders are not included.</p></div></div>}
    {onDelivery?.count > 0 && <Notice tone="info"><strong>{onDelivery.count} out for delivery · {money(onDelivery.total)} to collect.</strong> Not counted as sales yet. Choose Record payment when the money arrives.</Notice>}
    <section className="records-panel" aria-labelledby="records-title"><h2 id="records-title" className="sr-only">{view === 'orders' ? 'POS orders' : 'Orders and receipts'}</h2>
      <div className="table-toolbar"><label className="search-field compact"><Search size={18} aria-hidden="true" /><input aria-label="Search sales" placeholder="Reference, product, buyer or staff" value={query} onChange={event => setQuery(event.target.value)} /></label><select className="select" aria-label="Filter sale status" value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option><option value="paid">Paid</option><option value="partially_refunded">Partially refunded</option><option value="refunded">Refunded</option><option value="awaiting_payment">Awaiting payment</option><option value="pay_on_delivery">Out for delivery</option><option value="needs_reconciliation">Needs review</option><option value="creating">Being created</option><option value="cancelled">Cancelled</option><option value="failed">Failed</option></select><select className="select" aria-label="Filter sales channel" value={channel} onChange={event => setChannel(event.target.value)}><option value="all">All channels</option><option value="retail">Retail POS</option><option value="wholesale">Wholesale POS</option></select><span className="records-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'sale' : 'sales'}{searchText && hasMore ? (remote?.text === searchText ? (remote.failed ? ' · older sales not searched' : remote.more ? ' · showing the first 100 matches' : ' · all sales searched') : ' · searching all sales…') : ''}</span></div>
      {!filtered.length ? <Empty icon={ReceiptText} title={filteredOut ? 'No matching sales' : 'No sales to show'} action={filteredOut && <button className="button secondary" onClick={() => { setQuery(''); setStatus('all'); setChannel('all'); }}>Clear filters</button>}>{filteredOut ? 'Try another reference, channel or status.' : 'Completed and pending POS sales will appear here.'}</Empty> : <TableRegion label="Sales records"><table className="responsive-table records-sales"><thead><tr><th scope="col">Sale</th><th scope="col">Date</th><th scope="col">Payment</th><th scope="col">Status</th><th scope="col" className="right">Amount</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map(s => <tr key={s.id} className={s.status === 'needs_reconciliation' || s.status === 'failed' ? 'needs-review' : undefined} onClick={event => openRow(event, s)}>
        <td data-label="Sale" className="cell-sale"><strong className="table-primary">{s.number}</strong><small>{s.saleType === 'wholesale' ? 'Wholesale POS' : 'Retail POS'} · {itemCount(s)} {itemCount(s) === 1 ? 'item' : 'items'} · {s.cashierName}</small>{s.saleType === 'wholesale' ? <small className="wholesale-sale-caption">{s.buyerName ? `Buyer: ${s.buyerName}` : 'Buyer not recorded'}{s.buyerPhone ? ` · ${formatPhone(s.buyerPhone)}` : ''} · approved by {s.wholesaleApprovedByName}</small> : (s.buyerName || s.buyerPhone) && <small>Customer: {[s.buyerName, formatPhone(s.buyerPhone)].filter(Boolean).join(' · ')}</small>}</td>
        <td data-label="Date" className="cell-date">{dateTime(s.paidAt || s.createdAt)}</td>
        <td data-label="Payment" className="cell-payment"><MethodBadge method={s.status === 'pay_on_delivery' ? 'delivery' : s.paymentMethod} /></td>
        <td data-label="Status" className="cell-status"><StatusBadge status={s.status} /></td>
        <td data-label="Amount" className="right cell-amount">{money(s.total)}{s.refunded > 0 && <small>{money(s.refunded)} refunded</small>}</td>
        <td data-label="Actions" className="cell-actions"><div className="row-actions">
          {['paid', 'partially_refunded', 'refunded'].includes(s.status) && <button className="button secondary small" disabled={busy === s.id || bridgeMismatch(s)} title={bridgeMismatch(s) ? 'This checkout path is currently disabled.' : undefined} onClick={() => receiptFor(s)}><ReceiptText size={16} aria-hidden="true" />{s.onlineBridge ? (config.onlineBridgeLocalTest ? 'Verify test receipt' : 'Verify receipt') : 'Receipt'}</button>}
          {s.status === 'awaiting_payment' && <><button className="button secondary small" disabled={writesBlocked(s)} title={lockReason(s)} onClick={() => onPay(s)}>{s.onlineBridge ? 'Check test hold' : 'Record payment'}</button><IconButton icon={XCircle} label="Cancel unpaid order" className="danger-quiet" disabled={writesBlocked(s)} onClick={() => setCancelling(s)} /></>}
          {s.status === 'pay_on_delivery' && <><button className="button secondary small" disabled={writesBlocked(s)} title={lockReason(s)} onClick={() => onPay(s)}>Record payment</button><button className="button secondary small" onClick={() => onReceipt(s)}><Truck size={16} aria-hidden="true" />Delivery slip</button>{user?.role !== 'cashier' && <IconButton icon={XCircle} label="Cancel delivery, goods returned" className="danger-quiet" disabled={writesBlocked(s)} onClick={() => setCancelling(s)} />}</>}
          {['needs_reconciliation', 'creating', 'paid'].includes(s.status) && config.mode !== 'demo' && <button className="button secondary small" disabled={busy === s.id || bridgeMismatch(s)} onClick={() => action(s, 'reconcile')}><RotateCcw size={16} aria-hidden="true" />{busy === s.id ? 'Checking…' : 'Reconcile'}</button>}
          {unconfirmedPayment(s) && <button className="button secondary small" disabled={writesBlocked(s)} title={lockReason(s)} onClick={() => { setResolving(s); setOutcome(''); setPayRef(s.paymentReference || ''); setReason(''); }}><CheckCircle2 size={16} aria-hidden="true" />Resolve payment</button>}
          {s.status === 'needs_reconciliation' && (s.saleType || 'retail') === 'retail' && user?.role === 'owner' && config.mode !== 'demo' && !s.onlineBridge && !unconfirmedPayment(s) && <button className="button secondary small" disabled={busy === s.id || bridgeMismatch(s)} onClick={() => { setAccepting(s); setReason(''); }}><CheckCircle2 size={16} aria-hidden="true" />Accept Woo version</button>}
          {['needs_reconciliation', 'creating', 'failed'].includes(s.status) && !s.wooOrderId && !s.paymentMethod && !s.paidAt && user?.role === 'owner' && config.mode !== 'demo' && !s.onlineBridge && <button className="button secondary small" disabled={busy === s.id || bridgeMismatch(s)} onClick={() => { setClosing(s); setReason(''); }}><XCircle size={16} aria-hidden="true" />Close sale</button>}
          {s.saleType === 'wholesale' && <button className="button quiet small" onClick={() => setQuote(s)}>View quote</button>}
          <button className="button quiet small" onClick={() => setDetail(s)}>Details</button>
        </div>{s.error && <small className="error-text">{s.error}</small>}</td></tr>)}</tbody></table></TableRegion>}
      <div className="table-footer"><span>{sales.length} loaded{hasMore ? ' · older sales available' : ''}</span><span>{config.mode === 'demo' ? 'Demo records only · no real transactions' : 'Payment recording does not mean payment processing'}</span>{hasMore && <button className="button secondary small" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? <><LoaderCircle className="spin" size={16} aria-hidden="true" />Loading…</> : 'Load older sales'}</button>}</div></section>
    {cancelling && <ConfirmDialog title={cancelling.status === 'pay_on_delivery' ? 'Did the goods come back unpaid?' : 'Cancel this unpaid order?'} confirmLabel="Cancel order" cancelLabel="Keep order" onCancel={() => setCancelling(null)} onConfirm={() => { const sale = cancelling; setCancelling(null); action(sale, 'cancel'); }}>{cancelling.number} · {money(cancelling.total)}. {cancelling.status === 'pay_on_delivery' && 'Cancel only when the items are back in the shop: they return to stock. '}No payment may be collected against it afterwards.</ConfirmDialog>}
    {closing && <Modal title="Close a sale that never reached WooCommerce?" subtitle={`${closing.number} · no WooCommerce order linked`} onClose={() => setClosing(null)} busy={busy === closing.id} className="accept-remote-modal ds"><form onSubmit={closeUnplaced}><div className="modal-body">
      <Notice tone="warning">Use this only when no money was taken and no goods left the shop for this sale. The POS searches WooCommerce again by this checkout's key first. If an order turns up, nothing is closed. Otherwise the sale is marked cancelled in the POS only; nothing is sent to WooCommerce and no stock changes. Your name and reason are kept in the sale history and audit log.</Notice>
      <label className="field-label" htmlFor="close-unplaced-reason">Reason</label>
      <textarea className="input" id="close-unplaced-reason" required minLength={10} maxLength={300} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: checked WooCommerce Orders, no order for this buyer; no payment taken, will re-enter the sale" />
    </div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={() => setClosing(null)}>Keep for review</button><button className="button primary" disabled={busy === closing.id || reason.trim().length < 10}>{busy === closing.id ? 'Searching WooCommerce…' : 'Close sale'}</button></div></form></Modal>}
    {resolving && <Modal title="Resolve this payment" subtitle={`${resolving.number} · ${methodLabel[resolving.paymentMethod] || resolving.paymentMethod} · ${money(resolving.total)}`} onClose={() => setResolving(null)} busy={busy === resolving.id} className="accept-remote-modal ds"><form onSubmit={resolvePayment}><div className="modal-body">
      <Notice tone="warning">The cashier recorded this payment, but WooCommerce never confirmed it. Check {resolving.paymentMethod === 'cash' ? 'the cash drawer' : resolving.paymentMethod === 'momo' ? 'your MoMo statement' : 'the bank or card record'} for {money(resolving.total)}{resolving.buyerName ? ` from ${resolving.buyerName}` : ''} first. The POS reads the order again before changing anything. Your name and reason are kept in the sale history and audit log.</Notice>
      <p className="field-label" id="resolve-outcome-label">Was the money received?</p>
      <div role="group" aria-labelledby="resolve-outcome-label" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        <button type="button" className={`button ${outcome === 'received' ? 'primary' : 'secondary'}`} aria-pressed={outcome === 'received'} onClick={() => setOutcome('received')}>Yes, received</button>
        <button type="button" className={`button ${outcome === 'not_received' ? 'primary' : 'secondary'}`} aria-pressed={outcome === 'not_received'} onClick={() => setOutcome('not_received')}>No, not received</button>
      </div>
      {outcome === 'received' && <p className="field-hint">WooCommerce order #{resolving.wooOrderId} will be marked paid, the same way a normal sale is, and the items leave website stock.</p>}
      {outcome === 'not_received' && <p className="field-hint">WooCommerce order #{resolving.wooOrderId} will be cancelled so its items go back into stock, and this sale is closed unpaid. Do not hand over the goods.</p>}
      {outcome === 'received' && resolving.paymentMethod !== 'cash' && <><label className="field-label" htmlFor="resolve-reference">Payment reference</label>
      <input className="input" id="resolve-reference" required minLength={3} maxLength={100} value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="Transaction ID from the MoMo message or statement" /></>}
      <label className="field-label" htmlFor="resolve-reason">Reason</label>
      <textarea className="input" id="resolve-reason" required minLength={10} maxLength={300} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder={outcome === 'not_received' ? 'For example: no MoMo payment in the statement; customer left without the goods' : 'For example: GH₵1,778 MoMo seen in statement at 14:39; connection dropped while recording'} />
    </div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={() => setResolving(null)}>Keep for review</button><button className="button primary" disabled={busy === resolving.id || !outcome || reason.trim().length < 10 || (outcome === 'received' && resolving.paymentMethod !== 'cash' && payRef.trim().length < 3)}>{busy === resolving.id ? 'Updating WooCommerce…' : outcome === 'not_received' ? 'Cancel order and close sale' : 'Mark paid'}</button></div></form></Modal>}
    {accepting && <Modal title="Accept the WooCommerce version?" subtitle={`${accepting.number} · POS record ${money(accepting.total)}`} onClose={() => setAccepting(null)} busy={busy === accepting.id} className="accept-remote-modal ds"><form onSubmit={acceptRemote}><div className="modal-body">
      <Notice tone="warning">Use this only after you have opened this order in WooCommerce, confirmed the change there was intended (for example a size swap or quantity fix), and checked the cash for this sale. The POS record will be replaced with the WooCommerce lines and total. The old version, your name and your reason are kept in the sale history and audit log.</Notice>
      <p className="field-hint">Payment, refund, currency and order-status problems cannot be accepted here and will still block the sale.</p>
      <label className="field-label" htmlFor="accept-remote-reason">Reason (what changed and why it is correct)</label>
      <textarea className="input" id="accept-remote-reason" required minLength={10} maxLength={300} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: customer swapped size M for L in WooCommerce; cash GH₵4,500 checked against drawer" />
    </div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={() => setAccepting(null)}>Cancel</button><button className="button primary" disabled={busy === accepting.id || reason.trim().length < 10}>{busy === accepting.id ? 'Checking WooCommerce…' : 'Accept WooCommerce version'}</button></div></form></Modal>}
    {shown && <Modal title="Order details" subtitle={`${shown.number} · ${shown.saleType === 'wholesale' ? 'Wholesale POS' : 'Retail POS'}`} wide className="order-detail-modal ds" onClose={() => setDetail(null)}><div className="modal-body"><div className="order-detail-meta"><div><span>Status</span><StatusBadge status={shown.status} /></div><div><span>Created</span><strong>{dateTime(shown.createdAt)}</strong></div><div><span>Staff member</span><strong>{shown.cashierName}</strong></div><div><span>Customer</span><strong>{shown.buyerName || 'Walk-in / not recorded'}</strong></div>{shown.buyerPhone && <div><span>Phone</span><strong><a href={`tel:${shown.buyerPhone}`}>{formatPhone(shown.buyerPhone)}</a></strong></div>}{shown.buyerLocation && <div><span>Location</span><strong>{shown.buyerLocation}</strong></div>}<div><span>Payment</span><MethodBadge method={shown.status === 'pay_on_delivery' ? 'delivery' : shown.paymentMethod} /></div>{shown.wooOrderId && <div><span>Woo order</span><strong>#{shown.wooOrderId}</strong></div>}</div><div className="detail-subheading">Goods in this order</div><div className="order-detail-lines">{shown.items.map((item, index) => <div key={`${item.productId}:${item.variationId}:${index}`}><span><strong>{item.name || `Product #${item.productId}`}</strong><small>{item.label || 'Standard'} · {item.quantity} × {money(item.agreedUnitPrice ?? item.price)}</small></span><strong>{money(item.agreedLineTotal ?? item.total ?? item.price * item.quantity)}</strong></div>)}</div><div className="order-detail-total"><span>Order total</span><strong>{money(shown.total)}</strong></div>{shown.onlineBridge && shown.paymentMethod === 'cash' && !shown.paidAt && <Notice tone="error">Synthetic cash custody was recorded once, but Woo payment and stock are unverified. The original shift includes this liability and cannot close. Do not retry payment, cancel automatically, release goods or issue a receipt; reconcile the same attempt with an owner.</Notice>}{shown.onlineBridge && !config.onlineBridgeLocalTest && <Notice tone="error">The online bridge is now disabled. This original attempt needs owner review; legacy Woo routes cannot complete it.</Notice>}{shown.status === 'pay_on_delivery' && <Notice tone="info">{shown.note ? `${shown.note}. ` : ''}The goods are out and {money(shown.total)} is still to be collected. Record the payment when it arrives.</Notice>}{shown.refunded > 0 && shown.paymentMethod === 'cash' && config.mode !== 'demo' && <Notice tone="warning">WooCommerce shows {money(shown.refunded)} refunded. This does not prove that cash was paid out or identify the paying shift. Closed shift counts remain frozen; an owner decision is still needed for cash payout and later-shift treatment.{shown.shiftId ? ` Original sale shift: ${shown.shiftId}.` : ''}</Notice>}{shown.status === 'needs_reconciliation' && shown.paidAt ? <Notice tone="warning">This POS previously recorded payment, but the Woo order now needs review. Keep the original cash/receipt evidence; do not collect a second payment, release goods again, or create another order.</Notice> : ['awaiting_payment', 'needs_reconciliation', 'creating'].includes(shown.status) && <Notice tone="warning">This order is not confirmed paid. Do not release goods or retry with a new order.</Notice>}</div><div className="modal-footer" role="group" aria-label="Order details actions"><button className="button secondary" onClick={() => setDetail(null)}>Close details</button></div></Modal>}
    {quote && <Modal title="Approved wholesale quote" subtitle={`${quote.number} · ${quote.status.replaceAll('_', ' ')}`} onClose={() => setQuote(null)} className="checkout-modal quote-modal ds"><div className="modal-body"><WholesaleQuoteDetails sale={quote} /><div className="wholesale-quote-status"><span>WooCommerce order total</span><strong>{money(quote.total)}</strong></div>{['needs_reconciliation', 'creating', 'failed'].includes(quote.status) ? <Notice tone="error">{quote.error || 'This order needs review.'} Do not collect payment or release goods until the original Woo order and its tax are verified.</Notice> : quote.status === 'awaiting_payment' ? <Notice tone="warning">This order is unpaid. Full external payment must be verified and recorded before goods leave the shop.</Notice> : null}</div><div className="modal-footer" role="group" aria-label="Dialog actions"><button className="button secondary" onClick={() => setQuote(null)}>Close quote</button></div></Modal>}
  </div>;
}

export function Inventory({ catalog, config, user, active, refresh, notify }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  const [privatePrices, setPrivatePrices] = useState([]);
  const [priceError, setPriceError] = useState('');
  const [priceLoading, setPriceLoading] = useState(false);
  const [priceReload, setPriceReload] = useState(0);
  const [priceEditor, setPriceEditor] = useState(null);
  const [priceInput, setPriceInput] = useState('');
  const [priceBusy, setPriceBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const canViewPrices = !config.liveReadOnly && ['owner', 'manager'].includes(user.role);
  const canEditPrices = canViewPrices && user.role === 'owner';
  useEffect(() => {
    if (!active || !canViewPrices) return;
    let current = true;
    setPrivatePrices([]); setPriceError(''); setPriceLoading(true);
    api('/wholesale-prices').then(result => { if (current) setPrivatePrices(result.prices); })
      .catch(error => { if (current) setPriceError(error.message); })
      .finally(() => { if (current) setPriceLoading(false); });
    return () => { current = false; };
  }, [active, canViewPrices, catalog?.fetchedAt, priceReload]);
  const lines = (catalog?.products || []).flatMap(p => p.type === 'variable'
    ? p.variations.map(v => ({ ...v, name: p.name, image: v.image || p.image, category: p.category, productId: p.id, variationId: v.id }))
    : [{ ...p, productId: p.id, variationId: 0, label: 'Standard' }]);
  const requireStockSource = config.mode !== 'demo';
  const stockStale = !catalog || Boolean(catalog.stale || catalog.error);
  const skuCounts = lines.reduce((map, l) => { if (l.sku) map[l.sku] = (map[l.sku] || 0) + 1; return map; }, {});
  const low = stockStale ? [] : lines.filter(l => !stockUnknown(l, requireStockSource) && l.manageStock && hasKnownStock(l) && l.stock > 0 && l.stock <= config.lowStockThreshold);
  const out = stockStale ? [] : lines.filter(l => l.stockStatus === 'outofstock' || (l.manageStock && hasKnownStock(l) && l.stock <= 0));
  const missing = lines.filter(l => !l.sku);
  const filtered = lines.filter(l => `${l.name} ${l.sku} ${l.label}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || filter === 'low' && low.includes(l) || filter === 'out' && out.includes(l) || filter === 'missing' && !l.sku));

  // A Woo parent quantity can appear on many variation rows. Count the pool once.
  // Old cached catalogues without ownership metadata must not produce a misleading total.
  const pools = new Map();
  const incomplete = stockStale || (requireStockSource && (catalog.complete !== true || catalog.unsupported > 0)) || lines.some(l => stockUnknown(l, requireStockSource));
  for (const l of lines) {
    if (!l.manageStock || !hasKnownStock(l)) continue;
    const key = l.stockSource === 'parent' ? `${l.productId}:parent` : `${l.productId}:${l.variationId}`;
    const quantity = Math.max(0, l.stock);
    pools.set(key, pools.has(key) ? Math.min(pools.get(key), quantity) : quantity);
  }
  const tracked = [...pools.values()].reduce((sum, quantity) => sum + quantity, 0);
  function status(line) {
    if (stockStale) return { label: 'Stock not verified', tone: 'neutral' };
    if (line.stockStatus === 'outofstock') return { label: 'Out of stock', tone: 'red' };
    if (stockUnknown(line, requireStockSource)) return { label: 'Stock unavailable', tone: 'neutral' };
    if (onBackorder(line)) return { label: 'On backorder', tone: 'amber' };
    if (!line.manageStock) return { label: 'Untracked', tone: 'neutral' };
    if (out.includes(line)) return { label: 'Out of stock', tone: 'red' };
    if (low.includes(line)) return { label: 'Low stock', tone: 'amber' };
    return { label: 'In stock', tone: 'green' };
  }
  async function sync() { setRefreshing(true); await refresh(true); setRefreshing(false); notify(config.mode === 'demo' ? 'Demo catalogue refreshed. Live store was not contacted.' : 'Catalogue refresh requested.'); }
  function editPrice(line) {
    const record = privatePrices.find(item => item.productId === line.productId && item.variationId === line.variationId);
    const product = catalog?.products.find(item => item.id === line.productId);
    const option = line.variationId ? product?.variations.find(item => item.id === line.variationId) : null;
    if (!product || line.variationId && !option) return;
    setPriceEditor({ line, record, expectedIdentity: wholesaleIdentity(product, option) });
    setPriceInput(record ? (record.priceCents / 100).toFixed(2) : ''); setPriceError('');
  }
  async function savePrice(event) {
    event.preventDefault();
    if (!priceEditor || priceBusy) return;
    const cents = wholesaleCents(priceInput);
    if (cents == null) { setPriceError('Enter a positive GHS amount with at most two decimals.'); return; }
    setPriceBusy(true); setPriceError('');
    try {
      const { line, record, expectedIdentity } = priceEditor;
      const result = await api(`/wholesale-prices/${line.productId}/${line.variationId}`, {
        method: 'PUT', body: { priceCents: cents, expectedRevision: record?.revision || 0, expectedIdentity },
      });
      setPrivatePrices(previous => [...previous.filter(item => item.productId !== line.productId || item.variationId !== line.variationId), { ...result.price, valid: true }]);
      setPriceEditor(null); notify('Private wholesale price saved. WooCommerce retail price and stock were not changed.');
    } catch (error) { setPriceError(error.message); }
    finally { setPriceBusy(false); }
  }
  async function removePrice() {
    if (!priceEditor?.record || priceBusy) return;
    setConfirmRemove(false);
    setPriceBusy(true); setPriceError('');
    try {
      const { line, record } = priceEditor;
      await api(`/wholesale-prices/${line.productId}/${line.variationId}`, { method: 'DELETE', body: { expectedRevision: record.revision } });
      setPrivatePrices(previous => previous.filter(item => item.productId !== line.productId || item.variationId !== line.variationId));
      setPriceEditor(null); notify('Private wholesale default removed. WooCommerce was not changed.');
    } catch (error) { setPriceError(error.message); }
    finally { setPriceBusy(false); }
  }
  const filters = [
    { id: 'all', label: 'All stock', count: lines.length },
    { id: 'low', label: 'Low stock', count: low.length },
    { id: 'out', label: 'No physical stock', count: out.length },
    { id: 'missing', label: 'Missing SKU', count: missing.length },
  ];
  const closeEditor = () => { setPriceEditor(null); setPriceError(''); setConfirmRemove(false); };
  // MASTER.md "Dashboard patterns": every figure leads to the list behind it.
  const showFilter = id => { setFilter(id); setQuery(''); document.getElementById('stock-register')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return <div className="inventory-page records-page ds">
    <PageHeading eyebrow="Stock overview" title="Inventory" description={config.mode === 'demo' ? 'Sample quantities for the real product catalogue. Your website is unchanged.' : 'Stock visibility. WooCommerce remains the source of truth; owners and managers change stock and prices in Stock control.'}>
      <button className="button secondary" onClick={sync} disabled={refreshing}><RefreshCw size={16} aria-hidden="true" className={refreshing ? 'spin' : ''}/>Refresh catalogue</button>
    </PageHeading>
    <div className="stats-grid four kpi-strip" role="group" aria-label="Stock summary">
      <button type="button" className="stat-card" onClick={() => showFilter('all')}><span className="stat-top">Products</span><strong>{catalog?.products.length || 0}</strong><p>In this catalogue</p></button>
      <button type="button" className="stat-card" onClick={() => showFilter('all')}><span className="stat-top">Tracked stock</span><strong>{incomplete ? '—' : tracked}</strong><p>{incomplete ? 'Incomplete or unverified · review stock' : config.mode === 'demo' ? 'Demo quantities' : 'Shared quantities counted once'}</p></button>
      <button type="button" className={`stat-card ${!stockStale && low.length ? 'attention' : ''}`} onClick={() => showFilter('low')}><span className="stat-top">Low-stock records</span><strong>{stockStale ? '—' : low.length}</strong><p>{stockStale ? 'Refresh to verify stock' : `At or below ${config.lowStockThreshold} units`}</p></button>
      <button type="button" className={`stat-card ${missing.length ? 'attention' : ''}`} onClick={() => showFilter('missing')}><span className="stat-top">Missing SKUs</span><strong>{missing.length}</strong><p>Product / variation records</p></button>
    </div>
    {catalog?.stale && <Notice tone="warning">Showing cached catalogue data. Stock quantities and availability are not verified; refresh before relying on them.</Notice>}
    {catalog?.error && !catalog.stale && <Notice tone="warning">Stock could not be verified: {catalog.error}</Notice>}
    {requireStockSource && catalog?.complete === false && <Notice tone="warning">The WooCommerce catalogue is incomplete. The stock register shows loaded options only; a complete tracked-stock total cannot be calculated.</Notice>}
    {requireStockSource && catalog?.unsupported > 0 && <Notice tone="warning">{catalog.unsupported} unsupported online {catalog.unsupported === 1 ? 'product type is' : 'product types are'} excluded from this stock register.</Notice>}
    {priceError && !priceEditor && <Notice tone="warning">Private wholesale prices are unavailable: {priceError} <button type="button" className="text-button" onClick={() => setPriceReload(value => value + 1)}>Retry private prices</button></Notice>}
    <section className="records-panel" id="stock-register" aria-labelledby="stock-register-title"><h2 id="stock-register-title" className="sr-only">Stock register</h2>
      <div className="table-toolbar"><label className="search-field compact"><Search size={18} aria-hidden="true"/><input placeholder="Product, option or SKU" aria-label="Search inventory" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="filter-chips" role="group" aria-label="Filter inventory">{filters.map(item => <button key={item.id} type="button" aria-pressed={filter === item.id} className={filter === item.id ? 'active' : ''} onClick={() => setFilter(item.id)}>{item.label}<span>{item.count}</span></button>)}</div>
        <span className="records-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'record' : 'records'}</span></div>
      <p className="table-swipe-hint">Scroll sideways to see every column.</p>
      <TableRegion label="Inventory stock records"><table className="responsive-table records-inventory inventory-table"><thead><tr><th scope="col">Product</th><th scope="col">Option</th><th scope="col">SKU</th><th scope="col" className="right">Retail price</th>{canViewPrices && <th scope="col" className="right">Private wholesale</th>}<th scope="col" className="right">Available</th><th scope="col">Status</th></tr></thead><tbody>{filtered.map(l => {
        const state = status(l);
        const product = catalog?.products.find(p => p.id === l.productId);
        const option = l.variationId ? product?.variations.find(v => v.id === l.variationId) : null;
        const saved = privatePrices.find(item => item.productId === l.productId && item.variationId === l.variationId);
        const wholesale = matchingWholesalePrice(product, option, privatePrices, config.mode === 'demo' || Boolean(catalog?.complete && !catalog?.stale && !catalog?.error));
        const wholesaleText = priceError ? 'Unavailable' : priceLoading ? 'Checking…' : wholesale != null ? money(wholesale) : saved ? 'Needs review' : 'Not set';
        return <tr key={`${l.productId}:${l.variationId}`} className={`tone-${state.tone}`}>
          <td data-label="Product" className="cell-product"><div className="table-product"><ProductImage src={l.image} name={l.name}/><div><strong className="table-primary">{l.name}</strong><small>{l.category}</small></div></div></td>
          <td data-label="Size / variant" className="cell-option"><span className="option-label">{l.label}</span></td>
          <td data-label="SKU / barcode" className="cell-sku">{l.sku ? <span className="sku-cell" title={l.sku}>{l.sku}</span> : <span className="sku-missing">Missing SKU</span>}{skuCounts[l.sku] > 1 && <small className="error-text">Duplicate SKU</small>}</td>
          <td data-label="Retail price" className="right cell-retail">{money(l.price)}</td>
          {canViewPrices && <td data-label="Private wholesale" className="right cell-wholesale"><span className={wholesale != null ? 'wholesale-value' : 'wholesale-value muted'}>{wholesaleText}</span>{canEditPrices && <button type="button" className="text-button" disabled={priceLoading || Boolean(priceError)} onClick={() => editPrice(l)}>{saved ? 'Edit private price' : 'Set private price'}</button>}</td>}
          <td data-label="Available" className="right cell-available"><strong>{stockStale || stockUnknown(l, requireStockSource) ? '—' : l.manageStock ? l.stock : 'Not tracked'}</strong>{l.stockSource === 'parent' && <small>Shared across options</small>}</td>
          <td data-label="Stock status" className="cell-status"><Badge dot tone={state.tone}>{state.label}</Badge></td></tr>;
      })}</tbody></table>{!filtered.length && <Empty icon={Package} title={lines.length?'No matching stock records':'No stock records yet'} action={(query.trim()||filter!=='all')&&<button className="button secondary" onClick={()=>{setQuery('');setFilter('all');}}>Clear filters</button>}>{lines.length?'Try a different search or filter.':'Refresh the catalogue to see stock records.'}</Empty>}</TableRegion>
      <div className="table-footer"><span>{lines.length} stock records · options listed one by one; shared parent stock is counted once in the summary</span><span>{canViewPrices ? 'Private wholesale prices are POS-only defaults for owner/manager quotes and never appear on the website. ' : ''}WooCommerce retail prices and stock are not edited here.</span></div>
    </section>
    {priceEditor && <Modal title="Private wholesale price" subtitle={`${priceEditor.line.name} · ${priceEditor.line.label || 'Standard'}`} onClose={closeEditor} busy={priceBusy} className="price-modal ds">
      <form onSubmit={savePrice}><div className="modal-body form-stack">
        <dl className="price-facts"><div><dt>Website retail price</dt><dd>{money(priceEditor.line.price)}</dd></div><div><dt>Product / option</dt><dd>{priceEditor.line.sku || 'No option SKU · linked by Woo ID'}</dd></div></dl>
        {priceEditor.record && !priceEditor.record.valid && <Notice tone="warning">Woo product or option details changed, or the catalogue is stale. Check the physical goods before approving this price again.</Notice>}
        <label className="field-label" htmlFor="private-price-input">Wholesale unit price (GH₵, all-in)</label>
        <div className="money-field"><span aria-hidden="true">GH₵</span><input id="private-price-input" className="input" type="text" inputMode="decimal" maxLength={10} required aria-describedby="private-price-hint" value={priceInput} onChange={event => setPriceInput(event.target.value)} disabled={priceBusy}/></div>
        <p className="field-hint" id="private-price-hint">For example 75.00. Only authorised POS staff see this default. It does not change the website retail price or stock, and a manager still approves each wholesale quote before payment.</p>
        {priceError && <Notice tone="error">{priceError}</Notice>}
      </div><div className="modal-footer" role="group" aria-label="Private price actions">
        {priceEditor.record && <button type="button" className="button danger-outline" onClick={() => setConfirmRemove(true)} disabled={priceBusy}>Remove default</button>}
        <button type="button" className="button secondary" onClick={closeEditor} disabled={priceBusy}>Cancel</button>
        <button className="button primary" disabled={priceBusy || wholesaleCents(priceInput) == null}>{priceBusy ? 'Saving…' : 'Save private price'}</button>
      </div></form>
    </Modal>}
    {confirmRemove && priceEditor?.record && <ConfirmDialog title="Remove this private wholesale default?" confirmLabel="Remove default" cancelLabel="Keep default" onCancel={() => setConfirmRemove(false)} onConfirm={removePrice}>Existing approved sales will not change. WooCommerce is not changed.</ConfirmDialog>}
  </div>;
}

export function SalesChart({ daily, days, today = daily.at(-1)?.date }) {
  const highest = Math.max(0, ...daily.map(day => day.total));
  const lowest = Math.min(0, ...daily.map(day => day.total));
  const range = Math.max(1, highest - lowest);
  const zero = -lowest / range * 100;
  const dayDate = date => new Date(`${date}T12:00:00Z`);
  return <><div className={`bar-chart ${days > 7 ? 'dense' : ''}`} role="img" aria-label={`Daily net POS sales, ${dayDate(daily[0].date).toLocaleDateString('en-GB', { day:'numeric', month:'long', timeZone:'UTC' })} to ${dayDate(daily.at(-1).date).toLocaleDateString('en-GB', { day:'numeric', month:'long', year:'numeric', timeZone:'UTC' })}. Open daily totals for the amounts.`}>{daily.every(day => day.total === 0) && <span className="chart-no-sales">No POS sales recorded in this period</span>}{daily.map((day,i) => {
    const height = Math.abs(day.total) / range * 100;
    const bottom = day.total < 0 ? zero - height : zero;
    const label = days <= 7 ? dayDate(day.date).toLocaleDateString('en-GB', { weekday:'short', timeZone:'UTC' }) : i % Math.ceil(days / 7) === 0 ? dayDate(day.date).toLocaleDateString('en-GB', { day:'numeric', month:'short', timeZone:'UTC' }) : '';
    return <div className="bar-column" key={day.date} title={`${day.date}: ${money(day.total)} · ${day.count} orders`}>
      {days <= 7 && <span className="bar-value">{day.total ? money(day.total) : ''}</span>}
      <div className="bar-track" style={{ '--zero': `${zero}%` }}><div className={`bar ${day.date === today ? 'current' : ''} ${day.total < 0 ? 'negative' : ''}`} style={{ height:`${height}%`, bottom:`${bottom}%` }}/></div>
      <span className="bar-label">{label}</span>
    </div>;
  })}</div><details className="chart-details"><summary>View daily totals</summary><dl className="chart-values" tabIndex={0}>{daily.filter(day => day.date <= today).map(day => <div key={day.date}><dt>{dayDate(day.date).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' })} <span>· {day.count} {day.count === 1 ? 'order' : 'orders'}</span></dt><dd>{money(day.total)}</dd></div>)}</dl></details></>;
}

// One day by the hour. Opening hours always show; earlier or later hours only
// when something was sold then.
function HourlyChart({ hourly }) {
  const sold = hourly.filter(slot => slot.count).map(slot => slot.hour);
  const slots = hourly.slice(Math.min(8, ...sold), Math.max(20, ...sold) + 1);
  const highest = Math.max(0, ...slots.map(slot => slot.total));
  const lowest = Math.min(0, ...slots.map(slot => slot.total));
  const range = Math.max(1, highest - lowest);
  const zero = -lowest / range * 100;
  const clock = hour => `${String(hour).padStart(2, '0')}:00`;
  return <><div className="bar-chart dense" role="img" aria-label="Net POS sales by hour. Open hourly totals for the amounts.">{!sold.length && <span className="chart-no-sales">No POS sales recorded on this day</span>}{slots.map((slot, i) => {
    const height = Math.abs(slot.total) / range * 100;
    return <div className="bar-column" key={slot.hour} title={`${clock(slot.hour)}: ${money(slot.total)} · ${slot.count} orders`}>
      <div className="bar-track" style={{ '--zero': `${zero}%` }}><div className={`bar ${slot.total < 0 ? 'negative' : ''}`} style={{ height:`${height}%`, bottom:`${slot.total < 0 ? zero - height : zero}%` }}/></div>
      <span className="bar-label">{i % 3 === 0 ? clock(slot.hour) : ''}</span>
    </div>;
  })}</div>{sold.length > 0 && <details className="chart-details"><summary>View hourly totals</summary><dl className="chart-values" tabIndex={0}>{slots.filter(slot => slot.count).map(slot => <div key={slot.hour}><dt>{clock(slot.hour)} <span>· {slot.count} {slot.count === 1 ? 'order' : 'orders'}</span></dt><dd>{money(slot.total)}</dd></div>)}</dl></details>}</>;
}

const reportPeriods = [
  { id:'day', label:'Daily', noun:'day', current:'Today' },
  { id:'week', label:'Weekly', noun:'week', current:'This week' },
  { id:'month', label:'Monthly', noun:'month', current:'This month' },
];
const reportDate = (day, options) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone:'UTC', ...options });
function periodLabel(period, { from, to }) {
  if (period === 'day') return reportDate(from, { weekday:'short', day:'numeric', month:'short', year:'numeric' });
  if (period === 'month') return reportDate(from, { month:'long', year:'numeric' });
  const end = reportDate(to, { day:'numeric', month:'short', year:'numeric' });
  return `${reportDate(from, { day:'numeric', ...(from.slice(0, 7) === to.slice(0, 7) ? {} : { month:'short' }), ...(from.slice(0, 4) === to.slice(0, 4) ? {} : { year:'numeric' }) })} – ${end}`;
}
function changeText(value, before, format = String) {
  const was = `was ${format(before)}`;
  if (value === before) return `No change · ${was}`;
  const direction = value > before ? 'Up' : 'Down';
  // A percentage of nothing, or of a net refund, means nothing.
  if (before <= 0) return `${direction} ${format(Math.abs(value - before))} · ${was}`;
  let percent = Math.round(Math.abs(value - before) / before * 100);
  // "Down 100%" is kept for a fall to nothing.
  if (value > 0 && value < before) percent = Math.min(percent, 99);
  return `${direction} ${percent ? `${percent}%` : 'less than 1%'} · ${was}`;
}

export function Reports({ config, notify, refreshKey }) {
  // `date` is any day in the period shown; null asks the server for today.
  const [period,setPeriod]=useState('week'); const [date,setDate]=useState(null); const [draft,setDraft]=useState(null); const [days,setDays]=useState(7);
  const [loaded,setLoaded]=useState(null); const [error,setError]=useState(''); const [firstDay,setFirstDay]=useState(null);
  // The server's business day wins over this device's clock.
  const [today,setToday]=useState(()=>isoDay(Date.now()));
  const calendar=period!=='rolling'; const range=calendar?periodRange(period,date||today):null;
  const query=calendar?`period=${period}${date?`&date=${date}`:''}`:`days=${days}`;
  // Figures only ever show under the period they were loaded for.
  const data=loaded?.query===query?loaded.data:null;
  useEffect(()=>{let active=true;setLoaded(null);setError('');api(`/reports?${query}`).then(d=>{if(!active)return;setLoaded({query,data:d});if(d.period){setFirstDay(d.firstSaleDay);setToday(d.today);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[query,refreshKey]);
  const positiveMethodTotal=data?.methods.reduce((sum,method)=>sum+Math.max(0,method.total),0)||0;
  const before=data?.previous; const kind=reportPeriods.find(item=>item.id===period);
  const isCurrent=calendar&&range.next>today; const hasEarlier=calendar&&Boolean(firstDay)&&firstDay<range.from;
  const heading=useRef(null);
  // Always ask for the day by name: past midnight the server's "today" is no
  // longer the day this page was showing.
  const goTo=day=>{setDraft(null);setDate(periodRange(period,day).next>today?today:day);};
  // This button disappears once pressed, so hand its focus to the dates.
  const goToCurrent=()=>{setDraft(null);setDate(null);heading.current?.focus();};
  // While a year is being typed the field holds dates like 0202-12-01; keep
  // showing them and only load a real one.
  const pickDate=day=>{if(!validDay(day)||day>today){setDraft(day);return;}setDraft(null);setDate(day);};
  async function exportCsv(){try{const response=await fetch(`/api/reports/export?${calendar?`period=${period}&date=${date||today}`:query}`,{credentials:'same-origin',headers:authHeaders()});if(!response.ok)throw new Error('Export failed. Please sign in again.');const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`mansu-pos-${config.mode}-sales${calendar?`-${range.from}-to-${range.to}`:''}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Sales export downloaded.');}catch(e){notify(e.message,'error');}}
  return <><PageHeading eyebrow="Performance" title="Sales reports" description={config.mode==='live'?'Retail and Wholesale WooCommerce-linked POS orders only. Any legacy POS-only cash receipts have a separate report in In-store collection.':'A clear view of checkout activity recorded by this POS.'}><button className="button secondary" onClick={exportCsv}><Download size={16}/>Export CSV</button></PageHeading>
  <div className="report-controls ds">
    <div className="report-periods" role="group" aria-label="Report view">{[...reportPeriods,{id:'rolling',label:'Recent days'}].map(item=><button type="button" key={item.id} aria-pressed={period===item.id} onClick={()=>{setDraft(null);setPeriod(item.id);}}>{item.label}</button>)}</div>
    {calendar?<>
      <div className="report-stepper">
        <button type="button" className="report-step" aria-label={`Previous ${kind.noun}`} aria-disabled={!hasEarlier} onClick={()=>hasEarlier&&goTo(previousRange(period,range.from).from)}><ChevronLeft size={18} aria-hidden="true"/></button>
        <strong ref={heading} tabIndex={-1} aria-live="polite">{periodLabel(period,range)}</strong>
        <button type="button" className="report-step" aria-label={`Next ${kind.noun}`} aria-disabled={isCurrent} onClick={()=>!isCurrent&&goTo(range.next)}><ChevronRight size={18} aria-hidden="true"/></button>
      </div>
      {!isCurrent&&<button type="button" className="report-current" onClick={goToCurrent}>{kind.current}</button>}
      <label className="report-date">Go to date<input type="date" value={draft??date??today} min={firstDay||undefined} max={today} onChange={e=>pickDate(e.target.value)} onBlur={()=>setDraft(null)}/></label>
    </>:<label className="report-date">Show<select aria-label="Report period" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label>}
    {calendar&&<p>{isCurrent?`${kind.current} so far, compared with the same point in the previous ${kind.noun} (${periodLabel(period,previousRange(period,range.from))}).`:`Compared with ${periodLabel(period,previousRange(period,range.from))}.`}</p>}
  </div>
  {error?<Notice tone="error">{error}</Notice>:!data?<Spinner label="Preparing your report…"/>:<>{data.reviewRequiredOrders > 0 && <Notice tone="warning">{data.reviewRequiredOrders} previously paid {data.reviewRequiredOrders === 1 ? 'receipt is' : 'receipts are'} included in these recorded totals but now need WooCommerce/payment review. The report does not resolve the discrepancy or prove any cash refund was paid out.</Notice>}<div className="stats-grid four"><Stat label="Net recorded sales" value={money(data.total)} detail={before?changeText(data.total,before.total,money):`${config.mode==='demo'?'Demo · ':''}After observed Woo refunds`} tone="featured"/><Stat label="Paid orders" value={data.orders} detail={before?changeText(data.orders,before.orders):'Completed payment records'}/><Stat label="Items sold" value={data.items} detail={before?changeText(data.items,before.items):'Across paid POS orders'}/><Stat label="Average sale" value={money(data.average)} detail={before?changeText(data.average,before.average,money):'Net sales per paid order'}/></div><div className="report-grid"><section className="surface chart-panel"><div className="section-heading"><div><h2>Sales overview</h2><p>{data.hourly?'Net sales by hour':'Daily net sales'} · GHS</p></div><Badge>{calendar?periodLabel(period,range):`Last ${data.days} days`}</Badge></div>{data.hourly?<HourlyChart hourly={data.hourly}/>:<SalesChart daily={data.daily} days={data.days} today={data.today}/>}</section><section className="surface payment-panel"><div className="section-heading"><div><h2>Payment mix</h2><p>How customers paid</p></div><Banknote size={20}/></div>{data.methods.map(m=><div className="payment-summary" key={m.method}><div><span className={`payment-type-icon ${m.method}`}><PaymentIcon method={m.method}/></span><div><strong>{methodLabel[m.method]}</strong><small>{m.count} {m.count===1?'sale':'sales'}</small></div><strong>{money(m.total)}</strong></div><div className="progress-track" aria-hidden="true"><span style={{width:`${positiveMethodTotal?Math.max(0,m.total)/positiveMethodTotal*100:0}%`}} className={m.method}/></div></div>)}<p className="field-hint">Bars show each method’s share of positive net sales. MoMo and Card are external payment records, not processed transactions.</p></section></div><section className="surface report-sale-types"><div className="section-heading"><div><h2>Retail & wholesale</h2><p>Net recorded after refunds · excludes unpaid orders</p></div><ReceiptText size={20}/></div><div className="connection-rows">{data.saleTypes.map(({type,count,total})=><div key={type}><span>{type === 'wholesale' ? 'Wholesale' : 'Retail'} · {count} {count === 1 ? 'order' : 'orders'}</span><strong>{money(total)}</strong></div>)}</div></section><section className="surface"><div className="section-heading"><div><h2>Top-selling products</h2><p>By quantity in this reporting window</p></div><TrendingUp size={20}/></div>{!data.topProducts.length?<Empty icon={ShoppingBag} title="No completed sales yet">Completed sales will appear here.</Empty>:<TableRegion label="Top-selling products"><table className="responsive-table records-products"><thead><tr><th>Product</th><th>Variant</th><th className="right">Units sold</th><th className="right">Item sales{data.sales?.some(sale => Number(sale.tax) > 0) ? ' (before order tax)' : ''}</th></tr></thead><tbody>{data.topProducts.map((p,i)=><tr key={i}><td data-label="Product"><span className="rank">{String(i+1).padStart(2,'0')}</span><strong>{p.name}</strong></td><td data-label="Variant">{p.label||'Standard'}</td><td data-label="Units sold" className="right">{p.quantity}</td><td data-label="Item sales" className="right"><strong>{money(p.total)}</strong></td></tr>)}</tbody></table></TableRegion>}</section><p className="report-scope"><CircleHelp size={15}/>{data.scope} CSV export includes recorded POS payments in the selected reporting window, including those flagged for review.</p></>}</>;
}

export function Staff({ config, user, notify }) {
  const [staff,setStaff]=useState([]);const [error,setError]=useState('');const [adding,setAdding]=useState(false);const [busy,setBusy]=useState(false);const [form,setForm]=useState({name:'',username:'',role:'cashier',password:''});const [resetPerson,setResetPerson]=useState(null);const [resetPassword,setResetPassword]=useState('');
  const load=()=>api('/staff').then(d=>{setStaff(d.staff);setError('');}).catch(e=>setError(e.message));
  useEffect(()=>{load();},[]);
  const activeCount = staff.filter(person => person.active).length;
  async function add(e){e.preventDefault();setBusy(true);try{await api('/staff',{method:'POST',body:form});setAdding(false);setForm({name:'',username:'',role:'cashier',password:''});await load();notify('Staff account created. Share credentials through your approved secure method.');}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
  async function toggle(person){if(!window.confirm(`${person.active?'Deactivate':'Activate'} ${person.name}?`))return;try{await api(`/staff/${person.id}/status`,{method:'POST',body:{active:!person.active}});await load();notify('Staff access updated.');}catch(e){notify(e.message,'error');}}
  return <><PageHeading eyebrow="Team & access" title="Staff & access" description="Named accounts, clear responsibilities, and least-privilege access.">{config.mode!=='demo'&&<button className="button primary" onClick={()=>setAdding(true)}><Plus size={17}/>Add staff member</button>}</PageHeading><Notice>POS roles are separate from WordPress roles. Only owners can manage staff and connection settings.</Notice>{config.mode==='demo'&&<Notice tone="warning">This is a demo owner session. Real staff creation is disabled in demo. Configure staging/live and sign in with the owner account to manage staff.</Notice>}{error&&<Notice tone="error">{error}</Notice>}<div className="surface"><div className="section-heading"><div><h2>Team members</h2><p>{activeCount} active {activeCount === 1 ? 'account' : 'accounts'}</p></div><Users size={20}/></div><TableRegion label="Team accounts"><table className="responsive-table records-staff"><thead><tr><th>Team member</th><th>Username</th><th>Role</th><th>Status</th><th className="right">Access</th></tr></thead><tbody>{staff.map(s=><tr key={s.id}><td data-label="Team member"><div className="person-cell"><span className="avatar small">{s.name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span><strong>{s.name}</strong>{s.id===user.id&&<Badge>You</Badge>}</div></td><td data-label="Username">{s.username}</td><td data-label="Role"><span className="capitalize">{s.role}</span></td><td data-label="Status"><Badge dot tone={s.active?'green':'neutral'}>{s.active?'Active':'Inactive'}</Badge></td><td data-label="Access" className="right">{s.id!==user.id&&config.mode!=='demo'?<div className="row-actions"><button className="button secondary small" onClick={()=>{setResetPerson(s);setResetPassword('');}}>Reset password</button><button className="button secondary small" onClick={()=>toggle(s)}>{s.active?'Deactivate':'Activate'}</button></div>:<span className="muted">{s.id===user.id?'Current account':'Demo account'}</span>}</td></tr>)}</tbody></table></TableRegion></div><section className="surface permissions-panel"><div className="section-heading"><div><h2>Access by role</h2><p>What each account can do in this POS</p></div></div><div className="permission-grid">{[['Cashier',['Create sales and record payments','View own receipts','No staff or connection access']],['Manager',['Everything a cashier can do','Approve wholesale quotes (buyer name optional)','View all POS sales and reports']],['Owner',['Full POS management','Approve wholesale quotes','Create and deactivate staff']]].map(([role,items])=><div className="permission-card" key={role}><h3>{role}</h3><ul>{items.map(i=><li key={i}><CheckCircle2 size={15}/>{i}</li>)}</ul></div>)}</div></section>{resetPerson&&<Modal title={`Reset ${resetPerson.name}’s password`} subtitle="All existing sessions for this staff member will be signed out." onClose={()=>setResetPerson(null)} busy={busy}><form onSubmit={async e=>{e.preventDefault();setBusy(true);try{await api(`/staff/${resetPerson.id}/password`,{method:'POST',body:{newPassword:resetPassword}});setResetPerson(null);setResetPassword('');notify('Password reset. Share the new temporary password securely.');}catch(err){notify(err.message,'error');}finally{setBusy(false);}}}><div className="modal-body"><label className="field-label" htmlFor="staff-reset-password">New temporary password</label><input className="input" id="staff-reset-password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={resetPassword} onChange={e=>setResetPassword(e.target.value)}/><p className="field-hint">At least 12 characters. The staff member should change it after signing in.</p></div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={()=>setResetPerson(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy?'Resetting…':'Reset password'}</button></div></form></Modal>}
  {adding&&<Modal title="Add a staff member" subtitle="Use a named account. Never share the owner login." onClose={()=>setAdding(false)} busy={busy}><form onSubmit={add}><div className="modal-body form-stack"><label>Full name<input className="input" required minLength={2} maxLength={80} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Username<input className="input" required pattern="[a-zA-Z0-9._\-]{3,40}" autoComplete="off" value={form.username} onChange={e=>setForm({...form,username:e.target.value})}/></label><label>Role<select className="input" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="cashier">Cashier</option><option value="manager">Manager</option></select></label><label>Temporary password<input className="input" type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/><small className="field-hint">At least 12 characters. Share securely, not in reports or chat.</small></label></div><div className="modal-footer" role="group" aria-label="Dialog actions"><button className="button secondary" type="button" onClick={()=>setAdding(false)}>Cancel</button><button className="button primary" disabled={busy}>{busy?'Creating…':'Create account'}</button></div></form></Modal>}</>;
}

export function Connection({ config, catalog, refresh, notify, user }) {
  const [busy,setBusy]=useState(false);const [result,setResult]=useState(null);const [diagnostics,setDiagnostics]=useState(null);
  async function test(){setBusy(true);try{const d=await api('/connection/test',{method:'POST',body:{}});setResult(d);notify(d.connected?'Read-only connection confirmed.':'Demo isolation confirmed.');}catch(e){setResult({connected:false,message:e.message});notify(e.message,'error');}finally{setBusy(false);}}
  async function runDiagnostics(){setBusy(true);try{const d=await api('/connection/diagnostics');setDiagnostics(d);notify(d.ok?'Diagnostics passed.':'Diagnostics found issues.',d.ok?'success':'error');}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
  return <><PageHeading eyebrow="WooCommerce · online goods" title="Store connection" description="WooCommerce supplies the website catalogue. The In-store PDF is a historical source, not a live stock pool; shared-stock checkout requires an accepted and verified Woo reservation bridge."><a className="button secondary" href={config.storeUrl} target="_blank" rel="noreferrer">Visit online store<ExternalLink size={15}/></a></PageHeading><div className="connection-hero"><div className="connection-logo"><Link2 size={32}/></div><div><span className="eyebrow">WooCommerce integration</span><h2>MansutRENDZGH</h2><p>{config.storeUrl.replace('https://','')}</p></div><Badge tone={config.mode==='demo'||!config.writesEnabled?'amber':'green'} dot>{config.mode==='demo'?'Demo workspace':config.liveReadOnly?'Live catalogue · no checkout':!config.writesEnabled?`${config.mode==='live'?'Live':'Staging'} · checkout locked`:config.mode==='live'?'Live environment':'Staging environment'}</Badge></div><div className="connection-grid"><section className="surface"><div className="section-heading"><div><h2>Connection status</h2><p>{config.liveReadOnly?'Catalogue reads only · no order creation or payment':'Catalogue, credentials and order permissions'}</p></div><PlugZap size={21}/></div><div className="connection-rows"><div><span>Product source</span><strong>{config.mode==='demo'?'Public catalogue snapshot':'WooCommerce REST API'}</strong></div><div><span>Products loaded</span><strong>{catalog?.products.length||0}{config.mode==='demo'?' sample products':''}</strong></div><div><span>Snapshot date</span><strong>{config.mode==='demo'?'3 November 2026':dateTime(catalog?.fetchedAt)}</strong></div><div><span>API credentials</span><Badge tone={config.configured?'green':'neutral'}>{config.configured?'Configured on server':config.mode==='demo'?'Not needed for demo':'Not configured'}</Badge></div><div><span>Order creation</span><Badge tone={config.writesEnabled?'green':'amber'}>{config.mode==='demo'?'Demo only':config.writesEnabled?'Approved & enabled':'Locked'}</Badge></div><div><span>Wholesale checkout</span><Badge tone={config.wholesaleWritesEnabled&&config.mode!=='demo'?'green':'amber'}>{config.mode==='demo'?'Demo only':config.wholesaleWritesEnabled?'Separately enabled':config.liveReadOnly?'Locked (read-only catalogue)':'Locked pending tax acceptance'}</Badge></div><div><span>Direct payment processing</span><strong>Not enabled</strong></div></div><div className="connection-actions"><button className="button primary" onClick={test} disabled={busy||user.role!=='owner'}><RefreshCw size={16} className={busy?'spin':''}/>{busy?'Testing…':'Test connection'}</button><button className="button secondary" onClick={()=>refresh(true)}><Database size={16}/>Refresh catalogue</button>{user.role==='owner'&&<button className="button secondary" onClick={runDiagnostics} disabled={busy}><ShieldCheck size={16}/>Run diagnostics</button>}</div>{result&&<Notice tone={result.connected?'success':'info'}>{result.message}{result.productCount!=null&&<span> · {result.productCount} published products.</span>}</Notice>}{diagnostics&&<div className="diagnostics-list">{diagnostics.checks.map(c=><div key={c.name}><span>{c.ok?<CheckCircle2 size={16}/>:<XCircle size={16}/>} {c.name}</span><strong>{c.detail||(c.ok?'OK':'Failed')}</strong></div>)}</div>}</section><section className="surface connection-guide"><div className="section-heading"><div><h2>Go live safely</h2><p>Woo Retail/Wholesale acceptance; shared-stock cutover is not active</p></div><ShieldCheck size={21}/></div>{[['Audit & backup','Verify WordPress, WooCommerce, PHP, stock settings and a restorable backup. Resolve the concurrent last-item storefront/POS stock gate before live trading.'],['Accept before trading','For live production without staging, agree a supervised genuine cash-sale plan and control pending/paid order side effects first. Shared-stock shop sales must use Woo orders; keep this read-only service locked.'],['Check your hardware','Verify the actual scanner, printer, computer and cash drawer before checkout.'],['Approve & connect','Complete acceptance and record written owner approval, then deploy a separately reviewed live checkout service. Do not unlock the read-only catalogue service by editing its settings.']].map(([title,text],i)=><div className="setup-step" key={title}><span>{i+1}</span><div><h3>{title}</h3><p>{text}</p></div></div>)}</section></div><Notice icon={LockKeyhole}>API keys are configured in the server environment, never entered into the browser or saved in source control. See <strong>docs/SETUP.md</strong> in the project for the exact configuration and approval gates.</Notice><div className="integration-facts"><div><Database size={22}/><h3>Online stock stays online</h3><p>Woo-backed POS sales use WooCommerce orders. The historical In-store PDF counts are not live website stock; the legacy separate cash/stock path stays locked.</p></div><div><Banknote size={22}/><h3>Payments stay explicit</h3><p>{config.mode==='live'?'Live POS checkout is cash-only; online Paystack is separate.':'Cash is counted at the counter. MoMo and Card are verified externally, then recorded with a reference.'}</p></div><div><Wifi size={22}/><h3>Woo-backed checkout</h3><p>Retail/Wholesale have no offline queue; a live Woo connection is required. Future shared-stock shop sales must use Woo-backed checkout, not a local stock deduction.</p></div></div></>;
}


export function Help({ onClose, config, scope, canInstall = false, installed = false, onInstall }) {
  const physical = scope === 'instore';
  const physicalCash = physical && config.inStoreCashEnabled && !config.liveReadOnly;
  const steps = physical
    ? physicalCash
      ? [[Package,'1. Check physical goods','Search the In-store collection by name or SKU. Confirm the POS balance and final GHS price; quarantined and zero-stock goods cannot be sold.'],[Banknote,'2. Count cash','Open a shift, check the goods, count the full final amount in cash, then record the sale once. This POS does not process payment.'],[ReceiptText,'3. Verify the POS receipt','Print the gross-only cash receipt. If a response is lost, check the saved attempt before retrying the same key; never collect the cash twice.']]
      : [[Package,'1. Browse physical goods','CSV prices are proposed website retail references; physically checked PDF counts are historical. Neither is current WooCommerce stock or a live checkout price.'],[ShieldCheck,'2. Hold exceptions','Negative/unknown counts, missing units or SKU, and fractional-cent prices are quarantined. The read-only pilot cannot sell or recount this stock.']]
    : config.liveReadOnly
      ? [[ShoppingBag,'1. Browse the live catalogue','Search names and prices sourced from the online store. Prices in a cart are only references, not payable totals.'],[ScanLine,'2. Check SKUs and stock','Scan a product or open Inventory to inspect availability. Refresh before relying on a quantity.']]
      : [[ShoppingBag,'1. Build the sale','Tap a product, choose its size, and set the quantity. Use the search field for product names or SKUs.'],[ScanLine,'2. Scan a barcode','Press F2 or choose Scan product. Keyboard-mode scanners can enter an exact SKU directly. Parent products open the size picker.'],[Banknote,'3. Record payment','Choose Cash, MoMo, or Card. For MoMo/Card, verify collection externally and enter the transaction reference. This app does not charge customers.'],[Printer,'4. Print the receipt','After payment, choose the paper width and print through your browser. To print each receipt automatically, tick Print automatically after each sale on the receipt. To skip the print dialog, make the receipt printer the Windows default and add --kiosk-printing to the installed app\'s shortcut (Properties → Target). Test your actual printer and paper before launch.']];
  const guidance = physical
    ? physicalCash
      ? 'Only the in-store POS stock is deducted. No WooCommerce order, online-stock change or Paystack action occurs. Returns/refunds need an owner procedure.'
      : 'The proposed shared Woo stock checkout is not active. This read-only pilot cannot record physical cash sales, stock counts or shifts. Do not take payment or release goods using this POS.'
    : config.liveReadOnly
      ? 'No orders or payments can be recorded on the live WooCommerce store from this read-only workspace. Do not collect money or release goods through this POS. Local staff sessions and catalogue cache still use a private POS ledger.'
      : config.mode === 'demo'
        ? 'You are in a safe demo. Product names and prices came from the public store catalogue. Demo images are illustrations, not actual product photos. Inventory, DEMO- barcodes, and transactions are sample data. Nothing is sent to the live website.'
        : 'A Woo Retail/Wholesale sale is complete only when WooCommerce confirms the order and payment status. If a connection interruption occurs, use Sales → Reconcile before trying again.';
  return <Modal title="Your quick guide" subtitle={physical ? 'Historical physical-store source · checkout locked' : config.liveReadOnly ? 'Live catalogue · checkout locked' : 'Everything you need to make a sale.'} onClose={onClose} wide><div className="modal-body"><div className="help-grid">{steps.map(([Icon,title,text])=><div className="help-item" key={title}><Icon size={23}/><h3>{title}</h3><p>{text}</p></div>)}</div><Notice tone={config.liveReadOnly || physical && !physicalCash ? 'warning' : undefined}>{guidance}</Notice><section className="install-help" aria-label="Desktop installation"><div><h3>Install on your computer</h3><p>Open the HTTPS POS address in Chrome or Edge, then choose the browser’s Install icon or menu → Install app. It opens in its own resizable window and uses this same server. Installation does not enable checkout or offline sales; reconnect and refresh to see current stock.</p></div>{canInstall&&<button type="button" className="button secondary" onClick={onInstall}><Download size={16}/>Install app</button>}{installed&&<span className="install-status">Installed on this device</span>}</section><div className="shortcut-list">{!physical && <><span><kbd>/</kbd> Search products</span><span><kbd>F2</kbd> Scan product</span></>}<span><kbd>Esc</kbd> Close dialog</span></div></div><div className="modal-footer" role="group" aria-label="Dialog actions"><button className="button primary" onClick={onClose}>Got it<CheckCircle2 size={16}/></button></div></Modal>;
}

export function Shifts({ config, shift, refresh, notify }) {
  const [history,setHistory]=useState([]);const [busy,setBusy]=useState(false);const [opening,setOpening]=useState('');const [closing,setClosing]=useState('');const [note,setNote]=useState('');const [movement,setMovement]=useState({type:'in',amount:'',reason:''});const [error,setError]=useState('');
  const load=()=>api('/shifts?days=30').then(d=>{setHistory(d.shifts);setError('');}).catch(e=>setError(e.message));
  useEffect(()=>{load();},[shift?.id,shift?.status]);
  async function open(e){e.preventDefault();setBusy(true);try{await api('/shifts/open',{method:'POST',body:{openingFloat:Math.round(Number(opening||0)*100),note}});setOpening('');setNote('');await refresh();await load();notify('Shift opened. You can now sell.');}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
  async function close(e){e.preventDefault();if(!window.confirm('Close this shift? Count the drawer carefully. Pending sales must be resolved first.'))return;setBusy(true);try{const d=await api(`/shifts/${shift.id}/close`,{method:'POST',body:{closingCash:Math.round(Number(closing||0)*100),note}});setClosing('');setNote('');await refresh();await load();notify(`Shift closed. Variance: ${money(d.shift.variance)}`);}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
  async function cash(e){e.preventDefault();setBusy(true);try{await api(`/shifts/${shift.id}/cash`,{method:'POST',body:{type:movement.type,amount:Math.round(Number(movement.amount||0)*100),reason:movement.reason}});setMovement({type:'in',amount:'',reason:''});await refresh();await load();notify('Cash movement recorded.');}catch(e){notify(e.message,'error');}finally{setBusy(false);}}
  if (config.liveReadOnly) return <><PageHeading eyebrow="Live store catalogue" title="Shifts & drawer" description="Cash tracking is not active in this read-only workspace."/><Notice tone="warning">No shifts or cash movements can be recorded here. Do not use this POS to take payment or release goods.</Notice></>;
  return <><PageHeading eyebrow="Daily cash" title="Shifts & drawer" description="Open a shift, record cash movements, and close the day with a counted drawer."><button className="button secondary" onClick={()=>{refresh();load();}}><RefreshCw size={16}/>Refresh</button></PageHeading>
  {config.mode==='demo'&&<Notice>Demo shifts are optional. In staging/live, shifts are required by default so every cash sale belongs to a counted drawer.</Notice>}
  {error&&<Notice tone="error">{error}</Notice>}
  {!shift?<div className="shift-opening"><section className="surface shift-open-panel"><div className="section-heading"><div><h2>Open a shift</h2><p>Count the opening float before the first sale.</p></div><Banknote size={22}/></div><form onSubmit={open} className="form-stack"><label>Opening cash float (GH₵)<input className="input" type="number" min="0" step="0.01" required value={opening} onChange={e=>setOpening(e.target.value)} placeholder="0.00"/></label><label>Note<input className="input" maxLength={250} value={note} onChange={e=>setNote(e.target.value)} placeholder="Optional handover note"/></label><button className="button primary" disabled={busy}>{busy?'Opening…':'Open shift'}</button></form></section><aside className="shift-brief" aria-label="Cash desk procedure"><span className="eyebrow">Counter procedure</span><h2>Before the first sale</h2><ol><li><strong>01 / Count the float</strong><span>Enter the cash actually in the drawer, not an estimate.</span></li><li><strong>02 / Keep payments separate</strong><span>MoMo and Card are external records, not drawer cash.</span></li><li><strong>03 / Close with a count</strong><span>Review pending or interrupted orders before closing the shift.</span></li></ol></aside></div>:
  <div className="shift-grid"><section className="surface"><div className="section-heading"><div><h2>Current shift</h2><p>{shift.userName} · opened {dateTime(shift.openedAt)}</p></div><Badge tone="green" dot>Open</Badge></div><div className="stats-grid three"><Stat label="Opening float" value={money(shift.openingFloat)}/><Stat label="Expected drawer" value={money(shift.expectedCash)} detail="Float + cash received + recorded movements; Woo refunds alone do not reduce the drawer"/><Stat label="Paid orders" value={shift.summary.orders} detail={`${money(shift.summary.net)} net sales`}/></div><div className="connection-rows"><div><span>Cash received · Retail/Wholesale + In-store collection</span><strong>{money(shift.summary.cash)}</strong></div>{shift.summary.inStoreOrders > 0 && <div><span>Of which In-store collection · {shift.summary.inStoreOrders} cash receipts</span><strong>{money(shift.summary.inStoreCash)}</strong></div>}<div><span>MoMo</span><strong>{money(shift.summary.momo)}</strong></div><div><span>Bank transfer</span><strong>{money(shift.summary.bank || 0)}</strong></div><div><span>Card</span><strong>{money(shift.summary.card)}</strong></div></div>{shift.summary.observedCashRefunds > 0 && config.mode !== 'demo' && <Notice tone="warning">WooCommerce reports {money(shift.summary.observedCashRefunds)} refunded for cash orders from this shift. That is not proof of a drawer payout. Do not assume cash was paid or change the drawer to match a refund without an owner-approved procedure.</Notice>}{shift.summary.pendingCashIntentOrders > 0 && <Notice tone="error">{shift.summary.pendingCashIntentOrders} original Woo cash-intent {shift.summary.pendingCashIntentOrders === 1 ? 'attempt has' : 'attempts have'} incomplete payment evidence. A cash-intent event alone is not proof that physical money was collected. Keep the drawer open and review the original order and cash records before closing.</Notice>}{shift.summary.pendingCashOrders > 0 && <Notice tone="error">{shift.summary.pendingCashOrders} online {config.onlineBridgeLocalTest ? 'synthetic tender' : 'cash custody'} {shift.summary.pendingCashOrders === 1 ? 'attempt is' : 'attempts are'} unresolved ({money(shift.summary.pendingCash)} counted once in the expected drawer). Woo payment is not proven; no repeat collection, goods release, automatic cancellation or shift closure. Reconcile the original attempt.</Notice>}{shift.summary.reviewRequiredOrders > 0 && <Notice tone="warning">{shift.summary.reviewRequiredOrders} previously paid POS {shift.summary.reviewRequiredOrders === 1 ? 'order needs' : 'orders need'} review. Its recorded cash remains in this drawer; resolve the discrepancy before closing the shift.</Notice>}<form onSubmit={cash} className="form-stack cash-movement-form"><h3>Record cash movement</h3><div className="form-row"><label>Movement<select className="input" value={movement.type} onChange={e=>setMovement({...movement,type:e.target.value})}><option value="in">Cash in</option><option value="out">Cash out</option></select></label><label>Amount (GH₵)<input className="input" type="number" min="0.01" step="0.01" required placeholder="Amount GH₵" value={movement.amount} onChange={e=>setMovement({...movement,amount:e.target.value})}/></label></div><label>Reason<input className="input" required minLength={3} maxLength={250} placeholder="Reason, e.g. supplier pickup or float top-up" value={movement.reason} onChange={e=>setMovement({...movement,reason:e.target.value})}/></label><button className="button secondary" disabled={busy}>Record movement</button></form></section>
  <section className="surface"><div className="section-heading"><div><h2>Close shift / Z report</h2><p>Count the physical drawer, then close.</p></div><ShieldCheck size={22}/></div><form onSubmit={close} className="form-stack"><label>Counted closing cash (GH₵)<input className="input" type="number" min="0" step="0.01" required value={closing} onChange={e=>setClosing(e.target.value)} placeholder="0.00"/></label><label>Closing note<input className="input" maxLength={250} value={note} onChange={e=>setNote(e.target.value)} placeholder="Optional variance explanation"/></label><Notice tone="warning">Resolve pending or interrupted sales before closing. MoMo and Card are external records, not drawer cash.</Notice><button className="button primary" disabled={busy}>{busy?'Closing…':'Close shift & record count'}</button></form></section></div>}
  <section className="surface"><div className="section-heading"><div><h2>Recent shifts</h2><p>Last 30 days</p></div><ReceiptText size={20}/></div><TableRegion label="Recent shifts"><table className="responsive-table records-shifts"><thead><tr><th>Cashier</th><th>Opened</th><th>Status</th><th className="right">Expected</th><th className="right">Counted</th><th className="right">Variance</th></tr></thead><tbody>{history.map(s=><tr key={s.id}><td data-label="Cashier">{s.userName}</td><td data-label="Opened">{dateTime(s.openedAt)}</td><td data-label="Status"><Badge dot tone={s.status==='open'?'green':'neutral'}>{s.status}</Badge></td><td data-label="Expected" className="right">{money(s.expectedCash)}</td><td data-label="Counted" className="right">{s.closingCash==null?'—':money(s.closingCash)}</td><td data-label="Variance" className="right"><strong className={s.variance<0?'error-text':''}>{s.variance==null?'—':money(s.variance)}</strong></td></tr>)}</tbody></table>{!history.length&&<Empty icon={Banknote} title="No shifts yet">Open a shift to start tracking the drawer.</Empty>}</TableRegion></section></>;
}

export { default as Audit } from './AuditActivity.jsx';
