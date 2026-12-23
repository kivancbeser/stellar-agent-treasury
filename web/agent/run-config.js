// The settings of one run: shown before it starts, fixed when it starts, and kept in its recording as they were then.
// Pure. Nothing here changes a setting: `sharing` is what the owner's checkbox said, and it only ever goes from on to "not used".
import { AGENTS } from './tools.js';

const freeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));

/** A frozen copy. `snapshot`: the budgets as read before the run; null when they could not be read. */
export function runConfig({ agents, snapshot = null, sharing, payments, ownerMethod = null, planner = null, modelLimits = null, shopFeeLimitStroops = null, policyVersion = null, software = null }) {
  const c = {
    agents: Object.fromEntries(agents.map((a) => [a, pick(snapshot?.agents?.[a], ['perPaymentUsd', 'dailyUsd', 'leftUsd', 'payees'])])),
    shared: pick(snapshot?.shared, ['limitUsd', 'leftUsd']),
    sharing: agents.length > 1 && sharing === true,
    payments,
    fees: { ...pick({ shopFeeLimitStroops }, ['shopFeeLimitStroops']), ...(planner?.kind === 'model' ? pick({ modelRunUsd: modelLimits?.runUsd, modelMaxTurns: modelLimits?.maxTurns }, ['modelRunUsd', 'modelMaxTurns']) : {}) },
  };
  if (snapshot?.balances) c.balances = pick(snapshot.balances, ['USDC', 'XLM']);
  if (ownerMethod) c.ownerMethod = ownerMethod;
  if (planner) c.planner = pick(planner, ['kind', 'name']);
  if (policyVersion) c.policyVersion = Number(policyVersion);
  if (software) c.software = pick(software, ['version', 'commit', 'modified']);
  return freeze(JSON.parse(JSON.stringify(c)));
}

const usd = (v) => { if (v === undefined) return 'not read'; const [i, f = ''] = String(v).split('.'); return `$${i}.${f.padEnd(2, '0').slice(0, 2)}`.replace(/\.00$/, ''); };
function sharingRow(c, names) {
  if (names.length < 2) return { value: 'Not used', note: 'One agent works alone.' };
  if (c.sharing) return { value: 'On', kind: 'on', note: 'An agent may reuse what the other bought in this task, if the seller allows it.' };
  return { value: 'Off', kind: 'warn', note: 'The agents may each buy the same data, and you may be asked to pay for it twice.' };
}
/** Rows for a person: [{ key, label, value, note?, kind? }]. kind 'on' | 'warn' for the sharing row. Plain text. */
export function configRows(c, { who = (a) => a } = {}) {
  const names = Object.keys(c.agents), real = c.payments === 'testnet', model = c.planner?.kind === 'model', limit = c.fees.shopFeeLimitStroops;
  const rows = [{ key: 'sharing', label: 'Data sharing', ...sharingRow(c, names) }];
  for (const a of names) { const x = c.agents[a]; rows.push({ key: a, label: AGENTS[a].name, value: `${usd(x.perPaymentUsd)} a payment, ${usd(x.dailyUsd)} a day`, note: `${usd(x.leftUsd)} left. Pays only: ${(x.payees ?? []).map(who).join(', ') || 'not read'}` }); }
  rows.push({ key: 'shared', label: 'Shared budget', value: `${usd(c.shared.limitUsd)} in 24 hours`, note: `${usd(c.shared.leftUsd)} left` });
  rows.push({ key: 'owner', label: 'Owner approval', value: !real ? 'A click, no key' : c.ownerMethod === 'passkey' ? 'Your passkey, once per payment' : 'Software keys in this tab', note: 'For a payment above the limits. It uses no agent budget.' });
  rows.push({ key: 'payments', label: 'Payments', value: real ? 'Real, on Stellar testnet' : 'Simulated in this page', note: real ? `Test money.${c.policyVersion ? ` Agent-policy v${c.policyVersion}.` : ''}` : 'No transaction.' });
  const steps = c.fees.modelMaxTurns ? ` and ${c.fees.modelMaxTurns} steps` : '';
  rows.push({ key: 'model', label: 'Model', value: model ? c.planner.name : c.planner ? 'No model: a fixed script' : 'No live model here', ...(model && c.fees.modelRunUsd !== undefined ? { note: `At most $${c.fees.modelRunUsd}${steps} per agent.` } : {}) });
  rows.push({ key: 'fees', label: 'Network fee limit', value: !real ? 'None: nothing is sent' : limit ? `${limit / 1e7} XLM a payment` : 'not read', ...(real && limit ? { note: 'Set and paid by the shop. Above it, nothing is sent.' } : {}) });
  return rows;
}
