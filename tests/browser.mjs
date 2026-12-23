import { openBrowser, recordFailure, testBase as base } from './browser-helpers.mjs';
const { browser, page, pageErrors } = await openBrowser();
page.on('console', msg => { if (msg.type() === 'error') console.log('CONSOLE:', msg.text()); });
try {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Point of sale', exact: true }).waitFor();
  await page.locator('.product-card').first().waitFor();
  await page.screenshot({ path: 'test-results/register-desktop.png', fullPage: true });
  console.log('Loaded', await page.locator('.product-card').count(), 'products');
  console.log('Images', await page.locator('.product-image img').evaluateAll(imgs => imgs.map(i => ({ loaded: i.complete && i.naturalWidth > 0, src: i.src })).slice(0,3)));
  const target = await page.evaluate(async () => {
    const data = await (await fetch('/api/catalog', { credentials: 'same-origin' })).json();
    const available = line => line.purchasable && line.stockStatus !== 'outofstock' && (!line.manageStock || line.stock == null || line.stock > 0);
    const variable = (data.products || []).find(p => p.type === 'variable' && p.variations.some(available));
    if (!variable) throw new Error('No in-stock demo variation available');
    const variant = variable.variations.find(available);
    return { name: variable.name, price: variant.price };
  });
  await page.locator('.product-card:not([disabled])').filter({ hasText: target.name }).click();
  await page.locator('.size-options button:not([disabled])').first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Add to sale/ }).click();
  await page.screenshot({ path: 'test-results/cart-desktop.png', fullPage: true });
  await page.getByRole('button', { name: /Prepare order GH/ }).click();
  await page.getByRole('heading', { name: 'Complete payment' }).waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  const paymentLayout = await page.locator('.checkout-modal').evaluate(el => ({
    confirmation: el.querySelector('.payment-confirm').getBoundingClientRect().bottom,
    footerTop: el.querySelector('.modal-footer').getBoundingClientRect().top,
    footerBottom: el.querySelector('.modal-footer').getBoundingClientRect().bottom,
  }));
  if (paymentLayout.confirmation > paymentLayout.footerTop + 1 || paymentLayout.footerBottom > 801) {
    throw new Error(`Payment confirmation or action is obscured at counter height: ${JSON.stringify(paymentLayout)}`);
  }
  await page.screenshot({ path: 'test-results/checkout.png' });
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.getByRole('button', { name: 'MoMo', exact: true }).click();
  if (await page.getByRole('button', { name: 'MoMo', exact: true }).getAttribute('aria-pressed') !== 'true') throw new Error('Payment method selection is not announced.');
  await page.getByLabel('MoMo transaction reference').fill('DEMO-CHECK-123');
  await page.getByRole('checkbox', { name: /demo payment record/ }).check();
  await page.getByRole('button', { name: 'Card', exact: true }).click();
  if (await page.getByLabel('Terminal approval / merchant reference').inputValue() || await page.getByRole('checkbox', { name: /demo payment record/ }).isChecked()) throw new Error('Switching payment methods retained an unverified reference or confirmation.');
  await page.getByRole('button', { name: 'Cash', exact: true }).click();
  await page.getByLabel('Cash received (GH₵)').fill(String(Math.ceil(target.price / 100) + 20));
  await page.getByRole('checkbox', { name: /demo payment record/ }).check();
  await page.getByRole('button', { name: 'Complete demo sale' }).click();
  await page.getByRole('heading', { name: 'Demo sale complete' }).waitFor();
  await page.screenshot({ path: 'test-results/receipt.png' });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const scanSku = await page.evaluate(async () => {
    const response = await fetch('/api/catalog', { credentials: 'same-origin' });
    const data = await response.json();
    for (const product of data.products || []) {
      const variant = (product.variations || []).find(v => v.sku && v.stock > 0 && v.stockStatus !== 'outofstock');
      if (variant) return variant.sku;
    }
    throw new Error('No in-stock demo variation SKU available for scanner test');
  });
  await page.getByRole('button', { name: 'Scan product' }).click();
  await page.getByLabel('Barcode or SKU').fill(scanSku);
  await page.getByRole('button', { name: 'Find product' }).click();
  await page.locator('.cart-item').waitFor();
  console.log('Scanner exact variation: PASS');
  await page.getByRole('button', { name: 'Hold sale', exact: true }).click();
  await page.getByRole('button', { name: /Held sales/ }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  console.log('Hold/resume: PASS');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('dialog', { name: 'Clear this sale?' }).getByRole('button', { name: 'Clear sale' }).click();
  if (await page.locator('.cart-item').count()) throw new Error('Clear sale did not empty the cart.');
  await page.locator('[data-nav="sales"]').click();
  await page.getByRole('button', { name: 'Receipt', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Sale receipt' }).waitFor();
  await page.pdf({ path: 'test-results/receipt.pdf', preferCSSPageSize: true, printBackground: true });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.locator('[data-nav="inventory"]').click();
  await page.getByRole('heading', { name: 'Inventory', exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/inventory.png', fullPage: true });
  await page.locator('[data-nav="reports"]').click();
  await page.getByText('Net recorded sales', { exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/reports.png', fullPage: true });
  await page.locator('[data-nav="connection"]').click();
  await page.getByRole('button', { name: 'Test connection', exact: true }).click();
  await page.getByText('Demo is isolated from your website.', { exact: false }).waitFor();
  await page.screenshot({ path: 'test-results/connection.png', fullPage: true });
  await page.locator('[data-nav="staff"]').click();
  await page.getByRole('heading', { name: 'Staff & access', exact: true }).waitFor();
  await page.locator('[data-nav="shifts"]').click();
  await page.getByRole('heading', { name: 'Shifts & drawer', exact: true }).waitFor();
  // Make the walkthrough repeatable even if a previous run left a demo shift open.
  await page.evaluate(async () => {
    const current = await (await fetch('/api/shifts/current', { credentials: 'same-origin' })).json();
    if (current.shift) {
      await fetch(`/api/shifts/${current.shift.id}/close`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ closingCash: current.shift.expectedCash, note: 'Browser test cleanup' }) });
    }
  });
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByLabel('Opening cash float (GH₵)').fill('50');
  await page.getByRole('button', { name: 'Open shift', exact: true }).click();
  await page.getByRole('heading', { name: 'Current shift' }).waitFor();
  await page.getByLabel('Amount (GH₵)').fill('10');
  await page.getByLabel('Reason', { exact: true }).fill('Browser test float top-up');
  await page.getByRole('button', { name: 'Record movement' }).click();
  await page.getByText('Cash movement recorded.').waitFor();
  await page.getByLabel('Counted closing cash (GH₵)').fill('60');
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Close shift & record count' }).click();
  await page.getByText('Shift closed. Variance:').waitFor();
  await page.screenshot({ path: 'test-results/shifts.png', fullPage: true });
  await page.locator('[data-nav="audit"]').click();
  await page.getByRole('heading', { name: 'Audit log', exact: true }).waitFor();
  await page.getByText('shift.closed', { exact: false }).first().waitFor();
  await page.locator('[data-nav="connection"]').click();
  await page.getByRole('button', { name: 'Run diagnostics' }).click();
  await page.getByText('Server-side credentials', { exact: false }).waitFor();
  await page.locator('.help-nav').click();
  await page.getByRole('heading', { name: 'Your quick guide' }).waitFor();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.locator('[data-nav="register"]').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/register-mobile.png', fullPage: true });
  await page.getByRole('button', { name: /View sale/ }).click();
  await page.getByRole('heading', { name: /Current sale/ }).waitFor();
  await page.screenshot({ path: 'test-results/cart-mobile.png' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  if (overflow) throw new Error('Mobile horizontal overflow');
  if (pageErrors.length) throw new Error(pageErrors.join('\n'));
  console.log('PASS: register, variations, cash checkout, receipt, scanner, hold/resume, inventory, reports, connection, staff, shifts, audit, diagnostics, help, mobile.');
} catch (error) {
  await recordFailure(page, error, 'failure', pageErrors);
  process.exitCode = 1;
} finally { await browser.close(); }
