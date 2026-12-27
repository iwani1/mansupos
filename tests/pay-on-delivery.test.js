import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.js';
import { RemoteError } from '../server/errors.js';

// Payment on delivery: goods leave unpaid, stock drops at once, and the sale
// counts only when the money is recorded.
const quiet = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const password = 'rotated-secret-passphrase-123';

// Behaves like WooCommerce where it matters here: stock moves on status
// changes, once per order, and only processing/completed stamps date_paid.
function fakeWoo() {
  const state = { orders: [], bodies: [], stock: 3, failRead: false, loseResponse: false, failWrite: false };
  const product = { id: 10, name: 'Test Dress', type: 'variable', sku: 'DRESS', price: '100.00', images: [], categories: [{ name: 'Dresses' }], status: 'publish', purchasable: true, manage_stock: false, stock_status: 'instock', backorders: 'no', permalink: 'https://www.mansutrendzgh.com/p' };
  const variation = () => ({ id: 11, sku: 'DRESS-M', price: '100.00', attributes: [{ name: 'Size', option: 'M' }], manage_stock: true, stock_quantity: state.stock, stock_status: state.stock > 0 ? 'instock' : 'outofstock', backorders: 'no', purchasable: true });
  const view = o => ({ ...o, line_items: o.line_items.map(i => ({ ...i, id: 1, name: 'Test Dress', sku: 'DRESS-M', price: 100, subtotal: '100.00', total: '100.00', total_tax: '0.00' })), refunds: [] });
  const setStatus = (o, status) => {
    o.status = status;
    if (['on-hold', 'processing', 'completed'].includes(status) && !o.reduced) { state.stock--; o.reduced = true; }
    if (['pending', 'cancelled'].includes(status) && o.reduced) { state.stock++; o.reduced = false; }
    if (['processing', 'completed'].includes(status)) o.date_paid ||= new Date().toISOString();
  };
  return {
    state, setStatus: (id, status) => setStatus(state.orders.find(o => o.id === id), status),
    async request() { throw new Error('Unexpected request'); },
    async products() { return { data: [product], total: 1, pages: 1 }; },
    async variations() { return { data: [variation()], total: 1, pages: 1 }; },
    async product() { return product; },
    async variation() { return variation(); },
    async recentOrders() { return { data: state.orders.map(view), total: state.orders.length, pages: 1, paginationKnown: true }; },
    async createOrder(body) { const id = 901 + state.orders.length; const o = { ...body, id, number: String(id), currency: 'GHS', total: '100.00', total_tax: '0.00', date_paid: null }; state.orders.push(o); return view(o); },
    async updateOrder(id, body) {
      if (state.failWrite) throw new RemoteError('refused', 502);
      state.bodies.push(body);
      const o = state.orders.find(x => x.id === id); const { meta_data, status, ...rest } = body;
      Object.assign(o, rest); if (meta_data) o.meta_data = [...o.meta_data, ...meta_data];
      if (status) setStatus(o, status);
      if (state.loseResponse) { state.loseResponse = false; throw new RemoteError('timeout', 502); }
      return view(o);
    },
    async order(id) { if (state.failRead) throw new RemoteError('timeout', 502); return view(state.orders.find(o => o.id === id)); },
    async findOrderByKey() { return null; },
  };
}

async function start(t, env, api) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mansu-delivery-'));
  const instance = createApp({ env: { NODE_ENV: 'test', POS_DATA_DIR: dir, ...env }, api, logger: quiet });
  const server = instance.app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  t.after(async () => { await new Promise(r => server.close(r)); instance.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const call = async (token, url, body, method = body ? 'POST' : 'GET') => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json() };
  };
  return { ...instance, call };
}
async function live(t) {
  const api = fakeWoo();
  const h = await start(t, { POS_MODE: 'live', WOO_BASE_URL: 'https://www.mansutrendzgh.com', WOO_CONSUMER_KEY: 'ck_synthetic', WOO_CONSUMER_SECRET: 'cs_synthetic',
    POS_ALLOW_LIVE_WRITES: 'true', POS_OWNER_APPROVAL_REFERENCE: 'owner-chat-2026-11-16-cash-retail', POS_REQUIRE_SHIFT: 'true', POS_LIVE_RETAIL_CASH_DIRECT: 'true',
    POS_OWNER_USERNAME: 'owner', POS_OWNER_PASSWORD: 'test-secret-passphrase-123' }, api);
  const token = (await h.call(null, '/auth/login', { username: 'owner', password: 'test-secret-passphrase-123' })).data.token;
  await h.call(token, '/auth/password', { currentPassword: 'test-secret-passphrase-123', newPassword: password });
  const post = (url, body = {}) => h.call(token, url, body);
  const get = url => h.call(token, url);
  const openShift = async () => { const r = await post('/shifts/open', { openingFloat: 0 }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.shift.id; };
  const shift = await openShift();
  const prepare = async () => { const r = await post('/sales/prepare', { idempotencyKey: randomUUID(), items: [{ productId: 10, variationId: 11, quantity: 1 }] }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.sale; };
  const row = id => h.db.prepare('SELECT * FROM sales WHERE id=?').get(id);
  return { ...h, api, woo: api.state, post, get, openShift, shift, prepare, row };
}
const delivery = { buyerName: 'Ama Test', buyerPhone: '024 123 4567', address: 'East Legon', confirmed: true };
const cash = { method: 'cash', tendered: 10000, confirmed: true };

test('goods go out unpaid: stock drops once, no sale is counted until the money is recorded', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  assert.equal((await h.get('/health')).status, 200);
  const sent = await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.sale.status, 'pay_on_delivery');
  assert.equal(sent.data.sale.paymentMethod, null); assert.equal(sent.data.sale.paidAt, null);
  assert.equal(sent.data.sale.buyerPhone, '0241234567'); assert.equal(sent.data.sale.buyerLocation, 'East Legon');
  assert.equal(h.woo.orders[0].status, 'on-hold'); assert.equal(h.woo.orders[0].payment_method, 'cod');
  assert.equal(h.woo.bodies[0].set_paid, undefined);
  assert.equal(h.woo.stock, 2);
  assert.equal((await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery)).data.sale.status, 'pay_on_delivery', 'asking twice changes nothing');
  assert.equal(h.woo.bodies.length, 1);
  assert.equal((await h.get('/reports?period=day')).data.orders, 0);
  const list = (await h.get('/sales')).data;
  assert.equal(list.unsettled, 0); assert.deepEqual(list.onDelivery, { count: 1, total: 10000 });

  // The shift that sent it out closes with none of this money in it.
  const closed = await h.post(`/shifts/${h.shift}/close`, { closingCash: 0, note: '' });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal((await h.post(`/sales/${sale.id}/pay`, cash)).status, 409, 'cash needs an open drawer');
  assert.equal(h.row(sale.id).status, 'pay_on_delivery');
  const second = await h.openShift();
  const paid = await h.post(`/sales/${sale.id}/pay`, cash);
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal(paid.data.sale.status, 'paid'); assert.equal(paid.data.sale.shiftId, second);
  assert.equal(paid.data.sale.buyerName, 'Ama Test'); assert.equal(paid.data.sale.buyerLocation, 'East Legon', 'the paid receipt still says where it went');
  assert.equal(h.woo.stock, 2, 'stock is not taken a second time');
  assert.equal(h.woo.orders[0].payment_method, 'pos_cash');
  assert.equal((await h.get('/reports?period=day')).data.total, 10000);
  assert.equal((await h.get('/shifts/current')).data.shift.expectedCash, 10000);
  assert.deepEqual((await h.get('/sales')).data.onDelivery, { count: 0, total: 0 });
});

test('goods that come back are cancelled by a manager and return to stock', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  const user = { id: h.row(sale.id).cashier_id, role: 'cashier', name: 'Cashier' };
  await assert.rejects(h.sales.cancel(user, sale.id), /owner or manager/);
  const cancelled = await h.post(`/sales/${sale.id}/cancel`);
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
  assert.equal(cancelled.data.sale.status, 'cancelled');
  assert.equal(h.woo.stock, 3); assert.equal(h.woo.orders[0].status, 'cancelled');
});

test('the background check keeps a delivery as it is, and never cancels it as abandoned', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.db.prepare("UPDATE sales SET created_at='2026-01-01T00:00:00.000Z',updated_at='2026-01-01T00:00:00.000Z' WHERE id=?").run(sale.id);
  assert.deepEqual(await h.sales.cancelAbandoned(), { checked: 0, cancelled: 0 });
  assert.equal((await h.post(`/sales/${sale.id}/reconcile`)).data.sale.status, 'pay_on_delivery');
  h.woo.failRead = true;
  await h.post(`/sales/${sale.id}/reconcile`);
  assert.equal(h.row(sale.id).status, 'pay_on_delivery', 'a failed read is not a problem with the order');
  await h.post(`/sales/${sale.id}/pay`, cash);
  assert.equal(h.row(sale.id).status, 'pay_on_delivery'); assert.equal(h.row(sale.id).payment_method, null);
  h.woo.failRead = false;
  h.api.setStatus(901, 'pending');
  assert.equal((await h.post(`/sales/${sale.id}/reconcile`)).data.sale.status, 'needs_reconciliation', 'its stock was given back');
  h.api.setStatus(901, 'on-hold');
  assert.equal((await h.post(`/sales/${sale.id}/reconcile`)).data.sale.status, 'pay_on_delivery');
  h.api.setStatus(901, 'cancelled');
  assert.equal((await h.post(`/sales/${sale.id}/reconcile`)).data.sale.status, 'cancelled');
});

test('an uncertain answer from WooCommerce goes to review and reconciles to what really happened', async t => {
  const h = await live(t);
  const lost = await h.prepare();
  h.woo.loseResponse = true;
  const sent = await h.post(`/sales/${lost.id}/pay-on-delivery`, delivery);
  assert.equal(sent.status, 502); assert.equal(sent.data.code, 'RECONCILIATION_REQUIRED');
  assert.equal(h.row(lost.id).status, 'needs_reconciliation');
  assert.equal((await h.post(`/sales/${lost.id}/reconcile`)).data.sale.status, 'pay_on_delivery');

  h.woo.failWrite = true;
  const refused = await h.prepare();
  assert.equal((await h.post(`/sales/${refused.id}/pay-on-delivery`, delivery)).status, 502);
  h.woo.failWrite = false;
  assert.equal((await h.post(`/sales/${refused.id}/reconcile`)).data.sale.status, 'awaiting_payment', 'Woo never changed, so it can be tried again');
  const again = await h.post(`/sales/${refused.id}/pay-on-delivery`, { ...delivery, address: 'Osu' });
  assert.equal(again.data.sale.note, 'Location: Osu', 'the new location replaces the first');

  h.woo.failRead = true;
  const unread = await h.prepare();
  const early = await h.post(`/sales/${unread.id}/pay-on-delivery`, delivery);
  assert.equal(early.data.code, 'DELIVERY_NOT_STARTED'); assert.equal(h.row(unread.id).status, 'awaiting_payment');
});

test('a payment that was not received puts the sale back out for delivery, not back into stock', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.woo.failWrite = true;
  assert.notEqual((await h.post(`/sales/${sale.id}/pay`, { method: 'momo', reference: 'TX1', confirmed: true })).status, 200);
  h.woo.failWrite = false;
  assert.equal(h.row(sale.id).status, 'needs_reconciliation');
  const resolved = await h.post(`/sales/${sale.id}/resolve-payment`, { outcome: 'not_received', reason: 'No MoMo payment in the statement' });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.data));
  assert.equal(resolved.data.sale.status, 'pay_on_delivery'); assert.equal(resolved.data.sale.paymentMethod, null);
  assert.equal(h.woo.orders[0].status, 'on-hold'); assert.equal(h.woo.stock, 2);
  assert.equal((await h.post(`/sales/${sale.id}/pay`, cash)).data.sale.status, 'paid');
});

test('the last unit can still be sold while another is out for delivery', async t => {
  const h = await live(t);
  h.woo.stock = 2;
  const first = await h.prepare();
  await h.post(`/sales/${first.id}/pay-on-delivery`, delivery);
  assert.equal(h.woo.stock, 1);
  const last = await h.prepare();
  assert.equal((await h.post(`/sales/${last.id}/pay`, cash)).data.sale?.status, 'paid');
});

test('a phone number is required, and "delivery" is never a way money was collected', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  for (const change of [{ buyerPhone: '' }, { buyerPhone: '12' }, { confirmed: false }, { address: 'a\nb' }]) {
    assert.equal((await h.post(`/sales/${sale.id}/pay-on-delivery`, { ...delivery, ...change })).status, 400, JSON.stringify(change));
  }
  assert.equal((await h.post(`/sales/${sale.id}/pay`, { method: 'delivery', confirmed: true })).status, 400);
  assert.equal(h.row(sale.id).status, 'awaiting_payment');
});

test('an ordinary sale keeps the customer location for the receipt and WooCommerce', async t => {
  const h = await live(t);
  const body = { idempotencyKey: randomUUID(), items: [{ productId: 10, variationId: 11, quantity: 1 }], note: 'Gift wrap', buyerName: 'Kofi Test', buyerLocation: 'Osu, Oxford Street' };
  const { sale } = (await h.post('/sales/prepare', body)).data;
  assert.equal(sale.buyerLocation, 'Osu, Oxford Street');
  assert.equal(h.woo.orders[0].billing.address_1, 'Osu, Oxford Street');
  assert.equal(h.woo.orders[0].customer_note, 'Gift wrap · Location: Osu, Oxford Street');
  assert.equal((await h.post('/sales/prepare', body)).data.sale.id, sale.id, 'a retry is the same sale');
  assert.equal((await h.post(`/sales/${sale.id}/pay`, cash)).data.sale.buyerLocation, 'Osu, Oxford Street');
  assert.equal((await h.post('/sales/prepare', { ...body, idempotencyKey: randomUUID(), buyerLocation: 'a\nb' })).status, 400);
});

test('a delivery completed in WooCommerce is still owed until the POS records the money', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.api.setStatus(901, 'completed');
  const seen = (await h.post(`/sales/${sale.id}/reconcile`)).data.sale;
  assert.equal(seen.status, 'pay_on_delivery', seen.error); assert.equal(seen.paidAt, null);
  assert.equal((await h.get('/reports?period=day')).data.orders, 0);
  // The payment write fails: the owner can still settle it either way.
  h.woo.failWrite = true;
  assert.notEqual((await h.post(`/sales/${sale.id}/pay`, cash)).status, 200);
  h.woo.failWrite = false;
  const back = await h.post(`/sales/${sale.id}/resolve-payment`, { outcome: 'not_received', reason: 'Rider has not come back yet' });
  assert.equal(back.data.sale?.status, 'pay_on_delivery', JSON.stringify(back.data));
  h.api.setStatus(901, 'on-hold');
  assert.equal((await h.post(`/sales/${sale.id}/reconcile`)).data.sale.status, 'pay_on_delivery', 'WooCommerce keeps the old paid date');
  h.api.setStatus(901, 'completed');
  const paid = await h.post(`/sales/${sale.id}/pay`, cash);
  assert.equal(paid.data.sale?.status, 'paid', JSON.stringify(paid.data));
  assert.equal(h.woo.orders[0].payment_method, 'pos_cash'); assert.equal(h.woo.stock, 2);
  assert.equal((await h.get('/reports?period=day')).data.total, 10000);
});

test('goods that come back can be cancelled even if WooCommerce was marked completed', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.api.setStatus(901, 'completed');
  const cancelled = await h.post(`/sales/${sale.id}/cancel`);
  assert.equal(cancelled.data.sale?.status, 'cancelled', JSON.stringify(cancelled.data));
  assert.equal(h.woo.stock, 3);
});

test('an interrupted payment on a completed delivery can be finished by the owner', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.api.setStatus(901, 'completed');
  h.woo.failWrite = true;
  await h.post(`/sales/${sale.id}/pay`, cash);
  h.woo.failWrite = false;
  const done = await h.post(`/sales/${sale.id}/resolve-payment`, { outcome: 'received', reason: 'Cash counted in the drawer' });
  assert.equal(done.data.sale?.status, 'paid', JSON.stringify(done.data));
});

test('clearing the name or location in the delivery window clears it everywhere', async t => {
  const h = await live(t);
  const { sale } = (await h.post('/sales/prepare', { idempotencyKey: randomUUID(), items: [{ productId: 10, variationId: 11, quantity: 1 }], note: 'Gift', buyerName: 'Kofi Test', buyerLocation: 'Osu' })).data;
  const sent = (await h.post(`/sales/${sale.id}/pay-on-delivery`, { buyerName: '', buyerPhone: '0241234567', address: '', confirmed: true })).data.sale;
  assert.equal(sent.buyerLocation, ''); assert.equal(sent.note, 'Gift');
  assert.equal(h.woo.orders[0].billing.first_name, ''); assert.equal(h.woo.orders[0].billing.address_1, '');
});

test('a delivery payment that could not start says so and can simply be tried again', async t => {
  const h = await live(t);
  const sale = await h.prepare();
  await h.post(`/sales/${sale.id}/pay-on-delivery`, delivery);
  h.woo.failRead = true;
  const failed = await h.post(`/sales/${sale.id}/pay`, cash);
  assert.equal(failed.data.code, 'PAYMENT_NOT_STARTED');
  h.woo.failRead = false;
  await h.post(`/shifts/${h.shift}/close`, { closingCash: 0, note: '' });
  const noShift = await h.post(`/sales/${sale.id}/pay`, cash);
  assert.equal(noShift.data.code, 'SHIFT_REQUIRED'); assert.match(noShift.data.error, /recording this payment/);
});

test('demo: stock leaves on dispatch, returns on cancel, and wholesale is refused', async t => {
  const h = await start(t, { POS_MODE: 'demo' });
  const token = (await h.call(null, '/auth/demo', {})).data.token;
  const products = (await h.call(token, '/catalog')).data.products;
  const product = products.find(p => p.variations?.some(v => v.stock >= 4));
  const v = product.variations.find(x => x.stock >= 4);
  const stock = () => h.db.prepare('SELECT stock FROM demo_stock WHERE line_key=?').get(`${product.id}:${v.id}`).stock;
  const before = stock();
  const prepare = async (extra = {}, line = {}) => (await h.call(token, '/sales/prepare', { idempotencyKey: randomUUID(), items: [{ productId: product.id, variationId: v.id, quantity: 1, ...line }], ...extra })).data.sale;
  const a = await prepare();
  assert.equal((await h.call(token, `/sales/${a.id}/pay-on-delivery`, delivery)).data.sale.status, 'pay_on_delivery');
  assert.equal(stock(), before - 1);
  const paid = await h.call(token, `/sales/${a.id}/pay`, { method: 'momo', reference: '', confirmed: true });
  assert.equal(paid.data.sale.status, 'paid', JSON.stringify(paid.data)); assert.equal(stock(), before - 1);
  const b = await prepare({ note: 'second' });
  await h.call(token, `/sales/${b.id}/pay-on-delivery`, delivery);
  assert.equal(stock(), before - 2);
  assert.equal((await h.call(token, `/sales/${b.id}/cancel`, {})).data.sale.status, 'cancelled');
  assert.equal(stock(), before - 1);
  const trade = await prepare({ saleType: 'wholesale', wholesaleApproved: true }, { agreedUnitPrice: 5000 });
  assert.equal((await h.call(token, `/sales/${trade.id}/pay-on-delivery`, delivery)).status, 403);
});
