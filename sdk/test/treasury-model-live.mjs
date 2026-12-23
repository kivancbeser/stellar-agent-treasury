// One complete live run in a real browser: a new testnet treasury owned by a passkey, both agents with a REAL model, one owner approval,
// the recording. The passkey is a VIRTUAL authenticator (Chrome DevTools): it stands in for Touch ID, no person approves, and the page
// writes that into the recording. Sends about eleven testnet transactions and pays for model calls (the server's AGENT_DAY_USD is the cap).
//   E2E_TESTNET_WRITE=1 LIVE_MODEL=1 node sdk/test/treasury-model-live.mjs <http://localhost:port> <output folder>
//   node sdk/test/treasury-model-live.mjs <url> <folder> --rehearse   the same steps with simulated payments and the fixed script: free, sends nothing
//   ... --resume                                                       goes on with the treasury of a run that stopped before the task
// The throwaway keys of an unfinished run are kept in ~/.hpq-measure/live-run.json, readable by the user only, outside the repository.
// It approves only the 6 USDC purchase, and only after the research agent's own payment is confirmed. One run; nothing is repeated.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const REHEARSE = process.argv.includes('--rehearse'), RESUME = process.argv.includes('--resume'), KEEP = `${process.env.HOME}/.hpq-measure/live-run.json`;
if (!REHEARSE && (process.env.E2E_TESTNET_WRITE !== '1' || process.env.LIVE_MODEL !== '1')) { console.error('This sends testnet transactions and calls a paid model. Set E2E_TESTNET_WRITE=1 and LIVE_MODEL=1.'); process.exit(2); }
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const [BASE, OUT] = process.argv.slice(2), ROOT = new URL('../..', import.meta.url).pathname, TASK = 'Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours.'; mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), log = (...x) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`, ...x), node = (...a) => execFileSync('node', a, { cwd: ROOT, encoding: 'utf8' });
if (!REHEARSE) { const price = Number(/(\d+) stroops/.exec(node('scripts/contract-lifetimes.mjs', '30'))[1]); log('rent price', price); if (!(price < 50_000)) { console.error('STOPPED: the rent price is too high'); process.exit(1); } }

const b = await chromium.launch({ headless: true }), ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', acceptDownloads: true }), p = await ctx.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); const text = (s) => p.innerText(s), shot = (n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
const stop = async (why) => { await shot('stopped'); console.error('STOPPED:', why, '|', await text('#tr-doing').catch(() => '')); await b.close(); process.exit(1); };
const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable'); let signatures = 0; cdp.on('WebAuthn.credentialAsserted', () => signatures++);
const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });

// 1. the treasury
const saved = RESUME ? JSON.parse(readFileSync(KEEP, 'utf8')) : null;
if (saved) { if (saved.started) await stop('that treasury already had its task'); await cdp.send('WebAuthn.addCredential', { authenticatorId, credential: saved.credential }); await ctx.addInitScript((x) => { if (!sessionStorage.length) for (const [k, v] of Object.entries(x)) sessionStorage.setItem(k, v); }, saved.session); }
await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' });
let account = null, setupSignatures = 0; const keep = async (started) => writeFileSync(KEEP, JSON.stringify({ started, session: await p.evaluate(() => ({ ...sessionStorage })), credential: (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials[0] }), { mode: 0o600 });
if (!REHEARSE) {
await p.click('[data-env=testnet]');
if (!saved) {
await p.check('[name=owner][value=passkey]'); await p.click('#tr-create');
await p.waitForSelector('#tr-confirm:not([hidden])', { timeout: 90_000 }).catch(() => stop('no confirmation of the settings')); const terms = await text('#tr-confirm-rows'); await shot('1-settings');
for (const x of ['v7, default', '$12 for both agents together', '$5 per payment, $8 in any 24 hours', 'Data shop', 'Network health service']) if (!terms.includes(x)) await stop(`the settings do not show "${x}"`);
log('settings shown and approved'); await p.click('#tr-confirm-yes');
}
await p.waitForFunction(() => /left of \$12/.test(document.getElementById('tr-shared').innerText) || /stopped/.test(document.getElementById('tr-doing').innerText), null, { timeout: 180_000 }).catch(() => stop('the set-up did not finish'));
if (!/left of \$12/.test(await text('#tr-shared'))) await stop('the set-up did not finish');
account = (await p.getAttribute('#tr-acct a', 'href')).split('/').pop(); setupSignatures = signatures; await keep(false); await shot('2-treasury'); log('treasury', account, 'passkey signatures', setupSignatures);
const before = JSON.parse(node('scripts/read-treasury.mjs', account)), fee = node('scripts/fee-check.mjs', account, '2', '3'); writeFileSync(`${OUT}/ledger-before.json`, JSON.stringify(before, null, 1));
const agents = before.rules.filter((r) => r.agent); if (before.rules.length !== 4 || agents.length !== 2 || agents.some((r) => r.policyVersion !== 7 || r.agent.params.max_per_tx_usd !== '50000000' || r.agent.params.daily_limit_usd !== '80000000' || r.agent.params.recipients.length !== 1) || before.pool.limit !== '120000000' || Number(before.balances.USDC) !== 40 || Number(before.balances.XLM) !== 50) await stop('the ledger does not show the expected treasury');
if (fee.match(/now \(simulated\): (\d+\.\d+)/g).some((x) => Number(x.split(' ').pop()) > 1)) await stop('a first payment would cost more than 1 XLM'); log('ledger checked: rules, limits, 40 USDC, 50 XLM; no rent left for the first payments');
}

// 2. the task
await p.click('[data-mode=live]'); await p.waitForFunction((x) => document.getElementById('tr-model').innerText === (x ? 'test script, not a model' : 'live model ready'), REHEARSE, { timeout: 20_000 }).catch(() => stop('no model on the server'));
await p.check('[name=who][value=both]'); if (!await p.isChecked('[name=share]')) await p.check('[name=share]'); await p.fill('#tr-task', TASK); if (!REHEARSE) await keep(true); await p.click(REHEARSE ? '#tr-off [data-tr=script]' : '#tr-run'); if (!REHEARSE) { await p.waitForSelector('#tr-go'); const t = await p.innerText('#tr-dlg'); if (!/real testnet payments/.test(t) || !/Data sharing: On/.test(t)) stop('the start question does not show testnet and sharing on'); await p.click('#tr-go'); } log('task started');
await p.waitForSelector('#tr-stop:not([hidden])', { timeout: 10_000 }).catch(() => stop('the task did not start'));
let approved = 0, last = ''; const end = Date.now() + 330_000;
while (Date.now() < end && await p.isVisible('#tr-stop')) {
  const rows = await p.$$eval('#tr-receipts tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.innerText.trim()))), asks = await p.$$eval('#tr-inbox li.approval', (l) => l.map((x) => ({ id: x.querySelector('[data-ok]').dataset.ok, busy: x.querySelector('[data-ok]').disabled, what: x.querySelectorAll('.kv b')[1].innerText })));
  const now = JSON.stringify([rows, asks]); if (now !== last) log(now); last = now;
  const agentPaid = rows.some((r) => /Research/.test(r[0]) && /^2 USDC/.test(r[1]) && /^Yes/.test(r[4]));
  if (agentPaid && !asks.some((a) => a.busy)) { const six = asks.find((a) => /^6 USDC/.test(a.what)), other = asks.find((a) => /^2 USDC/.test(a.what)); if (six && !approved) { approved++; await shot('3-approval'); await p.click(`[data-ok="${six.id}"]`); log('approved', six.what); } else if (other) { await p.click(`[data-no="${other.id}"]`); log('declined', other.what, '(already bought by the research agent)'); } }
  await p.waitForTimeout(400);
}
if (await p.isVisible('#tr-stop')) await stop('the run did not finish in time');
await p.waitForTimeout(1500); await shot('4-result'); writeFileSync(`${OUT}/result.txt`, `${await text('#tr-result')}\n\n${await text('#tr-cost')}`);
if (REHEARSE) { log('rehearsal finished, approvals', approved, '| page errors', errors.length, errors.join(' | ')); await b.close(); process.exit(errors.length ? 1 : 0); }
const [d] = await Promise.all([p.waitForEvent('download'), p.click('#tr-save')]); await d.saveAs(`${OUT}/recording.json`);
writeFileSync(`${OUT}/ledger-after.json`, node('scripts/read-treasury.mjs', account));
log('passkey signatures', signatures, 'of them in the set-up', setupSignatures, '| page errors', errors.length, errors.join(' | ')); await b.close();
