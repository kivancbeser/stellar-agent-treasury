// The agent treasury: one screen, three modes that are never mixed up.
//   live       a model decides (POST /api/agent). If none is configured, the page says so and offers two other things by name.
//   challenge  no model. You send the requests; the SDK's model of the contract answers. Nothing is sent to a network.
//   replay     the saved record of one real run on Stellar testnet, with its transactions.
// Who decides (the mode) and where payments happen (the switch on the treasury card) are two separate things:
//   simulation  agent/simulation.js, in this page only. No key, no network.
//   testnet     agent/testnet-backend.js: a throwaway treasury of this visitor, real transactions, contract answers.
// Every result carries `evidence`, and the page shows it next to the result.
import { agentRefusalAdvice, parseAmount, formatAmount, policyVersion } from '../sdk/src/index.js';
import { AGENTS } from './agent/tools.js';
import { createSimulation, PAYEE_NAMES } from './agent/simulation.js';
import { createDesk, isPaid } from './agent/desk.js';
import { createRegistry } from './agent/registry.js';
import { checkClaims, factsOf } from './agent/claims.js';
import { GUIDE_STEPS, guideOf, setupLine, startTitle } from './agent/guide.js';
import { createGate, createOwnerPasskey, ownerCall, passkeyOwner, passkeyPossible } from './agent/owner-passkey.js';
import { combineTask } from './agent/combined.js';
import { challenge } from './agent/challenge.js';
import { createTestnetBackend, TESTNET_PAYEES } from './agent/testnet-backend.js';
import { setupRows } from './agent/setup-view.js';
import { racesHtml } from './agent/races.js';
import { isReady, LIVE, setUpTreasury, STEPS } from './agent/testnet-setup.js';
import { createJournal } from './agent/journal.js';
import { TOKENS } from './agent/simulation.js';
import { END, remoteTurn, runTask } from './agent/runner.js';
import { localTurn, scriptProvider } from './agent/script-provider.js';
import { taskEconomics } from './agent/economics.js';
import { esc, isHash, txUrl } from './receipt.js';
import { receiptOfEntry } from './reconcile.js';
import { markFigures, describe } from './agent/figures.js';
import { buildRecording, checkRecording, createRecorder, sourceNote } from './agent/recording.js';
import { createPlayer, SPEEDS } from './agent/player.js';
import { overviewOf } from './agent/overview.js';
import { configRows, runConfig } from './agent/run-config.js';
import { repeatHtml } from './agent/repeat-view.js';
import { decisionsFromEvents, missingOf } from './agent/status.js';

const $ = (id) => document.getElementById(id), root = $('tab-treasury'), short = (s) => `${s.slice(0, 5)}…${s.slice(-5)}`;
const usd = (v) => { const [i, f = ''] = String(v).split('.'); return `$${i}.${f.padEnd(2, '0').slice(0, 2)}`.replace(/\.00$/, ''); }; // whole cents, never rounded up
const NAMES = { ...PAYEE_NAMES, [TESTNET_PAYEES.shop]: 'Data shop', [TESTNET_PAYEES.unlisted]: 'Unknown address' };
const link = (h, t = `${h.slice(0, 8)}…`) => `<a href="${txUrl(h)}" target="_blank" rel="noopener">${t} ↗</a>`;
/** How the page knows. One fixed sentence per kind of evidence. */
const KNOWN = { simulated: 'Browser simulation', 'contract-simulation': 'Contract answer to the signed request. Not sent', ledger: 'Confirmed on the ledger', 'ledger-failed': 'On the ledger, failed', 'not-accepted': 'The network did not accept it', open: 'Not known yet', recorded: 'Recorded on testnet' };
const who = (a) => NAMES[a] ?? short(String(a)), meter = (a, b) => `<div class="meter"><div data-w="${Number(b) > 0 ? Math.min(100, (100 * a) / b) : 0}" class="${a / b > 0.8 ? 'hi' : ''}"></div></div>`;
const widths = () => { for (const d of root.querySelectorAll('[data-w]')) d.style.width = `${d.dataset.w}%`; };
/** Why, in plain words. The name comes from this execution; a contract code is shown only when a contract returned one. */
const reason = (r) => ({ InsufficientBalance: 'The treasury does not hold enough of this asset.', TermsChanged: 'The offer changed after you saw it.' }[r.name] ?? agentRefusalAdvice(r.name).text);
const KEY = 'hpq-treasury-v1';
let saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? {}; // { env, state: the throwaway treasury, receipts }
const store = () => sessionStorage.setItem(KEY, JSON.stringify({ ...saved, receipts: (saved.receipts ?? []).map(({ data, before, after, ...r }) => r) }));
let mode = 'challenge', sim = null, bank = null, journal = null, status = null, runs = [], registry = null, combined = null, stopper = null, receipts = [], loose = [], happened = [], busy = false, lastSnap = null, settings = null, build = null;

// ------------------------------------------------------------------ treasury
const real = () => saved.env === 'testnet';
// The owner's passkey (owner-passkey.js): a signature is requested only while one exact owner action is armed here.
const gate = createGate();
const usesPasskey = () => real() && saved.state?.session?.ownerKind === 'passkey';
const ownerMethod = () => (!real() ? null : usesPasskey() ? 'passkey' : 'software-key');
const passkeyFactory = (stored, verifier) => passkeyOwner(stored, verifier, gate, { onPrompt: (i) => doing(`Your passkey asks you to confirm: ${esc(i.purpose)}. Nothing is signed until you do.`), onSigned: () => doing('Signed. Stellar is confirming it, usually within half a minute. Nothing to do.') });
const ownerOpts = () => (saved.state?.session?.ownerKind === 'passkey' || saved.state?.ownerPasskey ? { passkey: saved.state.session?.passkey ?? saved.state.ownerPasskey, factory: passkeyFactory } : null);
/** Runs one owner action with the passkey armed for exactly this call, and disarms it afterwards. One at a time: a second click waits. */
let ownerTurn = Promise.resolve();
function asOwner(purpose, call, fn) {
  if (!usesPasskey()) return fn();
  const r = ownerTurn.then(async () => { gate.arm({ purpose, calls: [call()] }); try { return await fn(); } finally { gate.disarm(); doing(); } }); ownerTurn = r.catch(() => {}); return r;
}
const doing = (html = '') => { $('tr-doing').innerHTML = html; $('tr-doing').hidden = !html; if (dlg.open && html) dlgLine(html); };

// ------------------------------------------------------------------ the one dialog, and the guide above the page
// dlg.kind: 'setup' | 'start' | 'decide' | 'work' | null. A locked dialog cannot be closed: something is being signed or sent, and a click elsewhere would only disturb it.
const dlg = { kind: null, locked: false, get open() { return $('tr-dlg').open; } };
let dlgSince = 0; setInterval(() => { if (dlg.open && dlg.locked) $('tr-dlg-time').textContent = `${Math.round((Date.now() - dlgSince) / 1000)} s`; }, 1000);
function dlgLine(html) { $('tr-dlg-line').innerHTML = html; $('tr-dlg-now').hidden = !html; }
function dlgLock(on) { if (on && !dlg.locked) { dlgSince = Date.now(); $('tr-dlg-time').textContent = ''; } dlg.locked = on; $('tr-dlg').classList.toggle('working', on); for (const b of $('tr-dlg-act').querySelectorAll('button')) b.disabled = on; }
function openDlg(kind, title, { body = '', actions = '', line = '', locked = false } = {}) {
  dlg.kind = kind; $('tr-dlg-h').textContent = title; if (kind !== 'decide') $('tr-dlg-body').innerHTML = body; $('tr-dlg-act').innerHTML = actions; $('tr-dlg-setup').hidden = kind !== 'setup'; dlgLine(line); dlgLock(false); dlgLock(locked);
  if (!dlg.open) $('tr-dlg').showModal(); $('tr-dlg-h').focus(); // the title, not a button: a key pressed at this moment must not approve anything
}
function closeDlg() { if (dlg.kind === 'decide') $('tr-work').querySelector('.tr-side').prepend($('tr-inbox-card')); dlg.kind = null; dlgLock(false); $('tr-dlg-body').innerHTML = ''; if (dlg.open) $('tr-dlg').close(); }
$('tr-dlg').addEventListener('cancel', (e) => { e.preventDefault(); if (dlg.locked) return; if (dlg.kind === 'setup' && answerSetup) return answerSetup(false); closeDlg(); });
addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); }); // the keys live in this tab: ask before it is closed in the middle of something
/** Payments of the running task that wait for the owner. */
const waitingNow = () => runs.flatMap((r) => r.desk.requests().filter((q) => ['waiting', 'signing'].includes(q.state)));
let shownAsk = new Set();
/** Brings a payment that waits to the owner, once by itself, or again when asked. It never approves and never focuses Approve. */
function bringDecision(again = false) {
  const open = busy ? waitingNow() : [];
  if (!open.length) { if (dlg.kind === 'decide') closeDlg(); return; }
  if (dlg.kind !== 'decide' && (again || open.some((q) => !shownAsk.has(q.id) || (real() && q.state === 'signing')))) { openDlg('decide', 'Your decision is needed', { actions: '<button class="ghost" id="tr-later" type="button">Decide later</button>' }); $('tr-dlg-body').append($('tr-inbox-card')); }
  for (const q of open) shownAsk.add(q.id);
  if (dlg.kind === 'decide') { const signing = open.some((q) => q.state === 'signing'); if (signing !== dlg.locked) { dlgLock(signing); if (signing && !$('tr-dlg-line').textContent) dlgLine('Paying what you approved. Nothing to do.'); if (!signing) dlgLine(''); } }
}
function drawGuide() {
  $('tr-guide').hidden = mode !== 'live'; for (const b of root.querySelectorAll('[data-env], [data-mode], #tr-reset')) b.disabled = busy; if (mode !== 'live') return;
  const open = waitingNow(), g = guideOf({ testnet: real(), ready: !real() || isReady(saved.state), model: !status || (status.available && status.provider?.kind === 'model'), busy, waiting: open.filter((q) => q.state === 'waiting').length, signing: open.some((q) => q.state === 'signing'), done: runs.length > 0 && runs.every((r) => r.out) });
  $('tr-guide').classList.toggle('running', busy); $('tr-guide-steps').innerHTML = GUIDE_STEPS.map((t, i) => `<li class="${i + 1 < g.step ? 'done' : i + 1 === g.step ? 'now' : ''}"${i + 1 === g.step ? ' aria-current="step"' : ''}>${t}</li>`).join('');
  if ($('tr-guide-line').textContent !== g.line) $('tr-guide-line').textContent = g.line; $('tr-guide-go').hidden = !g.review;
}
/** The question before a run of the model: what is about to happen, in one place, with the button beside it. */
async function askStart() {
  if (busy) return; if (!bank) return doing('Create the test treasury first, or switch to simulated payments.'); const pays = real() ? 'testnet' : 'simulated', from = bank, other = !real() && saved.state?.session?.account;
  openDlg('start', startTitle(pays), { line: 'Reading the settings…' });
  let c; try { c = await settingsNow({ snapshot: await bank.snapshot() }); } catch { closeDlg(); return doing('The budgets could not be read, so the run did not start. Nothing was sent.'); }
  if (dlg.kind !== 'start' || from !== bank) return; dlgLine('');
  $('tr-dlg-body').innerHTML = `${other ? '<p class="notice">Your test treasury is not used in this run. <button class="secondary xs" type="button" data-env="testnet">Use my test treasury</button></p>' : ''}<p class="tr-ask-task">“${esc($('tr-task').value)}”</p>${settingsHtml(c)}`;
  $('tr-dlg-act').innerHTML = `<button class="primary" id="tr-go" type="button">${pays === 'testnet' ? 'Start, pay on testnet' : 'Start the simulation'}</button><button class="secondary" id="tr-go-no" type="button">Change something</button>`; $('tr-go').focus();
}
function keep(r) { receipts.push(r); drawNow(); if (real() && mode !== 'replay') { saved.receipts = receipts; store(); } drawReceipts(); }
function connect() {
  bank = sim; journal = null; if (!real()) return; bank = null; if (!isReady(saved.state)) return;
  setUpTreasury({ state: saved.state, owner: ownerOpts() }).then((t) => { // everything exists already: this only opens it again and sends nothing
    journal = createJournal({ scope: t.session.account }); bank = createTestnetBackend({ ...t, journal, known: () => receipts.map((r) => r.hash).filter(isHash) }); drawTreasury(); drawOpen();
  }).catch((e) => doing(esc(e.message)));
}
/** The owner-key choice of the set-up: a passkey needs a browser with WebAuthn on https or localhost (not an IP address). */
function drawOwnerChoice() { const ok = passkeyPossible(), pk = $('tr-setup').querySelector('[value=passkey]'); if (!pk) return; pk.disabled = !ok; $('tr-owner-why').hidden = ok; }
async function setEnv(env) { if (busy) return; if (dlg.kind === 'start') closeDlg(); saved.env = env; store(); connect(); await setMode(mode); }
/** Shows the settings decoded from the exact calls and waits for the owner. Nothing is signed or armed before Approve. */
let answerSetup = null;
function confirmSetup({ terms, calls }, passkey) {
  $('tr-confirm-rows').innerHTML = setupRows(terms, { who: (a) => NAMES[a] ?? null });
  $('tr-confirm-how').textContent = passkey ? `Your passkey then asks ${calls.length} times, once per rule. The system prompt names this site, not these settings: check them here. Your passkey signs only these exact calls.` : `The two disposable owner keys in this tab then sign ${calls.length} rules, and only these.`;
  $('tr-confirm').hidden = false; $('tr-dlg-h').textContent = 'Check the settings before you sign'; dlgLine(''); dlgLock(false); $('tr-dlg').scrollTop = 0; $('tr-dlg-h').focus({ preventScroll: true });
  return new Promise((r) => { answerSetup = (yes) => { answerSetup = null; $('tr-confirm').hidden = true; $('tr-dlg-h').textContent = SETTING_UP; dlgLock(true); r(yes); }; });
}
const SETTING_UP = 'Setting up your test treasury';
async function create(btn) {
  if (busy) return; busy = true; btn.disabled = true; saved.state ??= {}; const state = STEPS.map(() => ''), draw = () => { $('tr-steps').innerHTML = STEPS.map((t, i) => `<li class="${state[i]}">${esc(t)}${state[i] === 'now' ? ' <span class="fine">working…</span>' : ''}</li>`).join(''); }; draw(); drawGuide();
  openDlg('setup', SETTING_UP, { locked: true, line: 'Preparing. This takes about a minute. Keep this tab open.' });
  try {
    // The owner key is chosen once, before the account exists: a passkey (one prompt now, then one per owner signature) or a disposable software key.
    if (!saved.state.session?.account && !saved.state.ownerPasskey && $('tr-setup').querySelector('[name=owner]:checked')?.value === 'passkey') { doing('Create the owner passkey: your device asks you to confirm.'); saved.state.ownerPasskey = await createOwnerPasskey(); store(); doing(); }
    const owner = ownerOpts();
    const approve = async (x) => { if (!await confirmSetup(x, !!owner)) return false; if (owner) gate.arm({ purpose: 'one of the three rules you approved for this test treasury', calls: x.calls }, { forMs: 15 * 60_000 }); return true; };
    try { await setUpTreasury({ state: saved.state, save: store, owner, approve, onStep: (i, s) => { state[i] = s; draw(); if (s === 'now') dlgLine(esc(setupLine(i, !!owner))); } }); } finally { gate.disarm(); }
    $('tr-steps').innerHTML = ''; busy = false; connect(); await drawTreasury(); drawGuide();
    openDlg('setup', 'Your test treasury is ready', { actions: '<button class="primary" id="tr-to-task" type="button">Go to the task</button>', body: `<p>${LIVE.usdc} test USDC, two agents with their limits, and a stop switch. Its keys are only in this tab: closing the tab loses them.</p>` });
  } catch (e) { doing(e.code === 'setup-declined' ? 'You did not approve the settings. No rule was signed, and the agents have no access. Press the button again to see them again.' : e.code === 'passkey-cancelled' ? `The set-up stopped: ${esc(e.message)} Press the button again to continue where it stopped; nothing else signs for you.` : `The set-up stopped: ${esc(String(e.message).slice(0, 200))} Press the button again to continue where it stopped.`); }
  if (busy && dlg.kind === 'setup') { // it stopped: say why in the same window, with the way on beside it. After "Do not sign" the window closes.
    const why = $('tr-doing').innerHTML; if (/did not approve/.test(why)) closeDlg(); else openDlg('setup', 'The set-up stopped', { body: `<p class="notice">${why}</p>`, actions: '<button class="primary" id="tr-again" type="button">Continue the set-up</button><button class="secondary" id="tr-dlg-x" type="button">Close</button>' });
  }
  busy = false; btn.disabled = false; drawGuide();
}
/** Payments whose outcome is not known: kept in this browser, also after a reload and in other tabs. */
function drawOpen() {
  const list = bank?.open && !busy && mode !== 'replay' ? bank.open() : []; $('tr-open').hidden = !list.length;
  $('tr-open-list').innerHTML = list.map((e) => `<li class="approval"><b>${esc(AGENTS[e.agent]?.name ?? 'Agent')}: ${esc(e.x402 ? `${formatAmount(e.x402.amount)} ${symbolOf(e.x402.asset)} to ${who(e.x402.payTo)}` : e.amount ? `${e.amount} ${e.symbol} to ${who(e.to)}` : e.item)}</b><p class="fine">${esc(e.why ?? 'It was started, and no answer arrived. It is not sent again until the ledger has been checked.')}</p><button class="secondary xs" data-settle="${esc(e.key)}">Check on the ledger</button></li>`).join('');
}
const symbolOf = (token) => Object.entries(TOKENS).find(([, t]) => t === token)?.[0] ?? '';
async function settle(key, b) {
  const e = bank.open().find((x) => x.key === key); if (!e) return drawOpen(); b.disabled = true; b.textContent = 'Checking…';
  try {
    const x = await bank.settle(key); if (!isOpen(x)) { const was = receiptOfEntry(receipts, e), facts = { outcome: x.state, evidence: { confirmed: 'ledger', paid: 'ledger', 'failed-on-chain': 'ledger-failed' }[x.state] ?? 'ledger', fundsMoved: ['confirmed', 'paid'].includes(x.state), hash: x.hash, why: x.why };
      if (was) { Object.assign(was, facts); saved.receipts = receipts; store(); drawReceipts(); drawNow(); } else keep({ agent: e.agent, authorizedBy: key.startsWith('owner') ? 'owner' : 'agent', amount: e.x402 ? formatAmount(e.x402.amount) : e.amount, symbol: e.x402 ? symbolOf(e.x402.asset) : e.symbol, to: e.x402?.payTo ?? e.to, ...facts }); }
  } catch (err) { doing(err.code === 'ALREADY_SENT' ? 'Another tab is working on this payment right now.' : 'The ledger could not be read. The outcome is still open.'); }
  drawOpen(); drawTreasury();
}
const isOpen = (x) => !['confirmed', 'paid', 'refused', 'rejected', 'failed-on-chain', 'lapsed', 'not-sent'].includes(x?.state);
const ownerNote = () => { const v = saved.state?.verified; return `${usesPasskey() ? 'The first owner key is your passkey.' : 'The owner here is a software key, not a passkey.'}${v?.ok ? ` Rules read back at ledger ${esc(v.ledger)}: all ${v.checks.length} checks match what you approved.` : ''}`; };
async function drawTreasury() {
  const t = real(), ready = !t || isReady(saved.state); $('tr-setup').hidden = ready; drawOwnerChoice(); $('tr-body').hidden = !ready; for (const b of root.querySelectorAll('[data-env]')) b.setAttribute('aria-pressed', String((b.dataset.env === 'testnet') === t));
  for (const id of ['tr-kind', 'tr-flag-kind']) { $(id).textContent = t ? 'LIVE TESTNET' : 'SIMULATION'; $(id).className = `mode ${t ? 'live' : 'sim'}`; } $('tr-reset').textContent = t ? 'New test treasury' : 'Start over';
  $('tr-acct').innerHTML = t && saved.state?.session?.account ? `Account <a href="https://stellar.expert/explorer/testnet/contract/${esc(saved.state.session.account)}" target="_blank" rel="noopener">${esc(short(saved.state.session.account))} ↗</a>, agent-policy v${esc(policyVersion(saved.state.session.agentPolicy) ?? '?')}. Throwaway keys, kept in this tab only. ${ownerNote()}` : ''; $('tr-create').textContent = saved.state?.session?.account ? 'Continue the set-up' : 'Create a test treasury';
  if (!bank) { $('tr-balance').innerHTML = $('tr-agents').innerHTML = $('tr-shared').innerHTML = ''; if (t && ready) $('tr-shared').innerHTML = '<p class="fine">Reading the ledger…</p>'; return; }
  let s; const from = bank; try { s = await bank.snapshot(); } catch { return doing('The ledger could not be read. Try again in a minute.'); } if (from !== bank) return; lastSnap = { of: bank, s }; drawReview(); drawGuide();
  $('tr-balance').innerHTML = `<p class="fine">Balance</p><b>${esc(s.balances.USDC)} <small>USDC</small></b> <small>and ${esc(s.balances.XLM)} XLM</small>`;
  $('tr-shared').innerHTML = `<p class="fine">Shared budget, both agents, any 24 hours</p><b>${usd(s.shared.leftUsd)} <small>left of ${usd(s.shared.limitUsd)}</small></b>${meter(s.shared.spentUsd, s.shared.limitUsd)}`;
  $('tr-agents').innerHTML = Object.entries(s.agents).map(([k, a]) => `<li class="${a.revoked || s.suspended ? 'off' : ''}"><header><h3>${AGENTS[k].name}</h3>${a.revoked ? '<span class="pill bad">revoked</span>' : s.suspended ? '<span class="pill warn">suspended</span>' : '<span class="pill on">may spend</span>'}</header>
    <span class="fine">${usd(a.leftUsd)} left of its own ${usd(a.dailyUsd)}</span>${meter(a.spentUsd, a.dailyUsd)}<div class="kv"><span>At most per payment</span><b>${usd(a.perPaymentUsd)}</b><span>May pay only</span><b>${a.payees.map((p) => esc(who(p))).join(', ')}</b></div>
    <button class="ghost xs" data-revoke="${k}" ${a.revoked ? 'disabled' : ''}>Revoke ${AGENTS[k].name}</button></li>`).join('');
  $('tr-suspend').textContent = s.suspended ? 'Resume agents' : 'Suspend all agents'; widths();
}
/** The settings of the next run, or of the one that is running. Read-only: it shows the form and the ledger, and changes neither. */
const picked = () => { const w = $('tr-form').elements.who.value; return w === 'both' ? ['research', 'operations'] : [w]; };
const feeLimits = new WeakMap(); // the shop's stated fee limit per treasury, read once
async function shopFeeLimit() { if (!bank?.feeLimit) return null; if (!feeLimits.has(bank)) feeLimits.set(bank, bank.feeLimit().catch(() => null)); return feeLimits.get(bank); }
async function settingsNow({ snapshot, planner = status?.available ? status.provider : null }) {
  build ??= await fetch('build.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const commit = /^[0-9a-f]{40}$/.test(build.commit ?? '') ? build.commit : undefined;
  return runConfig({ agents: picked(), snapshot, sharing: $('tr-form').elements.share.checked, payments: real() ? 'testnet' : 'simulated', ownerMethod: ownerMethod(), planner, modelLimits: status?.limits, shopFeeLimitStroops: await shopFeeLimit(), policyVersion: real() ? policyVersion(saved.state?.session?.agentPolicy) : null, software: { version: build.version, commit, modified: build.modified } });
}
const settingsHtml = (c) => { const [sharing, ...rest] = configRows(c, { who }); return `<div class="tr-sharing ${sharing.kind ?? ''}"><p>${esc(sharing.label)}: <b>${esc(sharing.value)}</b></p><p class="fine">${esc(sharing.note)}</p></div><dl class="tr-set">${rest.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</dd></div>`).join('')}</dl>`; };
let reviewTurn = 0;
async function drawReview() {
  const mine = ++reviewTurn; let c = settings; if (!c) { c = await settingsNow({ snapshot: lastSnap?.of === bank ? lastSnap.s : null }); if (mine !== reviewTurn || settings) return; }
  $('tr-review-h').textContent = settings ? 'Settings of the running task, fixed when it started' : 'Settings of the next run'; $('tr-review-rows').innerHTML = settingsHtml(c); $('tr-choices').disabled = $('tr-task').disabled = !!settings;
}
const signer = (r) => r.signer ?? (r.authorizedBy === 'owner' ? 'You, the owner' : AGENTS[r.agent]?.name ?? 'Agent');
const error = (r) => `${esc(r.name ?? 'no error name reported')}${r.code ? ` (#${esc(r.code)})` : ''}`;
const answer = (r) => (isPaid(r) ? 'Paid' : r.outcome === 'refused' ? `Refused: ${error(r)}` : r.outcome === 'failed-on-chain' ? `Failed: ${error(r)}` : r.outcome === 'lapsed' || r.outcome === 'not-sent' ? 'Never happened' : 'Outcome not known');
function drawReceipts(list = receipts, table = 'tr-receipts', count = 'tr-count') {
  $(table).closest('.card').classList.toggle('none-yet', !list.length); // an empty table is not shown
  $(count).textContent = list.length ? `${list.filter(isPaid).length} paid, ${list.filter((r) => ['refused', 'failed-on-chain'].includes(r.outcome)).length} refused` : 'none yet';
  $(table).tBodies[0].innerHTML = list.length ? [...list].reverse().map((r) => `<tr><td>${esc(signer(r))}</td><td>${esc(r.amount)} ${esc(r.symbol)}</td><td>${esc(who(r.to))}</td><td>${answer(r)}</td><td>${r.fundsMoved === true ? 'Yes' : r.fundsMoved === false ? 'No' : 'Not known'}${r.simulated ? ', simulated' : ''}</td><td>${KNOWN[r.evidence] ?? 'Not known yet'}</td><td>${isHash(r.hash) ? link(r.hash) : 'None'}</td></tr>`).join('') : '<tr><td colspan="7" class="fine">Every request that reached the rules is listed here.</td></tr>';
}

/** The work at a glance. In a replay it follows the events shown so far; an amount always names its asset and who paid. */
const DECISION = { allowed: 'Allowed', blocked: 'Blocked', reused: 'Reused', owner: 'Needs the owner', approved: 'Approved' };
function nowHtml(o, source) {
  const sum = (x) => Object.entries(x).map(([s, v]) => `${esc(v)} ${esc(s)}`).join(' + '), cell = (label, n, note = '', cls = '') => `<div class="${cls}"><dt>${label}</dt><dd>${n}</dd>${note ? `<small>${note}</small>` : ''}</div>`;
  const paid = [sum(o.byAgents) && `${sum(o.byAgents)} by agents`, sum(o.byOwner) && `${sum(o.byOwner)} with the owner's keys`].filter(Boolean).join('<br>');
  return `<dl>${cell('Confirmed payments', o.paid, paid)}${cell('Reused, no second payment', o.reused)}${cell('Stopped by a limit', o.stopped, '', o.stopped ? 'no' : '')}${cell('Waiting for the owner', o.waiting, '', o.waiting ? 'wait' : '')}${cell('Outcome not known', o.open, o.open ? 'not sent again' : '', o.open ? 'wait' : '')}</dl>
    ${Object.keys(o.agents).length ? `<p class="tr-now-agents">${Object.entries(o.agents).map(([a, s]) => `<span><b>${esc(AGENTS[a].name)}</b> ${esc(s)}</span>`).join('')}</p>` : ''}${o.last ? `<p class="tr-now-why"><b class="${o.last.kind}">${DECISION[o.last.kind]}</b> ${esc(o.last.text)}</p>` : ''}<p class="fine">${source}</p>`;
}
function drawNow() {
  const o = overviewOf({ events: happened, receipts, why: (name) => reason({ name }) }); o.waiting += loose.length; $('tr-now').innerHTML = !happened.length && !receipts.length && !o.waiting ? '' : nowHtml(o, real() ? 'Counted from the receipts below: real payments on Stellar testnet, test money.' : 'Counted from the receipts below: simulated payments, no transaction.');
}

// ------------------------------------------------------------------ timeline, approvals, result
const LAYER = { treasury: 'Treasury', model: 'Model', desk: 'Desk check', contract: 'Budget rules', owner: 'You, the owner', settlement: 'Settlement', deliverable: 'Result', setup: 'Set-up' };
function addLine(layer, text, o = {}, list = $('tr-line')) {
  const li = document.createElement('li'); li.innerHTML = `<span class="lay ${esc(layer)}">${esc(o.label ?? LAYER[layer] ?? layer)}${o.agent ? `<br>${esc(AGENTS[o.agent].name.split(' ')[0])}` : ''}</span><div><span class="${o.cls ?? ''}">${esc(text)}</span>${o.quote ? `<q>${esc(o.quote)}</q>` : ''}${isHash(o.hash) ? `<span class="fine"><a href="${txUrl(o.hash)}" target="_blank" rel="noopener">Transaction ${o.hash.slice(0, 8)}… ↗</a></span>` : ''}</div>`;
  list.append(li);
}
/** The timeline line for one desk event: [layer, text, options]. Pure: used by a live run and by a replay. */
const xlmOf = (stroops) => `${(stroops / 1e7).toFixed(4)} XLM`;
/** Plain messages for the coordination and fee events: what the agent is doing, waiting for, or why nothing was paid. */
const PLAIN = {
  'request is valid, passed to the agent key': (e) => `Buying ${e.item} with its own budget`,
  'waits for the other agent\'s owner request': (e) => `Waiting for shared data: ${AGENTS[e.from]?.name ?? 'the other agent'} already asked you for ${e.item}`,
  'read the task status': () => 'Looked at what the other agent bought, is buying and waits for',
  'waits before the report: the other agent is still getting data': () => 'Waiting for shared data before its report (at most 30 s)',
  'waits before the report: its own approved payment is being made': (e) => `Waiting before its report: ${e.item} is being paid`,
  'held the report back once: its own purchase arrived': (e) => `Report held back once: ${e.item} has arrived`,
  'held the report back once: data still on its way': (e) => `Report held back once: ${e.item} is still on its way`,
  'payment not sent: fee above the shop\'s limit': (e) => `Payment not sent for ${e.item}: the network fee${e.feeEstimate ? `, ${xlmOf(e.feeEstimate.estimateStroops)},` : ''} is above the shop's limit${e.feeEstimate?.limitStroops ? ` of ${xlmOf(e.feeEstimate.limitStroops)}` : ''}. Nothing was paid`,
  'owner payment not sent: fee above the shop\'s limit': (e) => `Your payment for ${e.item} was not sent: the network fee is above the shop's limit. Nothing was paid`,
  'payment not made: confirmed on the ledger': (e) => `Not paid for ${e.item}: the shop declined, the signature expired, and the ledger shows no transfer`,
  'payment not made': (e) => `Not paid for ${e.item}: ${e.name ?? e.outcome}`,
  'waiting for the ledger': (e) => `Payment outcome for ${e.item} awaiting confirmation: the ledger is checked once the signature has expired. Nothing is sent again`,
  'approval cancelled: nothing was signed': (e) => `Approval of ${e.item} cancelled: nothing was signed. The request waits again`,
  'reused a purchase of the other agent': (e) => `Data received from ${AGENTS[e.from]?.name ?? 'the other agent'}: ${e.item}, no charge`,
  'this purchase would repeat an earlier one': (e) => `${AGENTS[e.from]?.name ?? 'The other agent'} already bought ${e.item} for ${e.amount} ${e.symbol}. Buying it again is possible, and costs again`,
  'payment outcome is open': (e) => `Payment outcome for ${e.item} awaiting confirmation. It is not sent again`,
  'payment refused': (e) => `Payment blocked by spending policy: ${e.item}, ${e.name}${e.code ? ` (#${e.code})` : ''}`,
};
function lineOf(e, script, ownerLabel) {
    const paid = isPaid(e), no = e.outcome === 'refused', what = e.item ? ` ${e.item}` : '', price = e.amount ? ` for ${e.amount} ${e.symbol}` : '';
    if (PLAIN[e.event]) return [e.layer, PLAIN[e.event](e), { agent: e.agent, cls: e.event === 'reused a purchase of the other agent' ? 'reuse' : no || /not sent|not made|cancelled/.test(e.event) ? 'no' : /wait|held|repeat/.test(e.event) ? 'wait' : '', quote: e.why && /not made|cancelled|repeat/.test(e.event) ? e.why : null }];
    const text = e.event === 'asks to buy' ? `Asks to buy${what}${price}` : e.event === 'asks the owner' ? `Asks the owner to approve${what}${price}` : e.event === 'owner payment settled' ? `Paid ${e.amount} ${e.symbol}` : e.event === 'request is valid, passed to the agent key' ? `Request for${what} is valid. Passed to the agent's key` : e.event === 'evaluated an offer' ? `Checked${what}: ${{ allow: 'within its limits', 'needs-human': `not allowed alone (${e.name})`, reject: `not possible (${e.name})` }[e.outcome]}`
      : e.layer === 'contract' ? (paid ? `Allowed. ${e.amount} ${e.symbol} paid to ${who(e.to)}` : no ? `Refused${what}: ${e.name}${e.code ? ` (#${e.code})` : ''}` : `Outcome not known for${what}`) : e.event === 'approval request is waiting' ? `Asks you to approve ${e.amount} ${e.symbol}${what ? ` for${what}` : ''}` : e.event === 'approved one exact payment' ? `Approved once: ${e.amount} ${e.symbol}${e.repeat ? ', a repeat purchase' : ''}`
      : e.event === 'reused a purchase of the other agent' ? `Reused ${e.item} from ${AGENTS[e.from]?.name ?? 'the other agent'}: no charge` : e.event === 'approval not needed: the agent already bought it' ? `Not paid: ${AGENTS[e.agent].name} already bought ${e.item}` : e.event === 'approval not needed: the other agent bought it' ? `Not paid: the other agent already bought ${e.item}`
      : e.event === 'held the report back once: news from the other agent' ? 'Report held back once: the other agent has new data' : e.event === 'sharing is off: another treasury' ? 'No sharing: the other agent belongs to another treasury' : e.event === 'rejected a request' ? 'Rejected a request before it reached the rules' : e.event === 'received the task' ? 'Received the task' : `${e.event[0].toUpperCase()}${e.event.slice(1)}${what}`;
    return [e.layer, text, { agent: e.agent, cls: e.event === 'reused a purchase of the other agent' ? 'reuse' : paid ? 'ok' : no || e.outcome === 'error' ? 'no' : '', quote: e.event === 'received the task' ? e.task : e.reason && e.event !== 'approval request is waiting' ? e.reason : no ? reason(e) : e.layer === 'desk' && e.why ? e.why : ['ended without a result', 'finished without all the data it asked for'].includes(e.event) ? e.why : null, hash: e.hash, label: e.layer === 'model' && script ? 'Script, no AI' : e.layer === 'contract' ? (e.simulated ? 'Budget rules, simulated' : 'Contract') : e.layer === 'owner' && ownerLabel ? ownerLabel : undefined }];
}
/** A receipt for a contract or settlement event, or null. */
const receiptOf = (e, evidence) => (e.layer === 'contract' || (e.layer === 'settlement' && e.authorizedBy) ? { ...e, evidence: evidence ?? (e.simulated ? 'simulated' : isPaid(e) ? 'ledger' : e.outcome === 'refused' ? 'contract-simulation' : 'open') } : null);
function onEvent(script, recorder = null) {
  return (e) => {
    recorder?.event(e); happened.push(e); drawNow(); addLine(...lineOf(e, script));
    const r = receiptOf(e); if (r) { keep(r); drawTreasury(); }
    drawInbox();
  };
}
function drawInbox() {
  drawNow();
  const open = [...runs.flatMap((r) => r.desk.requests().filter((q) => ['waiting', 'signing'].includes(q.state)).map((q) => ({ ...q, live: true, again: r.desk.repeatOf(q.id) }))), ...loose], signing = open.some((q) => q.state === 'signing'); // one at a time: the others wait
  $('tr-inbox-n').textContent = open.length ? `${open.length} waiting` : 'empty'; $('tr-inbox-n').className = `pill ${open.length ? 'warn' : ''}`;
  $('tr-inbox').innerHTML = open.length ? open.map((q) => `<li class="approval"><div class="kv"><span>Asked by</span><b>${esc(AGENTS[q.agent].name)}</b><span>Pay</span><b>${esc(q.amount)} ${esc(q.symbol)}${q.item ? ` for ${esc(q.item)}` : ''}</b><span>To</span><b>${esc(who(q.to))} <code>${esc(short(q.to))}</code></b><span>Why it needs you</span><b>${esc(reason({ name: q.refusedBecause }))}</b></div>
    ${q.refusedBecause === 'RecipientNotAllowed' ? '<p class="notice">You never approved this recipient. Pay it only if you know whose address it is.</p>' : ''}${q.modelSays ? `<p class="fine">The agent says: “${esc(q.modelSays)}”</p>` : ''}${repeatHtml(q.again, q.item)}<p class="fine">Approving pays this once. It does not use the agents' budget and does not raise a limit.</p>
    ${usesPasskey() ? '<p class="fine">Approve opens your passkey prompt (Touch ID or your device lock). It signs exactly this payment, once. If you close the prompt, nothing is signed and the request waits.</p>' : real() ? '<p class="fine">Approve signs with the disposable owner keys in this tab: no passkey, no prompt.</p>' : ''}<div class="row"><button class="primary" data-ok="${esc(q.id)}" ${signing ? 'disabled' : ''}>${q.again?.duplicate ? 'Approve and buy it again' : 'Approve this payment'}</button><button class="secondary" data-no="${esc(q.id)}" ${signing ? 'disabled' : ''}>Decline</button></div></li>`).join('') : '<li class="empty">When an agent needs more than its limits allow, the exact payment waits here.</li>';
  bringDecision(); drawGuide();
}
const CANCELLED = 'Approval cancelled: nothing was signed. The request is waiting again.';
async function decide(id, what) {
  const r = runs.find((x) => x.desk.requests().some((q) => q.id === id));
  const q0 = r?.desk.requests().find((q) => q.id === id), terms = q0 ? `pay ${q0.amount} ${q0.symbol} to ${who(q0.to)} for ${q0.item}, once` : 'this exact payment, once';
  if (r) { const p = what === 'approve' ? asOwner(terms, () => ownerCall(saved.state.session, 'pay', q0), () => r.desk.decide(id, what, { method: ownerMethod() })) : r.desk.decide(id, what); drawInbox(); const x = await p; if (x?.cancelled) doing(CANCELLED); drawInbox(); } else {
    const q = loose.find((x) => x.id === id); if (!q) return; loose = loose.filter((x) => x !== q); // taken out first: a second click finds nothing
    if (what === 'approve') { let x; try { x = { ...await asOwner(`pay ${q.amount} ${q.symbol} to ${who(q.to)}, once`, () => ownerCall(saved.state.session, 'pay', q), () => bank.ownerPay(q)), agent: q.agent, authorizedBy: 'owner' }; } catch (e) { if (e.code === 'passkey-cancelled') { loose.push(q); drawInbox(); return doing(CANCELLED); } doing(); addLine('owner', `Not sent: ${String(e.message).slice(0, 200)}`, { cls: 'no' }); drawInbox(); return drawOpen(); } doing(); keep(x); addLine('settlement', isPaid(x) ? `You paid ${x.amount} ${x.symbol} to ${who(x.to)}. The agents' budgets did not change.` : x.fundsMoved === null ? 'Sent, and the outcome is not known yet. It is not sent again.' : `Not paid: ${reason(x)}`, { cls: isPaid(x) ? 'ok' : 'no', hash: x.hash }); } else addLine('owner', `You declined ${q.amount} ${q.symbol}. Nothing was paid.`);
    await drawTreasury(); if (what === 'approve') $('tr-line').lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  drawInbox(); drawOpen();
}
/** Approve: during a run the decision window locks itself. A payment from the challenge gets the same lock here. */
function approve(id, b) {
  const q = loose.find((x) => x.id === id); if (!q) return decide(id, 'approve');
  return guard(b, () => decide(id, 'approve'), `Paying ${q.amount} ${q.symbol} to ${who(q.to)}`, `${usesPasskey() ? 'Preparing the exact payment. Your passkey asks you in a moment.' : 'Signing with both owner keys and sending.'} Keep this tab open.`);
}
const pairs = (o) => Object.entries(o).map(([k, v]) => `${v} ${k}`).join(' and ') || 'nothing';
const econ = (title, e, you = true) => `${title ? `<h3>${esc(title)}</h3>` : ''}<div class="kv"><span>Purchases</span><b>${e.purchases}</b><span>Paid from its own budget</span><b>${esc(pairs(e.spentByAgent))}</b><span>Paid on ${you ? 'your' : 'the owner\'s'} approval</span><b>${esc(pairs(e.spentByOwner))}${Object.keys(e.spentByOwner).length ? '<br><small>not from the agent\'s or the shared budget</small>' : ''}</b><span>Network fees</span><b>${esc(e.networkFees.text)}</b>
  <span>Model</span><b>${e.model.text ?? `${e.model.costUsd === null ? 'Cost not known' : `$${e.model.costUsd.toFixed(4)}`}<br><small>${e.model.inputTokens} tokens in, ${e.model.outputTokens} out, at list price</small>`}</b><span>Approval requests</span><b>${e.approvals.asked} (${e.approvals.approved} approved, ${e.approvals.declined} declined${e.approvals.asked > e.approvals.approved + e.approvals.declined ? `, ${e.approvals.asked - e.approvals.approved - e.approvals.declined} without an answer` : ''})</b>${e.fromOtherAgent.length ? `<span>Reused from the other agent</span><b>${esc(e.fromOtherAgent.join(', '))}, nothing paid</b>` : ''}<span>Refused purchases</span><b>${e.refused.length}${e.refused.length ? `: ${esc(e.refused.map((r) => r.name).join(', '))}` : ''}</b>${e.notPaid?.length ? `<span>Not paid, established</span><b>${esc(e.notPaid.map((r) => `${r.item}: ${r.name ?? r.outcome}`).join(', '))}</b>` : ''}${e.openPayments ? `<span>Outcome not known</span><b>${e.openPayments}</b>` : ''}${e.ownLeftUsd !== null && e.ownLeftUsd !== undefined ? `<span>Own budget left</span><b>${usd(e.ownLeftUsd)}</b>` : ''}<span>Shared budget left</span><b>${usd(e.sharedLeftUsd)}</b></div>`;

// ------------------------------------------------------------------ mode 1: a task
async function checkModel() {
  if (status) return status;
  try { const r = await fetch('/api/agent', { cache: 'no-store' }); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error(); status = await r.json(); } catch { status = { available: false, code: 'no-service', message: 'This copy of the site has no model service.', provider: null }; }
  const model = status.provider?.kind === 'model'; $('tr-off').hidden = status.available && model; $('tr-run').disabled = !(status.available && model);
  $('tr-model').textContent = status.available ? (model ? 'live model ready' : 'test script, not a model') : 'no live model'; $('tr-model').className = `pill ${status.available && model ? 'on' : 'warn'}`;
  $('tr-off-why').innerHTML = status.available && !model ? '<b>The server answers with a fixed test script, not with a model.</b> A live run is not possible here.' : `<b>A live run is not possible here.</b> ${esc(status.message)} Nothing else takes its place unless you choose it.`;
  note(); drawReview(); return status;
}
async function start(turn, script) {
  if (busy) return; if (!bank) { doing('Create the test treasury first, or switch to simulated payments.'); return $('tr-treasury').scrollIntoView({ behavior: 'smooth' }); } busy = true; $('tr-choices').disabled = $('tr-task').disabled = true; // nothing can be changed between the click and the copy
  // The settings are read and fixed before anything runs: the registry, the page and the recording all use this one copy.
  try { settings = await settingsNow({ snapshot: await bank.snapshot(), planner: script ? { kind: 'script', name: scriptProvider.name } : status.provider }); } catch { busy = false; settings = null; drawReview(); drawGuide(); return doing('The budgets could not be read, so the run did not start. Nothing was sent.'); }
  stopper = new AbortController(); const pick = Object.keys(settings.agents); drawReview();
  clearWork(); $('tr-work').hidden = false; $('tr-run-kind').textContent = `${script ? 'fixed script, no AI' : `live model: ${status.provider.name}`} · ${real() ? 'real testnet payments' : 'simulated payments'}${pick.length > 1 ? ` · data sharing ${settings.sharing ? 'on' : 'off'}` : ''}`; $('tr-run-kind').className = `pill ${script ? 'warn' : 'on'}`; $('tr-stop').hidden = false; $('tr-run').disabled = true; for (const b of root.querySelectorAll('[data-tr=script]')) b.disabled = true; // who decided, and how it was paid; stop is possible while it runs
  const task = $('tr-task').value, run = crypto.randomUUID(); registry = createRegistry({ treasury: bank.account(), task: run, sharing: settings.sharing, syncMs: 30_000 });
  const recorder = createRecorder(); lastRecording = null; $('tr-save').hidden = true;
  runs = pick.map((agent) => ({ agent, desk: createDesk({ backend: bank, agent, onEvent: onEvent(script, recorder), waitMs: 30_000, journal, run, registry }) }));
  shownAsk = new Set(); drawGuide(); $('tr-guide').scrollIntoView({ behavior: 'smooth', block: 'start' });
  await Promise.all(runs.map(async (r) => { const out = await runTask({ turn, desk: r.desk, agent: r.agent, task, signal: stopper.signal }); if (r.desk.inFlight()) { doing('A payment is already on its way. Waiting for its outcome before the costs are shown.'); await r.desk.settled(); doing(); } const snap = await bank.snapshot(); const econ = taskEconomics({ run: out, desk: r.desk, snapshot: snap, agent: r.agent }); const facts = factsOf({ econ, budget: snap.agents[r.agent], shared: snap.shared, prices: amountsOf(r.desk.results), fees: feesOf(r.desk.results), decisions: r.desk.decisions() }); Object.assign(r, { out, econ, facts }); drawResults(); // together: the other agent's result may be drawn while this one is still reading the budgets
    })).catch((e) => doing(esc(String(e.message).slice(0, 200))));
  if (runs.length > 1 && runs.every((r) => r.out)) { combined = combineTask({ registry, runs, snapshot: await bank.snapshot(), writer: script ? 'the fixed script' : 'the model', task }); addLine('treasury', combined.complete ? 'Task completed with verified evidence: combined report ready' : 'Combined report ready: incomplete, see what is missing', { cls: combined.complete ? 'ok' : 'no' }); drawResults();
    if (!script && status?.provider?.kind === 'model') try { lastRecording = await recordingOf(recorder, task); $('tr-save').hidden = false; } catch (e) { doing(`This run cannot be saved as a recording: ${esc(String(e.message).slice(0, 200))}`); } }
  busy = false; settings = null; drawReview(); drawOpen(); $('tr-stop').hidden = true; $('tr-run').disabled = !(status?.available && status.provider?.kind === 'model'); for (const b of root.querySelectorAll('[data-tr=script]')) b.disabled = false; drawInbox();
  if (!$('tr-result').hidden) { $('tr-result').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('tr-result-h').focus({ preventScroll: true }); }
}
/** The report, with every percentage marked: a figure the software computed from the purchased prices, or one the model wrote itself. */
function reportHtml(text, computed, writer = 'the model') {
  const { parts, marks } = markFigures(text, computed);
  const body = parts.map((p) => (typeof p === 'string' ? esc(p) : p.kind === 'computed'
    ? `<span class="fig fig-ok" title="${esc(`Computed by the treasury software from the purchased prices. ${describe(p.match)}`)}">${esc(p.text)}</span>`
    : `<span class="fig fig-model" title="${esc(p.kind === 'ratio' ? `A ratio. The software computes none, so ${writer} wrote it.` : `Not one of the figures the software computed. ${writer[0].toUpperCase()}${writer.slice(1)} wrote it.`)}">${esc(p.text)}</span>`)).join('');
  if (!marks.length) return `<pre class="report" tabindex="0">${body}</pre>`;
  const ok = marks.filter((m) => m.kind === 'computed').length, other = marks.length - ok;
  return `<pre class="report" tabindex="0">${body}</pre><p class="fig-note"><span class="fig fig-ok">${ok}</span> of ${marks.length} numbers are figures the treasury software computed from the purchased prices; ${writer} copied them.${other ? ` <span class="fig fig-model">${other}</span> ${other === 1 ? 'was' : 'were'} written by ${writer} and ${other === 1 ? 'is' : 'are'} not among them: check ${other === 1 ? 'it' : 'them'}.` : ''} Point at a number to see where it comes from.</p>`;
}
/** Reports and costs of finished runs: `[{ agent, report, detail, state, writer, computed, econ }]`. Pure; a replay uses it too. */
function resultsHtml(done, c, you = true) {
  const short = (r) => (r.report && r.missing?.length ? `<div class="tr-missing" role="note"><b>This agent did not get all the data it asked for.</b> ${r.missing.map((x) => `${esc(x.item)}: ${esc(x.status)}${x.why ? ` (${esc(String(x.why).replace(/\.$/, ''))})` : ''}`).join('; ')}.</div>` : '');
  return { report: (c ? combinedHtml(c) : '') + done.map((r) => `<h3>${esc(AGENTS[r.agent].name)}</h3>${short(r)}${r.report ? reportHtml(r.report, r.computed, r.writer) + claimsHtml(r.report, r.facts, r.writer) : `<p><b>No result.</b> ${esc(r.detail ?? END[r.state] ?? 'It ended without a result.')}</p>`}`).join(''),
    econ: (c ? summaryHtml(c.summary, you) : '') + done.map((r) => econ(done.length > 1 ? AGENTS[r.agent].name : '', r.econ, you)).join('') };
}
function drawResults() {
  const done = runs.filter((r) => r.out); $('tr-result').hidden = $('tr-cost').hidden = !done.length;
  const h = resultsHtml(done.map((r) => ({ agent: r.agent, report: r.out.report, detail: r.out.detail?.message, state: r.out.state, writer: r.out.provider?.kind === 'model' ? 'the model' : 'the fixed script', computed: r.desk.computed(), econ: r.econ, facts: r.facts, missing: r.out.missing })), combined);
  $('tr-report').innerHTML = h.report; $('tr-econ').innerHTML = h.econ;
}
/**
 * The agent's sentences about money, compared with the verified accounts (claims.js). A contradiction is shown next to the report,
 * never as a fact. Without facts (an older recording) nothing is claimed either way.
 */
function claimsHtml(text, facts, writer) {
  if (!facts) return '';
  const c = checkClaims(text, facts); if (!c.checked && !c.flags.length) return `<p class="fig-note">No sentence of this report states an amount of money, so there was nothing to check against the accounts.</p>`;
  if (!c.flags.length) return `<p class="fig-note claims-ok">${c.checked} ${c.checked === 1 ? 'sentence' : 'sentences'} about money checked against the verified accounts: none contradicts them. The check reads fixed patterns and can miss a statement.</p>`;
  return `<div class="claims-no" role="note"><p><b>${c.flags.length} ${c.flags.length === 1 ? 'statement' : 'statements'} in this report ${c.flags.length === 1 ? 'does' : 'do'} not match the verified records.</b> ${esc(writer[0].toUpperCase() + writer.slice(1))} wrote ${c.flags.length === 1 ? 'it' : 'them'}; the records below are the verified ones.</p><ul>${c.flags.map((f) => `<li><q>${esc(f.sentence)}</q><br><small>${esc(f.problem)}</small></li>`).join('')}</ul></div>`;
}
/** The software's combined report: sections of plain lines. Built from verified purchases only; nothing in it was written by a model. */
function combinedHtml(c) {
  const blocks = c.text.split('\n\n').map((b) => b.split('\n')), [head, ...rest] = blocks;
  const body = rest.map(([title, ...lines]) => `<h4>${esc(title.replace(/:$/, ''))}</h4><ul>${lines.map((l) => `<li>${esc(l.replace(/^- /, ''))}</li>`).join('')}</ul>`).join('');
  return `<section class="tr-combined ${c.complete ? 'ok' : 'no'}"><h3>Combined report <span class="pill ${c.complete ? 'on' : 'warn'}">${c.complete ? 'complete' : 'incomplete'}</span></h3><p class="fine">${esc(head[0])}</p><p><b>${esc(head[1])}</b></p>${body}</section>`;
}
/** The task as a whole: products, payments, reuse. A saving is shown only where a reuse replaced a payment the agent was allowed to make. */
function summaryHtml(s, you = true) {
  const m = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${esc(v)} ${esc(k)}`).join(' + ') : 'nothing');
  return `<div class="tr-sum"><p class="tr-sum-head"><b>${s.productsPurchased}</b> data products purchased · <b>${s.reuses}</b> authorized reuses · <b>${s.duplicatePayments}</b> duplicate payments</p><div class="kv">${Object.entries(s.paidBy).map(([a, v]) => `<span>${esc(AGENTS[a].name)} paid</span><b>${m(v)}</b>`).join('')}<span>Payments made</span><b>${s.payments}</b><span>Paid on ${you ? 'your' : 'the owner\'s'} approval</span><b>${m(s.ownerAuthorized)}</b>${Object.keys(s.avoided).length ? `<span>Payments avoided</span><b>${m(s.avoided)}<br><small>a reuse replaced a payment the agent was allowed to make, at the offered price</small></b>` : ''}${s.ownerRequestsAvoided ? `<span>Owner requests avoided</span><b>${s.ownerRequestsAvoided}</b>` : ''}<span>Sharing</span><b>${s.sharing ? 'on, this treasury and task only' : 'off'}</b><span>Shared budget left</span><b>${s.sharedLeftUsd === null ? 'not read' : usd(s.sharedLeftUsd)}</b><span>Model</span><b>${!s.modelCalled ? 'No model was called' : s.modelUsd === null ? 'Cost not fully measured' : `$${s.modelUsd.toFixed(4)}`}</b></div><p class="fine">USDC, XLM and model costs are kept apart: no conversion rate is applied. Network fees are listed per agent below.</p></div>`;
}
function clearWork() { happened = []; drawNow(); runs = []; loose = []; combined = null; lastRecording = null; $('tr-save').hidden = true; $('tr-line').innerHTML = ''; $('tr-result').hidden = $('tr-cost').hidden = true; drawInbox(); }

// ------------------------------------------------------------------ mode 2: challenges
const need = () => { if (!bank) throw new Error('Create the test treasury first, or switch to simulated payments.'); return bank; };
async function ask(agent, to, amount, symbol = 'USDC') { need(); if (real()) doing(`${esc(AGENTS[agent].name)} signs ${esc(amount)} ${esc(symbol)}. Waiting for Stellar testnet…`); let r; try { r = { ...await bank.pay(agent, { to, amount, symbol }), agent, authorizedBy: 'agent' }; } finally { doing(); } keep(r); await drawTreasury(); return r; }
const offer = (r) => { if (!r.needsHuman) return false; loose.push({ id: crypto.randomUUID().slice(0, 12), agent: r.agent, to: r.to, amount: r.amount, symbol: r.symbol, refusedBecause: r.name, state: 'waiting' }); drawInbox(); $('tr-work').hidden = false; return true; };
/** What happened to the money, and how the page knows. Nothing here is assumed: it follows from the evidence of this one request. */
const fee = (r) => (r.networkFee?.stroops >= 0 ? `${formatAmount(BigInt(r.networkFee.stroops))} XLM` : null);
const money = (r) => ({ simulated: r.fundsMoved ? 'Simulated payment. No real funds and no transaction.' : 'No money moved. Nothing was sent to a network.', 'contract-simulation': 'No money moved. The contracts refused the signed request before it was sent, so there is no transaction and no fee.',
  ledger: `The money moved${r.ledger ? ` in ledger ${r.ledger}` : ''}.${fee(r) ? ` Network fee: ${fee(r)}.` : ''}`, 'ledger-failed': `No money moved. The payment was sent, and the contract stopped it${r.ledger ? ` in ledger ${r.ledger}` : ''}.${fee(r) ? ` Only the network fee was paid: ${fee(r)}.` : ''}`, 'not-accepted': 'No money moved. The network did not accept the transaction, so it never reached the ledger. You can try again.' }[r.evidence] ?? 'It was sent, and Stellar has not answered yet. It is not sent again.');
const verdict = (r) => `<div class="${isPaid(r) ? 'ok' : ''}"><b>${esc(AGENTS[r.agent].name)}: ${isPaid(r) ? 'paid' : r.fundsMoved === null ? 'outcome not known' : 'refused'}</b><p>${esc(r.amount)} ${esc(r.symbol)} to ${esc(who(r.to))}. ${isPaid(r) ? 'It fitted every limit.' : r.fundsMoved === null ? '' : `<code>${error(r)}</code> ${esc(r.name ? reason(r) : 'The network did not say which rule stopped it.')}`}</p><p class="fine">${money(r)}${isHash(r.hash) ? ` ${link(r.hash, 'See the transaction')}` : ''}</p>${!isPaid(r) && r.fundsMoved === false && r.needsHuman ? `<button class="secondary xs" data-offer="${receipts.indexOf(r)}">Ask the owner to approve this payment</button>` : ''}</div>`;
async function lastDollar() {
  need(); if (!real()) { await sim.reset(); receipts = []; clearWork(); } const out = $('tr-last-out'), seen = [], t = real();
  const draw = (end = '') => { out.innerHTML = `${end}<h3>Every request, with the budget before it</h3><div class="scrollx"><table class="tr-ba"><thead><tr><th>Agent</th><th>Asked for</th><th>Own budget left</th><th>Shared budget left</th><th>Answer</th><th>How we know</th></tr></thead><tbody>${seen.map((r) => `<tr><td>${esc(AGENTS[r.agent].name)}</td><td>${esc(r.amount)} ${esc(r.symbol)}</td><td>${usd(r.before.agents[r.agent].leftUsd)}</td><td>${usd(r.before.shared.leftUsd)}</td><td>${answer(r)}</td><td>${KNOWN[r.evidence]}${isHash(r.hash) ? ` ${link(r.hash)}` : ''}</td></tr>`).join('')}</tbody></table></div>`; };
  out.innerHTML = `<p>The agents are spending the shared budget…</p>`; if (t) doing('Real payments on Stellar testnet. This takes about half a minute.');
  let x; try { x = await challenge(bank, { pause: t ? 0 : 140, onPayment: (r) => { seen.push(r); keep(r); draw('<p>The agents are spending the shared budget…</p>'); drawTreasury(); } }); } catch (e) { doing(); draw(`<p class="notice">${esc(e.message)}</p>`); return; }
  doing(); for (const r of x.results) { seen.push(r); keep(r); } await drawTreasury();
  const { before, after, results: r } = x, row = (n, p, q) => `<tr><th>${n}</th><td>${usd(p)}</td><td>${usd(q)}</td></tr>`, paid = r.filter(isPaid), no = r.find((y) => !isPaid(y) && y.fundsMoved === false), fits = Object.values(before.agents).every((a) => Number(a.leftUsd) >= 1);
  draw(`<table class="tr-ba"><thead><tr><th>Left to spend</th><th>Before both asked for 1 USDC</th><th>After</th></tr></thead><tbody>${row('Shared budget', before.shared.leftUsd, after.shared.leftUsd)}${Object.keys(before.agents).map((k) => row(AGENTS[k].name, before.agents[k].leftUsd, after.agents[k].leftUsd)).join('')}</tbody></table><div class="tr-two">${r.map(verdict).join('')}</div>
    <p class="fine">${paid.length === 1 && no && fits ? `Both agents still had money in their own budget. ${esc(AGENTS[no.agent].name)} was stopped by the shared one. ` : ''}${t ? `${r.every((y) => y.acceptedAlone) ? 'Before anything was sent, the contracts accepted each request on its own. Then both were sent at the same moment. ' : ''}The order of transactions on the ledger decided who was paid. This page does not choose.` : 'Which request arrives first is left to chance here; on Stellar the order of transactions in the ledger decides. The answer is computed by the SDK\'s copy of the contract rules, not by the contract.'}</p>
    ${no ? '<p class="fine"><b>What the owner can do:</b> approve this one payment, or wait until earlier payments are 24 hours old. Approving does not raise the shared budget.</p>' : ''}`);
}
const TRY = {
  ok: ['Buy from an approved shop', () => ask('research', need().payees.shop, '2')], stranger: ['Pay an unknown address', () => ask('research', need().payees.unlisted, '1')], large: ['One payment above the limit', () => ask('research', need().payees.shop, '7')],
  own: ['Use up one agent\'s own budget', async () => { let r; do r = await ask('operations', need().payees.ops, '4.5'); while (isPaid(r)); return r; }],
  suspended: ['Pay while suspended', async () => { await control('suspend'); return ask('operations', bank.payees.ops, '1'); }], revoked: ['Pay after being revoked', async () => { await control('revoke', 'research'); return ask('research', bank.payees.shop, '1'); }],
};
$('tr-try').innerHTML = Object.entries(TRY).map(([k, [t]]) => `<button class="secondary" data-try="${k}">${t}</button>`).join('');
const show = (r) => { $('tr-force-out').innerHTML = `<div class="tr-two">${verdict(r)}</div>`; };
/** The owner's switches. On testnet each one is a transaction. */
async function control(what, agent) {
  if (real()) doing('Signing as the owner. Waiting for Stellar testnet…'); let r; try { const b = need(); r = usesPasskey() ? await asOwner({ suspend: 'suspend all agents', resume: 'let the agents pay again', revoke: `revoke ${AGENTS[agent]?.name} for good` }[what], () => ownerCall(saved.state.session, what, agent), () => b[what](agent)) : await b[what](agent); } catch (e) { doing(`Not done: ${esc(String(e.message).slice(0, 160))}`); throw e; }
  doing(r?.hash ? `${{ suspend: 'All agents are suspended.', resume: 'The agents may pay again.', revoke: `${esc(AGENTS[agent]?.name)} is revoked for good.` }[what]} ${link(r.hash, 'See the transaction')}` : ''); await drawTreasury();
}
/** One action at a time. On testnet a locked window covers the page from the click until the answer: signing and sending take a while, and a click elsewhere would disturb them. */
async function guard(btn, fn, title = 'Working on Stellar testnet', line = 'Preparing the request. Keep this tab open.') {
  if (busy) return; busy = true; drawGuide(); btn.classList.add('busy'); if (real()) openDlg('work', title, { locked: true, line }); let failed = null;
  try { await fn(); } catch (e) { failed = e; } busy = false; if (dlg.kind === 'work') closeDlg();
  if (failed) { doing(esc(String(failed.message).slice(0, 300))); $('tr-doing').scrollIntoView({ behavior: 'smooth', block: 'center' }); } drawGuide(); btn.classList.remove('busy'); drawOpen();
}

// ------------------------------------------------------------------ saving a run
let lastRecording = null;
/** Who clicked Approve, as far as the page can tell, and how the owner's signature was made. Never more than that. */
const ownerOf = () => {
  const method = ownerMethod(), how = method === 'passkey' ? 'The owner\'s first key is a passkey: every approval needed a WebAuthn assertion with user verification required, and the ledger checked its signature and its user-verified flag. That proves the passkey signed this exact payment, not who the person was.'
    : method === 'software-key' ? 'The owner keys are software keys in that tab, not a passkey.' : 'Payments were simulated: no owner key signed anything.';
  return navigator.webdriver ? { by: 'test-script', ...(method ? { method } : {}), note: `A test script drove this browser (navigator.webdriver was true) and clicked Approve. No person approved. ${method === 'passkey' ? 'The passkey was a virtual test authenticator.' : how}`.slice(0, 400) }
    : { by: 'person', ...(method ? { method } : {}), note: `Approve was clicked in a browser that no automation tool controlled (navigator.webdriver was false); the page cannot prove who clicked. ${how}`.slice(0, 400) };
};
async function recordingOf(recorder, task) {
  return buildRecording({ meta: { task, config: settings, sharing: registry.sharing, payments: real() ? 'testnet' : 'simulated', planner: { kind: status.provider.kind, name: status.provider.name }, owner: ownerOf(), treasury: { network: real() ? 'testnet' : null, account: real() ? bank.account() : null }, budgets: await bank.snapshot() },
    events: recorder.events(), runs: runs.map((r) => ({ agent: r.agent, out: r.out, desk: r.desk, econ: r.econ })), combined });
}
function save() {
  if (!lastRecording) return; const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(lastRecording, null, 1)], { type: 'application/json' }));
  a.href = url; a.download = `agent-run-${lastRecording.meta.date.slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ------------------------------------------------------------------ mode 3: the recording
// The replay draws into its own part of the page (#tr-replay) with the same drawing functions as a live run. It never calls
// a backend, the journal, the desk or the model: what it shows comes from the recording file only, and it has no approve button.
let rec = null, player = null, steps = [], rpReceipts = [];
const rp = (id) => $(`tr-rp-${id}`), when = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
async function loadRecord() {
  if (rec) return; let r = await fetch('agent-run-2.json', { cache: 'no-store' }); if (r.status === 404) r = await fetch('agent-run.json', { cache: 'no-store' }); // the two-agent recording if the site has one, else the v0.3 one
  if (!r.ok) throw new Error('missing'); const raw = await r.json();
  rec = raw.format ? { v: 2, ...checkRecording(raw) } : { v: 1, ...raw }; steps = rec.v === 2 ? stepsOf2(rec) : stepsOf1(rec); rpReceipts = [];
  rp('head').innerHTML = rec.v === 2 ? head2(rec) : head1(rec); drawFinal();
  player = createPlayer({ times: steps.map((x) => x.at), show: (i) => showStep(i), state: drawControls }); drawControls(); rp('body').hidden = rp('ctl').hidden = false; // the buttons appear only when they work
}
function stepsOf2(r) {
  const owner = r.meta.owner.by === 'person' ? 'Owner, a person' : 'Owner, a test script', script = r.meta.planner.kind === 'script';
  return r.events.map((e) => { const [layer, text, o] = lineOf(e, script, owner); const x = receiptOf(e, r.meta.payments === 'testnet' ? 'recorded' : 'simulated');
    return { at: e.at, line: [layer, text.replace(/^Asks you to approve/, 'Asks the owner to approve'), o], receipt: x && { ...x, ...(x.authorizedBy === 'owner' ? { signer: owner === 'Owner, a person' ? 'Owner keys, clicked by a person' : 'Owner keys, clicked by a test script' } : {}) } }; })
    .concat(r.combined ? [{ at: r.events.at(-1).at, line: ['treasury', r.combined.complete ? 'Combined report ready' : 'Combined report ready: incomplete, see what is missing', { cls: r.combined.complete ? 'ok' : 'no' }] }] : []);
}
function stepsOf1(r) {
  const out = r.transcript.map((t) => ({ at: t.at * 1000, line: [{ planner: 'model' }[t.role] ?? t.role, `${t.event[0].toUpperCase()}${t.event.slice(1)}${t.item ? ` ${t.item}` : ''}${t.outcome ? `: ${t.outcome}` : ''}${t.name ? ` (${t.name})` : ''}`, { label: t.role === 'contract' ? 'Contract' : t.role === 'owner' ? 'Owner, by script' : undefined, quote: t.reason, hash: t.hash, cls: t.outcome === 'paid' ? 'ok' : t.outcome === 'refused' ? 'no' : '' }] }));
  const paid = r.payments.map((p) => { const [amount, symbol] = p.amount.split(' '); return { agent: 'research', authorizedBy: /owner/.test(p.authorizedBy) ? 'owner' : 'agent', amount, symbol, to: r.offers.find((o) => o.item === p.item)?.payTo, outcome: 'paid', evidence: 'recorded', fundsMoved: true, hash: p.hash, ...(/owner/.test(p.authorizedBy) ? { signer: 'Owner keys, used by a script' } : {}) }; });
  const no = r.transcript.filter((x) => x.outcome === 'refused').map((t) => { const o = r.offers.find((x) => x.item === 'market-mirror'); return { agent: 'research', authorizedBy: 'agent', amount: String(o.xlm), symbol: 'XLM', to: o.payTo, outcome: 'refused', evidence: 'recorded', name: t.name, fundsMoved: false, hash: null }; });
  if (out.length) out.at(-1).receipts = [...paid, ...no]; return out;
}
const budgets = (b) => `<span>Shared budget, 24 hours</span><b>${usd(b.shared.limitUsd)}, ${usd(b.shared.leftUsd)} left after the run</b>${Object.entries(b.agents).map(([a, x]) => `<span>${esc(AGENTS[a].name)}</span><b>${usd(x.perPaymentUsd)} a payment, ${usd(x.dailyUsd)} a day; may pay only ${x.payees.map((p) => esc(who(p))).join(', ')}</b>`).join('')}`;
function head2(r) {
  const m = r.meta, model = m.planner.kind === 'model';
  return `<div class="kv tr-rp-facts"><span>Recorded</span><b>${esc(when(r.events[0].at))}</b><span>Who decided</span><b>${model ? `AI model: <code>${esc(m.planner.name)}</code>` : 'A fixed script, no AI'}</b><span>Payments</span><b>${m.payments === 'testnet' ? 'Real transactions on Stellar testnet (test money)' : 'Simulated in the browser; no transaction'}</b><span>Owner approval</span><b>${m.owner.by === 'person' ? 'Clicked by a person' : 'Clicked by a test script, not a person'}${m.owner.method === 'passkey' ? ' · signed with a passkey (WebAuthn, user verification required)' : m.owner.method === 'software-key' ? ' · signed with software keys, not a passkey' : ''}<br><small>${esc(m.owner.note)}</small></b><span>Sharing between agents</span><b>${m.sharing ? 'On, for this treasury and task only' : 'Off'}</b>${m.treasury.account ? `<span>Treasury</span><b><a href="https://stellar.expert/explorer/testnet/contract/${esc(m.treasury.account)}" target="_blank" rel="noopener">${esc(short(m.treasury.account))} ↗</a></b>` : ''}${budgets(m.budgets)}${sourceNote(r) ? `<span>Software</span><b><small>${esc(sourceNote(r))}</small></b>` : ''}</div>${m.config ? `<details class="tr-rp-set"><summary>Settings when it started</summary>${settingsHtml(m.config)}</details>` : ''}<blockquote class="goal">${esc(m.task)}</blockquote>`;
}
function head1(r) {
  return `<p>On ${esc(r.date.slice(0, 10))}, ${esc(r.planner.name.split(',')[0])} got this task and a budget. The payments are real testnet transactions. ${/simulated/.test(r.owner) ? 'A script stood in for the owner; no person approved.' : ''}</p><blockquote class="goal">${esc(r.objective.split('\n')[0])}</blockquote><div class="kv"><span>At most per payment</span><b>${esc(r.limits.maxPerTxUnits)} XLM</b><span>Own budget, 24 hours</span><b>${usd(r.limits.dailyLimitUsd)}</b><span>Shared budget, 24 hours</span><b>${usd(r.limits.poolLimitUsd)}</b><span>May pay only</span><b>${r.limits.recipients.map((x) => esc(who(x))).join(', ')}</b></div>`;
}
/** Amounts the agents of a task met (offers asked, bought, approved) and the network fees measured: what a report may name. */
const amountsOf = (list) => [...new Set(list.filter((x) => x.amount).map((x) => String(x.amount)))];
const feesOf = (list) => list.filter((x) => x.networkFee?.stroops >= 0).map((x) => String(x.networkFee.stroops / 1e7));
/** The result and the costs are on the page from the start: nobody has to wait for the timeline. */
function drawFinal() {
  if (rec.v === 2) { const script = rec.meta.planner.kind === 'script', b = rec.meta.budgets, h = resultsHtml(rec.runs.map((r) => ({ agent: r.agent, report: r.report, detail: r.detail, state: r.state, writer: script ? 'the fixed script' : 'the model', computed: r.computed, econ: r.econ,
    facts: factsOf({ econ: r.econ, budget: b.agents[r.agent], shared: b.shared, prices: amountsOf(rec.events), fees: feesOf(rec.events), decisions: decisionsFromEvents(rec.events, r.agent) }), missing: missingOf(r.items ?? []) })), rec.combined, false); rp('report').innerHTML = h.report; rp('econ').innerHTML = h.econ; }
  else { rp('report').innerHTML = `<pre class="report" tabindex="0">${esc(rec.report)}</pre>`; const list = steps.at(-1)?.receipts ?? [], sum = (by) => list.filter((r) => r.authorizedBy === by).map((r) => `${r.amount} ${r.symbol}`).join(', ');
    rp('econ').innerHTML = `<div class="kv"><span>Purchases</span><b>${list.filter((r) => r.outcome === 'paid').length}</b><span>Paid by the agent</span><b>${esc(sum('agent'))}</b><span>Paid on the owner's approval</span><b>${esc(sum('owner'))}</b><span>Network fees</span><b>Paid by the shop, not recorded in this file</b><span>Model</span><b>Cost was not recorded</b><span>Agent's own budget used</span><b>$${Number(rec.spend.agentSpentUsd24h).toFixed(2)} of ${usd(rec.spend.agentDailyLimitUsd)}</b></div>`; }
}
function showStep(i) {
  const s = steps[i]; addLine(...s.line, rp('line')); for (const r of s.receipts ?? (s.receipt ? [s.receipt] : [])) rpReceipts.push(r); drawReceipts(rpReceipts, 'tr-rp-receipts', 'tr-rp-count');
}
function drawControls() {
  if (!player) return; if (rec.v === 2) rp('now').innerHTML = player.position ? nowHtml(overviewOf({ events: rec.events.slice(0, player.position), receipts: rpReceipts, why: (name) => reason({ name }) }), `After event ${player.position} of ${player.total} of the recording. ${rec.meta.payments === 'testnet' ? 'The payments are real transactions on Stellar testnet, test money.' : 'The payments were simulated.'}`) : ''; const p = player, a = steps[0]?.at ?? 0, now = p.position ? steps[p.position - 1].at - a : 0, end = (steps.at(-1)?.at ?? a) - a, mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`;
  rp('play').textContent = p.playing ? 'Pause' : p.done ? 'Played' : p.position ? 'Continue' : 'Play'; rp('play').disabled = p.done && !p.playing; rp('skip').disabled = p.done; rp('restart').disabled = !p.position;
  rp('progress').max = p.total; rp('progress').value = p.position; rp('pos').textContent = `${p.position} of ${p.total} events · ${mmss(now)} of ${mmss(end)} recorded time`;
}
function restart() { player?.restart(); rp('line').innerHTML = ''; rpReceipts = []; drawReceipts(rpReceipts, 'tr-rp-receipts', 'tr-rp-count'); drawControls(); }

// ------------------------------------------------------------------ page
function note() {
  const model = status?.provider?.kind === 'model' && status.available, t = real();
  $('tr-note').innerHTML = mode === 'live' ? (model ? `<b>A real model decides.</b> ${t ? 'Its payments are real transactions on Stellar testnet.' : 'Payments are simulated: no transaction is sent.'}` : `<b>Live AI needs a model on the server.</b> You can watch the recorded model run, or run the same steps with a fixed script${t ? ' and real testnet payments' : ''}.`)
    : mode === 'challenge' ? (t ? '<b>Real payments on Stellar testnet, no AI.</b> You send the requests yourself. The contracts answer. Test money only.' : '<b>Simulation, no AI and no transactions.</b> You send the requests yourself. Amounts are example figures.') : '<b>Recording of an earlier run.</b> Nothing is sent, signed or asked of a model while you watch. Open any transaction to check it.';
  drawGuide();
}
let drawn = false; // false until the live or challenge view was drawn once: the page can open on the recording
let parked = null; // the live or challenge view, kept as it was while a recording is shown
async function setMode(m) {
  if (busy && m !== mode) return; const from = mode; mode = m; for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  if (m === 'replay') { // only hides the live view: its runs, receipts and treasury stay untouched
    if (from !== 'replay' && drawn) parked = { mode: from, work: $('tr-work').hidden };
    for (const k of ['live', 'challenge', 'treasury', 'work', 'receipts-card']) $(`tr-${k}`).hidden = true; $('tr-replay').hidden = false; note();
    return loadRecord().catch((e) => { rec = null; player = null; rp('body').hidden = rp('ctl').hidden = true; rp('head').innerHTML = `<p class="notice">The recording could not be loaded.${/^not a recording/.test(e.message) ? ` ${esc(e.message.slice(0, 200))}.` : ''}</p>`; });
  }
  player?.pause(); $('tr-replay').hidden = true; $('tr-receipts-card').hidden = false;
  if (from === 'replay' && parked?.mode === m) { $(`tr-${m}`).hidden = false; $('tr-treasury').hidden = false; $('tr-work').hidden = parked.work; parked = null; note(); return; }
  parked = null; drawn = true;
  for (const k of ['live', 'challenge']) $(`tr-${k}`).hidden = k !== m; $('tr-treasury').hidden = false; $('tr-work').hidden = true; $('tr-inbox-card').hidden = false; $('tr-last-out').innerHTML = $('tr-force-out').innerHTML = '';
  $('tr-run-kind').textContent = real() ? 'real testnet payments' : 'simulation'; $('tr-run-kind').className = 'pill'; doing(); receipts = real() ? saved.receipts ?? [] : []; clearWork(); await sim.reset(); drawReceipts(); drawOpen(); note(); await drawTreasury();
  if (m === 'live') await checkModel();
}
/** The recorded contests: read from the record that the build made (races.json), so the page itself knows no outcome. */
let contests = null;
async function drawRaces(chosen = 0) {
  const unfolded = !!$('tr-races').querySelector('details')?.open;
  try { contests ??= await (await fetch('races.json')).json(); $('tr-races').innerHTML = racesHtml(contests.races, contests.check, chosen); $('tr-races').querySelector('details')?.toggleAttribute('open', unfolded); } catch { $('tr-races').innerHTML = '<p class="fine">The record could not be loaded, so no contest is shown.</p>'; }
}
let ready = null;
const open = () => (ready ??= (async () => { const snapshot = await (await fetch('agent/snapshot.json')).json(); sim = createSimulation({ snapshot, latencyMs: 350 }); connect(); await drawRaces(); await setMode(wanted() ?? mode); jump(); })().catch(() => { ready = null; $('tr-note').innerHTML = '<b>This page could not be loaded completely.</b> Check your connection and open it again.'; }));
/** #treasury/replay opens the recording, #treasury/limits the challenge, #treasury/races the recorded contests and #treasury/sharing the comparison in it: the addresses other pages link to. */
const wanted = () => ({ '#treasury/replay': 'replay', '#treasury/limits': 'challenge', '#treasury/races': 'challenge', '#treasury/sharing': 'challenge' })[location.hash] ?? null;
const jump = () => { if (location.hash === '#treasury/sharing') return $('tr-sharing').scrollIntoView({ block: 'start' }); if (location.hash !== '#treasury/races') return; $('tr-races').querySelector('details')?.toggleAttribute('open', true); $('tr-races-card').scrollIntoView({ block: 'start' }); };
addEventListener('view', (e) => { if (e.detail === 'treasury') { const again = !!ready; open().then(async () => { if (again && wanted() && mode !== wanted()) await setMode(wanted()); if (again) jump(); }); } });
root.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button'); if (!b || b.disabled || !sim) return; const d = b.dataset;
  if (d.mode) return setMode(d.mode); if (d.env) return setEnv(d.env); if (d.settle) return settle(d.settle, b); if (b.id === 'tr-create') return create(b); if (b.id === 'tr-confirm-yes' || b.id === 'tr-confirm-no') return answerSetup?.(b.id === 'tr-confirm-yes'); if (b.id === 'tr-go') { if (dlg.kind !== 'start') return; closeDlg(); return start(remoteTurn(), false); } if (['tr-go-no', 'tr-dlg-x', 'tr-later'].includes(b.id)) return closeDlg(); if (b.id === 'tr-guide-go') return bringDecision(true); if (b.id === 'tr-again') return create($('tr-create'));
  if (b.id === 'tr-to-task') { closeDlg(); if (mode !== 'live') await setMode('live'); $('tr-live').scrollIntoView({ behavior: 'smooth', block: 'start' }); return $('tr-task').focus({ preventScroll: true }); } if (d.tr === 'replay') return setMode('replay'); if (d.tr === 'script') return start(localTurn(scriptProvider), true);
  if (d.ok) return approve(d.ok, b); if (d.no) return decide(d.no, 'decline'); if (d.offer) { b.disabled = true; offer(receipts[Number(d.offer)]); return $('tr-inbox-card').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  if (d.revoke) return guard(b, () => control('revoke', d.revoke)); if (d.try) return guard(b, async () => show(await TRY[d.try][1]()));
  if (d.race) return drawRaces(Number(d.race)); if (b.id === 'tr-last') return guard(b, lastDollar); if (b.id === 'tr-stop') return stopper?.abort(); if (b.id === 'tr-rp-play') return player && (player.playing ? player.pause() : player.play()); if (b.id === 'tr-rp-skip') return player?.skip(); if (b.id === 'tr-rp-restart') return restart(); if (b.id === 'tr-save') return save(); if (b.id === 'tr-reset') { if (!real()) return setMode(mode); if (busy || bank?.open().length || !confirm('Forget this test treasury and make a new one? Its keys are deleted from this tab.')) return drawOpen(); saved = { env: 'testnet', ...(typeof saved.sharing === 'boolean' ? { sharing: saved.sharing } : {}) }; store(); connect(); return setMode(mode); }
  if (b.id === 'tr-suspend') return guard(b, async () => control((await need().snapshot()).suspended ? 'resume' : 'suspend'));
});
$('tr-form').addEventListener('submit', (ev) => { ev.preventDefault(); if (status?.available && status.provider?.kind === 'model') askStart(); });
$('tr-force').addEventListener('submit', (ev) => { ev.preventDefault(); const f = ev.target.elements; guard(ev.submitter, async () => { parseAmount(f.amount.value); show(await ask(f.agent.value, need().payees[f.to.value], f.amount.value.trim(), f.symbol.value)); }); });
$('tr-rp-speed').addEventListener('change', (e) => player?.setSpeed(Number(e.target.value)));
$('tr-task').addEventListener('input', (e) => { e.target.setCustomValidity(e.target.value.trim() ? '' : 'Write a task first.'); });
// The owner's choice about sharing is kept for this tab: a reload must not switch it back on (or off) unseen.
{ const share = $('tr-form').elements.share; share.checked = saved.sharing ?? true; share.addEventListener('change', () => { saved.sharing = share.checked; store(); drawReview(); }); }
for (const r of root.querySelectorAll('input[name=who]')) r.addEventListener('change', () => drawReview());
for (const r of root.querySelectorAll('input[name=who]')) r.addEventListener('change', () => { if (r.value === 'operations') $('tr-task').value = 'Is the Stellar testnet healthy enough to send our batch of payments now?'; else if (r.value === 'research') $('tr-task').value = $('tr-task').defaultValue; });
if (root.classList.contains('active')) open();
