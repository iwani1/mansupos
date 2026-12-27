import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { X, LoaderCircle, Check, AlertCircle, ShoppingBag, Shirt, Banknote, Smartphone, CreditCard, Landmark, SearchX, Truck } from 'lucide-react';
import { money, methodLabel, statusLabel } from './api.js';

export function IconButton({ icon: Icon, label, className = '', ...props }) { return <button className={`icon-button ${className}`} title={label} aria-label={label} {...props}><Icon size={19} strokeWidth={1.8} /></button>; }
export function SellingModeSwitch({ mode, onRetail, onWholesale, canWholesale = true }) { return <div className="selling-mode-row"><div><span className="eyebrow">Selling mode</span><p>{mode === 'retail' ? 'Website retail prices · walk-in checkout' : 'Agreed wholesale prices · manager approval'}</p></div><div className="selling-mode" role="group" aria-label="Selling mode"><button type="button" aria-pressed={mode === 'retail'} className={mode === 'retail' ? 'selected' : ''} onClick={onRetail}>Retail</button><button type="button" aria-pressed={mode === 'wholesale'} className={mode === 'wholesale' ? 'selected' : ''} disabled={!canWholesale} title={!canWholesale ? 'Manager or owner access required' : undefined} onClick={onWholesale}>Wholesale</button></div></div>; }
export function Badge({ children, tone = 'neutral', dot = false }) { return <span className={`badge ${tone}`}>{dot && <span className="status-dot" />}{children}</span>; }
export function Empty({ icon: Icon = ShoppingBag, title, children, action }) { return <div className="empty-state"><div className="empty-icon"><Icon size={30} strokeWidth={1.4} /></div><h3>{title}</h3><p>{children}</p>{action}</div>; }
export function Spinner({ label = 'Loading…' }) { return <div className="loading-state"><LoaderCircle className="spin" size={24} /><span>{label}</span></div>; }
export function ProductImage({ src, name, className = '' }) { return <div className={`product-image ${className}`}>{src ? <img src={src} alt={name} loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}<Shirt className="image-fallback" size={44} strokeWidth={1} /></div>; }
export function PaymentIcon({ method, size = 19 }) { const Icon = method === 'cash' ? Banknote : method === 'momo' ? Smartphone : method === 'bank' ? Landmark : method === 'delivery' ? Truck : CreditCard; return <Icon size={size} strokeWidth={1.7} />; }
export function MethodBadge({ method }) { return method ? <span className="method-label"><PaymentIcon method={method} size={15} />{methodLabel[method]}</span> : <span className="muted">Not recorded</span>; }
export function StatusBadge({ status }) { return <Badge dot tone={status === 'paid' ? 'green' : status === 'needs_reconciliation' || status === 'failed' ? 'red' : status === 'cancelled' || status === 'refunded' ? 'neutral' : status === 'partially_refunded' ? 'amber' : 'amber'}>{statusLabel[status] || status}</Badge>; }
// Open dialogs, oldest first. Only the topmost one answers Escape and traps
// Tab, so closing a confirmation never also closes the dialog beneath it.
const modalStack = [];
export function Modal({ title, subtitle, children, onClose, wide = false, busy = false, className = '' }) {
  const titleId = useId();
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  // Keep the latest handlers for the key listener without re-binding it.
  useLayoutEffect(() => { closeRef.current = onClose; busyRef.current = busy; });
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Move focus into the dialog only if the person (or a scanner/autofill) has
    // not already started using it; never pull the cursor out of a field.
    const timer = setTimeout(() => {
      if (ref.current?.contains(document.activeElement)) return;
      (ref.current?.querySelector('input:not([type="checkbox"]), select, textarea') || ref.current?.querySelector('button'))?.focus();
    }, 30);
    const entry = {};
    modalStack.push(entry);
    const key = e => {
      if (modalStack.at(-1) !== entry) return;
      if (e.key === 'Escape' && !busyRef.current) { e.stopImmediatePropagation(); closeRef.current(); }
      if (e.key === 'Tab') {
        const elements = [...(ref.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]') || [])].filter(el => el.offsetParent !== null);
        const first = elements[0], last = elements.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { clearTimeout(timer); modalStack.splice(modalStack.indexOf(entry), 1); document.body.style.overflow = overflow; document.removeEventListener('keydown', key); previous?.focus?.(); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}><section ref={ref} className={`modal ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}><div className="modal-header"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><IconButton icon={X} label="Close dialog" onClick={onClose} disabled={busy} /></div>{children}</section></div>;
}
// In-app confirmation (DESIGN.md: never window.confirm). The destructive
// action is the filled danger button; Cancel and Escape leave everything as it was.
export function ConfirmDialog({ title, children, confirmLabel, cancelLabel = 'Cancel', onConfirm, onCancel }) {
  return <Modal title={title} onClose={onCancel} className="confirm-dialog ds"><div className="modal-body"><p>{children}</p></div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={onCancel}>{cancelLabel}</button><button type="button" className="button danger" onClick={onConfirm}>{confirmLabel}</button></div></Modal>;
}
export function Notice({ children, tone = 'info', icon: Icon = AlertCircle }) { return <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : undefined}><Icon size={18} /><div>{children}</div></div>; }
// Page header (DESIGN.md "Page header"): the title and an optional one-line
// description on the left, page actions on the right. No eyebrow and no page
// icon: the top bar's breadcrumb already says where the page sits. `eyebrow`
// is still accepted so existing pages need no change, but it is not shown.
export function PageHeading({ title, description, children }) {
  return <div className="page-heading ds"><div className="page-heading-copy">
    <h1 tabIndex={-1}>{title}</h1>{description && <p>{description}</p>}
  </div>{children && <div className="heading-actions">{children}</div>}</div>;
}
export function Stat({ label, value, detail, tone = '' }) { return <div className={`stat-card ${tone}`}><div className="stat-top">{label}</div><strong>{value}</strong>{detail && <p>{detail}</p>}</div>; }
export function Toast({ toast, onClose }) { useEffect(() => { if (!toast) return; const t = setTimeout(onClose, 5000); return () => clearTimeout(t); }, [toast, onClose]); return toast ? <div className={`toast ${toast.tone || 'success'}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.tone === 'error' ? <AlertCircle size={20} /> : <Check size={20} />}<span>{toast.message}</span><button aria-label="Dismiss notification" onClick={onClose}><X size={16} /></button></div> : null; }
export function NoResults({ clear }) { return <Empty icon={SearchX} title="No matching products" action={<button className="button secondary" onClick={clear}>Clear filters</button>}>Try another name, SKU, or category.</Empty>; }
export function Money({ value }) { return <span className="tabular">{money(value)}</span>; }
// On intermediate screens a table can still scroll. Keep that region named and keyboard reachable;
// at phone sizes the same semantic table reflows into readable records in CSS.
export function TableRegion({ label, children }) { return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>; }
