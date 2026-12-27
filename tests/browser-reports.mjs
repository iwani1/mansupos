import assert from 'node:assert/strict';
import { openBrowser, recordFailure, testBase as base } from './browser-helpers.mjs';
import { addDays, isoDay, periodRange } from '../server/report-period.js';

// Sales report periods. Only browser responses change; no sale is created.
const { browser, page, pageErrors } = await openBrowser({ reducedMotion: 'reduce' });
const real = isoDay(Date.now());
// The page is opened "yesterday" and the server's day then moves on to today,
// as when a till is left on the Reports page past midnight.
let serverDay = addDays(real, -1);
const asked = [];
const button = name => page.getByRole('button', { name, exact: true });
const label = () => page.locator('.report-stepper strong').innerText();
const focused = () => page.evaluate(() => document.activeElement !== document.body && Boolean(document.activeElement?.closest('.report-controls')));
const settled = () => page.locator('.stats-grid.four').waitFor();
try {
  assert.equal((await (await page.request.get(`${base}/api/health`)).json()).mode, 'demo', 'Isolated demo only.');
  await page.clock.setFixedTime(new Date(`${serverDay}T23:50:00Z`));
  await page.route(url => url.pathname === '/api/reports', async route => {
    const url = new URL(route.request().url());
    asked.push(url.search);
    const period = url.searchParams.get('period');
    if (period && !url.searchParams.has('date')) url.searchParams.set('date', serverDay);
    const response = await route.fetch({ url: url.href });
    const data = await response.json();
    if (period) Object.assign(data, { today: serverDay, firstSaleDay: addDays(real, -400), total: 30, previous: { ...data.previous, total: 10000 } });
    await route.fulfill({ response, json: data });
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('[data-nav="reports"]').click();
  await settled();
  assert.match(await page.locator('.stat-card').first().innerText(), /Down 99% /, 'a fall that leaves something is never 100%');

  await button('Daily').click(); await settled();
  const yesterday = await label();
  serverDay = real;
  let exported = '';
  await page.route('**/api/reports/export*', route => { exported = new URL(route.request().url()).search; return route.fulfill({ contentType: 'text/csv', body: 'x' }); });
  const download = page.waitForEvent('download');
  await button('Export CSV').click();
  const file = (await download).suggestedFilename();
  assert.equal(exported, `?period=day&date=${addDays(real, -1)}`, 'the export asks for the day on screen');
  assert.ok(file.includes(addDays(real, -1)));

  // Midnight passes while an earlier day is on screen: Next still moves one
  // day, not straight to the new today.
  serverDay = addDays(real, -1);
  await button('Previous day').click(); await settled();
  serverDay = real;
  await button('Next day').click(); await settled();
  assert.equal(await label(), yesterday, 'Next moves exactly one day after midnight');
  await button('Next day').focus();
  await page.keyboard.press('Enter'); await settled();
  assert.notEqual(await label(), yesterday);
  assert.equal(await button('Next day').isDisabled(), true);
  assert.ok(await focused(), 'focus stays on the controls when Next reaches today');
  const count = asked.length;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  assert.equal(asked.length, count, 'Next does nothing at today');

  await button('Weekly').click(); await settled();
  await button('Previous week').click(); await settled();
  await button('This week').focus();
  await page.keyboard.press('Enter'); await settled();
  assert.ok(await focused(), 'focus stays on the controls after This week');
  // Coming back to the running week lands on today, not on its Monday.
  await button('Previous week').click(); await button('Next week').click(); await settled();
  await button('Daily').click(); await settled();
  assert.equal(await page.getByLabel('Go to date').inputValue(), real);

  // Quick stepping ends on the last period asked for.
  await button('Monthly').click(); await settled();
  for (let i = 0; i < 4; i++) await button('Previous month').click();
  await settled();
  let from = periodRange('month', real).from;
  for (let i = 0; i < 4; i++) from = periodRange('month', addDays(from, -1)).from;
  assert.equal(asked.at(-1), `?period=month&date=${from}`);
  await button('Recent days').click(); await settled();
  assert.deepEqual(pageErrors, []);
  console.log('PASS: report periods across midnight, export range, keyboard focus and quick stepping.');
} catch (error) { await recordFailure(page, error, 'reports-failure', pageErrors); process.exitCode = 1; }
finally { await browser.close(); }
