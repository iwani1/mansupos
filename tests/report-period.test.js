import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.js';
import { addDays, comparisonEnd, daysIn, isoDay, periodRange, previousRange, validDay } from '../server/report-period.js';

test('calendar periods: Monday weeks, real month lengths, year ends', () => {
  assert.deepEqual(periodRange('day', '2026-12-31'), { from: '2026-12-31', to: '2026-12-31', next: '2027-01-01' });
  assert.deepEqual(periodRange('week', '2026-12-27'), { from: '2026-12-21', to: '2026-12-27', next: '2026-12-28' });
  assert.deepEqual(periodRange('week', '2026-12-28'), { from: '2026-12-28', to: '2027-01-03', next: '2027-01-04' });
  assert.deepEqual(periodRange('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29', next: '2028-03-01' });
  assert.deepEqual(periodRange('month', '2026-12-31'), { from: '2026-12-01', to: '2026-12-31', next: '2027-01-01' });
  assert.equal(previousRange('month', '2027-01-31').from, '2026-12-01');
  assert.equal(previousRange('week', '2027-01-04').from, '2026-12-28');
  assert.equal(daysIn(periodRange('month', '2026-02-01')).length, 28);
  for (const bad of ['2026-02-30', '0202-01-01', '2026-1-1', '', null, ['2026-01-01']]) assert.equal(validDay(bad), false);
});

test('comparison: same point while running, whole period once finished, never past the shorter month', () => {
  const at = value => Date.parse(value);
  const march = periodRange('month', '2026-03-01');
  const february = previousRange('month', '2026-03-01');
  assert.equal(comparisonEnd(march, february, at('2026-03-10T15:30:00Z')), at('2026-02-10T15:30:00Z'));
  assert.equal(comparisonEnd(march, february, at('2026-03-31T15:30:00Z')), at('2026-03-01T00:00:00Z'));
  assert.equal(comparisonEnd(february, previousRange('month', '2026-02-01'), at('2026-03-10T00:00:00Z')), at('2026-02-01T00:00:00Z'));
});

async function demo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mansu-periods-'));
  const env = { POS_MODE: 'demo', POS_DATA_DIR: dir, NODE_ENV: 'test', POS_REQUIRE_SHIFT: 'false' };
  const instance = createApp({ env, logger: { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } } });
  const server = instance.app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); instance.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token;
  const call = async (url, body) => {
    const res = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, headers: res.headers, data: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
  };
  token = (await call('/auth/demo', {})).data.token;
  return { call, db: instance.db };
}

test('reports by calendar period count only that period and compare with the one before', async t => {
  const { call, db } = await demo(t);
  // Demo data may include sample receipts; move them out of the way.
  db.prepare("UPDATE sales SET paid_at='2020-01-01T09:00:00.000Z' WHERE paid_at IS NOT NULL").run();
  const catalog = (await call('/catalog')).data;
  const option = catalog.products.flatMap(p => p.variations.map(v => ({ p, v }))).find(({ v }) => v.stock >= 4);
  const sell = async paidAt => {
    const prepared = await call('/sales/prepare', { idempotencyKey: randomUUID(), items: [{ productId: option.p.id, variationId: option.v.id, quantity: 1 }] });
    assert.equal(prepared.status, 201, JSON.stringify(prepared.data));
    const { sale } = prepared.data;
    const paid = await call(`/sales/${sale.id}/pay`, { method: 'cash', tendered: sale.total, confirmed: true });
    assert.equal(paid.status, 200, JSON.stringify(paid.data));
    db.prepare('UPDATE sales SET paid_at=? WHERE id=?').run(paidAt, sale.id);
    return sale;
  };
  // Two finished weeks: one sale at each edge of the later, one just outside.
  const week = periodRange('week', addDays(isoDay(Date.now()), -14));
  const sales = [];
  for (const at of [`${addDays(week.from, -1)}T23:59:59.999Z`, `${week.from}T00:00:00.000Z`, `${week.to}T23:59:59.999Z`, `${week.next}T00:00:00.000Z`]) sales.push(await sell(at));
  const price = sales[0].total;

  const report = (await call(`/reports?period=week&date=${addDays(week.from, 3)}`)).data;
  assert.equal(report.orders, 2);
  assert.equal(report.total, 2 * price);
  assert.equal(report.from, week.from);
  assert.equal(report.to, week.to);
  assert.equal(report.inProgress, false);
  assert.equal(report.firstSaleDay, sales.length && (db.prepare('SELECT MIN(paid_at) AS at FROM sales').get().at.slice(0, 10)));
  assert.deepEqual(report.daily.map(day => day.count), [1, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(report.previous, { from: addDays(week.from, -7), to: addDays(week.from, -1), total: price, orders: 1, items: 1, average: price });

  const day = (await call(`/reports?period=day&date=${week.to}`)).data;
  assert.equal(day.orders, 1);
  assert.equal(day.hourly.length, 24);
  assert.equal(day.hourly[23].total, price);
  assert.equal(day.previous.orders, 0);

  const csv = await call(`/reports/export?period=week&date=${week.from}`);
  assert.equal(csv.data.trim().split('\r\n').length, 3, 'header and the two sales of that week');
  assert.ok(csv.headers.get('content-disposition').includes(`${week.from}-to-${week.to}.csv`));

  const current = (await call('/reports?period=month')).data;
  assert.equal(current.inProgress, true);
  assert.equal(current.daily[0].date, `${isoDay(Date.now()).slice(0, 7)}-01`);
  assert.equal((await call('/reports?days=7')).data.previous, undefined, 'the rolling report is unchanged');
  for (const bad of ['period=year', 'period=week&date=2026-02-30', `period=day&date=${addDays(isoDay(Date.now()), 2)}`, 'period=day&date=a&date=b']) {
    assert.equal((await call(`/reports?${bad}`)).status, 400, bad);
    assert.equal((await call(`/reports/export?${bad}`)).status, 400, bad);
  }
});
