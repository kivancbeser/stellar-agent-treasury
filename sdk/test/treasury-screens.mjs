// The agent treasury page in a real browser: what a visitor sees, and that nothing leaves the page in the simulation.
// Needs the built site:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/treasury-screens.mjs [base url] [folder for screenshots]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { checkRecording } from '../../web/agent/recording.js';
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
  const card = await p.innerText('#tr-races-card'), rest = (await p.innerText('#tab-treasury')).replace(card, '');
  ok(`${label}: no contract code in a simulation, only in the card with recorded transactions`, !/#?52\d\d/.test(rest) && rest.length > 200 && /PoolLimitExceeded #5216/.test(card) && /recorded/i.test(card)); await shot('2-last-dollar');
  await p.click('#tr-last-out [data-offer]'); await p.waitForSelector('#tr-inbox [data-ok]'); const shared = await p.innerText('#tr-shared'); await p.dblclick('#tr-inbox [data-ok]'); await p.waitForFunction(() => /when an agent needs/i.test(document.getElementById('tr-inbox').innerText));
  ok(`${label}: the owner's payment happens once and leaves the shared budget alone`, (await p.$$eval('#tr-receipts tbody tr', (r) => r.filter((x) => /You, the owner/.test(x.innerText)).length)) === 1 && (await p.innerText('#tr-shared')) === shared);
  for (const [k, want] of [['stranger', 'RecipientNotAllowed'], ['large', 'PerTxLimitExceeded'], ['suspended', 'Suspended'], ['revoked', 'Revoked']]) { await p.click('#tr-reset'); await p.waitForTimeout(150); await p.click(`[data-try=${k}]`); await p.waitForSelector('#tr-force-out .tr-two'); ok(`${label}: ${k} is refused as ${want}`, (await p.innerText('#tr-force-out')).includes(want), await p.innerText('#tr-force-out')); }
  await p.click('[data-mode=live]'); await p.waitForFunction(() => !/checking/.test(document.getElementById('tr-model').innerText));
  const live = await p.evaluate(async () => (await fetch('/api/agent')).json()); ok(`${label}: without a model the live button stays off and says why`, live.provider?.kind === 'model' || (await p.isDisabled('#tr-run') && await p.isVisible('#tr-off'))); ok(`${label}: nothing started by itself`, !(await p.isVisible('#tr-work'))); await shot('3-live');
  if (live.provider?.kind !== 'model') {
    await p.click('#tr-off [data-tr=script]'); await p.waitForSelector('#tr-inbox [data-ok]', { timeout: 20_000 }); await shot('4-approval'); await p.click('#tr-inbox [data-ok]'); await p.waitForSelector('#tr-cost:not([hidden])', { timeout: 20_000 });
    const all = await p.innerText('#tr-work'); ok(`${label}: the walkthrough says it is a script`, /fixed script, no AI/.test(all) && /Script, no AI/.test(all) && /No model was called/.test(all) && !/live model/.test(all)); ok(`${label}: it delivers and adds up`, /moved most/.test(all) && /2 USDC/.test(all) && /6 USDC/.test(all), all); await shot('5-delivered');
  }
  // The site's recording: the two-agent one (agent-run-2.json) when the build has it, else the v0.3 one.
  const two = await p.evaluate(async () => { const r = await fetch('agent-run-2.json'); return r.ok ? r.json() : null; });
  await p.click('[data-mode=replay]'); await p.waitForFunction(() => /At most per payment|Who decided/.test(document.getElementById('tr-rp-head').innerText)); await p.click('#tr-rp-skip'); await p.waitForSelector('#tr-rp-body:not([hidden])');
  const head = await p.innerText('#tr-rp-head'), links = (await p.$$('#tr-rp-receipts a[href*="stellar.expert"]')).length;
  if (two) {
    const hashes = new Set(two.events.filter((e) => e.hash).map((e) => e.hash)).size, owner = two.meta.owner.by === 'person' ? /Clicked by a person/ : /Clicked by a test script, not a person/;
    ok(`${label}: the two-agent recording says which model, how it was paid, who approved, and what kind of key signed for the owner`, head.includes(two.meta.planner.name) && /Real transactions on Stellar testnet/.test(head) && owner.test(head) && (two.meta.owner.method === 'passkey' ? /signed with a passkey/.test(head) && (two.meta.owner.by === 'person' || /No person approved/.test(head) && /virtual test authenticator/.test(head)) : /not a passkey/.test(head)) && /Recorded\s+20\d\d-/.test(head), head.slice(0, 400));
    ok(`${label}: the recording links each of its transactions and hides the treasury`, links === hashes && hashes > 0 && !(await p.isVisible('#tr-treasury')), `${links} of ${hashes}`);
    ok(`${label}: its combined report and completion status are the recorded ones`, (await p.innerText('#tr-rp-report .tr-combined')).includes(two.combined.complete ? 'complete' : 'incomplete') && (await p.$$eval('#tr-rp-line li', (l) => l.length)) === two.events.length + (two.combined ? 1 : 0));
  } else ok(`${label}: the recording links its transactions and hides the simulated treasury`, links === 2 && !(await p.isVisible('#tr-treasury')) && /script stood in for the owner/i.test(head));
  await shot('6-replay');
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
  // Save the run, then replay the file: same facts, no side effects, the live view kept as it was.
  ok('recording: a finished model run of both agents can be saved', await p.isVisible('#tr-save'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#tr-save')]), saved = readFileSync(await dl.path(), 'utf8'); let file = null; try { file = checkRecording(JSON.parse(saved)); } catch (e) { ok('recording: the saved file passes the check', false, e.message); }
  ok('recording: the saved file passes the check and says who decided, how it was paid and who approved', !!file && file.meta.planner.name === 'stand-in' && file.meta.payments === 'simulated' && file.meta.owner.by === 'test-script' && file.runs.length === 2 && file.events.length > 10, JSON.stringify(file?.meta ?? {}).slice(0, 300));
  ok('recording: the file holds no secret, session or journal', !/\bS[A-Z2-7]{55}\b|session|journal|secret|authorization/i.test(saved));
  const liveLines = await p.$$eval('#tr-line li', (l) => l.length), liveSum = await p.innerText('#tr-work .tr-sum'), liveFigs = await p.$$eval('#tr-report .fig-ok', (l) => l.length), liveReceipts = await p.$$eval('#tr-receipts tbody tr', (l) => l.length);
  await p.route('**/agent-run-2.json', (r) => r.fulfill({ contentType: 'application/json', body: saved }));
  const seen = []; const watch = (r) => seen.push(`${r.method()} ${r.url()}`); p.on('request', watch); posts = 0;
  await p.click('[data-mode=replay]'); await p.waitForSelector('#tr-rp-body:not([hidden])');
  const r0 = await p.innerText('#tr-replay');
  ok('replay: the result, the combined report and the costs are there before playing', (await p.$$('#tr-rp-report .tr-combined')).length === 1 && /data products purchased/.test(r0) && (await p.$$eval('#tr-rp-line li', (l) => l.length)) === 0);
  ok('replay: it says when, which model, how payments were made and who approved', /Recorded\s+20\d\d-\d\d-\d\d \d\d:\d\d UTC/.test(r0) && /AI model: stand-in/.test(r0) && /Simulated in the browser/.test(r0) && /Clicked by a test script, not a person/.test(r0), r0.slice(0, 500));
  await p.click('#tr-rp-play'); await p.waitForTimeout(700); await p.click('#tr-rp-play'); const a1 = await p.$$eval('#tr-rp-line li', (l) => l.length); await p.waitForTimeout(800); const a2 = await p.$$eval('#tr-rp-line li', (l) => l.length);
  ok('replay: play shows events and pause stops them', a1 > 0 && a1 === a2 && /Continue/.test(await p.innerText('#tr-rp-play')), `${a1} ${a2}`);
  await p.selectOption('#tr-rp-speed', '4'); await p.click('#tr-rp-skip'); const all = await p.$$eval('#tr-rp-line li', (l) => l.length);
  ok('replay: every event of the live run is shown once, with the same receipts', all === liveLines && (await p.$$eval('#tr-rp-receipts tbody tr', (l) => l.length)) === liveReceipts && /of \d+ events/.test(await p.innerText('#tr-rp-pos')), `${all} vs ${liveLines}`);
  await p.click('#tr-rp-restart'); const z = await p.$$eval('#tr-rp-line li', (l) => l.length); await p.click('#tr-rp-skip');
  ok('replay: restart clears the timeline and a second pass shows the same events', z === 0 && (await p.$$eval('#tr-rp-line li', (l) => l.length)) === liveLines);
  ok('replay: the same task summary and figure marks as the live run', (await p.innerText('#tr-rp-econ .tr-sum')) === liveSum.replace(/your approval/g, "the owner's approval") && (await p.$$eval('#tr-rp-report .fig-ok', (l) => l.length)) === liveFigs);
  ok('replay: nothing in it can approve, decline or pay', !(await p.$$('#tr-replay [data-ok], #tr-replay [data-no], #tr-replay [data-offer], #tr-replay [data-settle]')).length);
  ok('replay: no model call, no POST and no other site while watching', !posts && !seen.some((x) => /\/api\/agent|^POST/.test(x) || !x.includes(BASE)), seen.join(' | '));
  await p.click('[data-mode=live]'); p.off('request', watch);
  ok('replay: the live run is still there after watching', await p.isVisible('#tr-work') && (await p.$$eval('#tr-line li', (l) => l.length)) === liveLines && (await p.$$eval('#tr-report > h3', (l) => l.length)) === 2);
  // A broken file and a hostile one: the replay refuses the first and shows the second as text.
  for (const [name, body, want] of [['broken', JSON.stringify({ format: 'agent-run/2', meta: {} }), 'refused'], ['unknown field', JSON.stringify({ ...JSON.parse(saved), session: { key: 'x' } }), 'refused'], ['hostile text', JSON.stringify({ ...JSON.parse(saved), runs: JSON.parse(saved).runs.map((x, i) => (i ? x : { ...x, report: `<img src=x onerror="window.__pwned=1">${x.report}` })) }), 'shown']]) {
    const q = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errs = []; q.on('pageerror', (e) => errs.push(e.message));
    await q.route('**/api/agent', (r) => r.fulfill({ json: { available: false, provider: null } })); await q.route('**/agent-run-2.json', (r) => r.fulfill({ contentType: 'application/json', body }));
    await q.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await q.click('[data-mode=replay]'); await q.waitForTimeout(800); const txt = await q.innerText('#tr-replay');
    if (want === 'refused') ok(`replay: a ${name} recording is refused with a reason`, /could not be loaded/.test(txt) && /not a recording/.test(txt) && !(await q.isVisible('#tr-rp-body')) && !errs.length, txt.slice(0, 300));
    else { await q.click('#tr-rp-skip'); ok('replay: merchant or model text that looks like HTML is shown as text', (await q.evaluate(() => window.__pwned)) === undefined && /<img src=x/.test(await q.innerText('#tr-rp-report')) && !errs.length, errs.join()); if (OUT) await q.screenshot({ path: `${OUT}/mobile-7-replay.png`, fullPage: true }); }
    await q.context().close();
  }
  posts = 0; failAt = 2; await p.check('input[value=research]'); await p.click('#tr-run'); await p.waitForFunction(() => /No result/.test(document.getElementById('tr-report').innerText)); const f = await p.innerText('#tr-work');
  ok('live path: a failed model ends the run with the reason and nothing takes over', /overloaded/.test(f) && posts === 3 && !/script/i.test(f), `${posts} ${f}`); ok('live path: another run can be started', await p.isEnabled('#tr-run'));
}
await b.close(); const bad = checks.filter((x) => !x).length; console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
