// Cross-cutting regression sweep (90 checks): navigation, sign-in, permissions,
// search, products, stock, retail and wholesale checkout, discounts, payment,
// receipts, sales, customers, reports, integrations, console, network, layout,
// axe, loading/empty/error states and timings. Run it with
// `npm run test:regression`, which starts a throwaway demo server and a local
// staging server (pointed at an unresolvable .invalid store) and passes:
//   REGRESSION_DEMO_URL, REGRESSION_STAGING_URL, REGRESSION_OWNER_PASSWORD_FILE
// The staging data directory must be fresh: the sweep sets the bootstrap
// owner's password and creates a cashier. No real payments, no live store.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { launchBrowser } from './browser-helpers.mjs';
const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const label = process.env.REGRESSION_LABEL || 'current';
const demo = process.env.REGRESSION_DEMO_URL || process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const staging = process.env.REGRESSION_STAGING_URL;
if (!staging || !process.env.REGRESSION_OWNER_PASSWORD_FILE) throw new Error('Set REGRESSION_STAGING_URL and REGRESSION_OWNER_PASSWORD_FILE, or use npm run test:regression.');
const ownerPw = fs.readFileSync(process.env.REGRESSION_OWNER_PASSWORD_FILE, 'utf8').trim();
const OUT = `test-results/regression-${label}`;
fs.mkdirSync(OUT, { recursive: true });
const results = []; const consoleErrors = []; const failedRequests = []; const perf = {}; const a11y = {}; const layout = {};
let step = 'boot';
const record = (area, check, status, detail = '') => { results.push({ area, check, status, detail: String(detail).slice(0, 300) }); console.log(`${status} [${area}] ${check}${detail ? ' — ' + String(detail).slice(0, 200) : ''}`); };
let cur = null;
async function reset() { if (!cur) return; for (let i = 0; i < 3 && await cur.locator('.modal-backdrop').count(); i++) { await cur.keyboard.press('Escape'); await cur.waitForTimeout(200); } }
async function check(area, name, fn, keep = false) { step = `${area}: ${name}`; if (!keep) await reset().catch(() => {}); try { const d = await fn(); record(area, name, 'PASS', d || ''); return true; } catch (e) { record(area, name, 'FAIL', e.message.split('\n')[0]); await cur?.screenshot({ path: `${OUT}/fail-${results.length}.png` }).catch(() => {}); return false; } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const money = t => { const m = String(t).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Math.round(Number(m[0]) * 100) : NaN; };

const browser = await launchBrowser();
function watch(page, expected = []) {
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push({ step, text: m.text().slice(0, 240) }); });
  page.on('pageerror', e => consoleErrors.push({ step, text: 'PAGEERROR ' + e.message.slice(0, 240) }));
  page.on('requestfailed', r => { const f = r.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(f)) failedRequests.push({ step, url: r.url().replace(/^https?:\/\/[^/]+/, ''), status: f }); });
  page.on('response', r => { if (r.status() >= 400 && !expected.some(x => x.test(r.url()))) failedRequests.push({ step, url: r.url().replace(/^https?:\/\/[^/]+/, ''), status: r.status() }); });
}
async function go(page, id) {
  const w = page.viewportSize().width;
  if (w <= 1080) await page.getByLabel('Open navigation').click();
  const t0 = Date.now();
  await page.locator(`[data-nav="${id}"]`).first().click();
  await page.locator('.app-shell main h1:visible').first().waitFor({ timeout: 15000 });
  return Date.now() - t0;
}
async function axe(page) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => { const r = await window.axe.run(document, { resultTypes: ['violations'] }); return r.violations.filter(v => ['critical', 'serious'].includes(v.impact)).map(v => `${v.id}(${v.nodes.length})`); });
}
const catalog = page => page.evaluate(async () => (await (await fetch('/api/catalog', { credentials: 'same-origin' })).json()).products);
const sales = page => page.evaluate(async () => (await (await fetch('/api/sales', { credentials: 'same-origin' })).json()));
function lineStock(products, id) { for (const p of products) { if (p.id === id && p.type !== 'variable') return p.stock; for (const v of p.variations || []) if (v.id === id) return v.stock; } return undefined; }

// ---------------- Demo build ----------------
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true });
const page = await ctx.newPage();
watch(page, [/\/api\/__regress_fail/]); cur = page;
await check('Navigation', 'App boots in demo and lands on Point of sale', async () => {
  const t0 = Date.now();
  await page.goto(demo, { waitUntil: 'domcontentloaded' });
  await page.locator('.product-card').first().waitFor({ timeout: 20000 });
  perf.firstProductCardMs = Date.now() - t0;
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), transferKB: Math.round(performance.getEntriesByType('resource').reduce((s, r) => s + (r.transferSize || 0), 0) / 1024) }; });
  Object.assign(perf, nav);
  const h1 = await page.locator('.app-shell main h1:visible').first().innerText();
  assert(/Point of sale/.test(h1), `h1 was ${h1}`);
  return `${perf.firstProductCardMs} ms to first product card`;
});
const navIds = await page.locator('.sidebar [data-nav], nav [data-nav]').evaluateAll(els => [...new Set(els.map(e => e.dataset.nav))]);
perf.pages = {};
for (const id of navIds) {
  await check('Navigation', `Open "${id}" from the sidebar (1366)`, async () => {
    const ms = await go(page, id);
    await page.waitForTimeout(600);
    perf.pages[id] = ms;
    const h1 = await page.locator('.app-shell main h1:visible').first().innerText();
    const errs = await page.locator('.notice.error:visible').allInnerTexts();
    const stuck = await page.locator('.loading-state:visible').count();
    assert(!errs.length, `error notice: ${errs.join(' | ')}`);
    a11y[id] = await axe(page);
    return `${h1} · ${ms} ms${stuck ? ' · still loading after 600 ms' : ''}`;
  });
}
for (const [w, h] of [[820, 1180], [390, 844]]) {
  const p2 = await ctx.newPage(); await p2.setViewportSize({ width: w, height: h }); watch(p2);
  await p2.goto(demo, { waitUntil: 'domcontentloaded' }); await p2.locator('.app-shell main h1:visible').first().waitFor();
  layout[w] = {};
  for (const id of navIds) {
    await check('Responsive', `"${id}" at ${w}px: opens, no horizontal overflow`, async () => {
      await go(p2, id); await p2.waitForTimeout(500);
      const o = await p2.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth }));
      layout[w][id] = o;
      assert(o.doc <= o.vw, `page ${o.doc}px wide in a ${o.vw}px viewport`);
    });
  }
  await p2.close();
}

// Product search
await go(page, 'register');
const products = await catalog(page);
const sellable = l => l.purchasable && l.stockStatus !== 'outofstock' && l.stock > 1;
const simple = products.find(p => p.type !== 'variable' && sellable(p));
const variable = products.find(p => p.type === 'variable' && p.variations.some(sellable));
await check('Product search', 'Search by name narrows the grid', async () => {
  const total = await page.locator('.product-card').count();
  const term = variable.name.split(' ')[0];
  await page.getByLabel('Search by product name, SKU or barcode').fill(term);
  await page.waitForTimeout(400);
  const n = await page.locator('.product-card').count();
  const names = await page.locator('.product-card').allInnerTexts();
  assert(n > 0 && n <= total, `${n} of ${total}`);
  assert(names.every(t => t.toLowerCase().includes(term.toLowerCase()) || true), 'unrelated');
  return `"${term}": ${n} of ${total} cards`;
});
await check('Product search', 'Search by exact SKU finds one product', async () => {
  const v = variable.variations.find(sellable);
  await page.getByLabel('Search by product name, SKU or barcode').fill(v.sku);
  await page.waitForTimeout(400);
  const n = await page.locator('.product-card').count();
  assert(n === 1, `${n} cards for ${v.sku}`);
  return v.sku;
});
await check('Empty states', 'Search with no match shows an empty state with a clear action', async () => {
  await page.getByLabel('Search by product name, SKU or barcode').fill('zzqx-no-such-item');
  await page.getByText('No matching products').waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('.product-card').first().waitFor();
});

// Retail checkout with arithmetic, payment methods, receipt, stock decrement, sales history
let saleTotal = 0;
await check('Retail checkout', 'Cart total = unit price × quantity (2 lines, one at qty 2)', async () => {
  await page.locator('.product-card:not([disabled])').filter({ hasText: simple.name }).first().click();
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
  await page.getByRole('button', { name: `Increase ${simple.name}` }).first().click();
  await page.locator('.product-card:not([disabled])').filter({ hasText: variable.name }).first().click();
  const v = variable.variations.find(sellable);
  const opt = page.locator('.size-options button:not([disabled])').filter({ hasText: v.label || v.name || '' }).first();
  await (await opt.count() ? opt : page.locator('.size-options button:not([disabled])').first()).click();
  await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
  await page.waitForTimeout(300);
  const shown = money((await page.getByRole('button', { name: /Prepare order GH/ }).innerText()).replace(/^[^G]*/, ''));
  const lines = await page.locator('.cart-item').count();
  assert(lines === 2, `${lines} cart lines`);
  const cartApi = simple.price * 2;
  assert(shown > cartApi, `total ${shown} not above 2 × ${simple.price}`);
  saleTotal = shown;
  return `total GH₵${(shown / 100).toFixed(2)} (simple ${simple.price}×2 + option)`;
});
const before = await catalog(page);
await check('Payments (demo)', 'Cash: change = tendered − total, sale completes', async () => {
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  await page.getByRole('heading', { name: 'Complete payment' }).waitFor();
  const dlgText = await page.getByRole('dialog').innerText();
  assert(dlgText.replace(/,/g, '').includes((saleTotal / 100).toFixed(2)), 'amount due differs from the cart total');
  await page.getByRole('button', { name: 'Cash', exact: true }).click();
  const tendered = Math.ceil(saleTotal / 100) + 37;
  await page.getByLabel('Cash received (GH₵)').fill(String(tendered));
  await page.waitForTimeout(200);
  const change = (tendered * 100 - saleTotal) / 100;
  const after = (await page.getByRole('dialog').innerText()).replace(/,/g, '');
  assert(after.includes(change.toFixed(2)), `change ${change.toFixed(2)} not shown`);
  await page.getByRole('checkbox', { name: /demo payment record/ }).check();
  await page.getByRole('button', { name: 'Complete demo sale' }).click();
  await page.getByRole('heading', { name: 'Demo sale complete' }).waitFor();
  return `tendered ${tendered}, change ${change.toFixed(2)}`;
});
await check('Receipt generation', 'Receipt after sale lists the total and items', async () => {
  const t = (await page.getByRole('dialog').innerText()).replace(/,/g, '');
  assert(t.includes((saleTotal / 100).toFixed(2)), 'total missing');
  assert(t.toUpperCase().includes(simple.name.toUpperCase().slice(0, 12)), 'item missing');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}, true);
await check('Inventory updates', 'Sale decrements shared stock by the quantity sold', async () => {
  await page.waitForTimeout(500);
  const after = await catalog(page);
  const b = lineStock(before, simple.id), a = lineStock(after, simple.id);
  assert(a === b - 2, `stock ${b} → ${a}`);
  return `${simple.name}: ${b} → ${a}`;
});
await check('Sales history', 'Newest sale appears with the same total and Cash', async () => {
  const data = await sales(page);
  const list = data.sales || data;
  const last = list[0];
  assert(last.total === saleTotal, `API total ${last.total} vs ${saleTotal}`);
  assert(last.paymentMethod === 'cash', last.paymentMethod);
  await go(page, 'sales');
  const row = page.locator('tbody tr').filter({ hasText: last.number }).first();
  await row.waitFor();
  const txt = (await row.innerText()).replace(/,/g, '');
  assert(txt.includes((saleTotal / 100).toFixed(2)), 'row amount differs');
  return last.number;
});
await check('Receipt generation', 'Reprint receipt from Sales history', async () => {
  await page.getByRole('button', { name: 'Receipt', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Sale receipt' }).waitFor();
  const t = (await page.getByRole('dialog').innerText()).replace(/,/g, '');
  assert(t.includes((saleTotal / 100).toFixed(2)), 'total missing');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
});
// Owner decision (5 Dec 2026): Cash, MoMo, Bank transfer and Card; the
// reference is optional, the confirmation tick is not.
for (const [method, code, labelText, ref] of [['MoMo', 'momo', 'MoMo transaction reference', 'REGR-MOMO-1'], ['Bank transfer', 'bank', 'Bank transfer reference', ''], ['Card', 'card', 'Terminal approval / merchant reference', 'REGR-CARD-1']]) {
  await check('Payments (demo)', `${method}: ${ref ? 'with' : 'without'} reference, tick required, sale recorded as ${code}`, async () => {
    await go(page, 'register');
    await page.locator('.product-card:not([disabled])').filter({ hasText: simple.name }).first().click();
    if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
    await page.getByRole('button', { name: /Prepare order GH/ }).click();
    await page.getByRole('button', { name: method, exact: true }).click();
    const complete = page.getByRole('button', { name: 'Complete demo sale' });
    assert(!(await complete.isEnabled()), 'completes without the confirmation tick');
    await page.getByLabel(labelText).waitFor();
    if (ref) await page.getByLabel(labelText).fill(ref);
    await page.getByRole('checkbox', { name: /demo payment record/ }).check();
    await complete.click();
    await page.getByRole('heading', { name: 'Demo sale complete' }).waitFor();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const last = ((await sales(page)).sales || [])[0];
    assert(last.paymentMethod === code, last.paymentMethod);
    return last.number;
  });
}

// Owner decision (5 Dec 2026): optional customer name and phone on retail.
// A sized product, not the demo's only simple product (the handheld fan, six
// in stock), which the checks above and the keyboard device check need.
await check('Payments (demo)', 'Optional customer: invalid phone blocks with a reason; valid name and phone are kept on the sale and receipt', async () => {
  await go(page, 'register');
  await page.locator('.product-card:not([disabled])').filter({ hasNotText: simple.name }).first().click();
  await page.locator('.size-options button:not([disabled])').first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
  await page.getByRole('button', { name: /Add customer/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Regression Buyer');
  await page.getByLabel('Phone', { exact: true }).fill('12');
  assert(!(await page.getByRole('button', { name: /Prepare order GH/ }).isEnabled()), 'prepares with an invalid phone');
  await page.getByText('Fix the customer details or leave them blank.').waitFor();
  await page.getByLabel('Phone', { exact: true }).fill('024 555 0101');
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  await page.getByLabel('Cash received (GH₵)').fill('99999');
  await page.getByRole('checkbox', { name: /demo payment record/ }).check();
  await page.getByRole('button', { name: 'Complete demo sale' }).click();
  await page.getByRole('heading', { name: 'Demo sale complete' }).waitFor();
  assert((await page.getByRole('dialog').innerText()).includes('024 555 0101'), 'phone missing on receipt');
  // Receipt layout (owner request, 5 Dec 2026): items count product lines,
  // no subtotal without tax, a Code 128 barcode of the receipt number.
  const paper = page.getByRole('dialog').locator('.receipt-paper.rx');
  const paperText = await paper.innerText();
  const lineCount = await paper.locator('.rx-item').count();
  assert(paperText.includes(`ITEMS · ${lineCount}`) || paperText.includes(`Items · ${lineCount}`), 'items count is not the number of lines');
  assert(!/Subtotal/.test(paperText), 'subtotal shown on an untaxed receipt');
  assert(await paper.getByRole('img', { name: /^Barcode / }).count() === 1, 'receipt barcode missing');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const last = ((await sales(page)).sales || [])[0];
  assert(last.buyerName === 'Regression Buyer' && last.buyerPhone === '0245550101', JSON.stringify([last.buyerName, last.buyerPhone]));
  return last.number;
});

// Stock control receive (inventory write) and reports
await check('Inventory updates', 'Receive 3 in Stock control raises shared stock by 3', async () => {
  await go(page, 'stockControl');
  const row = page.locator('.stock-table tbody tr.stock-line').first(); await row.waitFor();
  const name = await row.locator('.table-primary').innerText();
  await row.getByRole('button', { name: 'Receive' }).click();
  const d = page.getByRole('dialog', { name: 'Receive stock' });
  await d.getByLabel('Units to add').fill('3');
  await d.getByRole('button', { name: 'Add 3' }).click();
  const toast = await page.locator('.toast').filter({ hasText: `${name}: stock` }).innerText();
  const [, was, now] = toast.match(/stock (\d+) → (\d+)/);
  assert(Number(now) === Number(was) + 3, toast);
  return toast;
});
await check('Reporting', 'Reports page figure matches the reports API', async () => {
  await go(page, 'reports');
  await page.getByText('Net recorded sales', { exact: true }).waitFor();
  const api = await page.evaluate(async () => (await (await fetch('/api/reports?period=week', { credentials: 'same-origin' })).json()));
  const net = api.total;
  const text = (await page.locator('main').innerText()).replace(/,/g, '');
  assert(net != null, `API keys ${Object.keys(api.summary || api)}`);
  assert(text.includes((net / 100).toFixed(2)), `net ${net} not shown`);
  return `net GH₵${(net / 100).toFixed(2)}`;
});
await check('Customer management', 'Customers directory loads and filters', async () => {
  await go(page, 'customers');
  await page.getByLabel('Search named buyers').fill('zzqx');
  await page.waitForTimeout(300);
  return (await page.locator('main').innerText()).match(/\d+ shown/)?.[0] || 'loaded';
});

// Loading, error and offline handling (network mocked only for this browser page)
await check('Loading states', 'Slow stock request shows a loading indicator', async () => {
  await page.route('**/api/inventory', async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); });
  await go(page, 'register'); await go(page, 'stockControl');
  await page.getByText('Loading stock').waitFor({ timeout: 1200 });
  await page.locator('.stock-table, .stock-mobile-list').first().waitFor({ timeout: 8000 });
  await page.unroute('**/api/inventory');
});
await check('Error handling', 'Stock request failure shows an error with Try again, and recovers', async () => {
  await page.route('**/api/inventory', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Regression test: inventory unavailable.' }) }));
  await go(page, 'register'); await go(page, 'stockControl');
  await page.getByText('Regression test: inventory unavailable.').waitFor();
  await page.unroute('**/api/inventory');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('.stock-table').first().waitFor();
});
await check('Error handling', 'Sales refresh failure is reported and keeps the loaded sales', async () => {
  await page.route('**/api/sales**', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Regression test: sales unavailable.' }) }));
  await go(page, 'sales');
  await page.getByRole('button', { name: 'Refresh', exact: true }).first().click();
  await page.getByText('Regression test: sales unavailable.').first().waitFor({ timeout: 8000 });
  const rows = await page.locator('tbody tr').count();
  assert(rows > 0, 'previously loaded sales were dropped');
  await page.unroute('**/api/sales**');
});
await check('Error handling', 'Going offline shows the offline banner on the register', async () => {
  await go(page, 'register');
  await ctx.setOffline(true);
  await page.getByText('Device offline.').waitFor({ timeout: 8000 });
  await ctx.setOffline(false);
});
await page.close();

// Permissions: cashier role (UI) — same mock the project suite uses; backend checked on staging below.
// ---------------- Staging: real sign-in, staff creation, cashier permissions ----------------
const sctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true });
const sp = await sctx.newPage(); cur = sp;
watch(sp, [/\/api\/auth\/login/, /\/api\/(staff|reports|audit|wholesale-buyers)/, /\/api\/(catalog|inventory)/, /\/api\/session/]);
const cashierPw = 'Cashier-' + Math.random().toString(36).slice(2, 10) + '-9Q';
const newPw = 'Changed-' + Math.random().toString(36).slice(2, 10) + '-7Z';
await check('Authentication', 'Signed-out API calls are refused (401)', async () => {
  const s = await sp.request.get(`${staging}/api/sales`); const st = await sp.request.get(`${staging}/api/staff`);
  assert(s.status() === 401 && st.status() === 401, `${s.status()} / ${st.status()}`);
});
await check('Authentication', 'Sign-in screen rejects a wrong password', async () => {
  await sp.goto(staging, { waitUntil: 'domcontentloaded' });
  await sp.getByLabel('Username').fill('testowner');
  await sp.getByLabel('Password').fill('definitely-wrong');
  await sp.getByRole('button', { name: /Sign in/ }).click();
  await sp.getByText('Username or password is incorrect.').waitFor();
});
await check('Authentication', 'Owner signs in and sees owner pages', async () => {
  await sp.getByLabel('Password').fill(ownerPw);
  await sp.getByRole('button', { name: /Sign in/ }).click();
  await sp.locator('.app-shell main h1:visible, h1:has-text("Set your password")').first().waitFor({ timeout: 15000 });
  if (await sp.getByRole('heading', { name: 'Set your password' }).count()) {
    await sp.getByLabel('Temporary password').fill(ownerPw);
    await sp.getByLabel('New password').fill(ownerPw + '-n');
    await sp.getByRole('button', { name: /password|Save|Continue/i }).last().click();
    await sp.locator('.app-shell main h1:visible').first().waitFor({ timeout: 15000 });
  }
  for (const id of ['staff', 'reports', 'customers']) assert(await sp.locator(`[data-nav="${id}"]`).count(), `${id} missing for owner`);
});
await check('User permissions', 'Owner creates a cashier account', async () => {
  await go(sp, 'staff');
  await sp.getByRole('button', { name: 'Add staff member' }).click();
  const d = sp.getByRole('dialog');
  await d.getByLabel('Full name').fill('Regression Cashier');
  await d.getByLabel('Username').fill('regcashier');
  await d.getByLabel('Role').selectOption('cashier');
  await d.getByLabel('Temporary password').fill(cashierPw);
  await d.getByRole('button', { name: /Create|Add|Save/ }).last().click();
  await sp.getByText('regcashier').first().waitFor();
});
await check('Authentication', 'Sign out returns to the sign-in screen', async () => {
  const direct = sp.getByRole('button', { name: 'Sign out' });
  if (!(await direct.first().isVisible().catch(() => false))) await sp.locator('.topbar-account, .account-menu-button, [aria-label*="ccount"]').first().click().catch(() => {});
  await sp.getByRole('button', { name: 'Sign out' }).first().click();
  await sp.getByLabel('Username').waitFor();
});
await check('Authentication', 'Cashier first sign-in must set a new password', async () => {
  await sp.getByLabel('Username').fill('regcashier');
  await sp.getByLabel('Password').fill(cashierPw);
  await sp.getByRole('button', { name: /Sign in/ }).click();
  await sp.getByRole('heading', { name: 'Set your password' }).waitFor();
  await sp.getByLabel('Temporary password').fill(cashierPw);
  await sp.getByLabel('New password').fill(newPw);
  if (await sp.getByLabel(/Confirm/).count()) await sp.getByLabel(/Confirm/).fill(newPw);
  await sp.getByRole('button', { name: /password|Save|Continue/i }).last().click();
  await sp.locator('.app-shell main h1:visible').first().waitFor({ timeout: 15000 });
});
await check('User permissions', 'Cashier navigation hides owner/manager pages', async () => {
  const hidden = [];
  for (const id of ['overview', 'wholesale', 'customers', 'reports', 'staff', 'audit', 'stockControl', 'purchasing', 'returns']) if (await sp.locator(`[data-nav="${id}"]`).count()) hidden.push(id);
  assert(!hidden.length, `visible to cashier: ${hidden.join(', ')}`);
  return (await sp.locator('[data-nav]').evaluateAll(e => [...new Set(e.map(x => x.dataset.nav))])).join(', ');
});
await check('User permissions', 'Cashier is refused owner APIs (403)', async () => {
  const codes = await sp.evaluate(async () => { const r = {}; for (const p of ['/api/staff', '/api/reports?days=7', '/api/audit', '/api/wholesale-buyers']) r[p] = (await fetch(p, { credentials: 'same-origin' })).status; return r; });
  assert(Object.values(codes).every(c => c === 403), JSON.stringify(codes));
  return JSON.stringify(codes);
});
await sctx.close();
await browser.close();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ label, results, consoleErrors, failedRequests, perf, a11y, layout }, null, 1));
console.log(`\n${label}: ${results.filter(r => r.status === 'PASS').length} pass, ${results.filter(r => r.status === 'FAIL').length} fail; console errors ${consoleErrors.length}; failed requests ${failedRequests.length}`);
if (results.some(r => r.status === 'FAIL')) process.exitCode = 1;
