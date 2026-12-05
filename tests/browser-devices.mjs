// Device and keyboard checkout on an isolated demo: a cash sale at phone,
// tablet and small-laptop sizes (pay button on screen, sale recorded, receipt
// fits), then a keyboard-only add-to-cart with Escape restoring focus.
// Run by `npm run test:regression`, or alone against a demo server:
//   TEST_BASE_URL=http://127.0.0.1:3000 node tests/browser-devices.mjs
import { launchBrowser, testBase } from './browser-helpers.mjs';
const label = process.env.REGRESSION_LABEL || 'current';
const base = process.env.REGRESSION_DEMO_URL || testBase;
const browser = await launchBrowser();
let pass = 0, fail = 0; const errors = [];
async function check(name, fn, page) {
  try { const d = await fn(); pass++; console.log(`PASS ${name}${d ? ' — ' + d : ''}`); }
  catch (e) { fail++; console.log(`FAIL ${name} — ${e.message.split('\n')[0]}`); await page?.screenshot({ path: `test-results/devices-${label}-${fail}.png` }).catch(() => {}); }
}
const count = page => page.evaluate(async () => ((await (await fetch('/api/sales', { credentials: 'same-origin' })).json()).sales || []).length);
// One page, resized per device: the bundled Chromium runs single-process and
// does not survive a second page or a page close.
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
let w = 390;
page.on('pageerror', e => errors.push(`${w}: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`${w}: ${m.text().slice(0, 160)}`); });
for (const [width, h] of [[390, 844], [820, 1180], [1024, 768]]) {
  w = width;
  await page.setViewportSize({ width: w, height: h });
  await check(`${w}px: tap product → cart → cash sale completes`, async () => {
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('.product-card').first().waitFor();
    const before = await count(page);
    const card = page.locator('.product-card:not([disabled])').filter({ hasNotText: /sizes/ }).first();
    const name = (await card.innerText()).split('\n').find(line => line.trim() && !/^Add to sale/.test(line));
    await card.click();
    if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
    const view = page.getByRole('button', { name: /View sale/ });
    if (await view.isVisible().catch(() => false)) await view.click();
    await page.getByRole('button', { name: /Prepare order GH/ }).click();
    await page.getByRole('heading', { name: 'Complete payment' }).waitFor();
    const box = await page.getByRole('button', { name: 'Complete demo sale' }).boundingBox();
    if (!box || box.y + box.height > h + 1 || box.x < 0 || box.x + box.width > w + 1) throw new Error(`pay button off screen ${JSON.stringify(box)}`);
    await page.getByRole('button', { name: 'Cash', exact: true }).click();
    await page.getByLabel('Cash received (GH₵)').fill('1000');
    await page.getByRole('checkbox', { name: /demo payment record/ }).check();
    await page.getByRole('button', { name: 'Complete demo sale' }).click();
    await page.getByRole('heading', { name: 'Demo sale complete' }).waitFor();
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const after = await count(page);
    if (after !== before + 1) throw new Error(`sales ${before} → ${after}`);
    if (o > 0) throw new Error(`receipt overflows by ${o}px`);
    return name;
  }, page);
}
// Keyboard only at 1366: search shortcut, add with Enter, open payment, Escape closes and restores focus.
const kp = page;
w = 1366;
await kp.setViewportSize({ width: 1366, height: 900 });
await check('Keyboard: "/" focuses search, Enter adds a product, payment opens and Escape closes it', async () => {
  await kp.goto(base, { waitUntil: 'domcontentloaded' });
  await kp.locator('.product-card').first().waitFor();
  await kp.locator('body').click({ position: { x: 5, y: 400 } });
  await kp.keyboard.press('/');
  const focused = await kp.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  if (!/Search/.test(focused || '')) throw new Error(`focus on ${focused}`);
  await kp.keyboard.type('fan');
  await kp.waitForTimeout(300);
  for (let i = 0; i < 40; i++) { await kp.keyboard.press('Tab'); if (await kp.evaluate(() => document.activeElement?.classList.contains('product-card'))) break; }
  await kp.keyboard.press('Enter');
  if (await kp.getByRole('dialog').count()) await kp.keyboard.press('Enter');
  await kp.locator('.cart-item').first().waitFor();
  const prep = kp.getByRole('button', { name: /Prepare order GH/ });
  await prep.focus(); await kp.keyboard.press('Enter');
  await kp.getByRole('heading', { name: 'Complete payment' }).waitFor();
  await kp.keyboard.press('Escape');
  await kp.getByRole('heading', { name: 'Complete payment' }).waitFor({ state: 'detached' });
  const back = await kp.evaluate(() => document.activeElement?.textContent || '');
  if (!/Prepare order/.test(back)) throw new Error(`focus returned to "${back.slice(0, 40)}"`);
}, kp);
await browser.close();
console.log(`${label}: ${pass} pass, ${fail} fail; console/page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
if (fail) process.exitCode = 1;
