import assert from 'node:assert/strict';
import { openBrowser, recordFailure, testBase as base } from './browser-helpers.mjs';

// Payment on delivery, end to end in the demo workspace.
const { browser, page, pageErrors } = await openBrowser({ reducedMotion: 'reduce' });
const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const dialog = page.getByRole('dialog');
const shots = process.env.DELIVERY_SHOTS;
const shot = name => shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null;
// What reaches the paper: the print copy as rendered for the printer.
const printed = async what => {
  await page.emulateMedia({ media: 'print' });
  const paper = await page.locator('#print-root').innerText();
  for (const detail of ['Ama Test', '024 123 4567', 'East Legon, near the school']) assert.ok(paper.includes(detail), `${what} prints ${detail}`);
  await shot(`print-${what.replace(' ', '-')}`);
  await page.emulateMedia({ media: 'screen' });
};
// Stands in for the Windows till, which handles each id only once.
await page.addInitScript(() => { window.__till = []; window.mansuTill = { printReceipt: async () => {}, receiptReady: async (id, method) => { window.__till.push([id, method]); return { printed: false }; } }; });
try {
  assert.equal((await (await page.request.get(`${base}/api/health`)).json()).mode, 'demo', 'Isolated demo only.');
  await page.goto(base, { waitUntil: 'networkidle' });
  const name = await page.evaluate(async () => (await (await fetch('/api/catalog')).json()).products
    .find(p => p.type === 'variable' && p.variations.some(v => v.stock > 2)).name);
  await page.locator('.product-card:not([disabled])').filter({ hasText: name }).first().click();
  await page.locator('.size-options button:not([disabled])').first().click();
  await dialog.getByRole('button', { name: /Add to sale/ }).click();
  await page.getByRole('button', { name: /Add customer/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Ama Test');
  await page.getByLabel('Location', { exact: true }).fill('Osu');
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  const option = button('Payment on delivery', dialog);
  await option.click();
  assert.equal(await option.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#cash-received').count(), 0, 'no money is asked for now');
  const send = button('Send out for delivery', dialog);
  assert.ok(await send.isDisabled());
  assert.match(await page.locator('#pay-reason').innerText(), /phone number/);
  await page.getByLabel('Customer phone').fill('024 123 4567');
  assert.equal(await page.getByLabel(/Delivery location/).inputValue(), 'Osu', 'taken from the register');
  await page.getByLabel(/Delivery location/).fill('East Legon, near the school');
  await dialog.locator('.payment-confirm input').check();
  await shot('dialog');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => { const o = document.querySelector('.payment-options'); return o.scrollWidth <= o.clientWidth; }), 'options fit a phone');
  await shot('dialog-phone');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await send.click();
  await page.getByRole('heading', { name: 'Delivery slip' }).waitFor();
  const slip = await dialog.locator('.receipt-paper').innerText();
  assert.match(slip, /NOT PAID — PAYMENT ON DELIVERY/); assert.match(slip, /East Legon/); assert.match(slip, /To collect/i);
  await shot('slip');
  await printed('slip');
  await button('Done', dialog).click();

  await page.locator('[data-nav="sales"]').click();
  await page.getByText(/1 out for delivery/).waitFor();
  const row = page.locator('tbody tr', { hasText: 'Out for delivery' });
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /Payment on delivery/);
  await shot('sales');
  await button('Record payment', row).click();
  await page.getByRole('heading', { name: 'Record payment for delivery' }).waitFor();
  assert.equal(await button('Payment on delivery', dialog).count(), 0);
  // No open shift: nothing was recorded, so the window stays usable.
  await page.route('**/api/sales/*/pay', route => route.fulfill({ status: 409, json: { error: 'Open a shift before recording this payment.', code: 'SHIFT_REQUIRED' } }), { times: 1 });
  await button('Exact amount', dialog).click();
  await dialog.locator('.payment-confirm input').check();
  await button('Complete demo sale', dialog).click();
  await dialog.getByText('Open a shift before recording this payment.').waitFor();
  assert.equal(await dialog.getByText(/needs review/).count(), 0);
  await button('Exact amount', dialog).click();
  await dialog.locator('.payment-confirm input').check();
  await button('Complete demo sale', dialog).click();
  await page.getByRole('heading', { name: 'Sale receipt' }).waitFor();
  await printed('paid receipt');
  // The app tells the till only after the receipt is painted.
  await page.waitForFunction(() => window.__till.length >= 2);
  const till = await page.evaluate(() => window.__till);
  assert.equal(till.length, 2); assert.notEqual(till[0][0], till[1][0], 'the slip does not use up the receipt: drawer and auto-print still work');
  assert.equal(till[1][1], 'cash');
  assert.doesNotMatch(await dialog.locator('.receipt-paper').innerText(), /NOT PAID/);
  await button('Done', dialog).click();
  await page.getByText(/1 out for delivery/).waitFor({ state: 'detached' });
  assert.deepEqual(pageErrors, []);
  console.log('PASS: payment on delivery, slip, amount to collect and later payment.');
} catch (error) { await recordFailure(page, error, 'delivery-failure', pageErrors); process.exitCode = 1; }
finally { await browser.close(); }
