import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Printer, ShieldCheck, LoaderCircle, Info, Truck } from 'lucide-react';
import { api, money, dateTime, methodLabel } from './api.js';
import { Modal, Notice, PaymentIcon } from './components.jsx';
import { formatPhone } from './phone.js';
import './receipt.css';
import { Barcode, code128Widths } from './barcode.jsx';
import { autoPrintReceipt, browserAutoPrintEnabled, hasTillPrinting, printReceipt, setBrowserAutoPrint } from './print-receipt.js';

export function WholesaleQuoteDetails({ sale }) {
  return <section className="wholesale-payment-quote" aria-label="Approved wholesale quote"><div><strong>Wholesale{sale.buyerName ? ` · ${sale.buyerName}` : ' · buyer not recorded'}{sale.buyerPhone ? ` · ${formatPhone(sale.buyerPhone)}` : ''}</strong><small>Approved by {sale.wholesaleApprovedByName} · {dateTime(sale.wholesaleApprovedAt)}</small></div>
    {sale.items.map(item => <div key={`${item.productId}:${item.variationId}`} className="wholesale-quote-line"><span>{item.name || `Product #${item.productId}`}{item.label ? ` · ${item.label}` : ''}<small>{item.quantity} × {money(item.agreedUnitPrice)}{Number(sale.tax) > 0 ? ' · tax included' : ''} · Catalogue {item.cataloguePrice == null ? 'not captured' : money(item.cataloguePrice)}</small></span><strong>{money(item.agreedLineTotal)}</strong></div>)}
    <div className="wholesale-quote-total"><span>Final agreed amount{Number(sale.tax) > 0 ? ' · tax included' : ''}</span><strong>{money(sale.agreedTotal)}</strong></div></section>;
}

// Amounts customers usually hand over: the exact total, then the total rounded
// up to the next GH₵10, 20, 50, 100 and 200 note. Four buttons fit one row.
export function quickCash(total) {
  const steps = [1000, 2000, 5000, 10000, 20000].map(step => Math.ceil(total / step) * step).filter(value => value > total);
  return [total, ...new Set(steps)].slice(0, 4);
}

export function Checkout({ sale, config, onClose, onPaid, notify }) {
  const [method, setMethod] = useState('cash');
  const [tendered, setTendered] = useState('');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [buyerName, setBuyerName] = useState(sale.buyerName || '');
  const [buyerPhone, setBuyerPhone] = useState(sale.buyerPhone || '');
  const [address, setAddress] = useState(sale.buyerLocation || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [hold, setHold] = useState(null);
  const [holdError, setHoldError] = useState('');
  const [clock, setClock] = useState(() => Date.now());
  const itemCount = sale.items.reduce((count, item) => count + item.quantity, 0);
  const wholesale = sale.saleType === 'wholesale';
  const paymentMethods = config.paymentMethods || ['cash', 'momo', 'bank', 'card'];
  const quoteVerified = !wholesale || (sale.status === 'awaiting_payment' && config.wholesaleWritesEnabled && sale.wholesaleApprovedById &&
    sale.items.length > 0 && sale.agreedTotal === sale.total && sale.items.every(item => Number.isInteger(item.agreedUnitPrice) && item.agreedLineTotal === item.agreedUnitPrice * item.quantity));
  // Goods already out: this dialog records the money that came back for them.
  const collecting = sale.status === 'pay_on_delivery';
  // Retail only. Wholesale goods never leave before the full payment.
  const canDeliver = config.payOnDelivery === true && !wholesale && sale.status === 'awaiting_payment';
  const options = canDeliver ? [...paymentMethods, 'delivery'] : paymentMethods;
  const sending = canDeliver && method === 'delivery';
  const phoneOk = /^\+?[\d\s().-]+$/.test(buyerPhone.trim()) && buyerPhone.replace(/\D/g, '').length >= 9 && buyerPhone.replace(/\D/g, '').length <= 15;
  const nameOk = buyerName.trim().length !== 1;
  const amount = Math.round(Number(tendered || 0) * 100);
  const entered = tendered.trim() !== '';
  const short = method === 'cash' && entered && Number.isFinite(amount) && amount < sale.total;
  const onlineBridge = config.onlineBridgeEnabled === true && sale.onlineBridge === true;
  const wrongCheckout = config.onlineBridgeEnabled === true && !sale.onlineBridge;
  // Listing a sale is not reservation proof. Fetch a fresh, read-only Woo
  // observation on opening this dialog; the server repeats it before custody.
  useEffect(() => {
    if (!onlineBridge) return;
    let active = true;
    api(`/sales/${sale.id}/online-status`).then(result => {
      if (active) { setHold(result.bridge); setHoldError(''); }
    }).catch(() => { if (active) setHoldError('Woo hold cannot be checked. Reconcile this original sale before any cash collection.'); });
    return () => { active = false; };
  }, [onlineBridge, sale.id]);
  useEffect(() => {
    if (!onlineBridge) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [onlineBridge]);
  const reservationValid = !onlineBridge || hold?.cashCollectionAllowed === true && hold.state === 'reserved' &&
    Number.isFinite(Date.parse(hold.expiresAt)) && Date.parse(hold.expiresAt) - clock >= 100000;
  const valid = !uncertain && !wrongCheckout && reservationValid && (config.mode === 'demo' || config.writesEnabled) && options.includes(method) && quoteVerified && confirmed && (sending ? phoneOk && nameOk : method === 'cash' ? Number.isFinite(amount) && amount >= sale.total : true);
  // DESIGN.md: a disabled primary action says why, on one line. Blocking states
  // that already have their own notice above point to it instead of repeating it.
  const blockedByNotice = uncertain || wrongCheckout || !reservationValid || !(config.mode === 'demo' || config.writesEnabled) || !quoteVerified || !options.includes(method);
  const payReason = valid || busy ? '' : blockedByNotice ? 'Payment is blocked. See the notice above.'
    : sending && !phoneOk ? 'Enter the customer phone number.'
    : sending && !nameOk ? 'Enter the full customer name, or leave it blank.'
    : method === 'cash' ? (!entered ? 'Enter the cash received.' : short || !Number.isFinite(amount) ? 'The cash received is less than the total.' : !confirmed ? 'Tick the confirmation to continue.' : '')
    : !confirmed ? 'Tick the confirmation to continue.' : '';
  async function pay() {
    if (!valid || busy) return;
    setBusy(true); setError('');
    try {
      if (sending) {
        onPaid((await api(`/sales/${sale.id}/pay-on-delivery`, { method: 'POST', body: { buyerName: buyerName.trim(), buyerPhone: buyerPhone.trim(), address: address.trim(), confirmed } })).sale);
        return;
      }
      if (onlineBridge) {
        const current = await api(`/sales/${sale.id}/online-status`);
        setHold(current.bridge);
        if (current.sale.status !== 'awaiting_payment' || current.bridge.cashCollectionAllowed !== true ||
            current.bridge.state !== 'reserved' || Date.parse(current.bridge.expiresAt) - Date.now() < 100000) {
          throw new Error('The original Woo stock hold is no longer payable. Reconcile this sale without collecting cash.');
        }
      }
      const result = await api(`/sales/${sale.id}/pay`, { method: 'POST', body: { method, reference: reference.trim(), ...(method === 'cash' ? { tendered: amount } : {}), confirmed } });
      if (onlineBridge && (result.sale?.onlineBridge !== true || result.sale.status !== 'paid' || !result.sale.paidAt)) {
        throw new Error('Woo paid evidence was not returned. Reconcile this sale; do not issue a receipt.');
      }
      onPaid(result.sale);
    } catch (e) {
      setError(e.message);
      // Once the server has started on a payment, a failure moves the sale to
      // review, so pressing again can only be refused. Lock it here and send
      // staff to Sales. Only checks made before anything was recorded (input,
      // locks, a closed shift, a held last unit, a busy sale) leave it payable.
      // Sending out for delivery fails safely until WooCommerce is written to;
      // after that the server always answers RECONCILIATION_REQUIRED.
      const retryable = sending ? Boolean(e.status) && e.code !== 'RECONCILIATION_REQUIRED' : !onlineBridge && e.status && (e.status === 400 || e.status === 403 ||
        ['SHIFT_CLOSED', 'SHIFT_REQUIRED', 'PAYMENT_NOT_STARTED', 'LAST_UNIT_HELD', 'LAST_UNIT_UNVERIFIED', 'STOCK_NOT_TRACKED', 'SALE_BUSY'].includes(e.code));
      if (!retryable) setUncertain(true);
      if (!retryable) notify(sending ? 'Keep the goods. Check Sales and reconcile this order before sending anything out.' : 'Check Sales and reconcile this original order. Do not collect cash again or start another checkout.', 'error');
    }
    finally { setBusy(false); }
  }
  return <Modal title={collecting ? 'Record payment for delivery' : 'Complete payment'} subtitle={`${sale.number} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`} onClose={onClose} busy={busy} className="checkout-modal ds"><div className="modal-body"><div className="amount-due"><span>{config.mode === 'demo' ? 'Demo total' : config.mode === 'desktop' ? 'Offline local total' : 'WooCommerce order total'}</span><strong>{money(sale.total)}</strong>{Number(sale.tax) > 0 && <small>Includes {money(sale.tax)} tax · authoritative store total</small>}</div>
      {wholesale && <WholesaleQuoteDetails sale={sale} />}
      {!quoteVerified && <Notice tone="error">The approved wholesale quote cannot be verified. Do not collect payment or release goods; reconcile this order in Sales.</Notice>}
      {onlineBridge && <Notice tone="warning"><strong>Isolated local development fixture only.</strong> No real money, real customer, live Woo order, or live receipt is authorized. This test records synthetic cash custody against a temporary local Woo hold.</Notice>}
      {wrongCheckout && <Notice tone="error">This older sale cannot use the separately gated online bridge. Review it without taking cash.</Notice>}
      {onlineBridge && !reservationValid && <Notice tone="error">{holdError || 'The original Woo stock reservation is loading, expiring or not verified.'} Do not collect cash or release goods; reconcile this sale in Sales. Do not start another checkout to clear an uncertain payment.</Notice>}
      {config.mode !== 'demo' && !config.writesEnabled && <Notice tone="error">Checkout writes are locked. Do not collect payment or release goods; ask the owner to review Sales.</Notice>}
      <div className="field-label" id="payment-method-label">{canDeliver ? 'How is the customer paying?' : 'How was payment collected?'}</div><div className={`payment-options${paymentMethods.length === 1 ? ' single-method' : ''}`} role="group" aria-labelledby="payment-method-label">{options.map(m => <button type="button" key={m} className={[method === m && 'selected', m === 'delivery' && 'pay-later'].filter(Boolean).join(' ')} aria-pressed={method === m} onClick={() => { if (method !== m) { setMethod(m); setTendered(''); setReference(''); setConfirmed(false); setError(''); } }} disabled={busy || uncertain}><PaymentIcon method={m} size={20} /><strong>{m === 'momo' ? 'MoMo' : methodLabel[m]}</strong>{method === m && <Check size={16} className="option-check" aria-hidden="true" />}</button>)}</div>
      {sending ? <div className="delivery-fields">
        <div><label className="field-label" htmlFor="delivery-phone">Customer phone</label><input id="delivery-phone" className="input" type="tel" inputMode="tel" autoComplete="off" required maxLength={40} value={buyerPhone} onChange={e => setBuyerPhone(e.target.value)} placeholder="For example 024 123 4567" disabled={busy} /></div>
        <div><label className="field-label" htmlFor="delivery-name">Customer name <span className="field-optional">(optional)</span></label><input id="delivery-name" className="input" autoComplete="off" maxLength={120} value={buyerName} onChange={e => setBuyerName(e.target.value)} disabled={busy} /></div>
        <div><label className="field-label" htmlFor="delivery-address">Delivery location <span className="field-optional">(optional)</span></label><input id="delivery-address" className="input" autoComplete="off" maxLength={200} value={address} onChange={e => setAddress(e.target.value)} placeholder="Area, street or landmark" disabled={busy} /></div>
      </div> : method === 'cash' ? <><label className="field-label" htmlFor="cash-received">Cash received (GH₵)</label><div className={`money-field${short ? ' invalid' : ''}`}><span aria-hidden="true">GH₵</span><input id="cash-received" className="input money-input" type="number" min={sale.total/100} step="0.01" inputMode="decimal" value={tendered} onChange={e => setTendered(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); pay(); } }} aria-invalid={short || undefined} aria-describedby="change-due" disabled={busy} /></div><div className="quick-cash" role="group" aria-label="Quick cash amounts">{quickCash(sale.total).map(value => <button type="button" key={value} className={amount === value && entered ? 'selected' : ''} aria-pressed={amount === value && entered} onClick={() => setTendered((value/100).toFixed(2))} disabled={busy}>{value === sale.total ? 'Exact amount' : money(value)}</button>)}</div><div id="change-due" className={`change-row${short ? ' short' : entered ? '' : ' empty'}`} aria-live="polite"><span>{short ? 'Short by' : 'Change due'}</span><strong>{money(short ? sale.total - amount : Math.max(0, amount - sale.total))}</strong></div></> : <><label className="field-label" htmlFor="payment-reference">{method === 'momo' ? 'MoMo transaction reference' : method === 'bank' ? 'Bank transfer reference' : 'Terminal approval / merchant reference'} <span className="field-optional">(optional)</span></label><input id="payment-reference" className="input" value={reference} onChange={e => setReference(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); pay(); } }} placeholder={method === 'momo' ? 'From the MoMo SMS or app' : method === 'bank' ? 'From the bank alert or statement' : 'From the terminal slip'} maxLength={80} disabled={busy} aria-describedby="reference-hint" /><p className="field-hint" id="reference-hint">{method === 'card' ? 'Never enter a card number, PIN, CVV, or customer password.' : method === 'momo' ? 'Helps match this sale to the shop MoMo wallet later.' : 'Helps match this sale to the bank statement later.'}</p></>}
      <Notice tone="warning">{sending ? <><strong>No money is recorded now.</strong> The items leave stock and the sale waits in Sales as Out for delivery. It counts as a sale once you record the payment there.</> : config.mode === 'demo' ? 'Demo only. No money moves and no live WooCommerce order is created.' : onlineBridge ? 'Test fixture: only a verified original Woo hold may accept simulated cash. The POS records custody once, then checks Woo payment and stock. A lost response blocks a receipt; reconcile the original attempt without collecting again.' : config.mode === 'desktop' ? method === 'momo' ? <><strong>UNVERIFIED MoMo notice.</strong> Record the reference only; this is not a paid receipt. Hold the goods until an owner verifies payment outside the POS. Sync will leave the Woo order unpaid.</> : <>Count the cash. This sale, reserved-stock movement and sync event commit together on this computer. A local receipt does not mean the Woo order has synced yet.</> : <>This app <strong>records</strong> payment; it does not charge anything. {method === 'cash' ? 'Count the cash received.' : `Check ${method === 'momo' ? 'the MoMo payment arrived in the shop wallet' : method === 'bank' ? 'the transfer arrived in the shop bank account' : 'the approved terminal receipt'} before confirming.`}</>}{wholesale && <strong> Never release wholesale goods before the full amount is verified and the order shows Paid.</strong>}</Notice>
      <label className="payment-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={busy} /><span>{sending ? `The goods are going out unpaid. ${money(sale.total)} is to be collected on delivery.` : onlineBridge ? 'I entered synthetic test tender only; no real cash or customer transaction is involved.' : config.mode === 'desktop' ? method === 'momo' ? 'I understand this MoMo reference is UNVERIFIED; no goods may be released and no paid receipt is issued.' : wholesale ? 'I received and counted the full approved wholesale cash amount. The local sale will await Woo sync.' : 'I received and counted this cash. The local sale will await Woo sync.' : wholesale ? config.mode === 'demo' ? 'I understand this full wholesale payment is a demo record only.' : method === 'cash' ? 'I received and counted the full agreed cash amount for this wholesale order.' : 'I verified the full agreed wholesale payment outside the POS.' : config.mode === 'demo' ? 'I understand this is a demo payment record.' : method === 'cash' ? 'I have received and counted the cash for this order.' : 'I verified that this payment was successfully collected outside the POS.'}</span></label>
      {error && <Notice tone="error">{error}{onlineBridge ? ' The attempt outcome may be uncertain. Do not retry here, collect cash, release goods or issue a receipt; close and reconcile the original sale in Sales.' : uncertain && sending ? ' Keep the goods. Close this window and use Reconcile in Sales.' : uncertain ? ' This sale now needs review. Close this window and use Reconcile in Sales; do not take the payment again.' : ''}</Notice>}
    </div><div className="modal-footer" role="group" aria-label="Dialog actions">{payReason && <p className="pay-reason" id="pay-reason"><Info size={14} aria-hidden="true" />{payReason}</p>}<button className="button secondary" onClick={onClose} disabled={busy}>{uncertain ? 'Close · review in Sales' : collecting ? 'Not paid yet' : config.mode === 'demo' && !wholesale ? 'Cancel' : 'Leave unpaid'}</button><button className="button primary" onClick={pay} disabled={!valid || busy} aria-describedby={payReason ? 'pay-reason' : undefined}>{busy ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : sending ? <Truck size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}{busy ? 'Recording…' : sending ? 'Send out for delivery' : onlineBridge ? 'Record simulated cash & verify Woo' : config.mode === 'desktop' ? method === 'momo' ? 'Record UNVERIFIED MoMo' : 'Commit local cash sale' : wholesale ? config.mode === 'demo' ? 'Complete demo wholesale sale' : 'Record full verified payment' : config.mode === 'demo' ? 'Complete demo sale' : 'Record verified payment'}</button></div></Modal>;
}

export function Receipt({ sale, config, onClose, fresh = false }) {
  const [width, setWidth] = useState(config.receiptWidth || '80');
  const [autoPrinted, setAutoPrinted] = useState(false);
  const [browserAuto, setBrowserAuto] = useState(() => browserAutoPrintEnabled());
  const showBrowserAuto = !hasTillPrinting();
  const locked = Boolean(config.onlineBridgeLocalTest && sale.onlineBridge);
  const unpaidDelivery = sale.status === 'pay_on_delivery';
  // Only a sale that was just paid (never one reopened from history) is
  // offered to the Windows till, which prints it if auto-print is switched on.
  useEffect(() => {
    if (!fresh || locked) return undefined;
    let live = true;
    // Each id is handled once, so the slip gets its own: the receipt for the
    // same sale must still print and open the drawer when the cash arrives.
    (unpaidDelivery ? autoPrintReceipt(`${sale.id}-slip`, null) : autoPrintReceipt(sale.id, sale.paymentMethod)).then(result => { if (live && result?.printed) setAutoPrinted(true); });
    return () => { live = false; };
  }, [fresh, locked, sale.id, sale.paymentMethod, unpaidDelivery]);
  return <>{createPortal(<div id="print-root" aria-hidden="true"><ReceiptPaper sale={sale} config={config} width={width} /></div>, document.body)}<Modal title={unpaidDelivery ? 'Delivery slip' : 'Sale receipt'} subtitle={unpaidDelivery ? 'Send this with the goods. It is not a receipt.' : config.onlineBridgeLocalTest && sale.onlineBridge ? 'Synthetic local test only · not proof of a live purchase.' : 'Ready to print or keep for your records.'} onClose={onClose} className="receipt-dialog ds"><div className="modal-body receipt-body"><div className="receipt-success" role="status"><CheckCircle2 size={24} aria-hidden="true" /><div><h3>{unpaidDelivery ? `Collect ${money(sale.total)} on delivery` : config.onlineBridgeLocalTest && sale.onlineBridge ? 'Synthetic fixture complete' : config.mode === 'demo' ? 'Demo sale complete' : config.mode === 'desktop' && sale.paymentMethod === 'momo' ? 'MoMo UNVERIFIED — hold goods' : 'Payment recorded'}</h3><p>{unpaidDelivery ? 'The items have left stock. When the money arrives, open Sales and choose Record payment.' : config.onlineBridgeLocalTest && sale.onlineBridge ? 'Local synthetic Woo order only. No real cash, goods or live receipt are authorised.' : config.mode === 'demo' ? 'Inventory updated in the demo workspace only.' : config.mode === 'desktop' ? sale.paymentMethod === 'momo' ? 'This is a reference notice, not proof of payment or permission to release goods.' : `Cash recorded locally. ${sale.syncState === 'acked' ? 'Woo sync acknowledged.' : 'Woo synchronization is still pending.'}` : 'Order saved to WooCommerce. Stock is managed by the store.'}</p></div></div><div className="receipt-settings"><div className="receipt-controls"><label htmlFor="paper-width">Paper width</label><select id="paper-width" value={width} onChange={e => setWidth(e.target.value)}><option value="80">80 mm thermal</option><option value="58">58 mm thermal</option><option value="a4">A4 / standard printer</option></select></div>{showBrowserAuto && !locked && <label className="receipt-auto-print"><input type="checkbox" checked={browserAuto} onChange={e => { const on = e.target.checked; if (setBrowserAutoPrint(on)) setBrowserAuto(on); }} /><span>Print automatically after each sale on this device<small>For no print dialog, start the installed app with kiosk printing. See Help.</small></span></label>}</div><ReceiptPaper sale={sale} config={config} width={width} />{autoPrinted && <p className="field-hint center" role="status"><Printer size={14} aria-hidden="true" /> Receipt sent to the printer automatically.</p>}<p className="field-hint center">Printing uses the system printer driver. Test paper size and alignment on the actual Windows printer before accepting live sales.</p></div><div className="modal-footer" role="group" aria-label="Dialog actions"><button className="button secondary" onClick={onClose}>Done</button><button className="button primary" onClick={printReceipt} disabled={config.onlineBridgeLocalTest && sale.onlineBridge}><Printer size={18} aria-hidden="true" />{config.onlineBridgeLocalTest && sale.onlineBridge ? 'Printing locked for local test' : unpaidDelivery ? 'Print delivery slip' : 'Print receipt'}</button></div></Modal></>;
}

// Receipt (DESIGN.md "Receipt"): printed on 58/80 mm thermal paper, so black
// only, hierarchy from size, weight and capitals, sizes in em so the print
// widths scale it. Every warning banner and payment note is unchanged.
const receiptDate = value => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Accra' }).format(new Date(value)) : '';

function ReceiptPaper({ sale, config, width }) {
  const wholesale = sale.saleType === 'wholesale';
  const taxed = Number(sale.tax) > 0;
  // "Items" counts product lines, as the shop's previous till did.
  const lines = sale.items.length;
  // MansuTrendz's own till prints no thank-you line (owner, 5 Dec 2026);
  // shops on the platform keep the footer they set up.
  const footer = config.platformShop ? config.receiptFooter : '';
  const address = String(config.businessAddress || '').split(/\s*[|\n]\s*/).filter(Boolean);
  const phones = String(config.businessPhone || '').split(/\s*[/,;]\s*/).filter(Boolean).map(formatPhone);
  const orderShown = sale.wooOrderId && !String(sale.number || '').endsWith(`-${sale.wooOrderId}`);
  const unpaidDelivery = sale.status === 'pay_on_delivery';
  const banners = [
    unpaidDelivery && 'NOT PAID — PAYMENT ON DELIVERY',
    config.mode === 'demo' && 'DEMO — NOT A PAYMENT RECEIPT',
    config.onlineBridgeLocalTest && sale.onlineBridge && 'SYNTHETIC LOCAL TEST — NOT A LIVE RECEIPT — NO REAL CASH',
    config.mode === 'desktop' && (sale.paymentMethod === 'momo' ? 'PAYMENT UNVERIFIED — NOT A PAID RECEIPT — HOLD GOODS' : sale.syncState === 'acked' ? 'LOCAL CASH RECEIPT — WOO SYNC ACKNOWLEDGED' : 'LOCAL CASH RECEIPT — WOO SYNC PENDING'),
  ].filter(Boolean);
  const paymentNote = unpaidDelivery ? `Delivery slip, not a receipt. Collect ${money(sale.total)} before handing over the goods.` : config.mode === 'demo' ? '' : config.onlineBridgeLocalTest && sale.onlineBridge ? 'Synthetic local development only. No real money or goods moved; not a customer receipt.'
    : config.mode === 'desktop' ? sale.paymentMethod === 'momo' ? 'UNVERIFIED MoMo reference. No payment is confirmed; do not release goods.' : 'Cash counted on this computer. Keep this receipt until Woo synchronization is acknowledged.'
    : sale.paymentMethod === 'cash' ? 'Cash payment recorded at the counter.' : 'Payment collected externally; recorded in POS.';
  return <div className={`receipt-paper rx paper-${width}`}>
    {banners.map(text => <div className="receipt-demo rx-alert" key={text}>{text}</div>)}
    <div className="rx-head">
      <div className="receipt-brand rx-brand">{(config.businessName || 'MansutRENDZGH').toUpperCase()}</div>
      {(address.length > 0 || config.businessTaxId || phones.length > 0 || config.businessEmail) && <div className="receipt-business rx-business">
        {address.map(line => <span key={line}>{line}</span>)}
        {config.businessTaxId && <span>Tax No.: {config.businessTaxId}</span>}
        {phones.length > 0 && <span className="rx-phones">{phones.join(' / ')}</span>}
        {config.businessEmail && <span>{config.businessEmail}</span>}
      </div>}
    </div>
    <div className="rx-rule rx-rule-strong" />
    <dl className="rx-rows">
      <dt>{unpaidDelivery ? 'Delivery slip' : 'Receipt'}</dt><dd className="rx-strong">{sale.number}</dd>
      <dt>Date</dt><dd>{receiptDate(sale.paidAt || sale.createdAt)}</dd>
      <dt>Cashier</dt><dd>{sale.cashierName}</dd>
      {orderShown && <><dt>Order No.</dt><dd>{sale.wooOrderId}</dd></>}
      {wholesale && <><dt>Sale type</dt><dd>Wholesale</dd><dt>Agreed prices</dt><dd>{taxed ? 'Tax included' : 'Final price'} · approved by {sale.wholesaleApprovedByName}</dd></>}
    </dl>
    {(sale.buyerName || sale.buyerPhone || sale.buyerLocation) && <><div className="rx-rule" /><div className="rx-customer">
      <div className="rx-label">{wholesale ? 'Buyer' : 'Customer'}</div>
      {sale.buyerName && <div className="rx-customer-name">{sale.buyerName}</div>}
      {sale.buyerPhone && <div className="rx-customer-phone">{formatPhone(sale.buyerPhone)}</div>}
      {sale.buyerLocation && <div className="rx-customer-location">{sale.buyerLocation}</div>}
    </div></>}
    <div className="rx-rule" />
    <div className="rx-label rx-items-head">Items · {lines}</div>
    <ul className="rx-items">{sale.items.map((item, i) => {
      const unit = wholesale ? item.agreedUnitPrice : item.price;
      const line = wholesale ? item.agreedLineTotal : (item.total ?? item.price * item.quantity);
      return <li className="receipt-item rx-item" key={i}>
        <strong className="rx-item-name">{item.name}</strong>
        {item.label && <div className="rx-item-option">{item.label}</div>}
        <div className="rx-item-line"><span>{item.quantity} × {money(unit)}{wholesale && taxed ? ' · tax incl.' : ''}</span><span className="rx-amount">{money(line)}</span></div>
      </li>;
    })}</ul>
    {taxed && <div className="rx-rule" />}
    {taxed && <dl className="rx-rows rx-sums">
      <dt>{wholesale ? 'Net before tax' : 'Subtotal'}</dt><dd>{money(sale.subtotal)}</dd>
      <dt>{wholesale ? 'Included tax' : 'Tax'}</dt><dd>{money(sale.tax)}</dd>
    </dl>}
    <div className="rx-total"><span>{unpaidDelivery ? 'To collect' : 'Total'}</span><strong>{money(sale.total)}</strong></div>
    <dl className="rx-rows rx-pay">
      <dt>Payment</dt><dd className="rx-strong">{unpaidDelivery ? 'On delivery' : methodLabel[sale.paymentMethod] || 'Unpaid'}</dd>
      {sale.paymentMethod === 'cash' ? <><dt>Cash received</dt><dd>{money(sale.tendered)}</dd><dt className="rx-strong">Change</dt><dd className="rx-strong">{money(sale.changeDue)}</dd></>
        : sale.paymentReference ? <><dt>External ref.</dt><dd className="rx-reference">{sale.paymentReference}</dd></> : null}
    </dl>
    {(footer || paymentNote) && <><div className="rx-rule rx-rule-strong" />
    <div className="rx-foot">
      {footer && <p className="receipt-footer">{footer}</p>}
      {paymentNote && <p className="receipt-payment-note rx-note">{paymentNote}</p>}
    </div></>}
    {code128Widths(sale.number) && <div className="rx-barcode"><Barcode value={sale.number} className="rx-bars" /><div className="rx-barcode-text">{sale.number}</div></div>}
  </div>;
}
