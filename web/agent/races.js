// Five recorded contests for the last dollar of a shared budget, from the records of real testnet runs. Pure functions; nothing is sent.
// Every value shown comes from the record (docs/full-orbit/treasury-testnet.json, races-testnet.json) or from a later read-only look at
// the ledger (races-check.json). This file names no winner and no transaction.
import { esc, isHash, txUrl } from '../receipt.js';

/** The contests in the records of x402/treasury-testnet.mjs: [{ date, policy, model, account, requests: [two], before, after }]. */
export function racesOf(records) {
  return records.flatMap((rec) => {
    let account = null; const out = [];
    for (const s of rec.steps) {
      if (/treasury created$/.test(s.what)) { account = s.account; continue; }
      if (!/^challenge, final request/.test(s.what)) continue;
      const last = out.at(-1), r = { agent: s.agent, amount: s.amount, symbol: s.symbol, outcome: s.outcome, name: s.name, code: s.code, hash: s.hash, ledger: s.ledger, acceptedAlone: s.acceptedAlone === true, ownLeft: s.left.before[s.agent] };
      if (last?.account === account) last.requests.push(r);
      else out.push({ date: rec.date, policy: rec.policy, model: rec.model, account, before: s.left.before.shared, after: s.left.after.shared, requests: [r] });
    }
    return out;
  }).sort((a, b) => a.requests[0].ledger - b.requests[0].ledger);
}

const units = (v) => Math.round(Number(v) * 1e7), isPaid = (x) => x.outcome === 'confirmed';
/** Is this one contest what it claims to be? Problems in words; [] = yes. The page shows a contest only when there are none. */
export function raceProblems(r) {
  const p = [], q = r.requests, no = (bad, why) => { if (bad) p.push(why); };
  no(q.length !== 2 || new Set(q.map((x) => x.agent)).size !== 2, 'not two requests by two agents');
  no(q.filter(isPaid).length !== 1 || q.filter((x) => x.outcome === 'failed-on-chain').length !== 1, 'not exactly one paid and one refused');
  no(!q.every((x) => isHash(x.hash) && x.ledger), 'a request without a transaction');
  no(new Set(q.map((x) => x.ledger)).size !== 1, 'not in the same ledger');
  no(units(r.before) >= q.reduce((n, x) => n + units(x.amount), 0), 'both would have fitted the shared budget');
  no(!q.every((x) => units(x.ownLeft) >= units(x.amount)), 'an agent had no room of its own');
  no(!(units(r.after) >= 0 && units(r.after) < units(r.before)), 'the shared budget did not go down');
  return p;
}

const usd = (v) => `$${Number(v).toFixed(2)}`, tx = (h) => `<a href="${esc(txUrl(h))}" target="_blank" rel="noopener">${esc(h.slice(0, 8))}… ↗</a>`;
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const NAMES = { research: 'Research Agent', operations: 'Operations Agent' };
const refusal = (x) => `${esc(x.name ?? 'refused')}${x.code ? ` #${esc(x.code)}` : ''}`;

/** The agent, with the coin it got or the stop it met. Decoration only: the words next to it say the same. */
const face = (x) => `<svg viewBox="0 0 112 112" aria-hidden="true"><g class="bot ${x.agent === 'research' ? 'r' : 'o'}" transform="translate(50 66)"><g><path class="ln" d="M0-46v-12"/><circle class="tip" cy="-60" r="5"/><rect class="body" x="-40" y="-46" width="80" height="62" rx="20"/><rect class="face" x="-28" y="-34" width="56" height="34" rx="13"/><g class="eyes"><circle cx="-11" cy="-17" r="5"/><circle cx="11" cy="-17" r="5"/></g><path class="body" d="M-26 22h52a10 10 0 0 1 10 10v8h-72v-8a10 10 0 0 1 10-10z"/></g></g>${isPaid(x) ? '<circle class="drop" cx="92" cy="88" r="17"/>' : '<circle class="stopmark" cx="92" cy="88" r="17"/><path class="bar2" d="M84 88h16"/>'}</svg>`;
const card = (x) => `<div class="tr-race-req ${isPaid(x) ? 'yes' : 'no'}"><b>${esc(NAMES[x.agent] ?? x.agent)}</b><span>asked for ${esc(x.amount)} ${esc(x.symbol)}</span>
  <strong>${isPaid(x) ? 'Paid' : 'Not paid'}</strong><span class="fine">${isPaid(x) ? 'Transfer confirmed' : refusal(x)}</span><span class="fine">${usd(x.ownLeft)} was left in its own budget</span><span class="fine">Transaction ${tx(x.hash)}</span>${face(x)}</div>`;
function line(g, i, on) {
  const p = g.requests.find(isPaid), n = g.requests.find((x) => x !== p);
  return `<tr class="${on ? 'on' : ''}"><td>${esc(p.ledger)}</td><td>${usd(g.before)} to ${usd(g.after)}</td><td>${esc(NAMES[p.agent])} ${tx(p.hash)}</td><td>${esc(NAMES[n.agent])} ${tx(n.hash)}</td><td>${refusal(n)}</td><td><button class="ghost xs" type="button" data-race="${i}" ${on ? 'disabled' : ''}>Show</button></td></tr>`;
}

/** One contest: the shared budget before, both requests, the shared budget after. */
export const contestHtml = (r) => `<div class="tr-race"><div class="tr-race-left"><span class="fine">Shared budget before</span><b>${usd(r.before)}</b></div><div class="tr-race-two">${r.requests.map(card).join('')}</div><div class="tr-race-left"><span class="fine">Shared budget after</span><b>${usd(r.after)}</b></div></div>`;

/** One contest large, all of them in a table. `check` = the later look at the ledger, or null. */
export function racesHtml(races, check = null, chosen = 0) {
  const good = races.filter((r) => !raceProblems(r).length); if (!good.length) return '<p class="fine">The record could not be read, so no contest is shown.</p>';
  const at = Math.min(chosen, good.length - 1), r = good[at], seen = check?.contests?.filter((c) => c.ok && good.some((g) => g.requests[0].ledger === c.ledger)).length;
  return `${contestHtml(r)}
    <p class="fine">Both transactions are in ledger ${esc(r.requests[0].ledger)}. ${r.requests.every((x) => x.acceptedAlone) ? 'Before sending, the contracts had accepted each request on its own. ' : ''}One payment used the shared budget, so the contract refused the other.</p>
    <details class="fold"><summary>All ${good.length} recorded contests</summary><div class="scrollx"><table class="tr-ba"><thead><tr><th>Ledger</th><th>Shared budget</th><th>Paid</th><th>Refused</th><th>Reason</th><th></th></tr></thead><tbody>${good.map((g, i) => line(g, i, i === at)).join('')}</tbody></table></div>
    <p class="fine">Run on ${esc(day(r.date))} with ${esc(r.policy)}. AI model: ${esc(r.model)}. A script made the requests and played the owner, each time with a new treasury.${check ? ` Looked up again on ${esc(day(check.at))}: ${seen} of ${good.length} match the ledger.` : ''}</p></details>`;
}
