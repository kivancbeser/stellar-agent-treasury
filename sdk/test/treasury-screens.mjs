// The agent treasury page in a real browser: what a visitor sees, and that nothing leaves the page in the simulation.
// Needs the built site:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/treasury-screens.mjs [base url] [folder for screenshots]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5191', OUT = process.argv[3]; if (OUT) mkdirSync(OUT, { recursive: true });
const checks = [], ok = (name, pass, detail = '') => { checks.push(pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };
const b = await chromium.launch({ headless: true });
for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const p = await (await b.newContext({ viewport, colorScheme: 'dark' })).newPage(), errors = [], outside = [], posts = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async (n) => { if (!OUT) return; await p.evaluate(() => document.querySelector('.top').style.setProperty('position', 'static')); await p.screenshot({ path: `${OUT}/${label}-${n}.png`, fullPage: true }); };
  await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => /left of/.test(document.getElementById('tr-shared').innerText));
  p.on('request', (r) => { if (!r.url().startsWith(BASE)) outside.push(r.url()); if (r.method() === 'POST') posts.push(r.url()); }); // from here on
  ok(`${label}: starts in the challenge, labelled as a simulation`, /Simulation, no AI and no transactions/.test(await p.innerText('#tr-note'))); await shot('1-challenge');
  await p.click('#tr-last'); await p.waitForSelector('#tr-last-out .tr-two', { timeout: 30_000 });
  const t = await p.innerText('#tr-last-out'), rows = await p.$$eval('#tr-last-out tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.innerText)));
  ok(`${label}: $1 was left, then $0`, rows[0][1] === '$1' && rows[0][2] === '$0', JSON.stringify(rows)); ok(`${label}: one agent was paid, one was refused by the shared limit`, (t.match(/: paid/g) ?? []).length === 1 && (t.match(/: refused/g) ?? []).length === 1 && /PoolLimitExceeded/.test(t), t);
  ok(`${label}: no contract code in a simulation`, !/#?52\d\d/.test(await p.innerText('#tab-treasury'))); await shot('2-last-dollar');
  await p.click('#tr-last-out [data-offer]'); await p.waitForSelector('#tr-inbox [data-ok]'); const shared = await p.innerText('#tr-shared'); await p.dblclick('#tr-inbox [data-ok]'); await p.waitForFunction(() => /when an agent needs/i.test(document.getElementById('tr-inbox').innerText));
  ok(`${label}: the owner's payment happens once and leaves the shared budget alone`, (await p.$$eval('#tr-receipts tbody tr', (r) => r.filter((x) => /You, the owner/.test(x.innerText)).length)) === 1 && (await p.innerText('#tr-shared')) === shared);
  for (const [k, want] of [['stranger', 'RecipientNotAllowed'], ['large', 'PerTxLimitExceeded'], ['suspended', 'Suspended'], ['revoked', 'Revoked']]) { await p.click('#tr-reset'); await p.waitForTimeout(150); await p.click(`[data-try=${k}]`); await p.waitForSelector('#tr-force-out .tr-two'); ok(`${label}: ${k} is refused as ${want}`, (await p.innerText('#tr-force-out')).includes(want), await p.innerText('#tr-force-out')); }
  await p.click('[data-mode=live]'); await p.waitForFunction(() => !/checking/.test(document.getElementById('tr-model').innerText));
  const live = await p.evaluate(async () => (await fetch('/api/agent')).json()); ok(`${label}: without a model the live button stays off and says why`, live.provider?.kind === 'model' || (await p.isDisabled('#tr-run') && await p.isVisible('#tr-off'))); ok(`${label}: nothing started by itself`, !(await p.isVisible('#tr-work'))); await shot('3-live');
  if (live.provider?.kind !== 'model') {
    await p.click('#tr-off [data-tr=script]'); await p.waitForSelector('#tr-inbox [data-ok]', { timeout: 20_000 }); await shot('4-approval'); await p.click('#tr-inbox [data-ok]'); await p.waitForSelector('#tr-cost:not([hidden])', { timeout: 20_000 });
    const all = await p.innerText('#tr-work'); ok(`${label}: the walkthrough says it is a script`, /fixed script, no AI/.test(all) && /Script, no AI/.test(all) && /No model was called/.test(all) && !/live model/.test(all)); ok(`${label}: it delivers and adds up`, /moved most/.test(all) && /2 USDC/.test(all) && /6 USDC/.test(all), all); await shot('5-delivered');
  }
  await p.click('[data-mode=replay]'); await p.waitForFunction(() => /At most per payment/.test(document.getElementById('tr-rec-head').innerText)); await p.click('#tr-all'); await p.waitForSelector('#tr-cost:not([hidden])');
  ok(`${label}: the recording links its transactions and hides the simulated treasury`, (await p.$$('#tr-receipts a[href*="stellar.expert"]')).length === 2 && !(await p.isVisible('#tr-treasury')) && /script stood in for the owner/i.test(await p.innerText('#tr-rec-head'))); await shot('6-replay');
  ok(`${label}: nothing was sent to a network`, !outside.length && !posts.length, [...outside, ...posts].join()); ok(`${label}: no script errors`, !errors.length, errors.join(' | ')); ok(`${label}: no sideways scrolling`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await shot('0-home');
}
// The live path with a stand-in for the server (no model is called): two agents at once, then a failure in the middle of a run.
{
  const { localTurn, scriptProvider } = await import('../../web/agent/script-provider.js'), turn = localTurn(scriptProvider), p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); let posts = 0, failAt = Infinity;
  await p.route('**/api/agent', async (r) => {
    const who = { kind: 'model', name: 'stand-in' }; if (r.request().method() === 'GET') return r.fulfill({ json: { available: true, provider: who, limits: {} } });
    if (++posts > failAt) return r.fulfill({ status: 502, json: { error: { code: 'busy', message: 'The model service is overloaded right now.' } } });
    const x = await turn(r.request().postDataJSON()); return r.fulfill({ json: { ...x, provider: who, usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.001 } } });
  });
  await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await p.click('[data-mode=live]'); await p.waitForSelector('#tr-run:not([disabled])'); await p.check('input[value=both]'); await p.click('#tr-run'); await p.waitForSelector('#tr-inbox [data-no]', { timeout: 20_000 }); await p.click('#tr-inbox [data-no]');
  await p.waitForFunction(() => document.querySelectorAll('#tr-report > h3').length === 2 && document.querySelector('.tr-combined'), null, { timeout: 30_000 }); const t = await p.innerText('#tr-work');
  ok('live path: two agents each deliver, cost is shown per agent, a declined request pays nothing', /Research Agent/.test(t) && /Operations Agent/.test(t) && (t.match(/at list price/g) ?? []).length === 2 && /1 \(0 approved, 1 declined\)/.test(t) && !/You, the owner\s+\d/.test(await p.innerText('#tr-receipts')), t);
  ok('live path: with both agents the treasury adds a combined report and a task summary', /Combined report/.test(t) && /Treasury\s+Combined report ready/.test(t) && /data products purchased/.test(t) && /Shared budget left/.test(t), t.slice(0, 400));
  posts = 0; failAt = 2; await p.check('input[value=research]'); await p.click('#tr-run'); await p.waitForFunction(() => /No result/.test(document.getElementById('tr-report').innerText)); const f = await p.innerText('#tr-work');
  ok('live path: a failed model ends the run with the reason and nothing takes over', /overloaded/.test(f) && posts === 3 && !/script/i.test(f), `${posts} ${f}`); ok('live path: another run can be started', await p.isEnabled('#tr-run'));
}
await b.close(); const bad = checks.filter((x) => !x).length; console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
