import { openBrowser, recordFailure, testBase as base } from './browser-helpers.mjs';

// Browser fixture runs against the isolated demo server. Rewrite only its
// browser responses: no live Woo URL or real POS order/payment is contacted.
const { browser, page, pageErrors } = await openBrowser();
let payRequests = 0;
let taxableFixture = false;
try {
  await page.route('**/api/auth/demo', async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.config = {
      ...data.config, mode: 'live', liveReadOnly: false, configured: true,
      writesEnabled: true, wholesaleWritesEnabled: false, requireShift: false,
      paymentMethods: ['cash', 'momo', 'bank', 'card'], storeUrl: 'https://mansutrendzgh.com',
    };
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/catalog*', async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.products = data.products.map(p => ({ ...p, stockSource: 'product',
      variations: p.variations.map(v => ({ ...v, stockSource: 'variation' })) }));
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/sales/prepare', route => route.fulfill({ status: 201, json: {
    sale: { id: 'isolated-ui-fixture', number: 'FIXTURE-ONLY', status: 'awaiting_payment',
      saleType: 'retail', items: [{ productId: 7331, variationId: 0, name: 'Fixture item',
        quantity: 1, price: 19900, total: 19900 }], subtotal: taxableFixture ? 19400 : 19900,
      total: 19900, tax: taxableFixture ? 500 : 0 },
  } }));
  await page.route('**/api/sales/*/pay', route => { payRequests++; return route.abort(); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Point of sale', exact: true }).waitFor();
  await page.locator('.product-card:not([disabled])').first().click();
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  const modal = page.getByRole('dialog', { name: 'Complete payment' });
  await modal.waitFor();
  // Owner decision (5 Dec 2026): live records cash, MoMo, bank transfer and card.
  for (const name of ['Cash', 'MoMo', 'Bank transfer', 'Card']) {
    if (await modal.getByRole('button', { name, exact: true }).count() !== 1) throw new Error(`Live payment UI must offer ${name}.`);
  }
  if (await modal.getByRole('button', { name: 'Cash', exact: true }).getAttribute('aria-pressed') !== 'true') throw new Error('Cash must be preselected.');
  if (await modal.locator('.amount-due small').count()) throw new Error('Zero-tax order displayed a tax claim.');
  await modal.getByRole('button', { name: 'Leave unpaid' }).click();
  taxableFixture = true;
  await page.locator('.product-card:not([disabled])').first().click();
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  await modal.getByText('Includes GH₵5.00 tax · authoritative store total').waitFor();
  // The physical count tools run only on the read-only pilot; a trading till
  // must not offer a page whose every panel is locked.
  if (await page.locator('[data-nav="physicalCounts"]').count()) throw new Error('A trading till offered the pilot-only Physical stock counts page.');
  if (await page.locator('[data-nav="stockSafety"]').count() !== 1) throw new Error('Stock safety review must stay available on a trading till.');
  if (payRequests || pageErrors.length) throw new Error(`Unexpected payment request or browser errors: ${pageErrors.join('; ')}`);
  console.log('PASS: isolated live-mode UI offers cash only and displays tax only when returned; no payment request sent.');
} catch (error) {
  await recordFailure(page, error, 'live-cash-browser-failure', pageErrors);
  process.exitCode = 1;
} finally {
  // A catalog response may still be inside route.fetch() after the visual
  // assertions pass. Drain intercepted requests before disposing its context.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await browser.close();
}
