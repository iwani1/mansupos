import { demoProducts, demoLine, SNAPSHOT_DATE } from './demo-catalog.js';
import { fetchLiveCatalog, freshLine } from './woocommerce.js';
import { AppError, RemoteError } from './errors.js';

// How long a loaded catalogue is used without asking Woo again, and when an
// older copy must be shown as "not current" (which blocks checkout in the UI).
// A full reload of the shop is hundreds of WooCommerce requests; reloading it
// every 30 seconds made the shop's host flag the traffic as a DDoS
// (2026-12-22). Checkout re-reads every line from WooCommerce, so a catalogue
// a few minutes old never sells against wrong stock.
const FRESH_MS = 5 * 60000;
// A till's forced reload (Refresh button, reconnect; force === 'till') is
// skipped when the saved copy is younger than this, so repeated taps cannot
// flood the shop either. Owner audit reads (force === true) always reload.
const FORCE_MIN_MS = 60000;
const STALE_MS = 15 * 60000;
export const WARM_MS = 5 * 60000;
// A full reload of a large store can itself take 10+ minutes, so the saved
// copy can pass STALE_MS while the next reload is still running. Checkout
// re-reads every line from WooCommerce, so selling continues from a copy
// that is "behind" but still being updated, up to this limit.
const MAX_BEHIND_MS = 60 * 60000;
const age = cache => { const t = new Date(cache?.fetchedAt).getTime(); return Number.isFinite(t) ? Date.now() - t : Infinity; };

export class Catalog {
  constructor(db, api, config, logger = null) {
    this.db = db; this.api = api; this.config = config; this.logger = logger; this.cache = null; this.refreshing = null;
    // Start from the last saved catalogue after a restart instead of making
    // the first visitor wait for a full reload of a large store.
    if (config.mode !== 'demo' && config.configured) {
      try {
        const row = db.prepare('SELECT payload FROM catalog_cache WHERE id=1').get();
        const saved = row ? JSON.parse(row.payload) : null;
        if (saved && Array.isArray(saved.products) && saved.fetchedAt) this.cache = { ...saved, stale: false, error: undefined };
      } catch { this.cache = null; }
    }
  }
  demo() {
    const stocks = new Map(this.db.prepare('SELECT * FROM demo_stock').all().map(row => [row.line_key, row.stock]));
    let added;
    try { added = JSON.parse(this.db.prepare("SELECT value FROM app_meta WHERE key='demo_product_store'").get()?.value || '{}').products || []; } catch { added = []; }
    return [...demoProducts, ...added].map(p => ({ ...p,
      stock: p.type === 'simple' ? stocks.get(`${p.id}:0`) : null,
      stockStatus: p.type === 'simple' && stocks.get(`${p.id}:0`) <= 0 ? 'outofstock' : 'instock',
      variations: p.variations.map(v => { const stock = stocks.get(`${p.id}:${v.id}`); return { ...v, stock, stockStatus: stock <= 0 ? 'outofstock' : 'instock' }; }),
    }));
  }
  refresh() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const started = Date.now();
      try {
        const result = await fetchLiveCatalog(this.api);
        this.logger?.info?.({ msg: 'catalog.refresh_done', ms: Date.now() - started, products: result.products.length });
        this.cache = { ...result, isDemo: false, stale: false };
        this.lastError = null;
        this.db.prepare('INSERT INTO catalog_cache(id,payload,updated_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at').run(JSON.stringify(this.cache), result.fetchedAt);
        return this.cache;
      } catch (error) {
        this.lastError = error;
        this.logger?.warn?.({ msg: 'catalog.refresh_failed', status: error.status || null, reason: String(error.message || error).slice(0, 200) });
        const cached = this.cache || (() => { const row = this.db.prepare('SELECT payload FROM catalog_cache WHERE id=1').get(); return row ? JSON.parse(row.payload) : null; })();
        if (cached) return { ...cached, stale: true, refreshFailed: true, failureReason: String(error.message || '').slice(0, 200),
          error: 'Refresh failed. Showing cached stock; checkout uses fresh WooCommerce availability.' };
        throw error;
      } finally { this.refreshing = null; }
    })();
    return this.refreshing;
  }
  // `maxWaitMs` bounds how long a screen request waits for Woo. If a refresh
  // takes longer (large store), the saved catalogue is returned and the
  // refresh keeps running in the background; checkout still re-reads every
  // line from WooCommerce before creating or paying an order.
  async get(force = false, { maxWaitMs = null } = {}) {
    if (this.config.mode === 'demo') return { products: this.demo(), source: 'public-product-snapshot', fetchedAt: SNAPSHOT_DATE, isDemo: true, complete: false, unsupported: 0 };
    if (!this.config.configured) {
      const cached = this.db.prepare('SELECT * FROM catalog_cache WHERE id=1').get();
      if (cached) return { ...JSON.parse(cached.payload), stale: true, error: 'Credentials missing; showing the last saved catalogue. Checkout is disabled.' };
      return { products: [], source: 'woocommerce', fetchedAt: null, complete: false, error: 'Configure WooCommerce API credentials on the server to load the catalogue.' };
    }
    if (this.cache && !this.cache.stale && !this.cache.expired && age(this.cache) < (!force ? FRESH_MS : force === 'till' ? FORCE_MIN_MS : 0)) return this.cache;
    const pending = this.refresh();
    if (maxWaitMs == null) return pending;
    pending.catch(() => {}); // A background failure is reported on the next request.
    // With a saved copy, only wait briefly: a small store refreshes within
    // this window, a large one keeps serving the saved copy meanwhile.
    const wait = this.cache ? Math.min(maxWaitMs, 4000) : maxWaitMs;
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), wait); timer.unref?.(); });
    const done = await Promise.race([pending, timeout]).finally(() => clearTimeout(timer));
    if (done) return done;
    if (!this.cache) throw new RemoteError('The WooCommerce catalogue is still loading (large store). Wait a minute, then try again.', 503);
    const behind = age(this.cache) > STALE_MS;
    // Behind but still updating is not a fault. Only a copy past the limit,
    // or one whose last reload failed, is shown as not current.
    const old = behind && (age(this.cache) > MAX_BEHIND_MS || Boolean(this.lastError));
    return { ...this.cache, expired: undefined, refreshing: true, behind, stale: old,
      ...(old ? { error: 'The saved catalogue is out of date and an update from WooCommerce is still loading. Wait a minute, then refresh.' } : {}) };
  }
  async lines(items) {
    const catalog = this.config.mode === 'demo' ? { products: this.demo() } : await this.get();
    return items.map(item => {
      if (this.config.mode === 'demo') {
        const p = catalog.products.find(p => p.id === item.productId);
        if (!p) throw new AppError('Product not found. Refresh the catalogue.', 404);
        return { ...demoLine(p, item.variationId), quantity: item.quantity, stockKey: `${item.productId}:${item.variationId || 0}` };
      }
      const p = catalog.products.find(p => p.id === item.productId);
      const v = p?.variations.find(v => v.id === item.variationId);
      if (!p || (p.type === 'variable' && !v)) throw new AppError('Product or variation not found. Refresh the catalogue.', 404);
      const source = v || p;
      return { ...source, key: `${p.id}:${v?.id || 0}`, stockKey: v?.stockSource === 'parent' ? `${p.id}:0` : `${p.id}:${v?.id || 0}`, productId: p.id, variationId: v?.id || 0, name: p.name, label: v?.label || '', quantity: item.quantity, parentStockStatus: v ? p.stockStatus : undefined, soldIndividually: p.soldIndividually };
    });
  }
  async fresh(items) {
    if (this.config.mode === 'demo') return this.lines(items);
    const lines = [];
    for (const item of items) lines.push({ ...await freshLine(this.api, item.productId, item.variationId), quantity: item.quantity });
    return lines;
  }
  // Background refresh so the saved copy never goes past STALE_MS while the
  // till sits idle (overnight, quiet hours). Without it, the first screen
  // after a quiet spell shows "Connection review" while a large store reloads.
  warm() {
    if (this.config.mode === 'demo' || !this.config.configured || this.refreshing) return null;
    if (this.cache && !this.cache.expired && age(this.cache) < WARM_MS) return null;
    return this.refresh().catch(() => null);
  }
  // Mark the saved copy as out of date (after a sale or stock change) without
  // discarding it, so a large catalogue is not reloaded from scratch.
  invalidate() { if (this.cache) this.cache = { ...this.cache, expired: true }; }
  // Show a product created/edited from the POS straight away (newest first).
  upsertProduct(product) {
    if (!this.cache?.products) return;
    const others = this.cache.products.filter(p => p.id !== product.id);
    this.cache = { ...this.cache, products: this.cache.products.some(p => p.id === product.id)
      ? this.cache.products.map(p => p.id === product.id ? product : p) : [product, ...others] };
  }
  removeProduct(productId) {
    if (this.cache?.products) this.cache = { ...this.cache, products: this.cache.products.filter(p => p.id !== productId) };
  }
  // Reflect a confirmed WooCommerce stock/price write in the saved copy now.
  patchLine(productId, variationId, { stock, price } = {}) {
    if (!this.cache?.products) return;
    const status = value => value > 0 ? 'instock' : 'outofstock';
    this.cache = { ...this.cache, products: this.cache.products.map(p => {
      if (p.id !== productId) return p;
      if (!variationId) {
        const next = { ...p, ...(stock != null ? { stock, manageStock: true, stockSource: p.type === 'variable' ? p.stockSource : 'product', stockStatus: status(stock) } : {}), ...(price != null && p.type !== 'variable' ? { price } : {}) };
        if (stock != null && p.type === 'variable') next.variations = p.variations.map(v => v.stockSource === 'parent' ? { ...v, stock, stockStatus: status(stock) } : v);
        return next;
      }
      return { ...p, variations: p.variations.map(v => v.id !== variationId ? v : { ...v,
        ...(stock != null ? { stock, manageStock: true, stockSource: 'variation', stockStatus: status(stock) } : {}), ...(price != null ? { price } : {}) }) };
    }) };
  }
}

export function validateAvailability(lines) {
  const grouped = new Map();
  const soldIndividually = new Map();
  for (const line of lines) {
    if (!line.purchasable) throw new AppError(`${line.name} is not available for sale.`, 409);
    if (line.parentStockStatus === 'outofstock') throw new AppError(`${line.name} is out of stock at the parent product level.`, 409, 'INSUFFICIENT_STOCK');
    if (line.stockSource === 'unknown') throw new AppError(`Stock ownership for ${line.name} could not be confirmed. Refresh and review WooCommerce before selling.`, 409, 'STOCK_UNAVAILABLE');
    if (line.stockStatus === 'outofstock') throw new AppError(`Not enough stock for ${line.name}${line.label ? ` (${line.label})` : ''}. Refresh and adjust the cart.`, 409, 'INSUFFICIENT_STOCK');
    if (line.soldIndividually) {
      const quantity = (soldIndividually.get(line.productId)?.quantity || 0) + line.quantity;
      soldIndividually.set(line.productId, { quantity, line });
    }
    if (line.manageStock) grouped.set(line.stockKey, (grouped.get(line.stockKey) || 0) + line.quantity);
  }
  for (const { line, quantity } of soldIndividually.values()) {
    if (quantity > 1) throw new AppError(`${line.name} can only be sold one at a time.`, 409);
  }
  // Check each member against the whole stock pool. This also handles differing
  // statuses, policies, or snapshots without the last variation overriding the rest.
  for (const line of lines) {
    const allowsBackorders = typeof line.backordersAllowed === 'boolean' ? line.backordersAllowed : ['yes', 'notify'].includes(line.backorders);
    if (!line.manageStock || allowsBackorders) continue;
    if (line.stock == null || !Number.isFinite(Number(line.stock))) throw new AppError(`Stock quantity for ${line.name} could not be confirmed. Refresh and review WooCommerce before selling.`, 409, 'STOCK_UNAVAILABLE');
    if (grouped.get(line.stockKey) > Number(line.stock)) throw new AppError(`Not enough stock for ${line.name}${line.label ? ` (${line.label})` : ''}. Refresh and adjust the cart.`, 409, 'INSUFFICIENT_STOCK');
  }
}
