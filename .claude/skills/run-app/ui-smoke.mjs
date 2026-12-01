// UI smoke test — drives the real login page in headless Chromium and
// screenshots the logged-in app. Requires the dev servers running
// (see smoke.sh) and the `playwright` devDependency + Chromium installed
// (`npx playwright install chromium`, one-time per machine).
//
// Usage:
//   SMOKE_EMAIL=... SMOKE_PASSWORD=... node .claude/skills/run-app/ui-smoke.mjs
// Use a local test account. Credentials come from the environment only, never
// from argv (visible in the process list) or this file. Screenshots land in tmp-shots/.
//
// Gotcha: the login form has BOTH a "Log In" tab toggle and a "Log In →"
// submit button. Clicking the generic "Log In" text hits the tab and
// silently clears the form — always target "Log In →" to submit.

import { chromium } from 'playwright';

const EMAIL = process.env.SMOKE_EMAIL;
const PASSWORD = process.env.SMOKE_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error('Set SMOKE_EMAIL and SMOKE_PASSWORD to a local test account.');
  process.exit(2);
}
const BASE = process.env.APP_URL || 'http://localhost:5173';
const OUT = 'tmp-shots';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const log = (...a) => console.log(...a);

page.on('pageerror', e => log('PAGE-ERROR:', e.message));
page.on('response', r => { if (r.url().includes('/api/auth/login')) log('LOGIN-RESPONSE:', r.status()); });

let ok = false;
try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/01-login-page.png`, fullPage: true });

  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await page.screenshot({ path: `${OUT}/02-filled.png`, fullPage: true });

  // Target the submit button specifically, NOT the "Log In" tab toggle.
  await Promise.all([
    page.waitForResponse(r => r.url().includes('/api/auth/login')).catch(() => null),
    page.locator('button:has-text("Log In →")').first().click(),
  ]);
  await page.waitForTimeout(3000);

  log('URL after login:', page.url());
  await page.screenshot({ path: `${OUT}/03-after-login.png`, fullPage: true });

  ok = page.url().includes('/projects') || page.url() !== `${BASE}/`;
  log(ok ? 'LOGIN OK' : 'LOGIN FAILED — still on login page');
} catch (e) {
  log('ERROR:', e.message);
  await page.screenshot({ path: `${OUT}/error.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}
process.exit(ok ? 0 : 1);
