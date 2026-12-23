// The guided flow of the agent treasury in a real browser: one window for the set-up, the start and each decision; nothing else can be
// clicked meanwhile. The model and the network are stand-ins: no paid call, no transaction. Needs the built site on localhost:5191.
// Usage: node sdk/test/treasury-flow.mjs [base url] [screenshot folder]
import { createRequire } from 'node:module';
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://localhost:5191', OUT = process.argv[3];
const checks = [], ok = (name, pass, detail = '') => { checks.push(!!pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : String(detail).slice(0, 700)); };
const who = { kind: 'model', name: 'stand-in' }, STEPS = [['buy', { item: 'market-hour', reason: 'the hour' }], ['ask_owner', { item: 'market-day', reason: 'the day' }], ['approval_status', null], ['submit_report', { text: 'Both windows were read. This is a fixed test text of the flow test.' }]];
const b = await chromium.launch({ headless: true });

async function flow([label, viewport]) {
  const ctx = await b.newContext({ viewport, colorScheme: 'dark' }), p = await ctx.newPage(), errors = []; let posts = 0; p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(15_000); const shot = (n) => OUT && p.screenshot({ path: `${OUT}/flow-${label}-${n}.png` }), text = (s) => p.innerText(s), dlg = () => p.evaluate(() => { const d = document.getElementById('tr-dlg'); return { open: d.open, focus: document.activeElement?.id, over: document.documentElement.scrollWidth - innerWidth }; });
  await p.route('**/api/agent', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { available: true, provider: who, limits: { runUsd: 0.5, maxTurns: 14 } } });
    posts++; const q = r.request().postDataJSON(), n = Number(q.token ?? 0), [name, input] = STEPS[n]; await new Promise((k) => setTimeout(k, 250));
    return r.fulfill({ json: { token: String(n + 1), messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: [{ type: 'tool_use', id: `c${n}`, name, input: input ?? { id: JSON.parse(q.results.at(-1).content).id } }] }], stop: 'tool_use', usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.001 }, provider: who } });
  });
  let network = 0; await p.route((u) => !u.href.startsWith(BASE), async (r) => { network++; await new Promise((k) => setTimeout(k, 900)); return r.abort().catch(() => {}); }); // nothing outside this site is reachable
  await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await p.click('[data-mode=live]'); await p.waitForSelector('#tr-run:not([disabled])');
  ok(`${label}: the guide names the step and what to do`, /2\. ?Task|Task/.test(await text('#tr-guide li.now')) && /simulated/.test(await text('#tr-guide-line')));

  // 1. The question before a run.
  await p.uncheck('input[name=share]'); await p.check('input[value=both]'); await p.click('#tr-run'); await p.waitForSelector('#tr-go'); let t = await text('#tr-dlg');
  ok(`${label}: before a run one window says how it pays, whether data is shared, and the task`, /simulated run\?/i.test(t) && /Data sharing: Off/.test(t) && /Which of XLM/.test(t) && posts === 0, t); await shot('1-start');
  await p.click('#tr-go-no'); ok(`${label}: "Change something" starts nothing`, !(await dlg()).open && posts === 0 && await p.isEnabled('#tr-run'));
  await p.check('input[name=share]'); await p.check('input[value=research]'); await p.focus('#tr-run'); await p.keyboard.press('Enter'); await p.waitForSelector('#tr-go'); await p.keyboard.press('Enter');

  // 2. The decision comes to the owner.
  await p.waitForSelector('#tr-dlg[open] #tr-inbox [data-ok]'); let d = await dlg();
  ok(`${label}: a payment that waits opens by itself, and no key press can approve it`, /decision is needed/.test(await text('#tr-dlg-h')) && d.focus === 'tr-dlg-h', d.focus); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); await shot('2-decide');
  ok(`${label}: nothing was approved by that`, !/You, the owner/.test(await p.$eval('#tr-receipts', (x) => x.innerText)));
  const behind = await p.evaluate(() => { const r = document.querySelector('[data-mode=replay]').getBoundingClientRect(), e = document.elementFromPoint(r.left + 5, Math.max(1, Math.min(innerHeight - 1, r.top + 5))); return !!e?.closest('[data-mode]'); }); ok(`${label}: the page behind cannot be clicked`, !behind);
  ok(`${label}: treasury and mode cannot be changed during a run`, await p.isDisabled('[data-env=testnet]') && await p.isDisabled('[data-mode=replay]'));
  await p.click('#tr-later'); ok(`${label}: "Decide later" keeps the request, on the page and in the guide`, !(await dlg()).open && await p.isVisible('#tr-work .tr-side #tr-inbox [data-ok]') && /needs your decision/.test(await text('#tr-guide-line'))); await shot('3-later');
  ok(`${label}: the guide stays in view while the run goes on`, await p.evaluate(() => { scrollTo(0, document.body.scrollHeight); return new Promise((k) => setTimeout(() => { const r = document.getElementById('tr-guide').getBoundingClientRect(); k(r.top >= 0 && r.bottom <= innerHeight); }, 400)); }));
  await p.click('#tr-guide-go'); await p.click('#tr-dlg #tr-inbox [data-ok]'); await p.waitForSelector('#tr-result:not([hidden]) #tr-report .report'); await p.waitForFunction(() => /Finished/.test(document.getElementById('tr-guide-line').textContent)); await p.waitForTimeout(200); d = await dlg();
  ok(`${label}: after the approval the window closes and the focus is on the result`, !d.open && d.focus === 'tr-result-h' && /Finished/.test(await text('#tr-guide-line'))); await p.waitForTimeout(700); ok(`${label}: the result needs no scrolling`, await p.evaluate(() => { const r = document.getElementById('tr-result-h').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })); await shot('4-result');

  // 3. The set-up: locked while it works, and a failure says how to go on. The network is not reachable here.
  const before = network; await p.click('[data-env=testnet]'); await p.waitForSelector('#tr-create'); ok(`${label}: without a treasury the guide is at step 1`, /Treasury/.test(await text('#tr-guide li.now'))); await p.click('#tr-create');
  await p.waitForSelector('#tr-dlg.working'); t = await text('#tr-dlg'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(`${label}: the set-up opens a window at once, says what happens, and Escape does not close it`, (await dlg()).open && /Setting up your test treasury/.test(t) && /Smart account/.test(t) && /Keep this tab open|Creating the smart account/.test(t), t); await shot('5-setup');
  await p.waitForSelector('#tr-again', { timeout: 60_000 }); ok(`${label}: when it stops, the reason and the way on are in the same window`, /stopped/.test(await text('#tr-dlg')) && await p.isEnabled('#tr-again') && network > before); await shot('6-stopped');
  await p.click('#tr-dlg-x'); ok(`${label}: then the page is free again`, !(await dlg()).open && await p.isEnabled('[data-env=simulation]')); await p.click('[data-env=simulation]');
  await p.click('[data-mode=challenge]'); await p.click('[data-try=stranger]'); await p.waitForSelector('#tr-force-out .tr-two'); await p.waitForFunction(() => !document.querySelector('#tab-treasury .busy')); ok(`${label}: after a request in the challenge every button works again`, await p.isEnabled('#tr-reset') && await p.isEnabled('[data-mode=live]') && await p.isEnabled('[data-env=testnet]'));
  ok(`${label}: no script errors, no sideways scrolling`, !errors.length && (await dlg()).over <= 1, errors.join()); await ctx.close();
}
await Promise.all([['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]].map((x) => flow(x).catch((e) => ok(`${x[0]}: the flow runs to its end`, false, e.message))));
await b.close(); const bad = checks.filter((x) => !x).length; console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
