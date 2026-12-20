// The agent treasury: one screen, three modes that are never mixed up.
//   live       a model decides (POST /api/agent). If none is configured, the page says so and offers two other things by name.
//   challenge  no model. You send the requests; the SDK's model of the contract answers. Nothing is sent to a network.
//   replay     the saved record of one real run on Stellar testnet, with its transactions.
// In this version the payments of a live run are simulated too: testnet-backend.js is ready but not connected to this page.
import { agentRefusalAdvice, parseAmount, formatAmount } from '../sdk/src/index.js';
import { AGENTS } from './agent/tools.js';
import { createSimulation, PAYEES, PAYEE_NAMES } from './agent/simulation.js';
import { createDesk, isPaid } from './agent/desk.js';
import { END, remoteTurn, runTask } from './agent/runner.js';
import { localTurn, scriptProvider } from './agent/script-provider.js';
import { taskEconomics } from './agent/economics.js';
import { esc, isHash, txUrl } from './receipt.js';

const $ = (id) => document.getElementById(id), root = $('tab-treasury'), short = (s) => `${s.slice(0, 5)}…${s.slice(-5)}`;
const usd = (v) => { const [i, f = ''] = String(v).split('.'); return `$${i}.${f.padEnd(2, '0').slice(0, Math.max(2, f.replace(/0+$/, '').length))}`.replace(/\.00$/, ''); };
const who = (a) => PAYEE_NAMES[a] ?? short(String(a)), meter = (a, b) => `<div class="meter"><div data-w="${Number(b) > 0 ? Math.min(100, (100 * a) / b) : 0}" class="${a / b > 0.8 ? 'hi' : ''}"></div></div>`;
const widths = () => { for (const d of root.querySelectorAll('[data-w]')) d.style.width = `${d.dataset.w}%`; };
/** Why, in plain words. The name comes from this execution; a contract code is shown only when a contract returned one. */
const reason = (r) => ({ InsufficientBalance: 'The treasury does not hold enough of this asset.', TermsChanged: 'The offer changed after you saw it.' }[r.name] ?? agentRefusalAdvice(r.name).text);
let mode = 'challenge', sim = null, status = null, runs = [], stopper = null, receipts = [], loose = [], busy = false, replayRun = 0;

// ------------------------------------------------------------------ treasury
async function drawTreasury() {
  const s = await sim.snapshot();
  $('tr-kind').textContent = 'simulated in this page'; $('tr-kind').className = 'pill';
  $('tr-balance').innerHTML = `<p class="fine">Balance</p><b>${esc(s.balances.USDC)} <small>USDC</small></b> <small>and ${esc(s.balances.XLM)} XLM</small>`;
  $('tr-shared').innerHTML = `<p class="fine">Shared budget, both agents, any 24 hours</p><b>${usd(s.shared.leftUsd)} <small>left of ${usd(s.shared.limitUsd)}</small></b>${meter(s.shared.spentUsd, s.shared.limitUsd)}`;
  $('tr-agents').innerHTML = Object.entries(s.agents).map(([k, a]) => `<li class="${a.revoked || s.suspended ? 'off' : ''}"><header><h3>${AGENTS[k].name}</h3>${a.revoked ? '<span class="pill bad">revoked</span>' : s.suspended ? '<span class="pill warn">suspended</span>' : '<span class="pill on">may spend</span>'}</header>
    <span class="fine">${usd(a.leftUsd)} left of its own ${usd(a.dailyUsd)}</span>${meter(a.spentUsd, a.dailyUsd)}<div class="kv"><span>At most per payment</span><b>${usd(a.perPaymentUsd)}</b><span>May pay only</span><b>${a.payees.map((p) => esc(who(p))).join(', ')}</b></div>
    <button class="ghost xs" data-revoke="${k}" ${a.revoked ? 'disabled' : ''}>Revoke ${AGENTS[k].name}</button></li>`).join('');
  $('tr-suspend').textContent = s.suspended ? 'Resume agents' : 'Suspend all agents'; widths();
}
const signer = (r) => r.signer ?? (r.authorizedBy === 'owner' ? 'You, the owner' : AGENTS[r.agent]?.name ?? 'Agent');
function drawReceipts() {
  $('tr-count').textContent = receipts.length ? `${receipts.filter(isPaid).length} paid, ${receipts.filter((r) => r.outcome === 'refused').length} refused` : 'none yet';
  $('tr-receipts').tBodies[0].innerHTML = receipts.length ? [...receipts].reverse().map((r) => `<tr><td>${esc(signer(r))}</td><td>${esc(r.amount)} ${esc(r.symbol)}</td><td>${esc(who(r.to))}</td><td>${isPaid(r) ? 'Paid' : r.outcome === 'refused' ? `Refused: ${esc(r.name)}${r.code ? ` (#${esc(r.code)})` : ''}` : 'Outcome not known'}</td><td>${r.fundsMoved === true ? 'Yes' : r.fundsMoved === false ? 'No' : 'Not known'}${r.simulated ? ', simulated' : ''}</td><td>${isHash(r.hash) ? `<a href="${txUrl(r.hash)}" target="_blank" rel="noopener">${r.hash.slice(0, 8)}… ↗</a>` : 'None'}</td></tr>`).join('') : '<tr><td colspan="6" class="fine">Every request that reached the rules is listed here.</td></tr>';
}

// ------------------------------------------------------------------ timeline, approvals, result
const LAYER = { model: 'Model', desk: 'Desk check', contract: 'Budget rules', owner: 'You, the owner', settlement: 'Settlement', deliverable: 'Result', setup: 'Set-up' };
function addLine(layer, text, o = {}) {
  const li = document.createElement('li'); li.innerHTML = `<span class="lay ${esc(layer)}">${esc(o.label ?? LAYER[layer] ?? layer)}${o.agent ? `<br>${esc(AGENTS[o.agent].name.split(' ')[0])}` : ''}</span><div><span class="${o.cls ?? ''}">${esc(text)}</span>${o.quote ? `<q>${esc(o.quote)}</q>` : ''}${isHash(o.hash) ? `<span class="fine"><a href="${txUrl(o.hash)}" target="_blank" rel="noopener">Transaction ${o.hash.slice(0, 8)}… ↗</a></span>` : ''}</div>`;
  $('tr-line').append(li);
}
function onEvent(script) {
  return (e) => {
    const paid = isPaid(e), no = e.outcome === 'refused', what = e.item ? ` ${e.item}` : '', price = e.amount ? ` for ${e.amount} ${e.symbol}` : '';
    const text = e.event === 'asks to buy' ? `Asks to buy${what}${price}` : e.event === 'asks the owner' ? `Asks the owner to approve${what}${price}` : e.event === 'owner payment settled' ? `Paid${price}` : e.event === 'request is valid, passed to the agent key' ? `Request for${what} is valid. Passed to the agent's key` : e.event === 'evaluated an offer' ? `Checked${what}: ${{ allow: 'within its limits', 'needs-human': `not allowed alone (${e.name})`, reject: `not possible (${e.name})` }[e.outcome]}`
      : e.layer === 'contract' ? (paid ? `Allowed. ${e.amount} ${e.symbol} paid to ${who(e.to)}` : no ? `Refused${what}: ${e.name}` : `Outcome not known for${what}`) : e.event === 'approval request is waiting' ? `Asks you to approve${price}` : e.event === 'approved one exact payment' ? `Approved once: ${e.amount} ${e.symbol}`
      : e.event === 'rejected a request' ? 'Rejected a request before it reached the rules' : e.event === 'received the task' ? 'Received the task' : `${e.event[0].toUpperCase()}${e.event.slice(1)}${what}`;
    addLine(e.layer, text, { agent: e.agent, cls: paid ? 'ok' : no || e.outcome === 'error' ? 'no' : '', quote: e.event === 'received the task' ? e.task : e.reason && e.event !== 'approval request is waiting' ? e.reason : no ? reason(e) : e.layer === 'desk' && e.why ? e.why : e.event === 'ended without a result' ? e.why : null, hash: e.hash, label: e.layer === 'model' && script ? 'Script, no AI' : e.layer === 'contract' && e.simulated ? 'Budget rules, simulated' : undefined });
    if (e.layer === 'contract' || (e.layer === 'settlement' && e.authorizedBy)) { receipts.push({ ...e }); drawReceipts(); drawTreasury(); }
    drawInbox();
  };
}
function drawInbox() {
  const open = [...runs.flatMap((r) => r.desk.requests().filter((q) => ['waiting', 'signing'].includes(q.state)).map((q) => ({ ...q, live: true }))), ...loose];
  $('tr-inbox-n').textContent = open.length ? `${open.length} waiting` : 'empty'; $('tr-inbox-n').className = `pill ${open.length ? 'warn' : ''}`;
  $('tr-inbox').innerHTML = open.length ? open.map((q) => `<li class="approval"><div class="kv"><span>Asked by</span><b>${esc(AGENTS[q.agent].name)}</b><span>Pay</span><b>${esc(q.amount)} ${esc(q.symbol)}${q.item ? ` for ${esc(q.item)}` : ''}</b><span>To</span><b>${esc(who(q.to))} <code>${esc(short(q.to))}</code></b><span>Why it needs you</span><b>${esc(reason({ name: q.refusedBecause }))}</b></div>
    ${q.refusedBecause === 'RecipientNotAllowed' ? '<p class="notice">You never approved this recipient. Pay it only if you know whose address it is.</p>' : ''}${q.modelSays ? `<p class="fine">The agent says: “${esc(q.modelSays)}”</p>` : ''}<p class="fine">Approving pays this once. It does not use the agents' budget and does not raise a limit.</p>
    <div class="row"><button class="primary" data-ok="${esc(q.id)}" ${q.state === 'signing' ? 'disabled' : ''}>Approve this payment</button><button class="secondary" data-no="${esc(q.id)}" ${q.state === 'signing' ? 'disabled' : ''}>Decline</button></div></li>`).join('') : '<li class="empty">When an agent needs more than its limits allow, the exact payment waits here.</li>';
}
async function decide(id, what) {
  const r = runs.find((x) => x.desk.requests().some((q) => q.id === id));
  if (r) { const p = r.desk.decide(id, what); drawInbox(); await p; } else {
    const q = loose.find((x) => x.id === id); if (!q) return; loose = loose.filter((x) => x !== q); // taken out first: a second click finds nothing
    if (what === 'approve') { const x = { ...await sim.ownerPay(q), agent: q.agent, authorizedBy: 'owner' }; receipts.push(x); addLine('settlement', isPaid(x) ? `You paid ${x.amount} ${x.symbol} to ${who(x.to)}. The agents' budgets did not change.` : `Not paid: ${reason(x)}`, { cls: isPaid(x) ? 'ok' : 'no' }); } else addLine('owner', `You declined ${q.amount} ${q.symbol}. Nothing was paid.`);
    drawReceipts(); await drawTreasury();
  }
  drawInbox();
}
const pairs = (o) => Object.entries(o).map(([k, v]) => `${v} ${k}`).join(' and ') || 'nothing';
const econ = (title, e) => `${title ? `<h3>${esc(title)}</h3>` : ''}<div class="kv"><span>Purchases</span><b>${e.purchases}</b><span>Paid by the agent</span><b>${esc(pairs(e.spentByAgent))}</b><span>Paid on your approval</span><b>${esc(pairs(e.spentByOwner))}</b><span>Network fees</span><b>${esc(e.networkFees.text)}</b>
  <span>Model</span><b>${e.model.text ?? `${e.model.costUsd === null ? 'Cost not known' : `$${e.model.costUsd.toFixed(4)}`}<br><small>${e.model.inputTokens} tokens in, ${e.model.outputTokens} out, at list price</small>`}</b><span>Approval requests</span><b>${e.approvals.asked} (${e.approvals.approved} approved, ${e.approvals.declined} declined)</b><span>Refused purchases</span><b>${e.refused.length}${e.refused.length ? `: ${esc(e.refused.map((r) => r.name).join(', '))}` : ''}</b>${e.openPayments ? `<span>Outcome not known</span><b>${e.openPayments}</b>` : ''}<span>Shared budget left</span><b>${usd(e.sharedLeftUsd)}</b></div>`;

// ------------------------------------------------------------------ mode 1: a task
async function checkModel() {
  if (status) return status;
  try { const r = await fetch('/api/agent', { cache: 'no-store' }); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error(); status = await r.json(); } catch { status = { available: false, code: 'no-service', message: 'This copy of the site has no model service.', provider: null }; }
  const real = status.provider?.kind === 'model'; $('tr-off').hidden = status.available && real; $('tr-run').disabled = !(status.available && real);
  $('tr-model').textContent = status.available ? (real ? 'live model ready' : 'test script, not a model') : 'no live model'; $('tr-model').className = `pill ${status.available && real ? 'on' : 'warn'}`;
  $('tr-off-why').innerHTML = status.available && !real ? '<b>The server answers with a fixed test script, not with a model.</b> A live run is not possible here.' : `<b>A live run is not possible here.</b> ${esc(status.message)} Nothing else takes its place unless you choose it.`;
  note(); return status;
}
async function start(turn, script) {
  if (busy) return; busy = true; stopper = new AbortController(); const pick = $('tr-form').elements.who.value === 'both' ? ['research', 'operations'] : [$('tr-form').elements.who.value];
  clearWork(); $('tr-work').hidden = false; $('tr-run-kind').textContent = script ? 'fixed script, no AI' : `live model: ${status.provider.name}`; $('tr-run-kind').className = `pill ${script ? 'warn' : 'on'}`; $('tr-stop').hidden = false; $('tr-run').disabled = true; for (const b of root.querySelectorAll('[data-tr=script]')) b.disabled = true;
  const task = $('tr-task').value; runs = pick.map((agent) => ({ agent, desk: createDesk({ backend: sim, agent, onEvent: onEvent(script), waitMs: 30_000 }) }));
  $('tr-work').scrollIntoView({ behavior: 'smooth', block: 'start' });
  await Promise.all(runs.map(async (r) => { r.out = await runTask({ turn, desk: r.desk, agent: r.agent, task, signal: stopper.signal }); r.econ = taskEconomics({ run: r.out, desk: r.desk, snapshot: await sim.snapshot() }); drawResults(); }));
  busy = false; $('tr-stop').hidden = true; $('tr-run').disabled = !(status?.available && status.provider?.kind === 'model'); for (const b of root.querySelectorAll('[data-tr=script]')) b.disabled = false; drawInbox();
}
function drawResults() {
  const done = runs.filter((r) => r.out); $('tr-result').hidden = $('tr-cost').hidden = !done.length;
  $('tr-report').innerHTML = done.map((r) => `<h3>${esc(AGENTS[r.agent].name)}</h3>${r.out.report ? `<pre class="report" tabindex="0">${esc(r.out.report)}</pre>` : `<p><b>No result.</b> ${esc(r.out.detail?.message ?? END[r.out.state])}</p>`}`).join('');
  $('tr-econ').innerHTML = done.map((r) => econ(done.length > 1 ? AGENTS[r.agent].name : '', r.econ)).join('');
}
function clearWork() { runs = []; loose = []; $('tr-line').innerHTML = ''; $('tr-result').hidden = $('tr-cost').hidden = true; drawInbox(); }

// ------------------------------------------------------------------ mode 2: challenges
const SEND = { research: PAYEES.shop, operations: PAYEES.ops };
async function ask(agent, to, amount, symbol = 'USDC') { const r = { ...await sim.pay(agent, { to, amount, symbol }), agent, authorizedBy: 'agent' }; receipts.push(r); drawReceipts(); await drawTreasury(); return r; }
const offer = (r) => { if (!r.needsHuman) return false; loose.push({ id: crypto.randomUUID().slice(0, 12), agent: r.agent, to: r.to, amount: r.amount, symbol: r.symbol, refusedBecause: r.name, state: 'waiting' }); drawInbox(); $('tr-work').hidden = false; return true; };
const verdict = (r) => `<div class="${isPaid(r) ? 'ok' : ''}"><b>${esc(AGENTS[r.agent].name)}: ${isPaid(r) ? 'paid' : 'refused'}</b><p>${esc(r.amount)} ${esc(r.symbol)} to ${esc(who(r.to))}. ${isPaid(r) ? 'It fitted every limit.' : `<code>${esc(r.name)}</code> ${esc(reason(r))}`}</p><p class="fine">${r.fundsMoved ? 'Simulated payment. No real funds and no transaction.' : 'No money moved. Nothing was sent to a network.'}</p>${!isPaid(r) && r.needsHuman ? `<button class="secondary xs" data-offer="${receipts.indexOf(r)}">Ask the owner to approve this payment</button>` : ''}</div>`;
async function lastDollar() {
  await sim.reset(); receipts = []; clearWork(); const out = $('tr-last-out'), min = (...v) => v.reduce((a, b) => (a < b ? a : b)), one = parseAmount('1'); out.innerHTML = '<p>The agents are spending the shared budget…</p>';
  // Spend with ordinary payments until $1 of the shared budget is left, while each agent keeps at least $1 of its own.
  for (let i = 0, idle = 0; idle < 2 && i < 40; i++) {
    const agent = i % 2 ? 'operations' : 'research', s = await sim.snapshot(), a = s.agents[agent], n = min(parseAmount(a.perPaymentUsd), parseAmount(s.shared.leftUsd) - one, parseAmount(a.leftUsd) - one);
    if (n <= 0n) { idle++; continue; } idle = 0; await ask(agent, SEND[agent], formatAmount(n)); await new Promise((ok) => setTimeout(ok, 140));
  }
  const before = await sim.snapshot(), r = await Promise.all(['research', 'operations'].map((a) => ask(a, SEND[a], '1'))), after = await sim.snapshot();
  const row = (t, x, y) => `<tr><th>${t}</th><td>${usd(x)}</td><td>${usd(y)}</td></tr>`, paid = r.filter(isPaid), no = r.find((x) => !isPaid(x));
  out.innerHTML = `<table class="tr-ba"><thead><tr><th>Left to spend</th><th>Before both asked for $1</th><th>After</th></tr></thead><tbody>${row('Shared budget', before.shared.leftUsd, after.shared.leftUsd)}${Object.keys(before.agents).map((k) => row(AGENTS[k].name, before.agents[k].leftUsd, after.agents[k].leftUsd)).join('')}</tbody></table><div class="tr-two">${r.map(verdict).join('')}</div>
    <p class="fine">${paid.length === 1 && no ? `Both agents still had money in their own budget. ${esc(AGENTS[no.agent].name)} was stopped by the shared one. ` : ''}Which request arrives first is left to chance here; on Stellar the order of transactions in the ledger decides. The answer is computed by the SDK's copy of the contract rules, not by the contract.</p>
    ${no ? '<p class="fine"><b>What the owner can do:</b> approve this one payment, or wait until earlier payments are 24 hours old. Approving does not raise the shared budget.</p>' : ''}`;
}
const TRY = {
  ok: ['Buy from an approved shop', () => ask('research', PAYEES.shop, '2')], stranger: ['Pay an unknown address', () => ask('research', PAYEES.unlisted, '1')], large: ['One payment above the limit', () => ask('research', PAYEES.shop, '7')],
  own: ['Use up one agent\'s own budget', async () => { let r; do r = await ask('operations', PAYEES.ops, '5'); while (isPaid(r)); return r; }],
  suspended: ['Pay while suspended', async () => { await sim.suspend(); return ask('operations', PAYEES.ops, '1'); }], revoked: ['Pay after being revoked', async () => { await sim.revoke('research'); return ask('research', PAYEES.shop, '1'); }],
};
$('tr-try').innerHTML = Object.entries(TRY).map(([k, [t]]) => `<button class="secondary" data-try="${k}">${t}</button>`).join('');
const show = (r) => { $('tr-force-out').innerHTML = `<div class="tr-two">${verdict(r)}</div>`; };
async function guard(btn, fn) { if (busy) return; busy = true; btn.classList.add('busy'); try { await fn(); } catch (e) { $('tr-force-out').innerHTML = `<p class="notice">${esc(e.message)}</p>`; } busy = false; btn.classList.remove('busy'); }

// ------------------------------------------------------------------ mode 3: the recording
let rec = null;
async function loadRecord() {
  if (rec) return; const r = await fetch('agent-run.json'); if (!r.ok) throw new Error('missing'); rec = await r.json();
  $('tr-rec-head').innerHTML = `<p>On ${esc(rec.date.slice(0, 10))}, ${esc(rec.planner.name.split(',')[0])} got this task and a budget. The payments are real testnet transactions. ${/simulated/.test(rec.owner) ? 'A script stood in for the owner; no person approved.' : ''}</p><blockquote class="goal">${esc(rec.objective.split('\n')[0])}</blockquote><div class="kv"><span>At most per payment</span><b>${esc(rec.limits.maxPerTxUnits)} XLM</b><span>Own budget, 24 hours</span><b>${usd(rec.limits.dailyLimitUsd)}</b><span>Shared budget, 24 hours</span><b>${usd(rec.limits.poolLimitUsd)}</b><span>May pay only</span><b>${rec.limits.recipients.map((x) => esc(who(x))).join(', ')}</b></div>`;
}
async function replay(instant) {
  const me = ++replayRun; await loadRecord(); clearWork(); receipts = []; $('tr-work').hidden = false; $('tr-inbox-card').hidden = true; $('tr-run-kind').textContent = 'recorded on testnet'; $('tr-run-kind').className = 'pill';
  let last = rec.transcript[0].at;
  for (const t of rec.transcript) {
    if (!instant) await new Promise((ok) => setTimeout(ok, Math.min(1500, Math.max(250, (t.at - last) * 120)))); last = t.at; if (me !== replayRun) return;
    addLine({ planner: 'model' }[t.role] ?? t.role, `${t.event[0].toUpperCase()}${t.event.slice(1)}${t.item ? ` ${t.item}` : ''}${t.outcome ? `: ${t.outcome}` : ''}${t.name ? ` (${t.name})` : ''}`, { label: t.role === 'contract' ? 'Contract' : t.role === 'owner' ? 'Owner, by script' : undefined, quote: t.reason, hash: t.hash, cls: t.outcome === 'paid' ? 'ok' : t.outcome === 'refused' ? 'no' : '' });
  }
  receipts = rec.payments.map((p) => { const [amount, symbol] = p.amount.split(' '); return { agent: 'research', authorizedBy: /owner/.test(p.authorizedBy) ? 'owner' : 'agent', amount, symbol, to: rec.offers.find((o) => o.item === p.item)?.payTo, outcome: 'paid', fundsMoved: true, hash: p.hash, ...(/owner/.test(p.authorizedBy) ? { signer: 'Owner keys, used by a script' } : {}) }; });
  for (const t of rec.transcript.filter((x) => x.outcome === 'refused')) { const o = rec.offers.find((x) => x.item === 'market-mirror'); receipts.push({ agent: 'research', authorizedBy: 'agent', amount: String(o.xlm), symbol: 'XLM', to: o.payTo, outcome: 'refused', name: t.name, fundsMoved: false, hash: null }); }
  drawReceipts(); $('tr-result').hidden = $('tr-cost').hidden = false; $('tr-report').innerHTML = `<pre class="report" tabindex="0">${esc(rec.report)}</pre>`;
  const sum = (by) => receipts.filter((r) => r.authorizedBy === by).map((r) => `${r.amount} ${r.symbol}`).join(', ');
  $('tr-econ').innerHTML = `<div class="kv"><span>Purchases</span><b>${receipts.length}</b><span>Paid by the agent</span><b>${esc(sum('agent'))}</b><span>Paid on the owner's approval</span><b>${esc(sum('owner'))}</b><span>Network fees</span><b>Paid by the shop, not recorded in this file</b><span>Model</span><b>Cost was not recorded</b><span>Agent's own budget used</span><b>$${Number(rec.spend.agentSpentUsd24h).toFixed(2)} of ${usd(rec.spend.agentDailyLimitUsd)}</b></div>`;
}

// ------------------------------------------------------------------ page
function note() {
  const real = status?.provider?.kind === 'model' && status.available;
  $('tr-note').innerHTML = mode === 'live' ? (real ? '<b>A real model decides.</b> Payments are simulated in this version: no transaction is sent.' : '<b>Live AI needs a model on the server.</b> You can watch the recorded model run, or run the same steps with a fixed script.')
    : mode === 'challenge' ? '<b>Simulation, no AI and no transactions.</b> You send the requests yourself. Amounts are example figures.' : '<b>Recording of a real model run on Stellar testnet.</b> Nothing is sent now. Open any transaction to check it.';
}
async function setMode(m) {
  if (busy && m !== mode) return; mode = m; replayRun++; for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  for (const k of ['live', 'challenge', 'replay']) $(`tr-${k}`).hidden = k !== m; $('tr-treasury').hidden = m === 'replay'; $('tr-work').hidden = true; $('tr-inbox-card').hidden = false; $('tr-last-out').innerHTML = $('tr-force-out').innerHTML = '';
  $('tr-run-kind').textContent = 'simulation'; $('tr-run-kind').className = 'pill'; receipts = []; clearWork(); await sim.reset(); await drawTreasury(); drawReceipts(); note();
  if (m === 'live') await checkModel(); if (m === 'replay') await loadRecord().catch(() => { $('tr-rec-head').innerHTML = '<p class="notice">The recording could not be loaded.</p>'; });
}
let ready = null;
const open = () => (ready ??= (async () => { const snapshot = await (await fetch('agent/snapshot.json')).json(); sim = createSimulation({ snapshot, latencyMs: 350 }); await setMode(mode); })().catch(() => { ready = null; $('tr-note').innerHTML = '<b>This page could not be loaded completely.</b> Check your connection and open it again.'; }));
addEventListener('view', (e) => { if (e.detail === 'treasury') open(); });
root.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button'); if (!b || b.disabled || !sim) return; const d = b.dataset;
  if (d.mode) return setMode(d.mode); if (d.tr === 'replay') { await setMode('replay'); return replay(false); } if (d.tr === 'script') return start(localTurn(scriptProvider), true);
  if (d.ok) return decide(d.ok, 'approve'); if (d.no) return decide(d.no, 'decline'); if (d.offer) { b.disabled = true; offer(receipts[Number(d.offer)]); return $('tr-inbox-card').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  if (d.revoke) { await sim.revoke(d.revoke); return drawTreasury(); } if (d.try) return guard(b, async () => show(await TRY[d.try][1]()));
  if (b.id === 'tr-last') return guard(b, lastDollar); if (b.id === 'tr-stop') return stopper?.abort(); if (b.id === 'tr-play') return replay(false); if (b.id === 'tr-all') return replay(true); if (b.id === 'tr-reset') return setMode(mode);
  if (b.id === 'tr-suspend') { const s = await sim.snapshot(); await (s.suspended ? sim.resume() : sim.suspend()); return drawTreasury(); }
});
$('tr-form').addEventListener('submit', (ev) => { ev.preventDefault(); if (status?.available && status.provider?.kind === 'model') start(remoteTurn(), false); });
$('tr-force').addEventListener('submit', (ev) => { ev.preventDefault(); const f = ev.target.elements; guard(ev.submitter, async () => { parseAmount(f.amount.value); show(await ask(f.agent.value, PAYEES[f.to.value], f.amount.value.trim(), f.symbol.value)); }); });
$('tr-task').addEventListener('input', (e) => { e.target.setCustomValidity(e.target.value.trim() ? '' : 'Write a task first.'); });
for (const r of root.querySelectorAll('input[name=who]')) r.addEventListener('change', () => { if (r.value === 'operations') $('tr-task').value = 'Is the Stellar testnet healthy enough to send our batch of payments now?'; else if (r.value === 'research') $('tr-task').value = $('tr-task').defaultValue; });
if (root.classList.contains('active')) open();
