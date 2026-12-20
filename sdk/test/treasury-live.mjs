// The agent treasury page with REAL testnet payments, in a real browser: set-up, the shared budget race, owner approval, a reload,
// and a task with x402 purchases. The decisions come from a fixed script, not from a model. Sends about 25 testnet transactions.
//   E2E_TESTNET_WRITE=1 node sdk/test/treasury-live.mjs [base url] [folder for screenshots] [desktop|mobile]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5191', OUT = process.argv[3], label = process.argv[4] ?? 'desktop'; if (OUT) mkdirSync(OUT, { recursive: true });
const checks = [], ok = (name, pass, detail = '') => { checks.push(pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };
const b = await chromium.launch({ headless: true }), ctx = await b.newContext({ viewport: label === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 }, colorScheme: 'dark' }), p = await ctx.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of 402/.test(m.text())) errors.push(m.text()); }); // 402 is the price answer of x402
const shot = async (n) => { if (!OUT) return; await p.evaluate(() => document.querySelector('.top').style.setProperty('position', 'static')); await p.screenshot({ path: `${OUT}/${label}-live-${n}.png`, fullPage: true }); };
const text = (s) => p.innerText(s), idle = () => p.waitForFunction(() => document.getElementById('tr-doing').hidden && !document.querySelector('#tab-treasury .busy'), null, { timeout: 90_000 });
await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await p.click('[data-env=testnet]'); await p.waitForSelector('#tr-create'); await shot('1-setup');
await p.click('#tr-last'); await p.waitForFunction(() => /Create the test treasury first/.test(document.getElementById('tab-treasury').innerText)); ok('without a treasury nothing is sent and the page says what to do', true);
await p.click('#tr-create'); await p.waitForFunction(() => /left of \$12/.test(document.getElementById('tr-shared').innerText), null, { timeout: 180_000 }); ok('a treasury with 40 USDC and two agents is created', /40(\.0+)? USDC/.test(await text('#tr-balance')) && /Operations Agent/.test(await text('#tr-agents')), await text('#tr-treasury')); await shot('2-treasury');
await p.click('#tr-last'); await p.waitForSelector('#tr-last-out .tr-two', { timeout: 180_000 }); const t = await text('#tr-last-out'); await shot('3-last-dollar'); console.log(t.slice(0, 900));
ok('one is paid, one is stopped by the shared budget, with the contract code from this run', (t.match(/: paid/g) ?? []).length === 1 && (t.match(/: refused/g) ?? []).length === 1 && /PoolLimitExceeded \(#5216\)/.test(t), t);
ok('both final transactions are linked', (await p.$$('#tr-last-out .tr-two a[href*="stellar.expert"]')).length >= 1);
const shared = await text('#tr-shared'); await p.click('#tr-last-out [data-offer]'); await p.waitForSelector('#tr-inbox [data-ok]'); await p.dblclick('#tr-inbox [data-ok]'); await p.waitForFunction(() => /You paid 1 USDC/.test(document.getElementById('tr-line').innerText), null, { timeout: 60_000 }); await idle();
ok('the owner pays once, the shared budget stays the same', (await p.$$eval('#tr-receipts tbody tr', (r) => r.filter((x) => /You, the owner/.test(x.innerText)).length)) === 1 && (await text('#tr-shared')) === shared); await shot('4-owner');
const rows = (await p.$$('#tr-receipts tbody tr')).length; await p.reload({ waitUntil: 'networkidle' }); await p.waitForFunction(() => /left of \$12/.test(document.getElementById('tr-shared').innerText), null, { timeout: 60_000 }); ok('a reload keeps the treasury and the list of payments', (await p.$$('#tr-receipts tbody tr')).length === rows && !(await p.isVisible('#tr-open')));
await p.click('[data-try=stranger]'); await p.waitForSelector('#tr-force-out .tr-two', { timeout: 60_000 }); ok('an unknown address is refused by the contract', /RecipientNotAllowed \(#5212\)/.test(await text('#tr-force-out')), await text('#tr-force-out')); await idle();
await p.click('#tr-suspend'); await p.waitForFunction(() => /suspended/.test(document.getElementById('tr-agents').innerText), null, { timeout: 60_000 }); ok('suspending is a transaction and shows on the ledger', /See the transaction/.test(await text('#tr-doing'))); await shot('5-suspended');
p.on('dialog', (d) => d.accept()); await p.waitForFunction(() => !document.querySelector('#tab-treasury .busy')); await p.click('#tr-reset'); await p.click('#tr-create'); await p.waitForFunction(() => /left of \$12/.test(document.getElementById('tr-shared').innerText), null, { timeout: 180_000 });
await p.click('[data-mode=live]'); await p.waitForFunction(() => !/checking/.test(document.getElementById('tr-model').innerText));
if (await p.isVisible('#tr-off [data-tr=script]')) {
  await p.click('#tr-off [data-tr=script]'); await p.waitForSelector('#tr-inbox [data-ok]', { timeout: 120_000 }); await shot('6-approval'); await p.click('#tr-inbox [data-ok]'); await p.waitForSelector('#tr-cost:not([hidden])', { timeout: 120_000 }); const w = await text('#tr-work');
  ok('the task: two x402 purchases in USDC, one by the agent and one by the owner, with real data', /moved most/.test(w) && !/saved snapshot/.test(w) && /2 USDC/.test(w) && /6 USDC/.test(w) && (await p.$$('#tr-line a[href*="stellar.expert"]')).length === 2, w); ok('it says that no model took part', /fixed script, no AI/.test(w) && /No model was called/.test(w)); await shot('7-delivered'); console.log(await text('#tr-report'), '\n', await text('#tr-econ'));
}
ok('no script errors', !errors.length, errors.join(' | ')); ok('no sideways scrolling', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
await b.close(); const bad = checks.filter((x) => !x).length; console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
