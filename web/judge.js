// Judge tour: seven short steps. Everything shown is a recording of something that happened on Stellar testnet, read from two files the
// build makes: agent-run-2.json (the two-agent run) and races.json (the contests for the last dollar). Read-only: no model call, no
// transaction, no wallet. Each step says who decided and who approved.
import { esc, txUrl } from './receipt.js';
import { checkRecording, ownerWords, runNotes, sourceNote } from './agent/recording.js';
import { AGENTS } from './agent/tools.js';
import { contestHtml, raceProblems } from './agent/races.js';
import { TESTNET_PAYEES } from './agent/testnet-backend.js';
import { agentRefusalAdvice } from '../sdk/src/index.js';
const $ = (id) => document.getElementById(id), get = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error('missing'); return r.json(); });
let at = 0, run = null, contests = null, build = null;
const theRun = async () => (run ??= checkRecording(await get('agent-run-2.json')));
const theContests = async () => (contests ??= (await get('races.json')).races.filter((r) => !raceProblems(r).length));
const name = (a) => esc(AGENTS[a].name), usd = (v) => `$${(Math.floor(Number(v) * 100 + 1e-6) / 100).toFixed(2)}`, xlm = (stroops) => `${(stroops / 1e7).toFixed(7).replace(/0+$/, '')} XLM`;
const tx = (h, t = `Transaction ${h.slice(0, 8)}…`) => `<a href="${esc(txUrl(h))}" target="_blank" rel="noopener">${t} ↗</a>`;
const act = (cls, title, text, more = '') => `<div class="jd-act ${cls}"><b>${title}</b><p>${text}</p>${more}</div>`;
const paidBy = (r, who) => r.events.filter((e) => e.outcome === 'paid' && e.authorizedBy === who), need = (x) => { if (!x) throw new Error('the recording does not hold this step'); return x; };
const label = { sent: 'Recorded on Stellar testnet', script: 'Requests by a script, no AI', model: 'Decisions by a real AI model' };
const labelOf = async (m) => (m === 'owner' ? theRun().then((r) => ownerWords(r.meta.owner).short, () => '') : label[m]);
/** A document of this repository. Linked only when this build knows the public address of its own source; named as a path otherwise. */
async function doc(path, text) { build ??= await get('build.json').catch(() => ({})); const own = build.commit && build.docsRef === build.commit; return own ? `<a href="${esc(build.sourceUrl.replace('/tree/', '/blob/'))}/${path}" target="_blank" rel="noopener">${text} ↗</a>` : `${text}: <code>${path}</code>`; }

/** Totals of the run, from the recording. USDC, XLM and USD stay apart. */
export function totalsOf(r) {
  const fee = r.events.filter((e) => e.outcome === 'paid').reduce((n, e) => n + (e.networkFee?.stroops ?? NaN), 0), s = r.combined.summary;
  return { agent: paidBy(r, 'agent'), owner: paidBy(r, 'owner'), reuses: r.events.filter((e) => e.event === 'reused a purchase of the other agent'), feeStroops: fee, modelUsd: s.modelUsd, calls: r.runs.reduce((n, x) => n + (x.econ.model.turns ?? NaN), 0), shared: r.meta.budgets.shared, complete: r.combined.complete, duplicates: s.duplicatePayments };
}
const notesHtml = (r) => runNotes(r).map((n) => `<p class="notice">${esc(n)}</p>`).join('');
const known = (v, f) => (Number.isFinite(v) ? f(v) : 'not recorded');

const STEPS = [
  { t: 'One treasury. Multiple AI agents. One enforceable budget.', s: 'What it is', why: 'Teams give AI agents money to buy data and services. Here the agents share one stablecoin treasury, and contracts on Stellar enforce what they may spend.', mode: ['sent'],
    b: 'Two agents that each stay inside their own limit can still overspend together.',
    body: async () => { const { shared, agents } = (await theRun()).meta.budgets, payee = (a) => ({ [TESTNET_PAYEES.shop]: 'Data shop' })[a] ?? 'Network health service';
      return `<div class="scrollx"><table class="support"><thead><tr><th>Who</th><th>May pay</th><th>Per payment</th><th>Any 24 hours</th></tr></thead><tbody>${Object.entries(agents).map(([a, x]) => `<tr><td>${name(a)}</td><td>${x.payees.map(payee).join(', ')}</td><td>${usd(x.perPaymentUsd)}</td><td>${usd(x.dailyUsd)}</td></tr>`).join('')}<tr><td><b>Both together</b></td><td></td><td></td><td><b>${usd(shared.limitUsd)}</b></td></tr></tbody></table></div><p class="fine">The limits of the recorded run in steps 3 to 6. ${Object.values(agents).map((x) => usd(x.dailyUsd)).join(' and ')} would allow more than ${usd(shared.limitUsd)} in total: the shared limit is a rule of its own.</p>`; } },
  { t: 'Two agents want the last dollar', s: 'The last dollar', why: 'Both requests were valid alone, and both were sent at the same moment. One was paid. Stellar refused the other.', mode: ['sent', 'script'],
    b: 'The budget holds even when agents act at the same time.',
    body: async () => { const all = await theContests(), r = need(all[0]); return `${contestHtml(r)}<p class="fine">Both transactions are in ledger ${esc(r.requests[0].ledger)}. We ran this ${all.length} times with new treasuries: each time exactly one of the two was paid. <a href="#treasury/races">See all ${all.length} in the agent treasury</a>.</p>`; } },
  { t: 'Now the agents get real work', s: 'A shared task', why: 'Two agents, driven by an AI model, get the same research task. Each one looks at what it could buy and asks what its limits allow.', mode: ['sent', 'model'],
    b: 'The model chooses what to ask for. It never holds a key and cannot change a limit or a recipient.',
    body: async () => { const r = await theRun(), look = (a) => r.events.filter((e) => e.agent === a && e.event === 'evaluated an offer');
      return `<blockquote class="goal">${esc(r.meta.task)}</blockquote><div class="jd-who">${['research', 'operations'].map((a) => `<div><b>${name(a)}</b>${look(a).map((e) => `<p>${esc(e.item)}: ${e.outcome === 'allow' ? 'may buy alone' : `needs the owner. <span class="fine">${esc(agentRefusalAdvice(e.name).text)}</span>`}</p>`).join('')}</div>`).join('')}</div><p class="fine">Model: ${esc(r.meta.planner.name)}. The task asks for past prices; it is not investment advice.</p>`; } },
  { t: 'One agent buys, the other reuses', s: 'Buy once, reuse', why: 'The Research Agent bought the hourly prices from its own budget. The Operations Agent needed the same data and did not pay again.', mode: ['sent', 'model'],
    b: 'One purchase serves the whole team. It is shared only inside this treasury and task, and only because the seller\'s terms allow it.',
    body: async () => { const r = await theRun(), p = need(paidBy(r, 'agent')[0]), u = need(r.events.find((e) => e.event === 'reused a purchase of the other agent' && e.item === p.item)), ask = r.events.find((e) => e.event === 'asks to buy' && e.item === p.item);
      return act('ok', `${name(p.agent)} paid ${esc(p.amount)} ${esc(p.symbol)}`, `For ${esc(p.item)}, over x402, signed with the agent's own key. ${tx(p.hash)}`, ask?.reason ? `<q>${esc(ask.reason)}</q>` : '') + act('reuse', `${name(u.agent)} paid nothing`, `It received the same data from the ${name(u.from)}. There is no second transaction.`); } },
  { t: 'A larger payment needs the owner', s: 'Owner approval', why: 'The 20-hour data set costs more than an agent may pay at once. The agent asked, and the owner\'s keys approved exactly this payment.', mode: ['sent', 'model', 'owner'],
    b: 'An exception is one payment. It does not raise a limit and does not use up the agents\' budget.',
    body: async () => { const r = await theRun(), p = need(paidBy(r, 'owner')[0]), ask = need(r.events.find((e) => e.event === 'asks the owner' && e.agent === p.agent && e.item === p.item)), u = r.events.find((e) => e.event === 'reused a purchase of the other agent' && e.item === p.item), waits = r.events.some((e) => e.event === 'waits for the other agent\'s owner request' && e.item === p.item);
      return act('wait', `${name(p.agent)} asked for ${esc(p.amount)} ${esc(p.symbol)}`, `The limit is ${usd(r.meta.budgets.agents[p.agent].perPaymentUsd)} per payment.`, `<q>${esc(ask.reason)}</q>`) + act('ok', `Paid once: ${esc(p.amount)} ${esc(p.symbol)}`, `Signed with both owner keys: a passkey and a post-quantum key. ${tx(p.hash)}`) + (u ? act('reuse', `${name(u.agent)} reused it`, `${waits ? 'It wanted the same data, so the owner was asked only once.' : 'It did not pay again.'}`) : '')
        + `<p class="notice"><b>${ownerWords(r.meta.owner).lead}</b> ${esc(r.meta.owner.note)} On your own test treasury you can use your own passkey.</p>`; } },
  { t: 'The report is done, and the accounts add up', s: 'Result and cost', why: 'Both agents delivered. The treasury software joined the purchased data into one report and checked every payment against the ledger.', mode: ['sent', 'model', 'owner'],
    b: 'You see what the work cost, in which currency, and who allowed it.',
    body: async () => { const r = await theRun(), t = totalsOf(r), pay = (l) => l.map((e) => `${esc(e.amount)} ${esc(e.symbol)}`).join(' + ');
      return `<div class="kv"><span>Combined report</span><b>${t.complete ? 'complete' : 'incomplete'}</b><span>Paid by an agent</span><b>${pay(t.agent)}<br><small>counted against the shared budget: ${usd(t.shared.leftUsd)} of ${usd(t.shared.limitUsd)} left</small></b><span>Paid with the owner's keys</span><b>${pay(t.owner)}<br><small>not taken from the agents' budget</small></b><span>Reuses</span><b>${t.reuses.length} <small>and ${t.duplicates} duplicate payments</small></b><span>Network fees</span><b>${known(t.feeStroops, xlm)}<br><small>paid by the x402 facilitators, not the treasury</small></b><span>AI model</span><b>${known(t.modelUsd, (v) => `$${v.toFixed(4)}`)}<br><small>${known(t.calls, (n) => `${n} calls`)}, at list price</small></b></div>${notesHtml(r)}
        <details><summary>Read the combined report</summary><pre class="report" tabindex="0">${esc(r.combined.text)}</pre></details>`; } },
  { t: 'Check it yourself', s: 'Check the evidence', why: 'Every payment in this tour is a transaction you can open on Stellar testnet.', mode: ['sent'], b: 'You do not have to trust this page.',
    body: async () => { const r = await theRun(), t = totalsOf(r), c = need((await theContests())[0]), row = (what, who, h) => `<tr><td>${what}</td><td>${who}</td><td>${tx(h, `${h.slice(0, 8)}…`)}</td></tr>`;
      return `<div class="scrollx"><table class="support"><thead><tr><th>What</th><th>Signed by</th><th>Transaction</th></tr></thead><tbody>${c.requests.map((x) => row(`Last dollar: ${x.outcome === 'confirmed' ? 'paid' : 'refused'}`, name(x.agent), x.hash)).join('')}${t.agent.map((e) => row(`${esc(e.amount)} ${esc(e.symbol)}, ${esc(e.item)}`, name(e.agent), e.hash)).join('')}${t.owner.map((e) => row(`${esc(e.amount)} ${esc(e.symbol)}, ${esc(e.item)}`, ownerWords(r.meta.owner).signer, e.hash)).join('')}</tbody></table></div>
        <div class="row"><a class="button primary" href="#treasury/replay">Replay the run event by event</a><a class="button secondary" href="#treasury/races">See all ${(await theContests()).length} races</a></div>
        <ul class="plain"><li>${await doc('docs/full-orbit/EVIDENCE-MAP.md', 'Evidence map: every claim and its source')}</li><li><a href="https://stellar.expert/explorer/testnet/contract/${esc(r.meta.treasury.account)}" target="_blank" rel="noopener">The treasury of this run ↗</a></li><li><a href="#treasury/limits">Try to break the limits yourself (simulation)</a></li><li><a href="#developers" data-goto="developers">Build with it: SDK and MCP</a></li></ul><p class="fine">Testnet only, not audited. Testnet is reset from time to time; old links can then stop working.</p>`; } },
];
$('jd-dots').innerHTML = STEPS.map((s, i) => `<li><button data-step="${i}"><span>${i + 1}</span><b>${s.s}</b></button></li>`).join('');
async function draw(focus) {
  const s = STEPS[at], me = at; $('jd-n').textContent = `Step ${at + 1} of ${STEPS.length}`; $('jd-t').textContent = s.t; $('jd-why').textContent = s.why; $('jd-b').textContent = s.b; $('jd-mode').innerHTML = ''; Promise.all(s.mode.map(labelOf)).then((l) => { if (me === at) $('jd-mode').innerHTML = l.filter(Boolean).map((x) => `<span>${x}</span>`).join(''); });
  for (const b of $('jd-dots').querySelectorAll('button')) { const i = Number(b.dataset.step); b.classList.toggle('past', i < at); if (i === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
  $('jd-prev').disabled = at === 0; $('jd-next').hidden = at === STEPS.length - 1; $('jd-restart').hidden = at === 0; if (focus) $('jd-t').focus({ preventScroll: true });
  // the content of the last step never stays under the new title. The text appears at once, but a cached step replaces it before it is painted
  $('jd-body').innerHTML = '<p class="fine" role="status">Loading the recording…</p>';
  let html; try { html = await s.body(); } catch { html = `<p>The recorded data could not be loaded. Check your connection.</p><button class="secondary" data-step="${at}">Try again</button>`; }
  if (me === at) $('jd-body').innerHTML = html;
}
const go = (n, push = true) => { at = Math.min(STEPS.length - 1, Math.max(0, n)); if (push) history.pushState(null, '', `#judge/${at + 1}`); draw(push); if (push && $('tab-judge').getBoundingClientRect().top < 0) scrollTo({ top: 0 }); };
$('tab-judge').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.step) go(Number(b.dataset.step)); else if (b.id === 'jd-next') go(at + 1); else if (b.id === 'jd-prev') go(at - 1); else if (b.id === 'jd-restart') go(0); else if (b.id === 'jd-exit') document.querySelector('nav button[data-tab=home]').click(); });
document.addEventListener('keydown', (e) => { if (!$('tab-judge').classList.contains('active') || document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA|PRE/.test(e.target.tagName) || e.altKey || e.metaKey || e.ctrlKey) return; if (e.key === 'ArrowRight' && at < STEPS.length - 1) go(at + 1); if (e.key === 'ArrowLeft' && at > 0) go(at - 1); });
addEventListener('view', (e) => { if (e.detail !== 'judge') return; const n = Number(location.hash.split('/')[1]); go(Number.isInteger(n) && n > 0 ? n - 1 : 0, false); });

// The overview page shows the same two records.
theRun().then((r) => { const t = totalsOf(r), one = (k, v, s) => `<div><dt>${k}</dt><dd>${v}<small>${s}</small></dd></div>`, sum = (l) => l.map((e) => `${esc(e.amount)} ${esc(e.symbol)}`).join(' + '), links = (l) => l.map((e) => tx(e.hash, 'Transaction')).join(' ');
  $('run-facts').innerHTML = `<dl>${one('Paid by an agent', sum(t.agent), `within its own limit. ${links(t.agent)}`)}${one('Paid with the owner\'s keys', sum(t.owner), `above the agent limit. ${links(t.owner)}`)}${one('Purchases reused', String(t.reuses.length), `${t.duplicates} duplicate payments in this run`)}${one('Shared budget left', usd(t.shared.leftUsd), `of ${usd(t.shared.limitUsd)}`)}${one('Agents', String(r.runs.length), `driven by ${esc(r.meta.planner.name)}`)}${one('Combined report', t.complete ? 'Complete' : 'Incomplete', 'from both agents')}</dl>`;
  const w = ownerWords(r.meta.owner), d = new Date(r.events[0].at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('run-when').textContent = `Recorded on Stellar testnet on ${d}. A real AI model made the agents' decisions.`; $('run-owner').innerHTML = `<b>${w.lead.replace('this payment', `the ${sum(t.owner)} payment`)}</b> ${w.notice}`; $('run-owner').hidden = false; $('run-notes').innerHTML = `${notesHtml(r)}<p class="fine">${esc(sourceNote(r))}</p>`;
}).catch(() => { $('run-facts').innerHTML = '<p class="fine">The recording could not be loaded.</p>'; });
theContests().then((all) => { const r = need(all[0]); $('last-dollar').innerHTML = `${contestHtml(r)}<p class="fine">Recorded on Stellar testnet, ledger ${esc(r.requests[0].ledger)}. A script made the requests; no AI took part. We ran it ${all.length} times, each with a new treasury: one agent was paid and the other refused every time.</p>`; })
  .catch(() => { $('last-dollar').innerHTML = '<p class="fine">The record could not be loaded.</p>'; });
