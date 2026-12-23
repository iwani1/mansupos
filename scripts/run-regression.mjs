// Starts a throwaway demo server (production build) and a local staging
// server (development mode: production staging needs an HTTPS public origin;
// its store URL is an unresolvable .invalid host, so nothing reaches
// WooCommerce or a payment provider), runs tests/browser-regression.mjs and tests/browser-devices.mjs
// against them, then stops both and deletes their data. Needs `npm run build`
// first (the demo server serves dist). Usage: npm run test:regression
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mansu-regression-'));
const ownerPassword = `Regression-${crypto.randomBytes(12).toString('hex')}`;
const passwordFile = path.join(work, 'owner-password');
fs.writeFileSync(passwordFile, ownerPassword, { mode: 0o600 });

const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.unref(); s.on('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const servers = [];
async function start(name, env) {
  const port = await freePort();
  const dataDir = path.join(work, name); fs.mkdirSync(dataDir);
  const log = fs.openSync(path.join(work, `${name}.log`), 'w');
  const childEnv = { ...process.env, ...env, PORT: String(port), POS_DATA_DIR: dataDir };
  if (!env.NODE_ENV) delete childEnv.NODE_ENV;
  const child = spawn(process.execPath, ['server/index.js'], { cwd: root, env: childEnv, stdio: ['ignore', log, log] });
  servers.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`${name} server exited:\n${fs.readFileSync(path.join(work, `${name}.log`), 'utf8').slice(0, 2000)}`);
    try { if ((await fetch(`${base}/api/health`)).ok) return base; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`${name} server did not start`);
}

let failed = false;
try {
  const demo = await start('demo', { POS_MODE: 'demo', NODE_ENV: 'production' });
  const staging = await start('staging', { POS_MODE: 'staging', WOO_BASE_URL: 'https://staging.example.invalid', POS_OWNER_USERNAME: 'testowner', POS_OWNER_PASSWORD: ownerPassword });
  const env = { ...process.env, REGRESSION_DEMO_URL: demo, REGRESSION_STAGING_URL: staging, REGRESSION_OWNER_PASSWORD_FILE: passwordFile };
  for (const file of ['tests/browser-regression.mjs', 'tests/browser-devices.mjs']) {
    const run = spawnSync(process.execPath, [file], { cwd: root, env, stdio: 'inherit' });
    if (run.status !== 0) failed = true;
  }
} catch (error) { console.error(error.message); failed = true; }
finally {
  for (const child of servers) child.kill();
  fs.rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
