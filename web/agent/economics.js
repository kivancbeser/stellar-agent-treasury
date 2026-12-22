// What one task cost. Measured figures and estimates stay apart, and amounts of different assets are never added up.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';
import { isPaid } from './desk.js';
const add = (list) => { const t = {}; for (const r of list) t[r.symbol] = (t[r.symbol] ?? 0n) + parseAmount(r.amount); return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, formatAmount(v)])); };
export function taskEconomics({ run, desk, snapshot, agent = null }) {
  // Open: the outcome is not known (it may still be paid). Not paid: established, for example a fee above the shop's limit or an expired signature.
  const OPEN = ['unknown', 'unverified-receipt', 'declined'], paid = desk.results.filter(isPaid), refused = desk.results.filter((r) => r.outcome === 'refused'), open = desk.results.filter((r) => OPEN.includes(r.outcome));
  const notPaid = desk.results.filter((r) => !isPaid(r) && r.outcome !== 'refused' && !OPEN.includes(r.outcome));
  const fees = paid.map((r) => r.networkFee), sim = desk.results.some((r) => r.simulated), reqs = desk.requests(), costs = run.usage.map((u) => u.costUsd);
  return {
    purchases: paid.length, spentByAgent: add(paid.filter((r) => r.authorizedBy === 'agent')), spentByOwner: add(paid.filter((r) => r.authorizedBy === 'owner')), openPayments: open.length + (desk.inFlight?.() ?? 0),
    networkFees: sim || !paid.length ? { text: sim ? 'None: simulated, nothing was sent' : 'None', basis: 'none' } : fees.every((f) => f?.stroops >= 0) ? { text: `${formatAmount(BigInt(fees.reduce((n, f) => n + f.stroops, 0)))} XLM, paid by ${[...new Set(fees.map((f) => f.paidBy))].join(' and ')}`, basis: 'measured' } : { text: 'Not all fees could be read from the ledger', basis: 'incomplete' },
    model: run.provider?.kind !== 'model' ? { text: 'No model was called', basis: 'none', costUsd: null }
      : { turns: run.usage.length, inputTokens: run.usage.reduce((n, u) => n + u.inputTokens, 0), outputTokens: run.usage.reduce((n, u) => n + u.outputTokens, 0), costUsd: costs.length === run.turns && costs.every((c) => typeof c === 'number') ? Number(costs.reduce((a, b) => a + b, 0).toFixed(6)) : null, basis: 'tokens measured by the API, multiplied by the list price' },
    approvals: { asked: reqs.length, approved: reqs.filter((q) => q.state.startsWith('approved')).length, declined: reqs.filter((q) => q.state === 'declined').length }, fromOtherAgent: desk.received?.() ?? [],
    refused: refused.map((r) => ({ item: r.item, name: r.name })), notPaid: notPaid.map((r) => ({ item: r.item, outcome: r.outcome, name: r.name ?? null })), sharedLeftUsd: snapshot.shared.leftUsd, ownLeftUsd: agent ? snapshot.agents?.[agent]?.leftUsd ?? null : null, delivered: run.state === 'delivered',
  };
}
