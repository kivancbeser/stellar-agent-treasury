// While an owner's action or a testnet payment is under way, nothing else on the page can be clicked. OFFLINE: the testnet backend and
// the set-up are replaced by stand-ins that hold each action until the test lets it go. No network, no passkey, no transaction.
// Needs the built site:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/owner-wait.mjs [base url] [folder for screenshots]
import { createRequire } from 'node:module';
import { Keypair } from '@stellar/stellar-sdk';
import { ownerPayment } from './owner-context.mjs';
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = (process.argv[2] ?? 'http://localhost:5191').replace(/\/$/, ''), OUT = process.argv[3];
const checks = [], ok = (name, pass, detail = '') => { checks.push(!!pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };
const account = ownerPayment(1).call.account, seed = Keypair.random().secret();

// The page's own simulation, called 'testnet', whose slow steps wait for window.__go() or window.__stop(error).
const BACKEND = `export * from './testnet-backend.js?real'; import { createSimulation } from './simulation.js';
window.__calls = [];
const hold = (what) => new Promise((yes, no) => { window.__calls.push(what); window.__go = yes; window.__stop = (code) => no(Object.assign(new Error('The passkey prompt was closed or timed out. Nothing was signed.'), { code })); });
export function createTestnetBackend() { const sim = createSimulation({ snapshot: null }), slow = (what, fn) => async (...a) => { await hold(what); return fn(...a); };
  return { ...sim, kind: 'testnet', open: () => [], pay: slow('pay', sim.pay), ownerPay: slow('ownerPay', sim.ownerPay), suspend: slow('suspend', sim.suspend), resume: slow('resume', sim.resume) }; }`;
const SETUP = `export * from './testnet-setup.js?real'; export const isReady = () => true; export const setUpTreasury = async () => ({ session: { account: '${account}' } });`;

const b = await chromium.launch({ headless: true });
async function flow([label, viewport]) {
  const ctx = await b.newContext({ viewport }), p = await ctx.newPage(), errors = [], outside = []; p.setDefaultTimeout(8_000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => !u.href.startsWith(BASE), (r) => { outside.push(r.request().url()); return r.abort(); });
  const js = (body) => (r) => (r.request().url().includes('?real') ? r.continue() : r.fulfill({ contentType: 'text/javascript', body }));
  await p.route('**/agent/testnet-backend.js*', js(BACKEND)); await p.route('**/agent/testnet-setup.js*', js(SETUP));
  const session = { account, ownerKind: 'passkey', passkey: { credentialId: '00', publicKey: '04' }, adminRuleId: 0, emergencyRuleId: 1, agents: [{ name: 'research', ruleId: 2 }, { name: 'operations', ruleId: 3 }], feePayer: seed };
  await p.goto(`${BASE}/#treasury`); await p.evaluate((v) => sessionStorage.setItem('hpq-treasury-v1', v), JSON.stringify({ env: 'testnet', state: { session } }));
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('[data-try=large]');
  const calls = () => p.evaluate(() => window.__calls.length), text = (s) => p.innerText(s), shot = (n) => OUT && p.screenshot({ path: `${OUT}/wait-${label}-${n}.png` });
  const locked = () => p.evaluate(() => { const d = document.getElementById('tr-dlg'); return d.open && d.classList.contains('working') && d.matches(':modal'); });
  /** Every button of the page outside the window: does a click on its middle still reach it? */
  const reachable = () => p.evaluate(() => [...document.querySelectorAll('button, a[href]')].filter((x) => { const r = x.getBoundingClientRect(); if (!r.width || x.closest('#tr-dlg')) return false; const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return at && (at === x || x.contains(at)); }).map((x) => x.id || x.innerText.slice(0, 30)));
  const freed = () => p.waitForFunction(() => !document.getElementById('tr-dlg').open);

  await p.click('[data-try=large]'); await p.waitForFunction(() => window.__calls.length === 1);
  ok(`${label}: an agent's testnet payment locks the page until the answer`, await locked() && !(await reachable()).length, String(await reachable()));
  await p.evaluate(() => window.__go()); await p.waitForSelector('#tr-force-out [data-offer]'); await freed().catch(() => {}); ok(`${label}: then the answer is on the page and the page is free`, !(await locked()));

  const wait = async () => { await p.click('#tr-force-out [data-offer], #tr-inbox [data-ok]'); await p.waitForSelector('#tr-inbox [data-ok]'); };
  await wait(); const n = await calls(); await p.click('#tr-inbox [data-ok]'); ok(`${label}: the page is locked at once, before the passkey asks`, await locked() && !(await reachable()).length, String(await reachable()));
  await p.waitForFunction((k) => window.__calls.length === k + 1, n); const said = await text('#tr-dlg');
  ok(`${label}: the window says what is being approved and that the passkey asks next`, /7 USDC to Data shop/.test(said) && /passkey/i.test(said) && /Keep this tab open/.test(said), said); await shot('approve');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(`${label}: Escape does not close it`, await locked());
  ok(`${label}: mode, network and "Start over" are off meanwhile`, await p.isDisabled('[data-mode=live]') && await p.isDisabled('[data-env=simulation]') && await p.isDisabled('#tr-reset'));

  await p.evaluate(() => window.__stop?.('passkey-cancelled')); await freed().catch(() => {}); await p.waitForTimeout(150);
  ok(`${label}: a closed passkey prompt keeps the request, pays nothing and says so`, !(await locked()) && await p.isVisible('#tr-inbox [data-ok]') && /nothing was signed/i.test(await text('#tr-doing')) && !/You, the owner/.test(await text('#tr-receipts')), await text('#tr-inbox'));
  if (await p.isVisible('#tr-inbox [data-ok]')) {
    const m = await calls(); await p.click('#tr-inbox [data-ok]'); await p.waitForFunction((k) => window.__calls.length === k + 1, m); await p.evaluate(() => window.__go()); await freed(); await p.waitForFunction(() => /You paid 7 USDC/.test(document.getElementById('tr-line').innerText));
    ok(`${label}: approved again, it is paid once and the result is in view`, (await p.$$eval('#tr-receipts tbody tr', (r) => r.filter((x) => /You, the owner/.test(x.innerText)).length)) === 1 && await p.evaluate(() => new Promise((k) => setTimeout(() => { const r = document.querySelector('#tr-line li:last-child').getBoundingClientRect(); k(r.top >= 0 && r.bottom <= innerHeight); }, 700)))); await shot('paid');
  }
  const s = await calls(); await p.click('#tr-suspend'); await p.waitForFunction((k) => window.__calls.length === k + 1, s);
  ok(`${label}: the stop switch locks the page too`, await locked() && !(await reachable()).length); await p.evaluate(() => window.__go()); await freed().catch(() => {});
  ok(`${label}: afterwards every button works again`, !(await locked()) && await p.isEnabled('[data-mode=live]') && await p.isEnabled('#tr-reset'));
  ok(`${label}: nothing left the site, no script errors`, !outside.length && !errors.length, [...outside, ...errors].join(' | ')); await ctx.close();
}
await Promise.all([['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]].map((x) => flow(x).catch((e) => ok(`${x[0]}: the flow runs to its end`, false, e.message.slice(0, 500)))));
await b.close(); const bad = checks.filter((x) => !x).length; console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
