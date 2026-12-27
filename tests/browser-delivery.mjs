import assert from 'node:assert/strict';
import { openBrowser, recordFailure, testBase as base } from './browser-helpers.mjs';

// Payment on delivery, end to end in the demo workspace.
const { browser, page, pageErrors } = await openBrowser({ reducedMotion: 'reduce' });
const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const dialog = page.getByRole('dialog');
const shots = process.env.DELIVERY_SHOTS;
const shot = name => shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null;
try {
  assert.equal((await (await page.request.get(`${base}/api/health`)).json()).mode, 'demo', 'Isolated demo only.');
  await page.goto(base, { waitUntil: 'networkidle' });
  const name = await page.evaluate(async () => (await (await fetch('/api/catalog')).json()).products
    .find(p => p.type === 'variable' && p.variations.some(v => v.stock > 2)).name);
  await page.locator('.product-card:not([disabled])').filter({ hasText: name }).first().click();
  await page.locator('.size-options button:not([disabled])').first().click();
  await dialog.getByRole('button', { name: /Add to sale/ }).click();
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  const option = button('Payment on delivery', dialog);
  await option.click();
  assert.equal(await option.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#cash-received').count(), 0, 'no money is asked for now');
  const send = button('Send out for delivery', dialog);
  assert.ok(await send.isDisabled());
  assert.match(await page.locator('#pay-reason').innerText(), /phone number/);
  await page.getByLabel('Customer phone').fill('024 123 4567');
  await page.getByLabel(/Delivery address/).fill('East Legon, near the school');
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
  await button('Exact amount', dialog).click();
  await dialog.locator('.payment-confirm input').check();
  await button('Complete demo sale', dialog).click();
  await page.getByRole('heading', { name: 'Sale receipt' }).waitFor();
  assert.doesNotMatch(await dialog.locator('.receipt-paper').innerText(), /NOT PAID/);
  await button('Done', dialog).click();
  await page.getByText(/1 out for delivery/).waitFor({ state: 'detached' });
  assert.deepEqual(pageErrors, []);
  console.log('PASS: payment on delivery, slip, amount to collect and later payment.');
} catch (error) { await recordFailure(page, error, 'delivery-failure', pageErrors); process.exitCode = 1; }
finally { await browser.close(); }
