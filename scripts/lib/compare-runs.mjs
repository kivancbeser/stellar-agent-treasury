// Two recordings (agent-run/2) side by side: figures from their events, and whether they may be compared at all.
// Pure. It never fills in a missing figure, never computes a percentage and never says that sharing caused a difference.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';

const add = (list) => { const t = {}; for (const e of list) t[e.symbol] = (t[e.symbol] ?? 0n) + parseAmount(String(e.amount)); return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, formatAmount(v)])); };
const PAID = ['payment allowed and settled', 'owner payment settled'];

export function metricsOf(r) {
  const paid = r.events.filter((e) => PAID.includes(e.event)), of = (event) => r.events.filter((e) => e.event === event), costs = r.runs.map((x) => x.econ.model?.costUsd), items = [...new Set(paid.map((e) => e.item))];
  const waits = of('approval request is waiting').map((q) => { const a = r.events.find((e) => e.at >= q.at && e.agent === q.agent && e.item === q.item && ['approved one exact payment', 'declined the request'].includes(e.event)); return a ? a.at - q.at : null; }).filter((x) => x !== null);
  return {
    uniqueProducts: items.length, purchases: paid.length, duplicatePurchases: r.combined?.summary?.duplicatePayments ?? paid.length - items.length, total: add(paid), agentFunded: add(paid.filter((e) => e.authorizedBy === 'agent')), ownerFunded: add(paid.filter((e) => e.authorizedBy === 'owner')),
    ownerRequests: of('approval request is waiting').length, ownerApprovals: of('approved one exact payment').length, reuses: of('reused a purchase of the other agent').length,
    networkFeeStroops: paid.every((e) => Number.isInteger(e.networkFee?.stroops)) ? paid.reduce((n, e) => n + e.networkFee.stroops, 0) : null, modelUsd: costs.every((x) => typeof x === 'number') ? Number(costs.reduce((a, b) => a + b, 0).toFixed(6)) : null,
    complete: r.combined?.complete ?? null, missing: r.combined?.missing ?? null, agentsDelivered: r.runs.filter((x) => x.state === 'delivered').length,
    itemsNotObtained: r.runs.every((x) => x.items) ? r.runs.flatMap((x) => x.items.filter((i) => !['not requested', 'delivered', 'reused'].includes(i.status)).map((i) => `${x.agent}: ${i.item} (${i.status})`)) : null,
    seconds: Math.round((r.events.at(-1).at - r.events[0].at) / 1000), ownerAnswerSeconds: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / 1000) : null,
  };
}

const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : typeof x === 'string' && /^\d+\.\d+$/.test(x) ? x.replace(/\.?0+$/, '') : x));
const prices = (r) => Object.fromEntries(r.events.filter((e) => e.item && e.amount).map((e) => [e.item, `${e.amount} ${e.symbol}`]).sort());
const limits = (r) => ({ shared: r.meta.budgets.shared.limitUsd, agents: Object.fromEntries(Object.entries(r.meta.budgets.agents).map(([k, a]) => [k, [a.perPaymentUsd, a.dailyUsd, [...a.payees].sort()]])) });
const begin = (r) => (r.meta.config ? { shared: r.meta.config.shared.leftUsd, agents: Object.fromEntries(Object.entries(r.meta.config.agents).map(([k, a]) => [k, a.leftUsd])), balances: r.meta.config.balances ?? null } : null);
const software = (r) => { const s = r.meta.config?.software; return s?.commit && s.modified === false ? s.commit : null; }; // a build with local changes has no exact version
const asks = (r) => Object.fromEntries(r.runs.map((x) => [x.agent, r.events.filter((e) => e.agent === x.agent && ['asks to buy', 'asks the owner'].includes(e.event)).map((e) => `${e.event} ${e.item}`)]));

export function compareRuns(a, b) {
  const row = (what, f) => { const [x, y] = [f(a), f(b)]; return { what, same: x === null || y === null ? null : stable(x) === stable(y), a: x, b: y }; };
  const pa = prices(a), pb = prices(b), common = Object.keys(pa).filter((k) => k in pb);
  const conditions = [row('task', (r) => r.meta.task), row('payments', (r) => r.meta.payments), { what: 'prices', same: common.length > 0 && common.every((k) => pa[k] === pb[k]), a: pa, b: pb }, row('limits and recipients', limits), row('starting budgets and balance', begin), row('software', software), row('model', (r) => r.meta.planner.name)];
  const differs = a.meta.sharing !== b.meta.sharing;
  const disclosures = [row('Owner approval', (r) => `${r.meta.owner.by}${r.meta.owner.method ? `, ${r.meta.owner.method}` : ''}`), row('Treasury', (r) => r.meta.treasury.account ?? 'none'), row('What the models asked for', asks), row('Date', (r) => r.meta.date)];
  const defects = [a, b].map((r) => (!r.meta.sharing && !r.meta.config ? 'recorded before the fix of 23 December 2026: with sharing off, an agent could wait for an owner request whose data it could not receive (coordination defect)' : null));
  return { comparable: differs && conditions.every((c) => c.same === true) && !defects.some(Boolean), differs, conditions, disclosures, defects, sharing: [a.meta.sharing, b.meta.sharing], metrics: [metricsOf(a), metricsOf(b)] };
}

const money = (o) => Object.entries(o).map(([k, v]) => `${v} ${k}`).join(' + ') || '0', val = (v) => (v === null || v === undefined ? 'not recorded' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : Array.isArray(v) ? v.join('; ') || 'none' : typeof v === 'object' ? money(v) : String(v));
const ROWS = [['Unique data products', 'uniqueProducts'], ['Purchases', 'purchases'], ['Duplicate purchases', 'duplicatePurchases'], ['Total spent', 'total'], ['Paid from agent budgets', 'agentFunded'], ['Paid on the owner\'s approval', 'ownerFunded'], ['Requests to the owner', 'ownerRequests'], ['Owner approvals', 'ownerApprovals'], ['Authorized reuses', 'reuses'], ['Network fees of the payments, stroops', 'networkFeeStroops'], ['Model cost, USD', 'modelUsd'], ['Combined report complete', 'complete'], ['Agent reports delivered', 'agentsDelivered'], ['Asked for and not obtained', 'itemsNotObtained'], ['Duration, seconds', 'seconds'], ['Waiting for owner answers, seconds (summed over requests, may overlap)', 'ownerAnswerSeconds']];
const cell = (x) => (x === null ? 'not recorded' : typeof x === 'string' ? x : JSON.stringify(x)).replace(/\|/g, '/');
export function comparisonText(c, names = ['A', 'B']) {
  const L = ['# Two recorded runs, side by side', '', `Data sharing: ${names[0]} ${c.sharing[0] ? 'on' : 'off'}, ${names[1]} ${c.sharing[1] ? 'on' : 'off'}.`, ''];
  L.push(c.comparable ? '**Equal recorded conditions; only sharing differs.** This is one run each: an observation, not a measured effect. The models may decide differently in every run.' : '**These runs are NOT comparable.** The figures describe each run by itself. No difference between them may be attributed to sharing.', '');
  L.push(`| Figure | ${names[0]} | ${names[1]} |`, '|---|---|---|', ...ROWS.map(([t, k]) => `| ${t} | ${val(c.metrics[0][k])} | ${val(c.metrics[1][k])} |`), '', '## Conditions that must be equal', '', `| Condition | Equal | ${names[0]} | ${names[1]} |`, '|---|---|---|---|');
  if (!c.differs) L.push('| sharing | the same in both runs: nothing to compare | | |');
  for (const x of c.conditions) L.push(`| ${x.what} | ${x.same === null ? 'not known' : x.same ? 'yes' : 'NO'} | ${x.same ? '' : cell(x.a)} | ${x.same ? '' : cell(x.b)} |`);
  L.push('', '## To disclose', '', ...c.disclosures.map((x) => `- ${x.what}: ${x.same ? 'the same' : `${names[0]}: ${cell(x.a)}; ${names[1]}: ${cell(x.b)}`}`), ...c.defects.map((d, i) => d && `- ${names[i]}: ${d}.`).filter(Boolean));
  return L.join('\n') + '\n';
}
