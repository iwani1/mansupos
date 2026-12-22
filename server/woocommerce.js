import { RemoteError } from './errors.js';

const SAFE_RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export class WooCommerce {
  constructor(config, fetchImpl = fetch, logger = null) { this.config = config; this.fetch = fetchImpl; this.logger = logger; }
  async request(resource, { method = 'GET', body, query = {}, allowMissing = false } = {}) {
    if (!this.config.configured) throw new RemoteError('WooCommerce credentials are not configured. The demo remains available.', 503);
    const url = new URL(`${this.config.storeUrl}/wp-json/wc/v3/${resource}`);
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    const idempotent = method === 'GET' || method === 'HEAD';
    const attempts = idempotent ? 3 : 1;
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this.once(url, { method, body, allowMissing });
      } catch (error) {
        lastError = error;
        if (!idempotent || attempt === attempts || !error.retryable) throw error;
        const delay = Math.min(2000, 250 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 100);
        this.logger?.warn({ msg: 'woocommerce.read_retry', resource, attempt, delay });
        await sleep(delay);
      }
    }
    throw lastError;
  }
  async once(url, { method, body, allowMissing }) {
    // A catalogue pilot is deliberately narrower than a generic Woo Read key:
    // do not fetch customer orders even if someone restores a foreign ledger.
    if (this.config.liveReadOnly) {
      const target = new URL(url);
      if (!['GET', 'HEAD'].includes(method) || target.origin !== this.config.storeUrl ||
        !/^\/wp-json\/wc\/v3\/products(?:\/[1-9]\d*(?:\/variations(?:\/[1-9]\d*)?)?)?$/.test(target.pathname)) {
        throw new RemoteError('Live catalogue pilot permits WooCommerce product reads only. No order request was sent.', 403);
      }
    }
    // Defence in depth: a future caller must not bypass the checkout-service
    // gate and mutate WooCommerce from demo or locked staging/live deployments.
    if (!['GET', 'HEAD'].includes(method) && (!this.config.writesEnabled || this.config.onlineBridgeEnabled)) {
      throw new RemoteError('WooCommerce writes are locked for this POS instance. No order or stock change was attempted.', 403);
    }
    let response;
    try {
      response = await this.fetch(url, {
        method, redirect: 'error',
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.config.consumerKey}:${this.config.consumerSecret}`).toString('base64')}`,
          'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'MansuPOS/1.1',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      const error = new RemoteError('The store could not be reached. No automatic checkout retry was made; reconcile the sale before trying again.', 502, method !== 'GET');
      error.retryable = method === 'GET';
      throw error;
    }
    if (allowMissing && response.status === 404) return null;
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : null; } catch {
      const error = new RemoteError('The store returned an unexpected response. Check the WooCommerce URL and server configuration.', 502, method !== 'GET');
      error.retryable = false;
      throw error;
    }
    if (!response.ok) {
      // An upstream 401/403 is not a POS session failure. Return a gateway
      // error so the browser does not sign out an otherwise valid staff user.
      if (response.status === 401 || response.status === 403) throw new RemoteError('WooCommerce denied access. Check the API key permissions and server configuration.', 502);
      if (response.status === 404) throw new RemoteError('The WooCommerce REST endpoint was not found. Check the store URL and permalink settings.', 502);
      const error = new RemoteError(`WooCommerce rejected the request (HTTP ${response.status}). Review the order in WooCommerce before retrying.`, 502, method !== 'GET' && response.status >= 500);
      error.retryable = method === 'GET' && SAFE_RETRY_STATUS.has(response.status);
      // Woo's own short reason (e.g. a duplicate SKU) for product forms. Plain text only.
      error.wooStatus = response.status;
      error.wooCode = typeof data?.code === 'string' ? data.code.slice(0, 80) : '';
      error.wooMessage = typeof data?.message === 'string' ? data.message.replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').trim().slice(0, 200) : '';
      error.wooData = data?.data && typeof data.data === 'object' ? { resourceId: Number(data.data.resource_id) || null } : null;
      throw error;
    }
    const totalHeader = response.headers.get('x-wp-total');
    const pagesHeader = response.headers.get('x-wp-totalpages') ?? response.headers.get('x-wp-total-pages');
    const total = Number(totalHeader ?? 0);
    // WordPress/WooCommerce uses X-WP-TotalPages (no hyphen before Pages).
    // Infer a minimum from X-WP-Total if a proxy drops or misreports that header.
    const reportedPages = Number(pagesHeader ?? 1);
    const perPage = Number(url.searchParams.get('per_page'));
    const minimumPages = Number.isSafeInteger(total) && Number.isSafeInteger(perPage) && perPage > 0
      ? Math.ceil(total / perPage) : 1;
    const paginationKnown = pagesHeader !== null && Number.isSafeInteger(reportedPages) && reportedPages > 0 ||
      totalHeader !== null && Number.isSafeInteger(total) && total >= 0;
    return { data, total, pages: Math.max(1, Number.isSafeInteger(reportedPages) ? reportedPages : 1, minimumPages),
      paginationKnown, totalKnown: totalHeader !== null && Number.isSafeInteger(total) && total >= 0 };
  }
  async products(page = 1, fields) { return this.request('products', { query: { page, per_page: 100, status: 'publish', orderby: 'date', order: 'desc', _fields: fields } }); }
  async variations(productId, page = 1, fields) { return this.request(`products/${productId}/variations`, { query: { page, per_page: 100, _fields: fields } }); }
  async product(id) { return (await this.request(`products/${id}`)).data; }
  async variation(productId, id) { return (await this.request(`products/${productId}/variations/${id}`)).data; }
  async order(id) { return (await this.request(`orders/${id}`)).data; }
  // Customer returns: a manual (cash) refund recorded on the original order.
  async createRefund(orderId, body) { return (await this.request(`orders/${orderId}/refunds`, { method: 'POST', body })).data; }
  async refunds(orderId) { return (await this.request(`orders/${orderId}/refunds`, { query: { per_page: 100 } })).data; }
  async createOrder(body) { return (await this.request('orders', { method: 'POST', body: { ...body, created_via: 'mansu-pos' } })).data; }
  async updateOrder(id, body) { return (await this.request(`orders/${id}`, { method: 'PUT', body })).data; }
  // Inventory management: stock quantity / retail price on one product or option.
  async updateProduct(id, body) { return (await this.request(`products/${id}`, { method: 'PUT', body })).data; }
  async updateVariation(productId, id, body) { return (await this.request(`products/${productId}/variations/${id}`, { method: 'PUT', body })).data; }
  // Product management (create/edit listings from the POS).
  async createProduct(body) { return (await this.request('products', { method: 'POST', body })).data; }
  async batchVariations(productId, body) { return (await this.request(`products/${productId}/variations/batch`, { method: 'POST', body })).data; }
  async categories(page = 1) { return this.request('products/categories', { query: { per_page: 100, page, hide_empty: false, orderby: 'name', order: 'asc' } }); }
  async createCategory(body) { return (await this.request('products/categories', { method: 'POST', body })).data; }
  async attributes() { return (await this.request('products/attributes')).data; }
  async attributeTerms(attributeId, page = 1) { return this.request(`products/attributes/${attributeId}/terms`, { query: { per_page: 100, page, hide_empty: false } }); }
  async createAttributeTerm(attributeId, body) { return (await this.request(`products/attributes/${attributeId}/terms`, { method: 'POST', body })).data; }
  // Orders created since `after` in any non-trash status (website checkout
  // holds and other tills' unpaid POS orders). Read-only; caller filters.
  async recentOrders(after) {
    // dates_are_gmt: compare `after` (UTC ISO) with the UTC creation column,
    // independent of the store's timezone setting.
    return this.request('orders', { query: { after, dates_are_gmt: true, status: 'any', per_page: 100, page: 1, orderby: 'date', order: 'asc' } });
  }
  async findOrderByKey(key, createdAt) {
    const started = new Date(createdAt).getTime();
    if (!Number.isFinite(started)) throw new RemoteError('POS checkout time is invalid. Review the ledger before searching for an order.', 409);
    const after = new Date(started - 300000).toISOString();
    let match = null;
    let expectedPages = null;
    let expectedTotal = null;
    for (let page = 1; page <= 10; page++) {
      const result = await this.request('orders', { query: { after, per_page: 100, page, orderby: 'date', order: 'asc', status: 'any' } });
      // A returned match is not proof of uniqueness if another reported page is
      // missing or the result set changes beneath pagination. Require Woo's
      // total count, and account for every row on every reported page.
      const validTotal = result.totalKnown === true && Number.isSafeInteger(result.total) && result.total >= 0;
      const pageCount = validTotal ? Math.min(100, Math.max(0, result.total - (page - 1) * 100)) : -1;
      if (!Array.isArray(result.data) || result.data.length !== pageCount ||
          !Number.isSafeInteger(result.pages) || result.pages !== Math.max(1, Math.ceil(result.total / 100)) || result.pages < page ||
          result.paginationKnown === false || expectedPages !== null && result.pages !== expectedPages ||
          expectedTotal !== null && result.total !== expectedTotal) {
        throw new RemoteError('WooCommerce returned an incomplete order search. Do not create another sale.', 502);
      }
      expectedPages = result.pages;
      expectedTotal = result.total;
      for (const order of result.data) {
        if (!order.meta_data?.some(meta => meta.key === '_mansu_pos_key' && meta.value === key)) continue;
        if (match) throw new RemoteError('Multiple WooCommerce orders use this POS checkout key. Do not collect payment; an owner must review both orders.', 409);
        match = order;
      }
      if (page >= result.pages) return match;
    }
    // Never treat a truncated search as evidence that a POST did not happen.
    throw new RemoteError('WooCommerce order search exceeded ten pages. Manual reconciliation required; do not retry checkout.', 409);
  }
}

const cents = value => Math.round(Number(value || 0) * 100);
const stockQuantity = value => value == null || String(value).trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const backordersAllowed = (raw, policy) => typeof raw.backorders_allowed === 'boolean' ? raw.backorders_allowed : ['yes', 'notify'].includes(policy);
const cleanImage = value => {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; }
};
export function mapProduct(p) {
  const stockSource = p.manage_stock === true ? 'product' : p.manage_stock === false ? 'untracked' : 'unknown';
  const backorders = p.backorders || 'no';
  return {
    id: p.id, name: p.name, type: p.type, sku: p.sku || '', barcode: p.sku || '',
    price: cents(p.price), image: cleanImage(p.images?.[0]?.src),
    category: p.categories?.[0]?.name || 'Uncategorized', categories: (p.categories || []).map(c => c.name),
    permalink: cleanImage(p.permalink), stockSource, manageStock: stockSource === 'product',
    stock: stockQuantity(p.stock_quantity),
    stockStatus: p.stock_status || 'instock', backorders, backordersAllowed: backordersAllowed(p, backorders),
    purchasable: p.purchasable !== false && p.price !== '' && p.price != null,
    soldIndividually: Boolean(p.sold_individually), variations: [],
  };
}
export function mapVariation(v, p) {
  // Woo v3 can return the literal 'parent'. Its stock is shared by all such
  // variations, not a separate copy for each option. A contradictory parent
  // with no managed stock is unknown rather than a sellable backorder. Treat a
  // false/missing variation flag conservatively when the parent manages stock.
  let stockSource = 'unknown';
  if (v.manage_stock === 'parent') stockSource = p.manage_stock === true ? 'parent' : 'unknown';
  else if (v.manage_stock === true) stockSource = 'variation';
  else if ((v.manage_stock === false || v.manage_stock == null) && p.manage_stock === true) stockSource = 'parent';
  else if (v.manage_stock === false && p.manage_stock === false) stockSource = 'untracked';
  const source = stockSource === 'parent' ? p : v;
  const manages = stockSource === 'parent' || stockSource === 'variation';
  const backorders = v.backorders || (stockSource === 'parent' ? p.backorders : '') || 'no';
  // If Woo supplies an explicit variation policy, do not let the parent's
  // backorders_allowed flag override it when the variation flag is absent.
  const backorderSource = typeof v.backorders_allowed === 'boolean' || v.backorders ? v : stockSource === 'parent' && typeof p.backorders_allowed === 'boolean' ? p : v;
  return {
    id: v.id, sku: v.sku || '', barcode: v.sku || '',
    label: (v.attributes || []).map(a => a.option).join(' / ') || `Variation ${v.id}`,
    attributes: (v.attributes || []).map(a => ({ name: a.name, option: a.option })),
    price: cents(v.price), image: cleanImage(v.image?.src) || cleanImage(p.images?.[0]?.src),
    stockSource, manageStock: manages, stock: manages ? stockQuantity(source.stock_quantity) : null,
    stockStatus: v.stock_status || 'instock', backorders, backordersAllowed: backordersAllowed(backorderSource, backorders),
    purchasable: v.purchasable !== false && v.price !== '' && v.price != null,
  };
}
// The catalogue reload asks Woo only for the fields mapProduct/mapVariation
// read. Woo then skips building descriptions, meta and the rest, which makes
// each of the ~1,700 requests for a large store much lighter.
export const CATALOG_PRODUCT_FIELDS = 'id,name,type,sku,price,images,categories,permalink,manage_stock,stock_quantity,stock_status,backorders,backorders_allowed,purchasable,sold_individually';
export const CATALOG_VARIATION_FIELDS = 'id,sku,attributes,price,image,manage_stock,stock_quantity,stock_status,backorders,backorders_allowed,purchasable';
// Run async jobs with a small concurrency limit, keeping results in order.
async function pooled(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; results[index] = await work(items[index], index); }
  });
  await Promise.all(runners);
  return results;
}
// A large store (1,500+ products) needs one variations request per variable
// product. Fetch pages and variations a few at a time so a full catalogue
// load takes seconds-to-minutes instead of many minutes, without flooding Woo.
// Kept low: 8 at a time pinned 8 PHP workers on shared hosting and the host
// treated it as a DDoS (2026-12-22).
export async function fetchLiveCatalog(api, { maxPages = 100, concurrency = 3 } = {}) {
  let unsupported = 0;
  let complete = true;
  const first = await api.products(1, CATALOG_PRODUCT_FIELDS);
  const lastPage = Math.min(first.pages, maxPages);
  if (first.pages > maxPages) complete = false;
  const rest = await pooled(Array.from({ length: Math.max(0, lastPage - 1) }, (_, i) => i + 2), concurrency, page => api.products(page, CATALOG_PRODUCT_FIELDS));
  const raws = [first, ...rest].flatMap(result => result.data);
  const products = [];
  const variable = [];
  for (const raw of raws) {
    if (!['simple', 'variable'].includes(raw.type)) { unsupported++; continue; }
    const p = mapProduct(raw);
    if (p.type === 'variable') variable.push([p, raw]);
    products.push(p);
  }
  await pooled(variable, concurrency, async ([p, raw]) => {
    for (let vPage = 1; vPage <= maxPages; vPage++) {
      const variations = await api.variations(p.id, vPage, CATALOG_VARIATION_FIELDS);
      p.variations.push(...variations.data.map(v => mapVariation(v, raw)));
      if (vPage >= variations.pages) break;
      if (vPage === maxPages) complete = false;
    }
    p.purchasable = p.variations.some(v => v.purchasable);
  });
  return { products, unsupported, source: 'woocommerce', fetchedAt: new Date().toISOString(), complete };
}
export async function freshLine(api, productId, variationId) {
  const p = await api.product(productId);
  if (Number(p?.id) !== productId || p.status !== 'publish' || !['simple', 'variable'].includes(p.type)) throw new RemoteError('This product identity is not available for POS checkout.', 409);
  const mapped = mapProduct(p);
  let variant;
  if (p.type === 'variable') {
    if (!variationId) throw new RemoteError('A product variation is required.', 400);
    const v = await api.variation(productId, variationId);
    if (Number(v?.id) !== variationId || (v.parent_id != null && Number(v.parent_id) !== productId) ||
        (v.status && v.status !== 'publish')) throw new RemoteError('This variation does not belong to the selected published WooCommerce product.', 409);
    variant = mapVariation(v, p);
  } else if (variationId) throw new RemoteError('A simple product cannot have a variation.', 400);
  const source = variant || mapped;
  if (!source.purchasable || !Number.isSafeInteger(source.price) || source.price < 0) throw new RemoteError('This WooCommerce product or option has no valid POS price. Refresh and review it before selling.', 409);
  return {
    key: `${productId}:${variationId || 0}`, stockKey: variant?.stockSource === 'parent' ? `${productId}:0` : `${productId}:${variationId || 0}`,
    productId, variationId: variationId || 0, name: p.name, label: variant?.label || '',
    // These identifiers are used only by private POS pricing. A Woo variation
    // can have a blank SKU; never use a name/SKU guess to remap its price.
    parentSku: mapped.sku, optionSku: variant?.sku || '', optionAttributes: variant?.attributes || [],
    sku: source.sku, barcode: source.barcode, image: source.image, price: source.price,
    stockSource: source.stockSource, manageStock: source.manageStock, stock: source.stock, stockStatus: source.stockStatus,
    parentStockStatus: variant ? mapped.stockStatus : undefined,
    backorders: source.backorders, backordersAllowed: source.backordersAllowed, purchasable: source.purchasable, soldIndividually: mapped.soldIndividually,
  };
}
