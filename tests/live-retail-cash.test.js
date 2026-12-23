import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { RemoteError } from '../server/errors.js';

// Owner-chosen first release: direct cash-only RETAIL to WooCommerce on a
// separate production trading service, without the reservation bridge.
const tradingEnv = {
  NODE_ENV: 'production', POS_MODE: 'live', WOO_BASE_URL: 'https://www.mansutrendzgh.com',
  WOO_CONSUMER_KEY: 'ck_synthetic', WOO_CONSUMER_SECRET: 'cs_synthetic',
  POS_PUBLIC_ORIGIN: 'https://pos.mansutrendzgh.com', POS_ALLOW_LIVE_WRITES: 'true',
  POS_OWNER_APPROVAL_REFERENCE: 'owner-chat-2026-11-16-cash-retail', POS_REQUIRE_SHIFT: 'true',
  POS_LIVE_RETAIL_CASH_DIRECT: 'true',
};

test('direct retail cash enables only cash retail writes on a production live trading service', () => {
  const config = readConfig(tradingEnv);
  assert.equal(config.liveRetailCashDirect, true);
  assert.equal(config.legacyLiveCheckoutBlocked, false);
  assert.equal(config.writesEnabled, true);
  assert.equal(config.wholesaleWritesEnabled, false);
  assert.deepEqual(config.paymentMethods, ['cash', 'momo', 'bank', 'card']);
  assert.equal(config.requireShift, true);
  assert.equal(config.websiteHoldMinutes, 60);
});

test('direct retail cash refuses unsafe combinations and the read-only pilot', () => {
  const bad = [
    { POS_LIVE_READ_ONLY: 'true', POS_ALLOW_LIVE_WRITES: 'false' },
    { POS_ALLOW_LIVE_WRITES: 'false' },
    { POS_OWNER_APPROVAL_REFERENCE: 'short' },
    { POS_REQUIRE_SHIFT: 'false' },
    { POS_LIVE_WHOLESALE_APPROVED: 'true' },
    { POS_LIVE_WHOLESALE_APPROVED: 'true', POS_LIVE_WHOLESALE_ACCEPTANCE_REFERENCE: 'short' },
    { POS_LIVE_WHOLESALE_APPROVED: 'true', POS_LIVE_WHOLESALE_ACCEPTANCE_REFERENCE: 'owner-chat-2026-11-16-cash-retail' },
    { POS_INSTORE_CASH_APPROVED: 'true' },
    { POS_DESKTOP_SETUP_APPROVED: 'true' },
    { WOO_CONSUMER_KEY: '' },
    { POS_LIVE_RETAIL_CASH_DIRECT: 'yes' },
    { POS_WEBSITE_HOLD_MINUTES: '0' },
  ];
  for (const change of bad) assert.throws(() => readConfig({ ...tradingEnv, ...change }), Error, JSON.stringify(change));
  assert.throws(() => readConfig({ ...tradingEnv, POS_MODE: 'staging', WOO_BASE_URL: 'https://staging.example.com' }));
});

test('direct cash can also carry Wholesale, but only with its own approval and acceptance reference', () => {
  const config = readConfig({ ...tradingEnv, POS_LIVE_WHOLESALE_APPROVED: 'true', POS_LIVE_WHOLESALE_ACCEPTANCE_REFERENCE: 'owner-2026-12-02-wholesale-cash' });
  assert.equal(config.liveRetailCashDirect, true);
  assert.equal(config.wholesaleWritesEnabled, true);
  assert.deepEqual(config.paymentMethods, ['cash', 'momo', 'bank', 'card']);
  assert.equal(config.requireShift, true);
  assert.equal(readConfig({ ...tradingEnv, POS_STAGING_WHOLESALE_APPROVED: 'true' }).wholesaleWritesEnabled, false, 'A staging flag never enables live Wholesale.');
});

test('without the explicit switch, production live checkout stays locked', () => {
  const config = readConfig({ ...tradingEnv, POS_LIVE_RETAIL_CASH_DIRECT: 'false' });
  assert.equal(config.legacyLiveCheckoutBlocked, true);
  assert.equal(config.writesEnabled, false);
});

function fakeApi() {
  const state = { orders: [], recent: [], creates: 0, updates: 0, stock: 1, recentFails: false };
  const product = { id: 10, name: 'Test Dress', type: 'variable', sku: 'DRESS', price: '100.00', images: [], categories: [{ name: 'Dresses' }], status: 'publish', purchasable: true, manage_stock: false, stock_status: 'instock', backorders: 'no', permalink: 'https://www.mansutrendzgh.com/p' };
  const variation = () => ({ id: 11, sku: 'DRESS-M', price: '100.00', attributes: [{ name: 'Size', option: 'M' }], manage_stock: true, stock_quantity: state.stock, stock_status: state.stock > 0 ? 'instock' : 'outofstock', backorders: 'no', purchasable: true });
  const view = o => ({ ...o, line_items: o.line_items.map(i => ({ ...i, id: 1, name: 'Test Dress', sku: 'DRESS-M', price: 100, subtotal: '100.00', total: '100.00', total_tax: '0.00' })), refunds: [] });
  return {
    state,
    async request() { throw new Error('Unexpected request'); },
    async products() { return { data: [product], total: 1, pages: 1 }; },
    async variations() { return { data: [variation()], total: 1, pages: 1 }; },
    async product() { return product; },
    async variation() { return variation(); },
    async recentOrders() {
      if (state.recentFails) throw new RemoteError('timeout', 502);
      return { data: [...state.recent, ...state.orders.map(view)], total: state.recent.length + state.orders.length, pages: 1, paginationKnown: true };
    },
    async createOrder(body) { state.creates++; const o = { ...body, id: 900 + state.creates, number: String(900 + state.creates), currency: 'GHS', total: '100.00', total_tax: '0.00', date_paid: null }; state.orders.push(o); return view(o); },
    async updateOrder(id, body) { state.updates++; const o = state.orders.find(x => x.id === id); const { meta_data, ...rest } = body; Object.assign(o, rest); if (meta_data) o.meta_data = [...o.meta_data, ...meta_data]; if (body.set_paid) { o.date_paid = new Date().toISOString(); state.stock -= 1; } return view(o); },
    async order(id) { return view(state.orders.find(o => o.id === id)); },
    async findOrderByKey() { return null; },
  };
}

async function harness(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mansu-retail-cash-'));
  const api = fakeApi();
  // NODE_ENV=test keeps cookies/origin checks simple; the gate itself is the
  // same explicit switch and still requires shifts, approval and no wholesale.
  const env = { ...tradingEnv, NODE_ENV: 'test', POS_PUBLIC_ORIGIN: '', POS_DATA_DIR: dir, POS_OWNER_USERNAME: 'owner', POS_OWNER_PASSWORD: 'test-secret-passphrase-123' };
  const instance = createApp({ env, api, logger: { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } } });
  const server = instance.app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (url, { method = 'GET', body, token } = {}) => {
    const res = await fetch(base + '/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json() };
  };
  let token = (await request('/auth/login', { method: 'POST', body: { username: 'owner', password: 'test-secret-passphrase-123' } })).data.token;
  await request('/auth/password', { method: 'POST', token, body: { currentPassword: 'test-secret-passphrase-123', newPassword: 'rotated-secret-passphrase-123' } });
  assert.equal((await request('/shifts/open', { method: 'POST', token, body: { openingFloat: 5000 } })).status, 201);
  t.after(async () => { await new Promise(r => server.close(r)); instance.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { ...instance, api, request, token };
}
const cartOf = () => ({ idempotencyKey: randomUUID(), items: [{ productId: 10, variationId: 11, quantity: 1 }] });
const websiteHold = { id: 777, number: '777', status: 'pending', line_items: [{ product_id: 10, variation_id: 11, quantity: 1 }] };

test('a last unit held by an unpaid website checkout cannot be sold or create a Woo order', async t => {
  const h = await harness(t);
  h.api.state.recent = [websiteHold];
  const blocked = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'LAST_UNIT_HELD');
  assert.match(blocked.data.error, /#777/);
  assert.equal(h.api.state.creates, 0, 'No Woo order is created while the unit is held');
});

test('a hold that appears after preparation blocks payment but keeps the sale payable', async t => {
  const h = await harness(t);
  const prepared = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(prepared.status, 201, JSON.stringify(prepared.data));
  h.api.state.recent = [websiteHold];
  const id = prepared.data.sale.id;
  const blocked = await h.request(`/sales/${id}/pay`, { method: 'POST', token: h.token, body: { method: 'cash', tendered: 10000, confirmed: true } });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'LAST_UNIT_HELD');
  assert.equal(h.api.state.updates, 0, 'No paid write to Woo');
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(id).status, 'awaiting_payment');
  h.api.state.recent = [{ ...websiteHold, status: 'cancelled' }];
  const paid = await h.request(`/sales/${id}/pay`, { method: 'POST', token: h.token, body: { method: 'cash', tendered: 10000, confirmed: true } });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal(paid.data.sale.status, 'paid');
  assert.equal(h.api.state.stock, 0);
});

test('own POS order is ignored, but another unpaid POS order for the last unit blocks a second sale', async t => {
  const h = await harness(t);
  const first = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(first.status, 201);
  const second = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: { ...cartOf(), note: 'second till' } });
  assert.equal(second.status, 409);
  assert.equal(second.data.code, 'LAST_UNIT_HELD');
});

test('if the order list cannot be read, a last-unit sale fails closed; plentiful stock is unaffected', async t => {
  const h = await harness(t);
  h.api.state.recentFails = true;
  const blocked = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(blocked.status, 503);
  assert.equal(blocked.data.code, 'LAST_UNIT_UNVERIFIED');
  h.api.state.stock = 5;
  const ok = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
});

test('wholesale stays locked under direct retail cash without its own approval', async t => {
  const h = await harness(t);
  const res = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: { ...cartOf(), saleType: 'wholesale', wholesaleApproved: true, items: [{ productId: 10, variationId: 11, quantity: 1, agreedUnitPrice: 5000 }] } });
  assert.equal(res.status, 403);
  assert.equal(res.data.code, 'WHOLESALE_CHECKOUT_LOCKED');
});

test('the live till refuses items whose stock WooCommerce does not track', async t => {
  const h = await harness(t);
  const original = h.api.variation;
  h.api.variation = async () => ({ ...(await original()), manage_stock: false, stock_quantity: null });
  const res = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(res.status, 409);
  assert.equal(res.data.code, 'STOCK_NOT_TRACKED');
  assert.equal(h.api.state.creates, 0, 'No Woo order for an untracked item');
});

test('untouched unpaid POS orders are cancelled after the abandon window; fresh and attempted ones are kept', async t => {
  const h = await harness(t);
  h.api.state.stock = 5;
  const old = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  const fresh = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: { ...cartOf(), note: 'fresh' } });
  assert.equal(old.status, 201); assert.equal(fresh.status, 201);
  const longAgo = new Date(Date.now() - 3 * 3600000).toISOString();
  h.db.prepare('UPDATE sales SET created_at=? WHERE id=?').run(longAgo, old.data.sale.id);
  const result = await h.sales.cancelAbandoned();
  assert.deepEqual(result, { checked: 1, cancelled: 1 });
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(old.data.sale.id).status, 'cancelled');
  assert.equal(h.api.state.orders[0].status, 'cancelled', 'Woo order cancelled too');
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(fresh.data.sale.id).status, 'awaiting_payment');
  // A sale with a recorded payment attempt is never auto-cancelled.
  h.db.prepare("UPDATE sales SET created_at=?, payment_method='cash' WHERE id=?").run(longAgo, fresh.data.sale.id);
  assert.deepEqual(await h.sales.cancelAbandoned(), { checked: 0, cancelled: 0 });
});

async function paidThenEdited(t, edit) {
  const h = await harness(t);
  h.api.state.stock = 5;
  const prepared = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(prepared.status, 201, JSON.stringify(prepared.data));
  const id = prepared.data.sale.id;
  const paid = await h.request(`/sales/${id}/pay`, { method: 'POST', token: h.token, body: { method: 'cash', tendered: 10000, confirmed: true } });
  assert.equal(paid.data.sale.status, 'paid', JSON.stringify(paid.data));
  // Someone edits the order in WooCommerce after the sale.
  const original = h.api.order;
  h.api.order = async orderId => edit(await original(orderId));
  const checked = await h.request(`/sales/${id}/reconcile`, { method: 'POST', token: h.token });
  assert.equal(checked.data.sale.status, 'needs_reconciliation', JSON.stringify(checked.data));
  return { h, id };
}
const sizeSwap = o => ({ ...o, line_items: o.line_items.map(i => ({ ...i, variation_id: 12 })) });
const extraUnit = o => ({ ...o, total: '200.00', line_items: o.line_items.map(i => ({ ...i, quantity: 2, subtotal: '200.00', total: '200.00' })) });

test('an owner can accept a WooCommerce size swap with a reason; the old version is recorded', async t => {
  const { h, id } = await paidThenEdited(t, sizeSwap);
  const short = await h.request(`/sales/${id}/accept-remote`, { method: 'POST', token: h.token, body: { reason: 'ok' } });
  assert.equal(short.status, 400);
  const res = await h.request(`/sales/${id}/accept-remote`, { method: 'POST', token: h.token, body: { reason: 'Customer swapped M for L in WooCommerce; cash checked' } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.sale.status, 'paid');
  assert.equal(res.data.sale.total, 10000);
  const event = h.db.prepare("SELECT detail_json FROM sale_events WHERE sale_id=? AND event='sale.remote_version_accepted'").get(id);
  const details = JSON.parse(event.detail_json);
  assert.match(details.reason, /swapped M for L/);
  assert.deepEqual(details.previousItems, [[10, 11, 1, 10000]]);
  assert.deepEqual(details.newItems, [[10, 12, 1, 10000]]);
  assert.ok(h.db.prepare("SELECT 1 FROM audit WHERE action='sale.remote_version_accepted' AND subject=?").get(id));
  const again = await h.request(`/sales/${id}/accept-remote`, { method: 'POST', token: h.token, body: { reason: 'Second attempt should be refused' } });
  assert.equal(again.status, 409, 'Only a sale in review can be accepted');
});

test('accepting a WooCommerce total above the cash taken is refused and changes nothing', async t => {
  const { h, id } = await paidThenEdited(t, extraUnit);
  const before = h.db.prepare('SELECT items_json, total FROM sales WHERE id=?').get(id);
  const res = await h.request(`/sales/${id}/accept-remote`, { method: 'POST', token: h.token, body: { reason: 'Customer took a second dress in WooCommerce' } });
  assert.equal(res.status, 409, JSON.stringify(res.data));
  assert.match(res.data.error, /Cannot take this WooCommerce version/);
  assert.deepEqual(h.db.prepare('SELECT items_json, total FROM sales WHERE id=?').get(id), before);
  assert.equal(h.db.prepare("SELECT COUNT(*) n FROM sale_events WHERE sale_id=? AND event='sale.remote_version_accepted'").get(id).n, 0);
});

test('only an owner can accept a WooCommerce version', async t => {
  const { h, id } = await paidThenEdited(t, sizeSwap);
  for (const role of ['cashier', 'manager']) {
    const username = `accept${role}`;
    assert.equal((await h.request('/staff', { method: 'POST', token: h.token, body: { name: username, username, role, password: 'person-secret-passphrase-123' } })).status, 201);
    const token = (await h.request('/auth/login', { method: 'POST', body: { username, password: 'person-secret-passphrase-123' } })).data.token;
    await h.request('/auth/password', { method: 'POST', token, body: { currentPassword: 'person-secret-passphrase-123', newPassword: 'person-rotated-passphrase-123' } });
    const res = await h.request(`/sales/${id}/accept-remote`, { method: 'POST', token, body: { reason: 'Trying without owner rights' } });
    assert.equal(res.status, 403, role);
  }
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(id).status, 'needs_reconciliation');
});

async function stuckWithoutOrder(t) {
  const h = await harness(t);
  h.api.state.stock = 5;
  // The Woo create call never answers, so no order is linked to the sale.
  h.api.createOrder = async () => { throw new RemoteError('timeout', 502); };
  const prepared = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.notEqual(prepared.status, 201, JSON.stringify(prepared.data));
  const row = h.db.prepare('SELECT id, status, woo_order_id FROM sales ORDER BY created_at DESC LIMIT 1').get();
  assert.equal(row.woo_order_id, null);
  const checked = await h.request(`/sales/${row.id}/reconcile`, { method: 'POST', token: h.token });
  assert.equal(checked.status, 409, JSON.stringify(checked.data));
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(row.id).status, 'needs_reconciliation');
  return { h, id: row.id };
}

test('an owner can close a sale that never reached WooCommerce; it no longer needs review', async t => {
  const { h, id } = await stuckWithoutOrder(t);
  const short = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body: { reason: 'ok' } });
  assert.equal(short.status, 400);
  const res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body: { reason: 'Checked WooCommerce orders, none for this sale; no cash taken' } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.sale.status, 'cancelled');
  assert.equal(res.data.sale.error, null);
  const event = h.db.prepare("SELECT detail_json FROM sale_events WHERE sale_id=? AND event='sale.closed_no_remote_order'").get(id);
  assert.match(JSON.parse(event.detail_json).reason, /none for this sale/);
  assert.ok(h.db.prepare("SELECT 1 FROM audit WHERE action='sale.closed_no_remote_order' AND subject=?").get(id));
  assert.equal(h.api.state.updates, 0, 'Nothing was written to WooCommerce');
});

test('closing is refused when the key search finds an order, the search fails, or payment was recorded', async t => {
  const { h, id } = await stuckWithoutOrder(t);
  const body = { reason: 'Checked WooCommerce orders, none for this sale' };
  h.api.findOrderByKey = async () => ({ id: 950, number: '950' });
  let res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body });
  assert.equal(res.status, 409); assert.match(res.data.error, /#950/);
  h.api.findOrderByKey = async () => { throw new RemoteError('WooCommerce returned an incomplete order search.', 502); };
  res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body });
  assert.equal(res.status, 503);
  h.api.findOrderByKey = async () => null;
  h.db.prepare("UPDATE sales SET payment_method='cash' WHERE id=?").run(id);
  res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body });
  assert.equal(res.status, 409);
  assert.equal(h.db.prepare('SELECT status FROM sales WHERE id=?').get(id).status, 'needs_reconciliation');
});

test('a checkout that may still be reaching WooCommerce cannot be closed yet', async t => {
  const { h, id } = await stuckWithoutOrder(t);
  const body = { reason: 'Checked WooCommerce orders, none for this sale' };
  h.db.prepare("UPDATE sales SET status='creating' WHERE id=?").run(id);
  let res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body });
  assert.equal(res.status, 409); assert.match(res.data.error, /still be reaching/);
  h.db.prepare('UPDATE sales SET created_at=? WHERE id=?').run(new Date(Date.now() - 20 * 60000).toISOString(), id);
  res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token: h.token, body });
  assert.equal(res.status, 200, JSON.stringify(res.data));
});

test('only an owner can close a sale that never reached WooCommerce', async t => {
  const { h, id } = await stuckWithoutOrder(t);
  const username = 'closemanager';
  assert.equal((await h.request('/staff', { method: 'POST', token: h.token, body: { name: username, username, role: 'manager', password: 'person-secret-passphrase-123' } })).status, 201);
  const token = (await h.request('/auth/login', { method: 'POST', body: { username, password: 'person-secret-passphrase-123' } })).data.token;
  await h.request('/auth/password', { method: 'POST', token, body: { currentPassword: 'person-secret-passphrase-123', newPassword: 'person-rotated-passphrase-123' } });
  const res = await h.request(`/sales/${id}/close-unplaced`, { method: 'POST', token, body: { reason: 'Trying without owner rights' } });
  assert.equal(res.status, 403);
});

test('the background check backs off a sale that keeps failing instead of searching Woo every minute', async t => {
  const { h, id } = await stuckWithoutOrder(t);
  let searches = 0;
  h.api.findOrderByKey = async () => { searches++; return null; };
  h.db.prepare('UPDATE sales SET last_reconciled_at=NULL, reconcile_attempts=0 WHERE id=?').run(id);
  const events = () => h.db.prepare("SELECT COUNT(*) n FROM sale_events WHERE sale_id=? AND event='reconcile.failed'").get(id).n;
  const before = events();
  await h.sales.reconcilePending();
  assert.equal(searches, 1);
  // A minute later it is still waiting (2 minutes after one failure).
  h.db.prepare('UPDATE sales SET last_reconciled_at=? WHERE id=?').run(new Date(Date.now() - 61000).toISOString(), id);
  await h.sales.reconcilePending();
  assert.equal(searches, 1, 'not searched again yet');
  h.db.prepare('UPDATE sales SET last_reconciled_at=? WHERE id=?').run(new Date(Date.now() - 121000).toISOString(), id);
  await h.sales.reconcilePending();
  assert.equal(searches, 2);
  assert.equal(events() - before, 2);
  assert.equal(h.db.prepare('SELECT reconcile_attempts n FROM sales WHERE id=?').get(id).n, 2);
});

// The connection drops while "Record payment" marks the Woo order paid.
async function stuckPayment(t) {
  const h = await harness(t);
  h.api.state.stock = 5;
  const prepared = await h.request('/sales/prepare', { method: 'POST', token: h.token, body: cartOf() });
  assert.equal(prepared.status, 201, JSON.stringify(prepared.data));
  const id = prepared.data.sale.id;
  const update = h.api.updateOrder;
  h.api.updateOrder = async (orderId, body) => { if (body.set_paid) throw new RemoteError('timeout', 502, true); return update(orderId, body); };
  const paid = await h.request(`/sales/${id}/pay`, { method: 'POST', token: h.token, body: { method: 'cash', tendered: 10000, confirmed: true } });
  assert.equal(paid.status, 502, JSON.stringify(paid.data));
  h.api.updateOrder = update;
  const checked = await h.request(`/sales/${id}/reconcile`, { method: 'POST', token: h.token });
  assert.equal(checked.data.sale.status, 'needs_reconciliation');
  assert.equal(checked.data.sale.wooStatus, 'pending', 'Reconcile says what WooCommerce shows');
  assert.match(checked.data.sale.error, /not confirmed paid/);
  return { h, id, orderId: checked.data.sale.wooOrderId };
}

test('an owner can finish a payment that WooCommerce never confirmed', async t => {
  const { h, id, orderId } = await stuckPayment(t);
  const short = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'received', reason: 'ok' } });
  assert.equal(short.status, 400);
  const res = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'received', reason: 'Cash GH₵100 counted in the drawer; connection dropped' } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.sale.status, 'paid');
  const order = h.api.state.orders.find(o => o.id === orderId);
  assert.ok(order.date_paid);
  assert.equal(order.meta_data.filter(m => m.key === '_mansu_pos_payment_recorded').length, 1);
  assert.ok(h.db.prepare("SELECT 1 FROM audit WHERE action='sale.payment_resolved' AND subject=?").get(`${id}:received`));
  const event = JSON.parse(h.db.prepare("SELECT detail_json FROM sale_events WHERE sale_id=? AND event='payment.resolve_started'").get(id).detail_json);
  assert.match(event.reason, /counted in the drawer/);
  const again = await h.request(`/sales/${id}/reconcile`, { method: 'POST', token: h.token });
  assert.equal(again.data.sale.status, 'paid', 'a later check keeps it paid');
  const twice = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'not_received', reason: 'Second attempt should be refused' } });
  assert.equal(twice.status, 409);
});

test('an owner can close an unconfirmed payment as not received; the Woo order is cancelled', async t => {
  const { h, id, orderId } = await stuckPayment(t);
  const res = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'not_received', reason: 'No cash in drawer; customer left without goods' } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.sale.status, 'cancelled');
  assert.equal(res.data.sale.paymentMethod, null);
  assert.equal(h.api.state.orders.find(o => o.id === orderId).status, 'cancelled');
  const again = await h.request(`/sales/${id}/reconcile`, { method: 'POST', token: h.token });
  assert.equal(again.data.sale.status, 'cancelled', 'a later check keeps it closed');
});

test('resolving refuses a cancelled Woo order as received, and only an owner can resolve', async t => {
  const { h, id, orderId } = await stuckPayment(t);
  const username = 'resolvecashier';
  assert.equal((await h.request('/staff', { method: 'POST', token: h.token, body: { name: username, username, role: 'manager', password: 'person-secret-passphrase-123' } })).status, 201);
  const token = (await h.request('/auth/login', { method: 'POST', body: { username, password: 'person-secret-passphrase-123' } })).data.token;
  await h.request('/auth/password', { method: 'POST', token, body: { currentPassword: 'person-secret-passphrase-123', newPassword: 'person-rotated-passphrase-123' } });
  const staff = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token, body: { outcome: 'received', reason: 'Trying without owner rights' } });
  assert.equal(staff.status, 403);
  h.api.state.orders.find(o => o.id === orderId).status = 'cancelled';
  const updates = h.api.state.updates;
  const paid = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'received', reason: 'Cash counted but Woo cancelled it' } });
  assert.equal(paid.status, 409);
  assert.equal(paid.data.code, 'ORDER_CANCELLED');
  assert.equal(h.api.state.updates, updates, 'no write to a cancelled order');
  const closed = await h.request(`/sales/${id}/resolve-payment`, { method: 'POST', token: h.token, body: { outcome: 'not_received', reason: 'Woo already cancelled it; no cash' } });
  assert.equal(closed.data.sale.status, 'cancelled');
  assert.equal(h.api.state.updates, updates, 'an already-cancelled order is not written again');
});
