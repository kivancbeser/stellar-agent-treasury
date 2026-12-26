// The judge tour and the overview's recorded run in a real browser: what they show is what the recording and the contest record say, the
// labels are honest, it works by keyboard and on a phone, and nothing is sent.   node sdk/test/judge-tour.mjs [base url]   (built site, served)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR ?? `${process.env.HOME}/hybrid-pq-signer-media`}/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5191', read = (f) => JSON.parse(readFileSync(new URL(`../../docs/full-orbit/${f}`, import.meta.url)));
const rec = read('agent-run-v6.json'), paid = rec.events.filter((e) => e.outcome === 'paid'), checks = [];
const ok = (n, c, d = '') => { checks.push(!!c); console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : d); };
const b = await chromium.launch({ headless: true });

async function visit([label, width, height]) {
  const c = await b.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), p = await c.newPage(), errors = [], bad = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('request', (r) => { if (!r.url().startsWith(BASE) || r.method() !== 'GET' || r.url().includes('/api/')) bad.push(`${r.method()} ${r.url()}`); });
  await p.goto(`${BASE}/`); await p.waitForSelector('#run-facts table'); const facts = await p.innerText('#run-facts');
  ok(`${label}: the overview shows the recorded run: 2 USDC, 6 USDC, 2 reuses`, /2 USDC/.test(facts) && /6 USDC/.test(facts) && /2 purchases reused/.test(facts), facts);
  const pool = await p.innerText('#pool-card'), extra = await p.innerText('#owner-card'), bar = await p.$eval('#pool-card progress', (x) => [x.value, x.max]);
  ok(`${label}: the agents' budget adds up at a glance, and the owner's payment stands apart from it`, /\$2\.00 \/ \$12\.00 spent/.test(pool) && /\$10\.00\s+remaining/.test(pool) && !/6/.test(pool) && bar.join() === '2,12' && /\$6\.00\s+paid/.test(extra) && /Outside the agent budget/i.test(extra) && /Approved by owner; does not consume agent pool\./.test(extra), `${pool} | ${extra} | ${bar}`);
  const rows = await p.$$eval('#run-facts tbody tr, #run-facts tfoot tr', (l) => l.map((r) => [...r.cells].map((x) => x.innerText.trim().replace(/\s+/g, ' '))));
  ok(`${label}: every line of the ledger says what it took from the agent budget`, rows.length === 4 && rows[0].at(-1) === '$2.00' && rows[1].at(-1) === '$0.00' && rows[2].at(-1) === '$0.00' && rows[3].at(-1) === '$2.00 of $12.00' && /40 to 32 USDC/.test(facts), JSON.stringify(rows));
  const hero = await p.innerText('.pitch'); ok(`${label}: the first screen: one sentence, three facts, two actions`, /Multiple AI agents spend from one Stellar smart account\./.test(hero) && await p.locator('.trust li').count() === 3 && /v7 default/i.test(hero));
  const kinds = await p.$$eval('#tab-home .mode', (l) => l.filter((x) => x.offsetParent).map((x) => x.innerText)); ok(`${label}: every demonstration of the overview says which kind it is`, kinds.filter((k) => /^RECORDED REPLAY/.test(k)).length >= 2 && kinds.filter((k) => /^SIMULATION/.test(k)).length >= 2 && kinds.some((k) => /20 December 2026/.test(k)) && kinds.some((k) => /23 December 2026/.test(k)), kinds.join(' | '));
  await p.click('#watch-race'); await p.waitForFunction(() => document.getElementById('last-dollar').dataset.at === '3'); ok(`${label}: the main action shows the race, with its end`, await p.evaluate(() => { const r = document.getElementById('last-h').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }) && /One paid, one refused/.test(await p.innerText('#race-say')));
  const first = await p.innerText('#race-n'); await p.click('#race-next'); ok(`${label}: the other recorded races can be watched too`, first === 'Race 1 of 5' && await p.innerText('#race-n') === 'Race 2 of 5' && (await p.innerText('#last-dollar')).match(/^Paid$/gm)?.length === 1); await p.click('#race-prev');
  const scope = await p.innerText('#scope'); ok(`${label}: the limits are on the first page: testnet, no audit, what is post-quantum, v7 and v8, MCP, the script, the older commit`, [/testnet only/i, /not audited/i, /not the whole system/i, /v8 is experimental/i, /Claude Desktop/, /script/, /085d53e/].every((x) => x.test(scope)), scope);
  const cmp = await p.innerText('#compare'); ok(`${label}: the comparison names AgentVault, and what it does better`, /AgentVault/.test(cmp) && /repeated invoice/.test(cmp) && !/custod/i.test(cmp)); ok(`${label}: no unfilled placeholder is shown`, !/INSERT_/.test(await p.evaluate(() => document.body.innerText)));
  ok(`${label}: one report is incomplete, and the page says so before anything is opened`, /One agent's own report was incomplete/.test(facts) && !(await p.isVisible('#run-owner'))); await p.click('#run-about > summary');
  ok(`${label}: the overview says who approved, what that does not prove, when it was recorded, and that one report is incomplete`, /A person approved the 6 USDC payment\./.test(await p.innerText('#run-owner')) && /cannot prove who clicked/.test(await p.innerText('#run-owner')) && /23 December 2026/.test(await p.innerText('#run-when')) && /Operations Agent sent its own report before/.test(await p.innerText('#run-notes')) && /source 085d53e\. Later changes to the software are not part of this recording/.test(await p.innerText('#run-notes')) && !/test script clicked/i.test(await p.innerText('#tab-home')));
  await p.click('#run-about > summary');
  const words = (await p.innerText('#tab-home')).split(/\s+/).length; ok(`${label}: the overview stays short (at most 800 words before anything is opened)`, words <= 800, String(words));
  ok(`${label}: the payment of the preview is one line; its fields open on request`, await p.innerText('#gate-sum') === '3.5 USDC to Data shop' && !(await p.isVisible('#gate-range')) && await p.click('#gate-edit > summary').then(() => p.isVisible('#gate-range')));
  await p.fill('#gate-amt', '7'); ok(`${label}: a changed amount changes the line and the answer`, await p.innerText('#gate-sum') === '7 USDC to Data shop' && /The agent alone would be refused/.test(await p.innerText('#gate-res')));
  await p.click('#integ > summary'); ok(`${label}: what it is built on is still there, one click away`, /OpenZeppelin/.test(await p.innerText('#integ')) && /We are not partners/.test(await p.innerText('#integ')));
  await p.waitForSelector('#last-dollar .tr-race'); const last = await p.innerText('#last-dollar'); ok(`${label}: the overview shows one recorded race and says how it was made`, /\$1\.05/.test(last) && /\$0\.05/.test(last) && (last.match(/^Paid$/gm) ?? []).length === 1 && /Not paid/.test(last) && /A script made the requests; no AI took part/.test(last) && /5 times/.test(last), last);
  ok(`${label}: the first screen has two main actions, the earlier payments are folded away`, await p.locator('.pitch .cta > *').count() === 2 && await p.locator('#watch-race').count() === 1 && !(await p.locator('#ledger').isVisible()));
  await p.click('#earlier summary'); await p.waitForSelector('#ledger .lg-row'); ok(`${label}: and still open with their receipts and links`, await p.locator('#ledger .lg-row').count() >= 5 && await p.locator('#ledger a.lg-x').count() >= 4);
  await p.click('.pitch button[data-goto=judge]');
  const step = async (n) => {
    await p.waitForFunction((x) => { const t = document.getElementById('jd-body').innerText; return document.getElementById('jd-n').innerText.startsWith(`Step ${x} of 7`) && t.length > 40 && document.getElementById("jd-mode").innerText.length > 5 && !t.includes('Loading'); }, n);
    return { all: await p.innerText('.jd-main'), mode: await p.innerText('#jd-mode'), links: await p.$$eval('#jd-body a[href*="/tx/"]', (l) => l.map((a) => a.href.split('/').at(-1))) };
  };
  const s = [await step(1)];
  for (let i = 2; i <= 7; i++) { if (i % 2) await p.keyboard.press('ArrowRight'); else await p.click('#jd-next'); s.push(await step(i)); }
  ok(`${label}: step 1 says what it is, for whom and why it is hard`, /Teams give AI agents money/.test(s[0].all) && /share one stablecoin treasury/.test(s[0].all) && /can still overspend together/.test(s[0].all) && /\$12\.00/.test(s[0].all));
  ok(`${label}: every step carries the badge of a recording`, s.every((x) => /^RECORDED REPLAY/.test(x.mode)));
  ok(`${label}: step 2 is a scripted contest with one payment and one refusal by the shared budget`, /script, no AI/.test(s[1].mode) && s[1].links.length === 2 && /PoolLimitExceeded/.test(s[1].all) && !/AI model/.test(s[1].mode));
  ok(`${label}: step 3 names the model`, s[2].all.includes(rec.meta.planner.name) && /real AI model/.test(s[2].mode));
  ok(`${label}: step 4 links the agent's payment and shows a reuse without one`, s[3].links.join() === paid.find((e) => e.authorizedBy === 'agent').hash && /paid nothing/.test(s[3].all));
  ok(`${label}: step 5 links the owner payment and says a person approved with a passkey, and that the page cannot prove who`, s[4].links.join() === paid.find((e) => e.authorizedBy === 'owner').hash && /A person approved this payment/.test(s[4].all) && /cannot prove who clicked/.test(s[4].all) && /by a person, with a passkey/i.test(s[4].mode) && !/virtual|test script/i.test(s[4].all));
  const fee = String(paid.reduce((n, e) => n + e.networkFee.stroops, 0) / 1e7), calls = rec.runs.reduce((n, r) => n + r.econ.model.turns, 0);
  ok(`${label}: step 6 gives fee, model cost and calls of the recording, each in its own unit`, s[5].all.includes(`${fee} XLM`) && s[5].all.includes(`$${rec.combined.summary.modelUsd.toFixed(4)}`) && s[5].all.includes(`${calls} calls`), s[5].all); ok(`${label}: step 6 says that one agent's own report is incomplete`, /That report is incomplete\. The combined report is complete/.test(s[5].all));
  ok(`${label}: step 7 links all four transactions, the evidence map and all five races`, s[6].links.length === 4 && /Evidence map/.test(s[6].all) && /See all 5 races/.test(s[6].all));
  await p.click('#jd-prev'); await step(6); await p.click('#jd-restart'); await step(1); await p.goBack(); await step(6); ok(`${label}: previous, restart and browser Back`, true);
  await p.click('#jd-next'); ok(`${label}: the heading takes the focus after a step`, await p.evaluate(() => document.activeElement.id === 'jd-t'));
  ok(`${label}: no sideways scrolling`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('#jd-exit'); ok(`${label}: leaving returns to the overview`, await p.isVisible('#home-h'));
  ok(`${label}: only files of this site were read, no model, no transaction`, !bad.length, bad.join());
  await p.click('#tab-home a[href="#treasury/replay"]'); await p.waitForSelector('#tr-rp-ctl:not([hidden])'); await p.click('#tr-rp-skip'); const now = await p.innerText('#tr-rp-now');
  ok(`${label}: the recorded run opens from the overview; its summary: 2 payments, 2 reuses, both agents finished`, /Confirmed payments\s+2\s/.test(now) && /no second payment\s+2/.test(now) && (now.match(/finished/g) ?? []).length === 2, now);
  // the link to the contests shows the contests, not the top of the page: from the overview and as a direct address
  const seen = () => p.waitForFunction(() => { const h = document.querySelector('#tr-races-card h2')?.getBoundingClientRect(), bar = document.querySelector('header.top').getBoundingClientRect().bottom; return h && h.top >= bar && h.bottom < innerHeight * 0.6 && document.querySelectorAll('#tr-races tbody tr').length === 5; }, null, { timeout: 6000 }).then(() => true, () => false);
  await p.goto(`${BASE}/`); await p.click('#tab-home a[href="#treasury/races"]', { timeout: 4000 }).catch(() => {}); ok(`${label}: the link to the last dollar shows the five recorded contests`, await seen());
  await p.goto('about:blank'); await p.goto(`${BASE}/#treasury/races`); ok(`${label}: so does its direct address`, await seen());
  // a slow connection: no button that does nothing, and no step shown with the content of another step
  await p.route('**/agent-run-2.json', async (r) => { await new Promise((z) => setTimeout(z, 1500)); await r.continue().catch(() => {}); });
  await p.goto('about:blank'); await p.goto(`${BASE}/#treasury/replay`); await p.waitForSelector('#tr-replay:not([hidden])');
  ok(`${label}: slow connection: no replay buttons before the recording is there, and the page says it is loading`, !(await p.isVisible('#tr-rp-skip')) && /Loading the recording/.test(await p.innerText('#tr-replay')));
  await p.waitForSelector('#tr-rp-skip'); await p.click('#tr-rp-skip'); ok(`${label}: slow connection: then they work`, ((await p.innerText('#tr-rp-now')).match(/finished/g) ?? []).length === 2);
  await p.goto('about:blank'); await p.goto(`${BASE}/#judge/2`); await p.waitForSelector('#jd-body .tr-race'); await p.click('#jd-next');
  ok(`${label}: slow connection: a step never stands above the content of the step before`, await p.locator('#jd-body .tr-race').count() === 0 && /Loading/.test(await p.innerText('#jd-body'))); await p.unroute('**/agent-run-2.json');
  await p.goto(`${BASE}/#treasury/limits`); await p.waitForSelector('#tr-challenge:not([hidden])'); await p.waitForFunction(() => /left of/.test(document.getElementById('tr-shared').innerText)); await p.click('[data-try=large]');
  await p.waitForFunction(() => /Stopped by a limit\s+1/.test(document.getElementById('tr-now').innerText)); const after = await p.innerText('#tr-now');
  ok(`${label}: a refused payment is counted as stopped, not as paid`, /Confirmed payments\s+0/.test(after) && /simulated/.test(after), after);
  ok(`${label}: no script errors`, !errors.length, errors.join(' | ')); await c.close();
}
await Promise.all([['desktop', 1280, 800], ['phone', 375, 812]].map(visit));

// The file is not a recording: no figures are invented, and a retry works.
const p = await (await b.newContext()).newPage();
await p.route('**/agent-run-2.json', (r) => r.fulfill({ contentType: 'application/json', body: '{"format":"agent-run/2","meta":{}}' }));
await p.goto(`${BASE}/#judge/6`); await p.waitForSelector('#jd-body button'); const t = await p.innerText('#jd-body');
ok('a broken recording shows a message and a retry, no figures', /could not be loaded/.test(t) && !/USDC/.test(t), t);
await p.unroute('**/agent-run-2.json'); await p.click('#jd-body button'); await p.waitForFunction(() => /6 USDC/.test(document.getElementById('jd-body').innerText)); ok('the retry works', true);

await b.close(); const failed = checks.filter((x) => !x).length; console.log(`${checks.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
