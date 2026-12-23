// The combined result of a task that both agents worked on. The treasury software builds it from verified purchases in the
// task's registry, not a model: every figure comes from purchased data or from the ledger records of the run, and what is
// missing is named. Text that a seller wrote is not copied in, apart from fields read as numbers or as a short status word.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';
import { isPaid } from './desk.js';
import { missingOf, missingText } from './status.js';
import { measure } from './measure.js';
import { AGENTS } from './tools.js';
import { categoryOf } from './registry.js';
import { LABELS, requirementsOf, windowOf } from './requirements.js';

const OPEN = ['unknown', 'unverified-receipt', 'declined'];
export const REQUIRED = ['market', 'network'];
const add = (list) => { const t = {}; for (const r of list) t[r.symbol] = (t[r.symbol] ?? 0n) + parseAmount(String(r.amount)); return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, formatAmount(v)])); };
const money = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${v} ${k}`).join(' + ') : 'nothing');
const name = (a) => AGENTS[a]?.name ?? a;
const num = (p) => Number(String(p).replace(/[%+]/g, ''));
const hhmm = (iso) => (iso ? `${iso.slice(11, 16)} UTC` : 'unknown time');
const paidResults = (runs) => runs.flatMap((r) => r.desk.results.filter(isPaid).map((x) => ({ ...x, agent: r.agent })));

function market(e, data) {
  const m = measure(data); if (!m) return { available: false, why: 'the purchased data could not be read as prices' };
  const list = Object.entries(m.assets), by = (f) => [...list].sort((a, b) => Math.abs(num(b[1][f])) - Math.abs(num(a[1][f])))[0];
  const pts = Object.values(data.prices)[0], [net, wide] = [by('netChange'), by('range')];
  return { available: true, item: e.item, span: { from: pts[0].time, to: pts.at(-1).time }, hoursCovered: m.hoursCovered, minutesPerStep: m.minutesPerStep, savedSnapshot: !!data.savedSnapshot,
    largestNetChange: `${net[0]} ${net[1].netChange}`, widestRange: `${wide[0]} ${wide[1].range}`, figures: m.assets, by: m.by };
}
function network(e, d) {
  const status = typeof d?.status === 'string' && /^[a-z][a-z -]{0,19}$/.test(d.status) ? d.status : null; if (!status) return { available: false, why: 'the purchased report has no readable status' };
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null), t = Date.parse(d.time);
  return { available: true, item: e.item, status, latestLedger: int(d.latestLedger), averageLedgerSeconds: Number.isFinite(d.averageLedgerSeconds) ? d.averageLedgerSeconds : null, ledgersSampled: int(d.ledgersSampled),
    sorobanInclusionFeeP50: /^\d{1,12}$/.test(String(d.sorobanInclusionFeeP50)) ? String(d.sorobanInclusionFeeP50) : null, observedAt: Number.isFinite(t) ? new Date(t).toISOString() : null, savedSnapshot: !!d.savedSnapshot };
}
/** Why nothing usable of this kind exists: an open payment, a refusal, or no attempt. */
function missing(category, runs, otherwise = null) {
  const wanted = runs.flatMap((r) => missingOf(r.desk.items?.() ?? []).filter((x) => categoryOf(x.item) === category).map((x) => ({ ...x, who: name(r.agent) })));
  const by = (s) => wanted.find((x) => x.status === s), said = [['declined by the owner', (x) => `the owner declined ${x.item}`], ['no answer in time', (x) => `${x.who}'s request for ${x.item} got no answer from the owner before the run ended`], ['cancelled', (x) => `the run was stopped while ${x.who}'s request for ${x.item} waited for the owner`], ['paid, data not delivered', (x) => `${x.item} was paid, but its data was not delivered`]];
  const tried = runs.flatMap((r) => r.desk.results.filter((x) => categoryOf(x.item) === category).map((x) => ({ ...x, agent: r.agent })));
  const open = tried.find((x) => OPEN.includes(x.outcome)); if (open) return `the outcome of ${name(open.agent)}'s payment for ${open.item} is not known yet; check it on the ledger before paying again`;
  for (const [s, f] of said) if (by(s)) return f(by(s));
  if (otherwise) return otherwise;
  const no = tried.find((x) => x.outcome === 'refused'); if (no) return `the purchase of ${no.item} was refused by the rules (${no.name})`;
  return tried.length ? 'the purchase did not deliver data' : 'no agent bought it';
}

export function taskSummary({ registry, runs, snapshot = null }) {
  const paid = paidResults(runs), entries = registry?.entries() ?? [], counts = {};
  for (const p of paid) counts[p.item] = (counts[p.item] ?? 0) + 1;
  const reuses = entries.flatMap((e) => e.reusedBy.map((x) => ({ ...x, item: e.item, from: e.agent })));
  const models = runs.map((r) => r.econ?.model).filter((x) => x && x.text === undefined); // runs that called a model
  return {
    productsPurchased: Object.keys(counts).length, payments: paid.length, duplicatePayments: Object.values(counts).reduce((n, c) => n + c - 1, 0) - (registry?.purchases?.() ?? []).filter((e) => e.different).length, reuses: reuses.length, reuseList: reuses,
    avoided: add(reuses.filter((x) => x.avoided).map((x) => x.avoided)), ownerRequestsAvoided: reuses.filter((x) => x.ownerRequestAvoided).length,
    paidBy: Object.fromEntries(runs.map((r) => [r.agent, add(paid.filter((p) => p.agent === r.agent && p.authorizedBy === 'agent'))])), ownerAuthorized: add(paid.filter((p) => p.authorizedBy === 'owner')),
    networkFees: runs.map((r) => ({ agent: r.agent, text: r.econ?.networkFees?.text ?? null })), modelCalled: models.length > 0, modelUsd: models.length && models.every((x) => typeof x.costUsd === 'number') ? Number(models.reduce((n, x) => n + x.costUsd, 0).toFixed(6)) : null,
    sharedLeftUsd: snapshot?.shared?.leftUsd ?? null, sharing: registry?.sharing ?? false,
  };
}

/** The combined deliverable: what the task needed, market observations, network health, sources, limitations, contributions,
 * costs and reuse. `task` is the task text; complete means every need read from it is covered by purchased evidence. Without
 * a task, market data and network health are both needed (the rule before 22 December 2026). */
export function combineTask({ registry, runs, snapshot = null, writer = null, task = null }) {
  const entries = registry?.entries() ?? [], all = registry?.purchases?.() ?? entries, req = task == null ? { needs: ['market', 'network'], basis: 'no task text was given, so both datasets are required' } : requirementsOf(task);
  const pick = (cat) => entries.find((e) => e.category === cat && /hour|report|health/.test(e.item)) ?? entries.find((e) => e.category === cat);
  const section = (e, cat, f) => { if (!e) return { available: false, why: missing(cat, runs) }; const s = f(e, registry.dataOf(e.item)); return s.available ? { ...s, source: e } : { ...s, why: s.why }; };
  // Every market purchase, read as prices, with the window its own data covers.
  const markets = entries.filter((e) => e.category === 'market').map((e) => section(e, 'market', market)).map((x) => ({ ...x, window: x.available ? windowOf(x.hoursCovered) : null }));
  const windowed = req.needs.filter((k) => k.startsWith('market-')), m = section(pick('market'), 'market', market), n = section(pick('network'), 'network', network);
  const have = (k) => (k === 'network' ? n.available : k === 'market' ? markets.some((x) => x.available) : markets.some((x) => x.available && x.window === k));
  const lacking = req.needs.filter((k) => !have(k)), complete = !lacking.length, summary = taskSummary({ registry, runs, snapshot });
  const shown = windowed.length ? windowed.map((k) => markets.find((x) => x.available && x.window === k) ?? { available: false, need: k, why: missing('market', runs, markets.some((x) => x.available) ? 'no purchase covers this window' : null) }) : [m];
  const contributions = runs.map((r) => ({ agent: r.agent, bought: r.desk.purchases(), reused: r.desk.received?.() ?? [], report: r.out?.state === 'delivered' ? 'delivered' : r.out?.state ?? 'not finished', missing: missingOf(r.desk.items?.() ?? []), openPayments: r.desk.results.filter((x) => OPEN.includes(x.outcome)).length }));
  const src = (e) => `${e.item}, bought by ${name(e.agent)}${e.authorizedBy === 'owner' ? ' on the owner\'s approval' : ''} for ${e.amount} ${e.asset}${e.merchant.name ? ` from ${e.merchant.name}` : ''}${e.transaction ? `, transaction ${e.transaction}` : ', simulated'}; observed ${e.freshness.observedAt ?? 'at an unknown time'} (${e.freshness.basis}); reuse licence: ${e.sharing.license}${e.reusedBy.length ? `; reused by ${e.reusedBy.map((x) => name(x.agent)).join(', ')}` : ''}`;
  const needsMarket = req.needs.some((k) => k.startsWith('market')), needsNetwork = req.needs.includes('network');
  const L = [];
  L.push('Combined operational report: built by the treasury software from verified purchases, not written by a model.');
  L.push(complete ? `Status: complete. The task needed ${req.needs.map((k) => LABELS[k]).join(' and ')}; all of it is available.` : `Status: Incomplete. Missing: ${lacking.map((k) => LABELS[k]).join(' and ')}. Do not treat this as a complete answer.`);
  L.push('', 'What the task needed:', `- ${req.needs.map((k) => LABELS[k]).join('; ')} (${req.basis}).`);
  L.push('', 'Market observations (past prices; not investment advice):');
  if (!needsMarket && !markets.some((x) => x.available)) L.push('- Market data: not requested by the task.');
  else for (const x of shown) {
    if (x.available) {
      L.push(`- ${hhmm(x.span.from)} to ${hhmm(x.span.to)}, ${x.hoursCovered} h, a reading every ${x.minutesPerStep} minutes${x.savedSnapshot ? ', from a saved snapshot' : ''} (${x.item}).`);
      L.push(`- Largest net change: ${x.largestNetChange}. Widest range: ${x.widestRange}.`);
      for (const [k, v] of Object.entries(x.figures)) L.push(`- ${k}: net ${v.netChange}, range ${v.range}, last step ${v.lastStep}, typical step ${v.typicalStep}.`);
    } else L.push(`- ${x.need ? LABELS[x.need][0].toUpperCase() + LABELS[x.need].slice(1) : 'Market data'}: not available: ${x.why}.`);
  }
  L.push('', 'Network health:');
  if (n.available) L.push(`- Status ${n.status}; latest ledger ${n.latestLedger ?? 'not stated'}; average ledger time ${n.averageLedgerSeconds ?? '?'} s over ${n.ledgersSampled ?? '?'} ledgers; Soroban inclusion fee p50 ${n.sorobanInclusionFeeP50 ?? '?'} stroops. Observed ${n.observedAt ?? 'at an unknown time'}${n.savedSnapshot ? ' (saved snapshot)' : ''}.`);
  else L.push(needsNetwork ? `- Network health: not available: ${n.why}.` : '- Network health: not requested by the task.');
  L.push('', 'Data sources and timestamps:'); if (all.length) for (const e of all) L.push(`- ${src(e)}${entries.some((x) => x.item === e.item && x.agent === e.agent) ? '' : e.different ? `; bought again: ${e.different}` : '; a second purchase of the same data'}.`); else L.push('- None: nothing was bought.');
  L.push('', 'Contributions:'); for (const c of contributions) L.push(`- ${name(c.agent)}: bought ${c.bought.join(', ') || 'nothing'}; reused ${c.reused.join(', ') || 'nothing'}; its report ${c.report}${c.missing.length ? `, without ${missingText(c.missing)}` : ''}${c.openPayments ? `; ${c.openPayments} payment(s) with an open outcome` : ''}.`);
  L.push('', 'Costs:', `- ${summary.productsPurchased} data products purchased, ${summary.reuses} authorized reuses, ${summary.duplicatePayments} duplicate payments.`);
  for (const r of runs) L.push(`- ${name(r.agent)} paid ${money(summary.paidBy[r.agent])}.`);
  L.push(`- Paid on the owner's approval: ${money(summary.ownerAuthorized)}.`);
  if (Object.keys(summary.avoided).length) L.push(`- Payments avoided: ${money(summary.avoided)} (a reuse replaced a payment the agent was allowed to make, at the offered price).`);
  if (summary.ownerRequestsAvoided) L.push(`- Owner requests avoided: ${summary.ownerRequestsAvoided}.`);
  L.push('', 'Limitations:');
  if (!summary.sharing) L.push('- Sharing between the agents was switched off for this task.');
  if (entries.some((e) => e.freshness.basis.startsWith('saved'))) L.push('- Some data is a saved snapshot (walkthrough), not live data.');
  L.push(`- Each agent's own report is shown separately${writer ? ` and was written by ${writer}` : ''}. This combined view uses only the purchased data and the run's records.`);
  L.push('- Figures are computed by the treasury software from the purchased data. They describe the past and are not investment advice.');
  return { complete, needs: req.needs, missing: lacking, basis: req.basis, market: m, markets: shown, network: n, contributions, summary, text: L.join('\n') };
}
