import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, Download, PackagePlus, PackageMinus, ClipboardCheck, History, Tag, Boxes, LockKeyhole, ArrowRight, PencilLine } from 'lucide-react';
import { api, money, dateTime, authHeaders, uuid } from './api.js';
import { PageHeading, Empty, Badge, ProductImage, Modal, Notice, Spinner, TableRegion, ConfirmDialog } from './components.jsx';
import './stock-control.css';
import { usePhone } from './use-phone.js';
const ProductEditor = lazy(() => import('./ProductEditor.jsx'));

const STATUS = {
  ok: { label: 'In stock', tone: 'green' }, low: { label: 'Low stock', tone: 'amber' }, out: { label: 'Out of stock', tone: 'red' },
  untracked: { label: 'Not tracked', tone: 'neutral' }, unknown: { label: 'Needs review', tone: 'neutral' },
};
const TYPE_COPY = {
  receive: { title: 'Receive stock', verb: 'Add', icon: PackagePlus, help: 'Goods that arrived or came back. The units are added to the shared website + shop quantity.' },
  remove: { title: 'Remove stock', verb: 'Remove', icon: PackageMinus, help: 'Goods that left without a sale (damaged, lost, given out). The units are taken off the shared quantity.' },
  count: { title: 'Set counted quantity', verb: 'Set to', icon: ClipboardCheck, help: 'Replace the quantity with what is physically on the shelf. Use this after counting.' },
};
const pesewas = value => { const text = String(value ?? '').trim(); return /^\d{1,7}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : null; };

export default function StockControl({ user, notify, refreshCatalog, config }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('levels');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('all');
  const [editor, setEditor] = useState(null);
  const [priceEditor, setPriceEditor] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    try { const next = await api(`/inventory${refresh ? '?refresh=1' : ''}`); setData(next); setError(''); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const afterChange = useCallback(async () => { await load(true); refreshCatalog?.(true); }, [load, refreshCatalog]);

  const categories = useMemo(() => [...new Set((data?.lines || []).map(l => l.category))].sort(), [data]);
  // Same SKU on more than one stock line (often sizes that inherit the parent SKU).
  const skuCounts = useMemo(() => (data?.lines || []).reduce((map, l) => { if (l.sku) map.set(l.sku, (map.get(l.sku) || 0) + 1); return map; }, new Map()), [data]);
  const duplicateSku = useCallback(line => Boolean(line.sku) && skuCounts.get(line.sku) > 1, [skuCounts]);
  const duplicateCount = useMemo(() => (data?.lines || []).filter(duplicateSku).length, [data, duplicateSku]);
  const visible = useMemo(() => (data?.lines || []).filter(line =>
    (filter === 'all' || line.status === filter || (filter === 'attention' && ['low', 'out'].includes(line.status)) || (filter === 'nosku' && !line.sku) || (filter === 'dupsku' && duplicateSku(line))) &&
    (category === 'all' || line.category === category) &&
    `${line.name} ${line.label} ${line.sku}`.toLowerCase().includes(query.trim().toLowerCase())), [data, filter, category, query, duplicateSku]);

  async function exportCsv() {
    try {
      const response = await fetch('/api/inventory/export', { credentials: 'same-origin', headers: authHeaders() });
      if (!response.ok) throw new Error('Export failed. Please sign in again.');
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a'); a.href = url; a.download = `mansu-stock-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Stock list downloaded.');
    } catch (e) { notify(e.message, 'error'); }
  }

  const writes = data?.writes;
  const canWrite = Boolean(writes?.enabled) && !data?.stale && !data?.error;
  const summary = data?.summary;
  const showLevels = next => { setTab('levels'); setFilter(next); };
  const tabs = [['levels', 'Stock levels', Boxes], ['count', 'Stock count', ClipboardCheck], ['history', 'Movement history', History]];
  // Tablist keyboard: arrows, Home and End move between tabs (WAI-ARIA tabs pattern).
  function tabKey(event) {
    const index = tabs.findIndex(([id]) => id === tab);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    const id = tabs[(next + tabs.length) % tabs.length][0];
    setTab(id);
    document.getElementById(`stock-tab-${id}`)?.focus();
  }
  const attention = summary ? summary.low + summary.out : 0;
  return <div className="stock-control records-page ds">
    <PageHeading title="Stock control" description="One shared count for the website and the shop. Every change here updates WooCommerce.">
      <button className="button secondary" onClick={exportCsv} disabled={!data}><Download size={16} />Export CSV</button>
      <button className="button secondary" onClick={() => load(true)} disabled={loading}><RefreshCw size={16} className={loading ? 'spin' : ''} />Refresh</button>
    </PageHeading>
    {error && <Notice tone="error">{error} <button className="text-button" onClick={() => load(true)}>Try again</button></Notice>}
    {!data && !error ? <Spinner label="Loading stock…" /> : data && <>
      {writes && !writes.enabled && <Notice tone="warning" icon={LockKeyhole}><strong>View only.</strong> {writes.reason}</Notice>}
      {data.stale && <Notice tone="warning">Showing saved stock because WooCommerce could not be reached. Changes are disabled until a refresh succeeds.</Notice>}
      {!data.complete && <Notice tone="warning">The WooCommerce catalogue did not load completely. Totals cover the loaded products only.</Notice>}
      <div className="kpi-strip" role="group" aria-label="Stock summary">
        <button type="button" className="stat-card" onClick={() => showLevels('all')}><span className="stat-top">Units on hand</span><strong>{summary.unitsOnHand.toLocaleString()}</strong><p>{summary.stockLines} stock lines · {summary.products} products</p></button>
        <button type="button" className="stat-card" onClick={() => showLevels('all')}><span className="stat-top">Stock value (retail)</span><strong>{money(summary.retailValue)}</strong><p>Tracked units × current price</p></button>
        <button type="button" className={`stat-card ${attention ? 'attention' : ''}`} onClick={() => showLevels('attention')}><span className="stat-top">Low or out of stock</span><strong>{attention}</strong><p>{summary.out} out · {summary.low} at or below {summary.threshold}</p></button>
        <button type="button" className="stat-card" onClick={() => showLevels('untracked')}><span className="stat-top">Not tracked</span><strong>{summary.untracked + summary.unknown}</strong><p>Set a count to start tracking</p></button>
      </div>
      <div className="stock-tabs section-tabs" role="tablist" aria-label="Stock control sections" onKeyDown={tabKey}>
        {tabs.map(([id, label, Icon]) =>
          <button key={id} id={`stock-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="stock-tabpanel" tabIndex={tab === id ? 0 : -1} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}><Icon size={16} aria-hidden="true" />{label}</button>)}
      </div>
      <section className="records-panel" id="stock-tabpanel" role="tabpanel" aria-labelledby={`stock-tab-${tab}`}>
        {tab !== 'history' && <div className="table-toolbar">
          <label className="search-field compact"><Search size={18} aria-hidden="true" /><input aria-label="Search stock" placeholder="Product, option or SKU" value={query} onChange={e => setQuery(e.target.value)} /></label>
          <select className="select" aria-label="Filter by stock status" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All stock ({data.lines.length})</option>
            <option value="attention">Needs reorder ({summary.low + summary.out})</option>
            <option value="out">Out of stock ({summary.out})</option>
            <option value="low">Low stock ({summary.low})</option>
            <option value="untracked">Not tracked ({summary.untracked})</option>
            <option value="nosku">Missing SKU ({summary.missingSku})</option>
            <option value="dupsku">Duplicate SKU ({duplicateCount})</option>
          </select>
          <select className="select" aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="all">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <span className="records-count" aria-live="polite">{visible.length} {visible.length === 1 ? 'line' : 'lines'}</span>
        </div>}
        {tab === 'levels' && filter === 'dupsku' && duplicateCount > 0 && <p className="panel-note">These lines share an SKU, so a scanner or SKU search cannot tell them apart. Open <strong>Catalogue → Products</strong>, edit the product, and give each size or colour its own SKU (or press <strong>Fill SKUs</strong>).</p>}
        {tab === 'levels' && <StockLevels duplicateSku={duplicateSku} lines={visible} total={data.lines.length} canWrite={canWrite} canPrice={canWrite && writes.priceEditing && user.role === 'owner'} standing={writes?.demo ? writes.reason : ''}
          onAdjust={(line, type) => setEditor({ line, type })} onPrice={line => setPriceEditor(line)} onHistory={line => setHistoryFor(line)} onEditProduct={config?.productWritesEnabled ? line => setEditingProduct(line.productId) : null} clear={() => { setQuery(''); setFilter('all'); setCategory('all'); }} />}
        {tab === 'count' && <StockCount lines={visible} canWrite={canWrite} notify={notify} onDone={afterChange} />}
        {tab === 'history' && <MovementHistory key="all" notify={notify} />}
      </section>
    </>}
    {editor && <AdjustModal {...editor} reasons={data.reasons} labels={data.reasonLabels} onClose={() => setEditor(null)} notify={notify} onDone={afterChange} />}
    {priceEditor && <PriceModal line={priceEditor} onClose={() => setPriceEditor(null)} notify={notify} onDone={afterChange} />}
    {editingProduct && <Suspense fallback={null}><ProductEditor productId={editingProduct} config={config} notify={notify} onClose={() => setEditingProduct(null)} onSaved={afterChange} /></Suspense>}
    {historyFor && <Modal title="Stock history" subtitle={`${historyFor.name} · ${historyFor.label}`} wide className="stock-history-modal ds" onClose={() => setHistoryFor(null)}>
      <div className="modal-body"><MovementHistory line={historyFor} notify={notify} compact /></div>
      <div className="modal-footer"><button className="button secondary" onClick={() => setHistoryFor(null)}>Close</button></div>
    </Modal>}
  </div>;
}

function StockLevels({ duplicateSku, lines, total, canWrite, canPrice, standing, onAdjust, onPrice, onHistory, onEditProduct, clear }) {
  const phone = usePhone();
  const page = phone ? 50 : 100;
  const [limit, setLimit] = useState(page);
  const [sheet, setSheet] = useState(null);
  useEffect(() => setLimit(page), [lines, page]);
  if (!lines.length) return <Empty icon={Boxes} title={total ? 'No matching stock' : 'No stock lines yet'} action={total ? <button className="button secondary" onClick={clear}>Clear filters</button> : null}>{total ? 'Try another search, status or category.' : 'Refresh to load products from WooCommerce.'}</Empty>;
  const shown = lines.slice(0, limit);
  const more = lines.length > shown.length && <button className="button secondary stock-more" onClick={() => setLimit(n => n + page)}>Show {Math.min(page, lines.length - shown.length)} more</button>;
  const footer = <div className="table-footer"><span>{shown.length} of {lines.length} shown{lines.length !== total ? ` · ${total} in total` : ''}. Options that share one product quantity appear as one shared stock line.{standing ? ` ${standing}` : ''}</span>{more}</div>;
  const qty = line => line.manageStock && line.stock != null ? line.stock : '—';
  if (phone) return <>
    <ul className="stock-mobile-list" aria-label="Stock levels">{shown.map(line => {
      const state = STATUS[line.status];
      return <li key={line.key}><button type="button" className={`stock-mobile-row tone-${state.tone}`} onClick={() => setSheet(line)} aria-haspopup="dialog">
        <ProductImage src={line.image} name={line.name} />
        <span className="stock-mobile-main"><strong>{line.name}</strong><small>{line.label}{line.sku ? ` · ${line.sku}` : ''}</small>{duplicateSku(line) && <small className="error-text">Duplicate SKU</small>}</span>
        <span className="stock-mobile-qty"><strong className="stock-qty">{qty(line)}</strong><Badge dot tone={state.tone}>{state.label}</Badge></span>
      </button></li>;
    })}</ul>
    {footer}
    {sheet && <StockActionSheet line={sheet} canWrite={canWrite} canPrice={canPrice} onClose={() => setSheet(null)}
      run={fn => { setSheet(null); fn(); }} onAdjust={onAdjust} onPrice={onPrice} onHistory={onHistory} onEditProduct={onEditProduct} />}
  </>;
  return <>
    <p className="table-swipe-hint" aria-hidden="true">Scroll sideways for more columns.</p>
    <TableRegion label="Stock levels"><table className="responsive-table stock-table"><thead><tr>
      <th>Option</th><th>SKU</th><th className="right">Price</th><th className="right">In stock</th><th>Status</th><th className="right">POS sold · 30 d</th><th className="right"><span className="sr-only">Actions</span></th>
    </tr></thead>{groupByProduct(shown).map(group => {
      const first = group[0];
      // One block per product: the product is named once, its sizes/colours below.
      return <tbody key={first.key}>
        <tr className="stock-product-head"><th scope="rowgroup" colSpan={7}><div className="stock-product-title">
          <div className="table-product"><ProductImage src={first.image} name={first.name} /><div><strong>{first.name}</strong><small>{first.category}{group.length > 1 ? ` · ${group.length} options` : ''}</small></div></div>
          {onEditProduct && <button type="button" className="button quiet" onClick={() => onEditProduct(first)} aria-label={`Edit product ${first.name}`}><PencilLine size={14} aria-hidden="true" />Edit product</button>}
        </div></th></tr>
        {group.map(line => {
          const state = STATUS[line.status];
          return <tr key={line.key} className={`stock-line tone-${state.tone}`}>
            <td data-label="Option"><span className="stock-option">{line.label}</span><span className="table-primary sr-only">{line.name}</span></td>
            <td data-label="SKU" className="cell-sku"><span className="sku-cell">{line.sku || '—'}</span>{duplicateSku(line) && <small className="error-text">Duplicate SKU</small>}</td>
            <td data-label="Price" className="right cell-price">{money(line.price)}</td>
            <td data-label="In stock" className="right"><strong className="stock-qty">{qty(line)}</strong></td>
            <td data-label="Status" className="cell-status"><Badge dot tone={state.tone}>{state.label}</Badge>{line.daysOfCover != null && line.manageStock && <small className="stock-cover">About {line.daysOfCover} days left</small>}</td>
            <td data-label="POS sold · 30 d" className="right cell-sold">{line.posSold30}</td>
            <td data-label="Actions" className="cell-actions"><div className="row-actions stock-actions">
              {line.manageStock ? <>
                <button className="button secondary" disabled={!canWrite} onClick={() => onAdjust(line, 'receive')}><PackagePlus size={14} aria-hidden="true" />Receive</button>
                <button className="button quiet" disabled={!canWrite || !(line.stock > 0)} onClick={() => onAdjust(line, 'remove')}>Remove</button>
                <button className="button quiet" disabled={!canWrite} onClick={() => onAdjust(line, 'count')}>Count</button>
              </> : <button className="button secondary" disabled={!canWrite || line.status === 'unknown'} onClick={() => onAdjust(line, 'count')}><ClipboardCheck size={14} aria-hidden="true" />Start tracking</button>}
              {canPrice && line.priceEditable && <button className="button quiet" onClick={() => onPrice(line)}>Price</button>}
              <button className="button quiet" onClick={() => onHistory(line)}>History</button>
            </div></td>
          </tr>;
        })}
      </tbody>;
    })}</table></TableRegion>
    {footer}
  </>;
}

// Consecutive lines of the same product (the list is sorted by product).
function groupByProduct(lines) {
  const groups = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last && last[0].productId === line.productId) last.push(line); else groups.push([line]);
  }
  return groups;
}

// Phone: one tap on a row opens the actions for that item.
function StockActionSheet({ line, canWrite, canPrice, onClose, run, onAdjust, onPrice, onHistory, onEditProduct }) {
  const state = STATUS[line.status];
  return <Modal title={line.name} subtitle={`${line.label}${line.sku ? ` · ${line.sku}` : ''}`} onClose={onClose} className="action-sheet ds">
    <div className="modal-body">
      <dl className="stock-sheet-summary"><div><dt>In stock</dt><dd className={`stock-qty tone-${state.tone}`}>{line.manageStock && line.stock != null ? line.stock : '—'}</dd></div><div><dt>Price</dt><dd>{money(line.price)}</dd></div><div><dt>Status</dt><dd><Badge dot tone={state.tone}>{state.label}</Badge></dd></div></dl>
      <div className="action-sheet-buttons">
        {line.manageStock ? <>
          <button className="button secondary" disabled={!canWrite} onClick={() => run(() => onAdjust(line, 'receive'))}><PackagePlus size={18} aria-hidden="true" />Receive stock</button>
          <button className="button secondary" disabled={!canWrite || !(line.stock > 0)} onClick={() => run(() => onAdjust(line, 'remove'))}><PackageMinus size={18} aria-hidden="true" />Remove stock</button>
          <button className="button secondary" disabled={!canWrite} onClick={() => run(() => onAdjust(line, 'count'))}><ClipboardCheck size={18} aria-hidden="true" />Count</button>
        </> : <button className="button secondary" disabled={!canWrite || line.status === 'unknown'} onClick={() => run(() => onAdjust(line, 'count'))}><ClipboardCheck size={18} aria-hidden="true" />Start tracking</button>}
        {canPrice && line.priceEditable && <button className="button secondary" onClick={() => run(() => onPrice(line))}><Tag size={18} aria-hidden="true" />Change price</button>}
        <button className="button secondary" onClick={() => run(() => onHistory(line))}><History size={18} aria-hidden="true" />History</button>
        {onEditProduct && <button className="button secondary" onClick={() => run(() => onEditProduct(line))}><PencilLine size={18} aria-hidden="true" />Edit product</button>}
      </div>
    </div>
  </Modal>;
}

function AdjustModal({ line, type: initialType, reasons, labels, onClose, notify, onDone }) {
  const [type, setType] = useState(initialType);
  const [quantity, setQuantity] = useState(initialType === 'count' && line.stock != null ? String(line.stock) : '');
  const [reason, setReason] = useState(reasons[initialType][0]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key] = useState(uuid);
  // After an unconfirmed write, the same request key can only finish that
  // exact change, so the inputs are locked until the window is closed.
  const [unsure, setUnsure] = useState(false);
  const untracked = !line.manageStock;
  const qty = /^\d{1,7}$/.test(quantity.trim()) ? Number(quantity) : null;
  const current = line.stock ?? 0;
  const result = qty == null ? null : type === 'count' ? qty : type === 'receive' ? current + qty : current - qty;
  const invalid = qty == null || (type !== 'count' && qty < 1) || result < 0;
  function choose(next) { setType(next); setReason(reasons[next][0]); setError(''); if (next === 'count') setQuantity(line.stock != null ? String(line.stock) : ''); else setQuantity(''); }
  async function submit(event) {
    event.preventDefault();
    if (invalid || busy) return;
    setBusy(true); setError('');
    try {
      const res = await api('/inventory/adjust', { method: 'POST', body: { key, productId: line.productId, variationId: line.variationId, type, quantity: qty, reason, note: note.trim(),
        expectedStock: line.manageStock ? line.stock : null, enableTracking: untracked } });
      const m = res.movement;
      notify(m.written === false ? `Count confirmed: ${line.name} still has ${m.after}.` : `${line.name}: stock ${m.before ?? 'untracked'} → ${m.after}. Website and shop updated.`);
      onClose(); onDone();
    } catch (e) { setError(e.message); if (e.code === 'INVENTORY_UNCERTAIN') setUnsure(true); }
    finally { setBusy(false); }
  }
  const copy = TYPE_COPY[type];
  const fieldLabel = type === 'count' ? 'Counted quantity' : `Units to ${type === 'receive' ? 'add' : 'remove'}`;
  return <Modal title={copy.title} subtitle={`${line.name} · ${line.label}`} onClose={onClose} busy={busy} className="stock-adjust-modal ds">
    <form onSubmit={submit}><div className="modal-body">
      {!untracked && <div className="stock-type-switch" role="group" aria-label="Type of change">
        {Object.entries(TYPE_COPY).map(([id, c]) => <button type="button" key={id} aria-pressed={type === id} className={type === id ? 'selected' : ''} onClick={() => choose(id)} disabled={busy || unsure || (id === 'remove' && !(line.stock > 0))}><c.icon size={16} aria-hidden="true" />{c.title.split(' ')[0]}</button>)}
      </div>}
      <p className="stock-adjust-help">{untracked ? 'WooCommerce is not counting this item yet. Enter the quantity on hand to start tracking it on the website and in the shop.' : copy.help}</p>
      <div className="stock-preview" aria-live="polite"><div><span>Now</span><strong>{line.manageStock ? line.stock : '—'}</strong></div><ArrowRight size={20} aria-hidden="true" /><div><span>After</span><strong className={result != null && result <= 0 ? 'danger' : ''}>{result ?? '—'}</strong></div></div>
      <div className="stock-fields">
        <div className="field"><label className="field-label" htmlFor="stock-adjust-qty">{fieldLabel}</label><input id="stock-adjust-qty" className="input stock-qty-input" inputMode="numeric" autoFocus required value={quantity} onChange={e => setQuantity(e.target.value.replace(/[^\d]/g, ''))} disabled={busy || unsure} /></div>
        {type !== 'count' && <div className="field"><label className="field-label" htmlFor="stock-adjust-reason">Reason</label><select id="stock-adjust-reason" className="select" value={reason} onChange={e => setReason(e.target.value)} disabled={busy || unsure}>{reasons[type].map(r => <option key={r} value={r}>{labels[r]}</option>)}</select></div>}
      </div>
      <div className="field"><label className="field-label" htmlFor="stock-adjust-note">Note</label><input id="stock-adjust-note" className="input" maxLength={200} placeholder={type === 'receive' ? 'e.g. supplier invoice number' : 'e.g. water damage on rail B'} value={note} onChange={e => setNote(e.target.value)} disabled={busy} /></div>
      {result != null && result < 0 && <Notice tone="error">You cannot remove more than the {current} in stock.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
    </div><div className="modal-footer" role="group" aria-label="Stock change actions">
      <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="button primary" disabled={busy || invalid}>{busy ? 'Saving…' : untracked ? 'Start tracking' : `${copy.verb} ${type === 'count' ? (qty ?? '') : qty ?? ''}`.trim()}</button>
    </div></form>
  </Modal>;
}

function PriceModal({ line, onClose, notify, onDone }) {
  const [regular, setRegular] = useState((line.price / 100).toFixed(2));
  const [sale, setSale] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key] = useState(uuid);
  const regularCents = pesewas(regular);
  const saleCents = sale.trim() === '' ? null : pesewas(sale);
  const invalid = !regularCents || (sale.trim() !== '' && (saleCents == null || saleCents >= regularCents));
  async function submit(event) {
    event.preventDefault();
    if (invalid || busy) return;
    setBusy(true); setError('');
    try {
      await api('/inventory/price', { method: 'POST', body: { key, productId: line.productId, variationId: line.variationId, regularPrice: (regularCents / 100).toFixed(2), salePrice: saleCents == null ? '' : (saleCents / 100).toFixed(2), note: note.trim() } });
      notify(`${line.name}: price updated on the website and in the POS.`);
      onClose(); onDone();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <Modal title="Change retail price" subtitle={`${line.name} · ${line.label}`} onClose={onClose} busy={busy} className="price-modal ds">
    <form onSubmit={submit}><div className="modal-body">
      <dl className="price-facts"><div><dt>Current selling price</dt><dd>{money(line.price)}</dd></div><div><dt>Option SKU</dt><dd>{line.sku || 'No SKU'}</dd></div></dl>
      <div className="field"><label className="field-label" htmlFor="retail-price-input">Regular price</label><div className="money-field"><span aria-hidden="true">GH₵</span><input id="retail-price-input" className="input" inputMode="decimal" required aria-describedby="retail-price-hint" value={regular} onChange={e => setRegular(e.target.value)} disabled={busy} /></div>
        <p className="field-hint" id="retail-price-hint">Shows on the website and at the till straight away. Wholesale prices and past sales do not change.</p></div>
      <div className="field"><label className="field-label" htmlFor="sale-price-input">Sale price</label><div className="money-field"><span aria-hidden="true">GH₵</span><input id="sale-price-input" className="input" inputMode="decimal" aria-describedby="sale-price-hint" aria-invalid={Boolean(sale.trim() !== '' && saleCents != null && regularCents && saleCents >= regularCents) || undefined} value={sale} onChange={e => setSale(e.target.value)} disabled={busy} /></div>
        <p className="field-hint" id="sale-price-hint">Leave blank for no sale price.</p></div>
      <div className="field"><label className="field-label" htmlFor="price-note-input">Note</label><input id="price-note-input" className="input" maxLength={200} value={note} onChange={e => setNote(e.target.value)} disabled={busy} /></div>
      {sale.trim() !== '' && saleCents != null && regularCents && saleCents >= regularCents && <Notice tone="error">The sale price must be lower than the regular price.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
    </div><div className="modal-footer" role="group" aria-label="Price actions">
      <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="button primary" disabled={busy || invalid}>{busy ? 'Saving…' : 'Save price'}</button>
    </div></form>
  </Modal>;
}

function StockCount({ lines, canWrite, notify, onDone }) {
  const [counts, setCounts] = useState({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [key, setKey] = useState(uuid);
  const [confirming, setConfirming] = useState(false);
  const countable = lines.filter(l => l.status !== 'unknown');
  const entered = countable.filter(l => /^\d{1,7}$/.test(counts[l.key] ?? ''));
  const differences = entered.filter(l => Number(counts[l.key]) !== (l.manageStock ? l.stock : null));
  function review() {
    if (!entered.length || busy) return;
    if (entered.length > 200) { notify('Submit at most 200 lines at a time. Filter by category to split the count.', 'error'); return; }
    setConfirming(true);
  }
  async function submit() {
    setConfirming(false);
    if (!entered.length || busy) return;
    setBusy(true);
    try {
      const res = await api('/inventory/count', { method: 'POST', body: { key, note: note.trim(), lines: entered.map(l => ({ productId: l.productId, variationId: l.variationId,
        counted: Number(counts[l.key]), expectedStock: l.manageStock ? l.stock : null, enableTracking: !l.manageStock })) } });
      setResults(res);
      setCounts(previous => { const next = { ...previous }; res.results.filter(r => r.ok).forEach(r => { delete next[`${r.productId}:${r.variationId}`]; }); return next; });
      setKey(uuid());
      notify(res.failed ? `${res.applied} saved, ${res.failed} need attention.` : `Stock count saved for ${res.applied} ${res.applied === 1 ? 'line' : 'lines'}.`, res.failed ? 'error' : 'success');
      onDone();
    } catch (e) { notify(e.message, 'error'); }
    finally { setBusy(false); }
  }
  const failures = results?.results.filter(r => !r.ok) || [];
  return <>
    <div className="panel-heading"><div><h2>Count the shelves</h2><p>Type what you physically count. Leave a line empty to skip it. Only lines that differ change WooCommerce.</p></div>
      <span className="records-count" aria-live="polite">{entered.length} counted · {differences.length} different</span></div>
    {failures.length > 0 && <div className="stock-count-failures"><Notice tone="warning"><strong>{failures.length} {failures.length === 1 ? 'line was' : 'lines were'} not saved.</strong> Refresh, re-check the shelf and enter them again.<ul>{failures.map(f => { const l = lines.find(x => x.productId === f.productId && x.variationId === f.variationId); return <li key={`${f.productId}:${f.variationId}`}><strong>{l ? `${l.name} · ${l.label}` : `#${f.productId}`}</strong> — {f.error}</li>; })}</ul></Notice></div>}
    {!countable.length ? <Empty icon={ClipboardCheck} title="Nothing to count">Change the search or filters above.</Empty> :
      <TableRegion label="Stock count sheet"><table className="responsive-table stock-table count-table"><thead><tr><th>Product</th><th>Option</th><th>SKU</th><th className="right">System</th><th className="right">Counted</th><th className="right">Difference</th></tr></thead><tbody>
        {countable.map(line => {
          const value = counts[line.key] ?? '';
          const valid = /^\d{1,7}$/.test(value);
          const diff = valid ? Number(value) - (line.manageStock ? line.stock ?? 0 : 0) : null;
          return <tr key={line.key} className={valid && diff !== 0 ? 'count-changed' : ''}>
            <td data-label="Product" className="cell-product"><strong className="table-primary">{line.name}</strong></td>
            <td data-label="Option" className="cell-option">{line.label}</td>
            <td data-label="SKU" className="cell-sku"><span className="sku-cell">{line.sku || '—'}</span></td>
            <td data-label="System" className="right cell-system">{line.manageStock ? line.stock : 'Not tracked'}</td>
            <td data-label="Counted" className="right cell-counted"><input className="input count-input" inputMode="numeric" aria-label={`Counted quantity for ${line.name} ${line.label}`} value={value} disabled={!canWrite || busy}
              onChange={e => setCounts(previous => ({ ...previous, [line.key]: e.target.value.replace(/[^\d]/g, '') }))} /></td>
            <td data-label="Difference" className="right cell-diff">{diff == null ? '' : <strong className={diff > 0 ? 'positive' : diff < 0 ? 'negative' : ''}>{diff > 0 ? `+${diff}` : diff}</strong>}</td>
          </tr>;
        })}
      </tbody></table></TableRegion>}
    <div className="stock-count-footer">
      <input className="input" maxLength={200} placeholder="e.g. Saturday full count, rail A" aria-label="Count note" value={note} onChange={e => setNote(e.target.value)} disabled={!canWrite || busy} />
      <button className="button secondary" onClick={() => setCounts({})} disabled={busy || !entered.length}>Clear</button>
      <button className="button primary" onClick={review} disabled={!canWrite || busy || !entered.length}>{busy ? 'Saving…' : `Save count (${entered.length})`}</button>
    </div>
    <p className="stock-count-hint">If someone buys an item on the website while you count, that line is refused instead of overwritten. Re-check it and enter it again.</p>
    {confirming && <ConfirmDialog title={`Save ${entered.length} counted ${entered.length === 1 ? 'line' : 'lines'}?`} confirmLabel="Save count" cancelLabel="Keep counting" onCancel={() => setConfirming(false)} onConfirm={submit}>
      {differences.length ? `${differences.length} ${differences.length === 1 ? 'line changes' : 'lines change'} the website and shop quantity. The rest are recorded as confirmed.` : 'Every counted line matches the system. They are recorded as confirmed and no quantity changes.'}
    </ConfirmDialog>}
  </>;
}

function MovementHistory({ line, notify, compact = false }) {
  const [rows, setRows] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const params = line ? `productId=${line.productId}${line.variationId ? `&variationId=${line.variationId}` : ''}&` : '';
  const loadPage = useCallback(async (before) => {
    setBusy(true);
    try {
      const res = await api(`/inventory/movements?${params}limit=50${before ? `&before=${before}` : ''}`);
      setRows(previous => before ? [...(previous || []), ...res.movements] : res.movements);
      setCursor(res.nextCursor); setHasMore(res.hasMore); setNotice(res.notice);
    } catch (e) { notify(e.message, 'error'); setRows(previous => previous || []); }
    finally { setBusy(false); }
  }, [params, notify]);
  useEffect(() => { loadPage(); }, [loadPage]);
  if (!rows) return <Spinner label="Loading movements…" />;
  const body = !rows.length ? <Empty icon={History} title="No stock movements yet">Deliveries, write-offs, counts, price changes and POS sales appear here.</Empty> :
    <TableRegion label="Stock movements"><table className="responsive-table stock-table movement-table"><thead><tr><th>When</th>{!line && <th>Product</th>}<th>Change</th><th className="right">Qty</th><th className="right">Stock after</th><th>By</th></tr></thead><tbody>
      {rows.map(m => <tr key={m.id}>
        <td data-label="When" className="cell-date">{dateTime(m.at)}</td>
        {!line && <td data-label="Product" className="cell-product"><strong className="table-primary">{m.name}</strong><small>{m.label}{m.sku ? ` · ${m.sku}` : ''}</small></td>}
        <td data-label="Change" className="cell-change"><Badge tone={m.source === 'pos_sale' ? 'neutral' : m.type === 'price' ? 'neutral' : m.status === 'stock_failed' || m.status === 'stock_uncertain' ? 'red' : m.delta > 0 ? 'green' : m.delta < 0 ? 'amber' : 'neutral'}>{movementLabel(m)}</Badge>{m.note && <small className="movement-note">{m.note}</small>}{m.error && <small className="error-text">{m.error}</small>}</td>
        <td data-label="Qty" className="right cell-delta">{m.type === 'price' ? priceChange(m) : m.delta == null ? '—' : m.delta > 0 ? `+${m.delta}` : m.delta}</td>
        <td data-label="Stock after" className="right cell-after">{m.type === 'price' || m.after == null ? '—' : `${m.before ?? '—'} → ${m.after}`}</td>
        <td data-label="By" className="cell-by">{m.by}</td>
      </tr>)}
    </tbody></table></TableRegion>;
  return <div className={compact ? 'movement-compact' : 'movement-panel'}>
    {!compact && <div className="panel-heading"><div><h2>Movement history</h2><p>Every stock change made from the POS, plus POS sales.</p></div><button className="button secondary" onClick={() => loadPage()} disabled={busy}><RefreshCw size={16} aria-hidden="true" className={busy ? 'spin' : ''} />Refresh</button></div>}
    {body}
    {(notice || hasMore) && <div className="table-footer"><span>{notice}</span>{hasMore && <button className="button secondary" onClick={() => loadPage(cursor)} disabled={busy}>{busy ? 'Loading…' : 'Load older'}</button>}</div>}
  </div>;
}
function movementLabel(m) {
  if (m.source === 'pos_sale') return m.reasonLabel;
  if (m.type === 'price') return 'Price change';
  if (m.status === 'stock_failed') return 'Change failed';
  if (m.status === 'stock_uncertain') return 'Unconfirmed — check stock';
  if (m.type === 'count') return m.delta === 0 ? 'Count confirmed' : 'Stock count';
  return m.reasonLabel || (m.type === 'receive' ? 'Received' : 'Removed');
}
function priceChange(m) {
  const show = p => p?.sale ? `${p.sale} (sale)` : p?.regular || '—';
  return `${show(m.before)} → ${show(m.after)}`;
}
