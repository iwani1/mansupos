import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, ScanLine, RefreshCw, Plus, Minus, Trash2, ShoppingBag, ArrowRight, X, Pause, Play, StickyNote, UserRound, Check, WifiOff, LayoutGrid, List, Banknote, ShieldCheck, LoaderCircle, Info } from 'lucide-react';
import { api, money, uuid } from './api.js';
import { formatPhone, normalizePhone, phoneHint } from './phone.js';
import { IconButton, ProductImage, Empty, Modal, Notice, NoResults, SellingModeSwitch, ConfirmDialog } from './components.jsx';
import { available, physicallyInStock, allowsBackorders, hasKnownStock, stockUnknown, ownershipUnknown, onBackorder, takesLastUnit } from './stock.js';

const parentAllowsSale = p => Boolean(p?.purchasable && p.stockStatus !== 'outofstock');
const productAvailable = (p, requireSource = false) => Boolean(p && (p.type === 'variable' ? parentAllowsSale(p) && p.variations.some(v => available(v, requireSource)) : available(p, requireSource)));
const productInStock = (p, requireSource = false) => Boolean(p && (p.type === 'variable' ? parentAllowsSale(p) && p.variations.some(v => physicallyInStock(v, requireSource)) : physicallyInStock(p, requireSource)));
const sizesOnly = p => p.variations.length > 0 && p.variations.every(v => v.attributes?.length === 1 && /^(?:pa_)?size$/i.test((v.attributes[0].name || '').trim()));
// Sizes are listed smallest first so the picker reads like a size chart;
// anything that is not a known size keeps the store's own order.
const SIZE_ORDER = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL'];
const sizeRank = label => {
  const text = String(label || '').trim().toUpperCase();
  const named = SIZE_ORDER.indexOf(text);
  if (named >= 0) return named;
  return /^\d+(\.\d+)?$/.test(text) ? 100 + Number(text) : 1000;
};
const orderedOptions = p => sizesOnly(p)
  ? p.variations.map((v, i) => ({ v, i })).sort((a, b) => sizeRank(a.v.label) - sizeRank(b.v.label) || a.i - b.i).map(entry => entry.v)
  : p.variations;
const optionStockText = (line, requireSource = false, stockStale = false) => {
  if (stockStale) return 'Stock not verified · refresh';
  if (line.stockStatus === 'outofstock') return 'Out of stock';
  if (stockUnknown(line, requireSource)) return !ownershipUnknown(line, requireSource) && allowsBackorders(line) ? 'Backorders allowed · stock unavailable' : 'Stock unavailable';
  if (!available(line, requireSource)) return 'Unavailable';
  if (onBackorder(line)) return line.backorders === 'notify' ? 'Backorder · notify customer' : 'Available on backorder';
  if (!line.manageStock) return 'Stock not tracked';
  return `${line.stock} available${line.stockSource === 'parent' ? ' · shared across options' : ''}`;
};
export default function Register({ active = true, catalog, catalogLoading = false, catalogError = '', config, checkoutScope, refresh, notify, onPrepared, onOpenSales, onOpenWholesale, canWholesale = false, searchSignal = 0, savedCarts, setSavedCarts, setHelp, shift, onOpenShift }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All products');
  const [stockOnly, setStockOnly] = useState(false);
  const [view, setView] = useState('grid');
  const [cart, setCart] = useState([]);
  const [variantProduct, setVariantProduct] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [variantQty, setVariantQty] = useState(1);
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  // Optional buyer details (owner decision, 5 Dec 2026). Online checkout only:
  // the offline till does not record them.
  const [buyer, setBuyer] = useState({ name: '', phone: '', location: '' });
  const [showBuyer, setShowBuyer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scanner, setScanner] = useState(false);
  const [scanValue, setScanValue] = useState('');
  const [heldOpen, setHeldOpen] = useState(false);
  const [mobileCart, setMobileCart] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const searchRef = useRef(null);
  const cartDetailsRef = useRef(null);
  const cartPanelRef = useRef(null);
  const checkoutKey = useRef(uuid());
  const checkoutStorageKey = `mansu-checkout-${checkoutScope || `${config.mode}-anonymous`}`;
  const scanBuffer = useRef({ value: '', time: 0 });
  const products = useMemo(() => catalog?.products || [], [catalog]);
  const desktop = config.mode === 'desktop' && Boolean(window.mansuDesktop);
  const requireStockSource = config.mode !== 'demo';
  const stockStale = requireStockSource && Boolean(catalog?.stale || catalog?.error);
  const categories = ['All products', ...new Set(products.map(p => p.category))];
  // Demo variations each own their stock; live variations can share parent stock, so do not add them up.
  const productStock = p => p.type === 'variable' ? (config.mode === 'demo' ? p.variations.reduce((sum,v) => sum + (v.manageStock ? Math.max(0, v.stock || 0) : 0),0) : null) : p.stock;
  const filtered = useMemo(() => products.filter(p => {
    const q = query.trim().toLowerCase();
    return (category === 'All products' || p.category === category || p.categories?.includes(category)) && (!stockOnly || productInStock(p, requireStockSource)) && (!q || `${p.name} ${p.sku} ${p.barcode} ${p.variations.map(v => `${v.sku} ${v.barcode} ${v.label}`).join(' ')}`.toLowerCase().includes(q));
  }), [products, query, category, stockOnly, requireStockSource]);
  const scanExample = config.mode === 'demo' ? products.flatMap(p => (p.type === 'variable' ? p.variations : [p]).map(line => ({ product: p, line }))).find(({ product, line }) => productAvailable(product) && available(line) && line.barcode?.startsWith('DEMO-')) : null;
  // A cart line keeps the price it had when added, but a held sale or a
  // catalogue refresh can change it. Show the current catalogue price, the
  // one WooCommerce will charge, whenever the item is still listed.
  const priceIndex = useMemo(() => {
    const index = new Map();
    for (const p of products) {
      index.set(`${p.id}:0`, p.price);
      for (const v of p.variations || []) index.set(`${p.id}:${v.id}`, v.price);
    }
    return index;
  }, [products]);
  const priceOf = item => { const current = priceIndex.get(`${item.productId}:${item.variationId || 0}`); return Number.isSafeInteger(current) && current >= 0 ? current : item.price; };
  const total = cart.reduce((sum, item) => sum + priceOf(item) * item.quantity, 0);
  const count = cart.reduce((sum,item) => sum + item.quantity, 0);

  useEffect(() => { if (active && searchSignal) searchRef.current?.focus(); }, [active, searchSignal]);
  useEffect(() => { if (stockStale) setStockOnly(false); }, [stockStale]);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); }; }, []);
  useEffect(() => { if (error && cartDetailsRef.current) cartDetailsRef.current.scrollTop = cartDetailsRef.current.scrollHeight; }, [error]);
  useEffect(() => {
    if (!mobileCart) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = e => {
      if (document.querySelector('.modal-backdrop')) return;
      if (e.key === 'Escape') { e.preventDefault(); setMobileCart(false); }
      if (e.key !== 'Tab') return;
      const controls = [...(cartPanelRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || [])].filter(el => el.getClientRects().length);
      if (!controls.length) return;
      if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    cartPanelRef.current?.querySelector('[aria-label="Close cart"]')?.focus();
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [mobileCart]);
  const buyerName = buyer.name.trim().replace(/\s+/g, ' ');
  const buyerPhone = normalizePhone(buyer.phone);
  const buyerLocation = (buyer.location || '').trim().replace(/\s+/g, ' ');
  const buyerNameValid = !buyerName || buyerName.length >= 2;
  const buyerValid = buyerNameValid && buyerPhone !== null;
  const cartFingerprint = useMemo(() => JSON.stringify({ note: note.trim(),
    ...(buyerName ? { buyerName } : {}), ...(buyerPhone ? { buyerPhone } : {}), ...(buyerLocation ? { buyerLocation } : {}),
    items: [...cart].sort((a,b) => a.productId - b.productId || a.variationId - b.variationId)
      .map(({productId,variationId,quantity}) => ({ productId, variationId, quantity })),
  }), [cart, note, buyerName, buyerPhone, buyerLocation]);
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(checkoutStorageKey) || 'null');
      if (stored?.fingerprint === cartFingerprint && stored.key) checkoutKey.current = stored.key;
      else checkoutKey.current = uuid();
    } catch { checkoutKey.current = uuid(); }
    setError('');
  }, [cartFingerprint, checkoutStorageKey]);
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(checkoutStorageKey) || 'null');
      if (stored?.uncertain && stored.fingerprint === cartFingerprint) setError(config.onlineBridgeEnabled
        ? 'An original local Woo attempt may exist. Find and reconcile it in Sales; never create a replacement order for this cart.'
        : 'A previous checkout for this cart was interrupted. Retry safely with the same checkout key, or review Sales before starting another order.');
    } catch {}
    // Mount-only recovery notice for the initial cart fingerprint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = e => {
      if (!active) return;
      const tag = document.activeElement?.tagName;
      const editing = ['INPUT','TEXTAREA','SELECT'].includes(tag) || document.activeElement?.isContentEditable;
      // F2 opens the scanner only from the register itself: never on top of
      // an open dialog (option picker, held sales, payment or receipt).
      if (e.key === 'F2') { e.preventDefault(); if (!scanner && !variantProduct && !heldOpen && !confirm && !document.querySelector('.modal-backdrop')) setScanner(true); return; }
      if (e.key === '/' && !editing && !document.querySelector('[role="dialog"]')) { e.preventDefault(); searchRef.current?.focus(); }
      if (editing || scanner || variantProduct || heldOpen || confirm || document.querySelector('[role="dialog"]')) return;
      const time = Date.now();
      if (time - scanBuffer.current.time > 100) scanBuffer.current.value = '';
      scanBuffer.current.time = time;
      if (e.key === 'Enter' && scanBuffer.current.value.length >= 4) { e.preventDefault(); scan(scanBuffer.current.value); scanBuffer.current.value = ''; }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) scanBuffer.current.value += e.key;
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  function addLine(product, variant = null, quantity = 1) {
    const source = variant || product;
    if (!productAvailable(product, requireStockSource) || !available(source, requireStockSource)) { notify('This item is unavailable or out of stock.', 'error'); return false; }
    const key = `${product.id}:${variant?.id || 0}`;
    const existing = cart.find(i => i.key === key);
    const nextQty = (existing?.quantity || 0) + quantity;
    if (!Number.isInteger(quantity) || quantity < 1) return false;
    const otherOptions = cart.filter(i => i.productId === product.id && i.key !== key);
    if (product.soldIndividually && nextQty + otherOptions.reduce((sum, i) => sum + i.quantity, 0) > 1) { notify('This product is limited to one per sale.', 'error'); return false; }
    const sharedOptions = source.stockSource === 'parent' ? otherOptions.map(i => ({ item: i, source: product.variations.find(v => v.id === i.variationId) || i })).filter(({ source: s }) => s.stockSource === 'parent') : [];
    const poolQty = nextQty + sharedOptions.reduce((sum, entry) => sum + entry.item.quantity, 0);
    const limit = [source, ...sharedOptions.map(entry => entry.source)].find(s => s.manageStock && hasKnownStock(s) && !allowsBackorders(s) && poolQty > s.stock);
    if (limit) {
      notify(`Only ${limit.stock} available ${source.stockSource === 'parent' ? 'across these options' : 'for this item'}.`, 'error'); return false;
    }
    const optionLabel = variant ? (sizesOnly(product) ? `Size ${variant.label}` : variant.attributes?.map(a => [a.name?.replace(/^pa_/i, ''), a.option].filter(Boolean).join(': ')).filter(Boolean).join(' · ') || variant.label) : '';
    const line = { key, productId: product.id, variationId: variant?.id || 0, name: product.name, label: variant?.label || '', optionLabel, sku: source.sku, barcode: source.barcode, image: source.image, price: source.price, stock: source.stock, stockSource: source.stockSource, stockStatus: source.stockStatus, manageStock: source.manageStock, backorders: source.backorders, backordersAllowed: source.backordersAllowed, quantity: nextQty };
    setCart(previous => existing ? previous.map(i => i.key === key ? line : i) : [...previous, line]);
    notify(`${product.name}${variant ? ` · ${variant.label}` : ''} added`);
    return true;
  }
  function selectProduct(p) {
    if (!productAvailable(p, requireStockSource)) { notify('This product has no available options.', 'error'); return; }
    // No option is chosen for the cashier unless only one can be sold.
    if (p.type === 'variable') { const options = p.variations.filter(v => available(v, requireStockSource)); setVariantProduct(p); setSelectedVariant(options.length === 1 ? options[0] : null); setVariantQty(1); }
    else addLine(p);
  }
  function scan(code) {
    const value = code.trim().toLowerCase();
    if (!value) return;
    for (const p of products) {
      if ([p.sku,p.barcode,String(p.id)].some(v => v?.toLowerCase() === value)) { selectProduct(p); setScanner(false); setScanValue(''); return; }
      const variant = p.variations.find(v => [v.sku,v.barcode,String(v.id)].some(x => x?.toLowerCase() === value));
      if (variant) { addLine(p, variant); setScanner(false); setScanValue(''); return; }
    }
    notify(`No exact SKU/barcode match for “${code.trim()}”. Search by name instead.`, 'error');
  }
  function searchSubmit(e) {
    e.preventDefault();
    const exact = products.find(p => [p.sku,p.barcode,String(p.id)].some(v => v?.toLowerCase() === query.trim().toLowerCase()));
    if (exact) { selectProduct(exact); setQuery(''); }
    else { const vMatch = products.flatMap(p => p.variations.map(v => ({ p,v }))).find(({v}) => [v.sku,v.barcode,String(v.id)].some(x => x?.toLowerCase() === query.trim().toLowerCase())); if (vMatch) { addLine(vMatch.p,vMatch.v); setQuery(''); } else if (filtered.length === 1) selectProduct(filtered[0]); else if (!filtered.length) notify('No matching product or SKU.', 'error'); }
  }
  function changeQty(key, delta) {
    const item = cart.find(i => i.key === key);
    if (delta > 0) {
      const p = products.find(p => p.id === item.productId); const v = p?.variations.find(v => v.id === item.variationId);
      if (!p || (item.variationId && !v)) { notify('This option is no longer in the catalogue. Remove it or refresh before checkout.', 'error'); return; }
      if (!addLine(p,v,1)) return;
    } else { setCart(previous => previous.map(i => i.key === key ? { ...i, quantity: i.quantity - 1 } : i).filter(i => i.quantity > 0)); }
  }
  function hold() {
    if (!cart.length) return;
    setSavedCarts(previous => [...previous, { id: uuid(), cart, note, buyer, created: new Date().toISOString() }]);
    setCart([]); setNote(''); setBuyer({ name: '', phone: '', location: '' }); setShowBuyer(false); notify('Sale held on this device. No order or payment has been created.');
  }
  async function checkout() {
    if (!cart.length || busy || !buyerValid) return;
    setBusy(true); setError('');
    const attempt = { key: checkoutKey.current, fingerprint: cartFingerprint, uncertain: false };
    try { sessionStorage.setItem(checkoutStorageKey, JSON.stringify(attempt)); } catch {}
    try {
      const { sale } = await api('/sales/prepare', { method: 'POST', body: {
        idempotencyKey: checkoutKey.current,
        items: cart.map(({productId,variationId,quantity}) => ({productId,variationId,quantity})), note,
        ...(!desktop && buyerName ? { buyerName } : {}), ...(!desktop && buyerPhone ? { buyerPhone } : {}), ...(!desktop && buyerLocation ? { buyerLocation } : {}),
      } });
      try { sessionStorage.removeItem(checkoutStorageKey); } catch {}
      onPrepared(sale); setCart([]); setNote(''); setBuyer({ name: '', phone: '', location: '' }); setShowBuyer(false); setMobileCart(false); refresh();
    } catch (e) {
      const uncertain = !e.status || e.status >= 500 || e.code === 'RECONCILIATION_REQUIRED' || e.code === 'SALE_BUSY';
      if (uncertain) {
        try { sessionStorage.setItem(checkoutStorageKey, JSON.stringify({ ...attempt, uncertain: true })); } catch {}
        setError(config.onlineBridgeEnabled ? 'The original Woo reservation attempt may already exist. Review it in Sales; never repeat the remote write or create another order.'
          : e.code === 'RECONCILIATION_REQUIRED' ? e.message : 'Checkout was interrupted. Retry safely with the same checkout key, or review Sales before creating another order.');
        if (e.code === 'RECONCILIATION_REQUIRED' || config.onlineBridgeEnabled) onOpenSales();
      } else {
        try { sessionStorage.removeItem(checkoutStorageKey); } catch {}
        checkoutKey.current = uuid();
        setError(e.message);
      }
    }
    finally { setBusy(false); }
  }
  function cartBackorder(item) {
    const product = products.find(p => p.id === item.productId);
    const source = (item.variationId ? product?.variations.find(v => v.id === item.variationId) : product) || item;
    const quantity = source.stockSource === 'parent' && product ? cart.filter(i => i.productId === product.id && (product.variations.find(v => v.id === i.variationId)?.stockSource ?? i.stockSource) === 'parent').reduce((sum, i) => sum + i.quantity, 0) : item.quantity;
    const mayBeBackordered = onBackorder(source) || (source.manageStock && allowsBackorders(source) && (!hasKnownStock(source) || quantity > source.stock));
    if (mayBeBackordered) return source.backorders === 'notify' ? 'Backorder · notify customer' : 'Backorder';
    // The website can hold a last unit for an unpaid online checkout. The
    // server refuses held units; staff should still glance at Woo first.
    const lastUnit = config.mode !== 'demo' && takesLastUnit(source, quantity);
    return lastUnit ? 'Last unit · check no online order is holding it before taking cash' : '';
  }
  const shiftRequired = config.requireShift && config.mode !== 'demo' && !config.liveReadOnly;
  const writesLocked = config.mode !== 'demo' && !config.writesEnabled;
  const checkoutDisabled = !cart.length || busy || (!online && !desktop) || stockStale || writesLocked || (shiftRequired && !shift) || !buyerValid;
  // DESIGN.md: a disabled primary action always says why, on one line beneath it.
  const chargeReason = busy ? '' : !cart.length ? 'Add an item to start a sale.' : !online && !desktop ? 'You’re offline. Reconnect to prepare the order.'
    : stockStale ? 'The catalogue is not current. Refresh it before selling.' : writesLocked ? (config.liveReadOnly ? 'Read-only catalogue. Orders can’t be created here.' : 'Checkout is locked for this environment.')
    : shiftRequired && !shift ? 'Open a shift before selling.' : !buyerValid ? 'Fix the customer details or leave them blank.' : '';
  const totalLabel = config.mode === 'demo' ? 'Demo total' : desktop ? 'Offline payable total' : config.liveReadOnly ? 'Reference amount' : 'Estimated total';
  function resumeHeld(held) {
    // Resuming never loses the sale in progress: it is held in the resumed one's place.
    const next = cart.length ? [...savedCarts.filter(h => h.id !== held.id), { id: uuid(), cart, note, buyer, created: new Date().toISOString() }] : savedCarts.filter(h => h.id !== held.id);
    setSavedCarts(next); setCart(held.cart); setNote(held.note); setBuyer(held.buyer || { name: '', phone: '', location: '' }); setShowBuyer(false); setHeldOpen(false); refresh();
    if (cart.length) notify('The previous sale was held. Find it in Held sales.');
  }
  const heldSummary = held => {
    const names = held.cart.map(c => c.name);
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2} more` : '');
  };
  return <div className="register-page ds">
    <div className="register-layout">
      <section className="catalog-panel" inert={mobileCart} aria-labelledby="register-title">
        {/* The breadcrumb names the page; the heading stays for screen readers and focus on navigation. */}
        <h1 id="register-title" className="sr-only" tabIndex={-1}>Point of sale</h1>
        <div className="catalog-controls">
          <div className="catalog-search-row">
            <form className="search-field" role="search" onSubmit={searchSubmit}><Search size={20} aria-hidden="true" /><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or SKU" aria-label="Search by product name, SKU or barcode" />{query ? <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={18} /></button> : <kbd aria-hidden="true">/</kbd>}</form>
            <button type="button" className="button secondary scanner-button" title="Scan product (F2)" onClick={() => setScanner(true)}><ScanLine size={20} aria-hidden="true" /><span className="button-label">Scan<span className="sr-only"> product</span></span><kbd>F2</kbd></button>
            <div className="view-switch" role="group" aria-label="Product layout"><IconButton icon={LayoutGrid} label="Grid view" aria-pressed={view === 'grid'} className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')} /><IconButton icon={List} label="List view" aria-pressed={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => setView('list')} /></div>
            <IconButton icon={RefreshCw} label="Refresh catalogue" onClick={refresh} />
          </div>
          <div className="catalog-filter-row">
            <div className="category-tabs" role="group" aria-label="Filter products by category">{categories.map(c => <button type="button" aria-pressed={category === c} className={category === c ? 'active' : ''} key={c} onClick={() => setCategory(c)}>{c}{c === 'All products' && <span>{products.length}</span>}</button>)}</div>
            <div className="catalog-meta">
              <label className="check-label"><input type="checkbox" checked={stockOnly} disabled={stockStale} onChange={e => setStockOnly(e.target.checked)} />In stock only</label>
              {shiftRequired && shift && <button type="button" className="counter-shift" onClick={onOpenShift} title="Manage shift"><span className="status-dot" aria-hidden="true" /><span>Shift open · {shift.userName}</span><small>Float {money(shift.openingFloat)}</small></button>}
              <SellingModeSwitch mode="retail" onRetail={() => {}} onWholesale={onOpenWholesale} canWholesale={canWholesale} />
            </div>
          </div>
        </div>
        {config.onlineBridgeLocalTest && <Notice tone="warning"><strong>Isolated local development fixture only.</strong> No real cash, customer, live Woo inventory/order or receipt. Every attempt must use its own verified Woo hold; stop and reconcile the original key if its response is uncertain.</Notice>}
        {config.liveReadOnly && <Notice tone="warning">Live WooCommerce catalogue. Cart amounts are references, not verified payable totals. Checkout and payment recording are disabled; do not collect money or release goods through this POS.</Notice>}
        {config.liveRetailCashDirect && <Notice tone="warning">Live till · cash-only retail. Each sale creates a real WooCommerce order and lowers website stock. Count the cash before confirming; never release goods until the sale shows Paid.</Notice>}
        {stockStale && <Notice tone="warning">This catalogue is not current. Stock counts are hidden and checkout is blocked; refresh before relying on prices or availability.</Notice>}
        {requireStockSource && catalog?.complete === false && <Notice tone="warning">Only the loaded WooCommerce product and option pages appear here. Refresh or review the website if a product is missing.</Notice>}
        {!online && <Notice tone="warning" icon={WifiOff}>{desktop ? 'Internet is unavailable. Only a valid, previously reserved Woo stock allocation can be sold; the committed receipt stays in the protected local sync queue.' : 'You’re offline. Checkout is disabled; no offline payment queue is stored. Reconnect and refresh before selling.'}</Notice>}
        {desktop && <Notice tone={config.writesEnabled ? 'success' : 'warning'}>Desktop till · stock numbers show only this device’s reserved units, not public website stock. {config.writesEnabled ? 'Cash sales commit locally before goods leave; sync is shown separately.' : 'Shared-stock checkout is locked until the owner completes Woo reservation and website last-unit acceptance.'}</Notice>}
        {shiftRequired && !shift && <Notice tone="warning" icon={Banknote}>Open a shift before selling. This keeps cash, refunds, and day-end totals accountable. <button className="text-button" onClick={onOpenShift}>Open shift</button></Notice>}
        {!catalog ? (catalogError && !catalogLoading
          ? <div className="catalog-state" role="alert"><strong>Products couldn’t be loaded</strong><p>{catalogError}</p><button type="button" className="button secondary" onClick={refresh}><RefreshCw size={18} />Try again</button></div>
          : <div className="catalog-state" role="status"><LoaderCircle size={22} className="spin" aria-hidden="true" /><p>Loading products…</p></div>)
        : !filtered.length ? <NoResults clear={() => { setQuery(''); setCategory('All products'); setStockOnly(false); }} /> : <><h2 className="sr-only">Products</h2><div className={`product-grid ${view === 'list' ? 'list-view' : ''}`}>{filtered.map(p => {
          const inStock = productAvailable(p, requireStockSource); const qty = productStock(p); const inCart = cart.filter(i => i.productId === p.id).reduce((n,i) => n + i.quantity,0);
          const unknown = p.type === 'variable' ? p.variations.some(v => stockUnknown(v, requireStockSource)) : stockUnknown(p, requireStockSource);
          const stockText = stockStale ? 'Stock not verified · refresh' : !inStock ? unknown && p.stockStatus !== 'outofstock' ? 'Stock unavailable' : 'Out of stock' : p.type === 'variable' && requireStockSource ? 'See option availability' : p.type !== 'variable' && unknown ? 'Backorders allowed · stock unavailable' : onBackorder(p) ? 'Available on backorder' : !p.manageStock || qty == null ? 'Stock not tracked' : config.mode === 'demo' ? `${qty} in demo stock` : `${qty} in stock`;
          return <button type="button" key={p.id} className={`product-card ${!inStock ? 'unavailable' : ''} ${inCart ? 'in-cart' : ''}`} onClick={() => selectProduct(p)} disabled={!inStock}>
            <span className="sr-only">Add to sale: </span>
            <div className="product-photo-wrap" aria-hidden="true"><ProductImage src={p.image} name={p.name} />{inCart > 0 && <span className="in-cart-tag"><Check size={14} />{inCart} in sale</span>}{!inStock && <span className="sold-out-overlay">{stockText}</span>}</div>
            <div className="product-info"><h3>{p.name}</h3><span className="product-category">{p.category}</span><div className="product-bottom"><strong>{money(p.price)}</strong>{p.type === 'variable' && <span className="variant-tag">{p.variations.length} {sizesOnly(p) ? 'sizes' : 'options'}</span>}</div><div className={`stock-caption ${!inStock || stockStale ? 'unavailable' : qty !== null && qty <= config.lowStockThreshold ? 'low' : ''}`}><span className="status-dot" aria-hidden="true" />{stockText}</div></div>
          </button>;
        })}</div></>}
        <div className="catalog-footer"><ShieldCheck size={16} aria-hidden="true" /><span>{config.mode === 'demo' ? 'Sample catalogue with illustrative demo images and stock. Nothing here changes the live shop.' : 'Inventory is owned by WooCommerce. No separate product database.'}</span><button type="button" onClick={setHelp}>Quick guide <ArrowRight size={14} /></button></div>
      </section>
      <div ref={cartPanelRef} className={`cart-panel ${mobileCart ? 'mobile-open' : ''}`} role={mobileCart ? 'dialog' : 'complementary'} aria-modal={mobileCart || undefined} aria-label="Current sale">
        <div className="cart-header"><h2>Current sale <span className="count-pill">{count}</span></h2><button type="button" className="button secondary held-button" onClick={() => setHeldOpen(true)}><Pause size={16} aria-hidden="true" /><span className="held-label">Held sales</span><span className="count-pill">{savedCarts.length}</span></button><IconButton icon={X} label="Close cart" className="mobile-only" onClick={() => setMobileCart(false)} /></div>
        <div className="cart-items" role="region" aria-label="Items in current sale" tabIndex={0}>{!cart.length ? <div className="cart-empty"><ShoppingBag size={24} aria-hidden="true" /><p>No items yet</p><span>Tap a product, search, or scan a barcode.</span></div> : cart.map(item => <div className="cart-item" key={item.key}><ProductImage src={item.image} name={item.name} /><div className="cart-item-content">
            <div className="cart-item-title"><h3>{item.name}</h3><strong>{money(priceOf(item) * item.quantity)}</strong></div>
            <p>{item.optionLabel || item.label || 'Standard'} · {money(priceOf(item))} each{priceOf(item) !== item.price && ` · price changed from ${money(item.price)}`}</p>
            {cartBackorder(item) && <p className="cart-backorder" role="status">{cartBackorder(item)}</p>}
            <div className="cart-item-bottom"><div className="quantity-control" role="group" aria-label={`Quantity of ${item.name}`}><button type="button" aria-label={`Decrease ${item.name}`} onClick={() => changeQty(item.key,-1)}><Minus size={18} /></button><span aria-live="polite">{item.quantity}</span><button type="button" aria-label={`Increase ${item.name}`} onClick={() => changeQty(item.key,1)}><Plus size={18} /></button></div><button type="button" className="cart-remove" aria-label={`Remove ${item.name}`} title="Remove from sale" onClick={() => setCart(previous => previous.filter(i => i.key !== item.key))}><Trash2 size={18} /></button></div>
          </div></div>)}</div>
        <div className="cart-bottom"><div className="cart-details" ref={cartDetailsRef} role="region" aria-label="Sale summary" tabIndex={0}>
          <div className="cart-tools"><button type="button" onClick={() => setShowNote(!showNote)} aria-expanded={showNote}><StickyNote size={18} />{note ? 'Edit note' : 'Add note'}</button><button type="button" disabled={!cart.length} onClick={hold}><Pause size={18} />Hold sale</button><button type="button" disabled={!cart.length} onClick={() => setConfirm({ title: 'Clear this sale?', body: `The ${count} ${count === 1 ? 'item' : 'items'} in this sale will be removed. No order has been created, so nothing else changes.`, label: 'Clear sale', action: () => { setCart([]); setNote(''); setBuyer({ name: '', phone: '', location: '' }); setShowBuyer(false); } })}><Trash2 size={18} />Clear</button></div>
          {showNote && <textarea className="sale-note" aria-label="Sale note" placeholder="For example: customer collecting at 4pm" value={note} maxLength={250} onChange={e => setNote(e.target.value)} />}
          {!desktop && <button type="button" className="sale-buyer-toggle" onClick={() => setShowBuyer(!showBuyer)} aria-expanded={showBuyer} aria-controls="sale-buyer"><UserRound size={18} aria-hidden="true" /><span>{buyerName || buyerPhone || buyerLocation ? [buyerName, formatPhone(buyerPhone), buyerLocation].filter(Boolean).join(' · ') : 'Add customer (optional)'}</span>{(buyerName || buyerPhone || buyerLocation) && <small>Edit</small>}</button>}
          {showBuyer && !desktop && <fieldset className="sale-buyer" id="sale-buyer"><legend>Customer (optional)</legend>
            <label htmlFor="sale-buyer-name">Name</label><input id="sale-buyer-name" className="input" value={buyer.name} maxLength={120} autoComplete="off" aria-invalid={!buyerNameValid} aria-describedby={!buyerNameValid ? 'sale-buyer-name-error' : undefined} onChange={e => setBuyer({ ...buyer, name: e.target.value })} />
            {!buyerNameValid && <small className="field-error" id="sale-buyer-name-error">Use at least two characters, or leave it blank.</small>}
            <label htmlFor="sale-buyer-phone">Phone</label><input id="sale-buyer-phone" className="input" type="tel" inputMode="tel" value={buyer.phone} maxLength={40} autoComplete="off" placeholder="024 123 4567" aria-invalid={buyerPhone === null} aria-describedby={buyerPhone === null ? 'sale-buyer-phone-error' : undefined} onChange={e => setBuyer({ ...buyer, phone: e.target.value })} />
            {buyerPhone === null && <small className="field-error" id="sale-buyer-phone-error">{phoneHint}</small>}
            <label htmlFor="sale-buyer-location">Location</label><input id="sale-buyer-location" className="input" value={buyer.location || ''} maxLength={200} autoComplete="off" placeholder="Area, street or landmark" onChange={e => setBuyer({ ...buyer, location: e.target.value })} />
            <small className="sale-buyer-hint">Saved on the receipt, the sale and the WooCommerce order.</small>
          </fieldset>}
          {config.mode !== 'demo' && <p className="total-disclaimer">{desktop ? 'Local gross amount from the approved snapshot. Woo tax treatment must be accepted before offline selling is unlocked.' : config.liveReadOnly ? 'Reference amount only. Tax and the final total have not been checked by WooCommerce.' : 'Estimated total. WooCommerce confirms the final amount before payment.'}</p>}
          {error && <Notice tone="error">{error}</Notice>}
          {writesLocked && <Notice tone="warning">{config.liveReadOnly?'This read-only catalogue cannot take payments or create orders; trading requires a separate reviewed deployment.':'Checkout is locked until the owner approves this environment.'}</Notice>}
          </div><div className="cart-checkout">
            <div className="grand-total"><span>{totalLabel} <small>· {count} {count === 1 ? 'item' : 'items'}</small></span><strong aria-live="polite">{money(total)}</strong></div>
            <button type="button" className="charge-button" onClick={checkout} disabled={checkoutDisabled} aria-describedby="charge-reason"><span>{busy ? <LoaderCircle size={20} className="spin" aria-hidden="true" /> : null}{busy ? 'Preparing order…' : config.liveReadOnly || desktop && !config.writesEnabled ? 'Checkout locked' : desktop ? 'Review offline sale' : 'Prepare order'}</span><strong>{money(total)}</strong></button>
            <p id="charge-reason" className={`cart-secure ${chargeReason ? 'reason' : ''}`}>{chargeReason ? <><Info size={14} aria-hidden="true" />{chargeReason}</> : <><ShieldCheck size={14} aria-hidden="true" />{config.mode === 'demo' ? 'Demo checkout · No real payments' : desktop ? 'Reserved stock · atomic local receipt and sync queue' : config.liveReadOnly ? 'Live catalogue only · No POS payments' : 'Payments collected outside this app'}</>}</p>
          </div>
        </div>
      </div>
    </div>
    <button type="button" className="mobile-cart-bar" inert={mobileCart} onClick={() => setMobileCart(true)}><ShoppingBag size={20} /><span>View sale · {count} {count === 1 ? 'item' : 'items'}</span><strong>{money(total)}</strong></button>
    {variantProduct && <Modal title={sizesOnly(variantProduct) ? 'Choose a size' : 'Choose an option'} onClose={() => setVariantProduct(null)} className="variant-modal ds"><div className="variant-product"><ProductImage src={variantProduct.image} name={variantProduct.name} /><div><h3>{variantProduct.name}</h3><span>{variantProduct.category}</span><strong>{money(selectedVariant?.price ?? variantProduct.price)}</strong></div></div><div className="modal-body"><div className="field-label" id="variant-option-label">{sizesOnly(variantProduct) ? 'Size' : 'Option'}</div><div className="size-options" role="group" aria-labelledby="variant-option-label">{orderedOptions(variantProduct).map(v => <button key={v.id} type="button" aria-pressed={selectedVariant?.id === v.id} disabled={!available(v, requireStockSource)} className={selectedVariant?.id === v.id ? 'selected' : ''} onClick={() => { setSelectedVariant(v); setVariantQty(1); }}><strong>{v.label}</strong><span>{optionStockText(v, requireStockSource, stockStale)}</span>{selectedVariant?.id === v.id && <Check size={16} aria-hidden="true" />}</button>)}</div><div className="variant-quantity"><span id="variant-quantity-label">Quantity</span><div className="quantity-control" role="group" aria-labelledby="variant-quantity-label"><button type="button" aria-label="Decrease quantity" disabled={variantQty <= 1} onClick={() => setVariantQty(q => q - 1)}><Minus size={18} /></button><span aria-live="polite">{variantQty}</span><button type="button" aria-label="Increase quantity" disabled={selectedVariant?.manageStock && hasKnownStock(selectedVariant) && !allowsBackorders(selectedVariant) && variantQty >= selectedVariant.stock} onClick={() => setVariantQty(q => q + 1)}><Plus size={18} /></button></div></div>{config.mode === 'demo' && <p className="field-hint">Availability shown here is demo data, not live store stock.</p>}</div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={() => setVariantProduct(null)}>Cancel</button><button type="button" className="button primary" disabled={!selectedVariant} onClick={() => { if (addLine(variantProduct,selectedVariant,variantQty)) setVariantProduct(null); }}>{selectedVariant ? <><Plus size={18} />Add to sale · {money(selectedVariant.price * variantQty)}</> : sizesOnly(variantProduct) ? 'Choose a size' : 'Choose an option'}</button></div></Modal>}
    {scanner && <Modal title="Scan a product" subtitle="Use a USB or Bluetooth scanner, or type an exact code." onClose={() => { setScanner(false); setScanValue(''); }} className="scanner-modal ds"><form onSubmit={e => { e.preventDefault(); scan(scanValue); }}><div className="modal-body"><label className="field-label" htmlFor="scan-input">Barcode or SKU</label><div className="scan-field"><ScanLine size={20} aria-hidden="true" /><input id="scan-input" className="input" autoFocus value={scanValue} onChange={e => setScanValue(e.target.value)} placeholder="For example: MT-DRESS-M" autoComplete="off" aria-describedby="scan-hint" /></div><p className="field-hint" id="scan-hint">Ready for your scanner. A matching option is added to the sale; a product with options opens the option picker.</p>{scanExample && <Notice>Try <button type="button" className="text-button" onClick={() => setScanValue(scanExample.line.barcode)}>{scanExample.line.barcode}</button> — a demo-only alias for {scanExample.product.name}{scanExample.line.label ? ` · ${scanExample.line.label}` : ''}. It is not a real product barcode.</Notice>}</div><div className="modal-footer" role="group" aria-label="Dialog actions"><button type="button" className="button secondary" onClick={() => setScanner(false)}>Cancel</button><button className="button primary" disabled={!scanValue.trim()}><Search size={18} />Find product</button></div></form></Modal>}
    {heldOpen && <Modal title="Held sales" subtitle="Saved on this device only. No order or stock change yet." onClose={() => setHeldOpen(false)} className="held-modal ds"><div className="modal-body">{!savedCarts.length ? <Empty icon={Pause} title="No held sales">Use Hold sale to pause a sale and serve the next customer.</Empty> : <ul className="held-list">{savedCarts.map((held,i) => <li className="held-sale" key={held.id}><div><strong>Sale {i + 1} · {money(held.cart.reduce((n,c) => n + priceOf(c)*c.quantity,0))}</strong><p>{(n => `${n} ${n === 1 ? 'item' : 'items'}`)(held.cart.reduce((n,c) => n + c.quantity,0))} · {heldSummary(held)}</p><small>Held at {new Date(held.created).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}{cart.length ? ' · resuming holds the current sale' : ''}</small></div><button type="button" className="button secondary" onClick={() => resumeHeld(held)}><Play size={16} />Resume</button><IconButton icon={Trash2} label="Discard held sale" onClick={() => setConfirm({ title: 'Discard this held sale?', body: `Sale ${i + 1} (${money(held.cart.reduce((n,c) => n + priceOf(c)*c.quantity,0))}) will be removed from this device. No order was created for it.`, label: 'Discard sale', action: () => setSavedCarts(previous => previous.filter(h => h.id !== held.id)) })} /></li>)}</ul>}</div></Modal>}
    {confirm && <ConfirmDialog title={confirm.title} confirmLabel={confirm.label} onCancel={() => setConfirm(null)} onConfirm={() => { confirm.action(); setConfirm(null); }}>{confirm.body}</ConfirmDialog>}
  </div>;
}
