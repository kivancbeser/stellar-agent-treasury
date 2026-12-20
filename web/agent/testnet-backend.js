// The same desk on Stellar testnet: an AgentSession signs, the contracts decide, a real x402 shop settles.
// Same shape as createSimulation(). Every answer here comes from a contract or from the ledger.
import { purchase } from '../reconcile.js';
import { readPaymentRequired, simulateAgentPayment } from '../../sdk/src/index.js';

export const TESTNET_ITEMS = ['market-hour', 'market-day', 'market-mirror', 'network-health', 'network-health-usdc'];
export function createTestnetBackend({ session, rules, shopUrl = (item) => `${location.origin}/api/x402?item=${item}`, buyWith = purchase, fetchImpl = (...a) => fetch(...a), known = () => [], onSigned = () => {} }) {
  const offer = async (item) => { if (!TESTNET_ITEMS.includes(item)) throw new Error('This item is not on sale.'); return readPaymentRequired(await fetchImpl(shopUrl(item)), session.contracts); };
  const terms = async (item) => { const o = await offer(item); return { to: o.requirement.payTo, symbol: o.symbol, amount: o.amount, token: o.requirement.asset, units: String(o.requirement.amount) }; };
  const left = (a, b) => String(Math.max(0, Number((Number(a) - Number(b)).toFixed(7))));
  async function snapshot() {
    const st = await Promise.all(Object.entries(rules).map(async ([k, id]) => [k, await session.readAgent(id)])), one = st[0][1];
    const [XLM, USDC] = await Promise.all(['XLM', 'USDC'].map((s) => session.balance(s)));
    return { kind: 'testnet', suspended: one.suspended, balances: { XLM, USDC }, shared: { limitUsd: one.pool.limitUsd, spentUsd: one.pool.spentUsd24h, leftUsd: left(one.pool.limitUsd, one.pool.spentUsd24h) },
      agents: Object.fromEntries(st.map(([k, x]) => [k, { perPaymentUsd: x.agent.maxPerTxUsd, dailyUsd: x.agent.dailyLimitUsd, spentUsd: x.agent.spentUsd24h, leftUsd: left(x.agent.dailyLimitUsd, x.agent.spentUsd24h), payees: x.agent.recipients, revoked: x.agent.revoked }])) };
  }
  /** Who pays the fee of an x402 payment: the shop's facilitator, not the treasury. Read from the ledger, or left out. */
  const feeOf = async (hash) => { try { return { stroops: Number((await session.client.server.getTransaction(hash)).resultXdr.feeCharged()), paidBy: 'the shop\'s facilitator' }; } catch { return null; } };
  async function go(item, o) {
    const before = await snapshot(); let sent = false;
    let p; try { p = await buyWith(session, shopUrl(item), { ...o, known: known(), onStep: (k) => { if (k === 'signed') { sent = true; onSigned(item); } } }); } catch (e) { throw Object.assign(e, { maybeSent: sent }); }
    const t = p.offer, paid = p.outcome === 'paid';
    return { simulated: false, outcome: p.outcome, name: p.name ?? null, code: p.code ?? null, why: p.why ?? p.message ?? null, symbol: t.symbol, amount: t.amount, to: t.requirement.payTo, hash: p.hash ?? null, networkFee: paid ? await feeOf(p.hash) : null, fundsMoved: paid ? true : p.outcome === 'refused' ? false : null, before, after: await snapshot(), data: p.data, x402: p.x402 };
  }
  return {
    kind: 'testnet', snapshot, terms,
    offers: () => Promise.all(TESTNET_ITEMS.map(async (item) => { const r = await fetchImpl(shopUrl(item)), o = await readPaymentRequired(r.clone(), session.contracts); const b = await r.json().catch(() => ({})); return { item, merchantDescription: String(b.resource?.description ?? '').slice(0, 200), price: `${o.amount} ${o.symbol}`, payTo: o.requirement.payTo }; })),
    evaluate: async (agent, item) => { const t = await terms(item), r = simulateAgentPayment(await session.readAgent(rules[agent]), { token: t.token, to: t.to, amount: t.amount }); return { decision: r.decision, name: r.error ?? null, why: r.why }; },
    buy: (agent, item) => go(item, { by: rules[agent] }),
    /** The SDK compares payee, amount, token and address of the approval with the shop's new offer before the owner keys sign. */
    ownerBuy: (item, agreed) => go(item, { by: 'owner', approved: session.requestApproval({ ruleId: rules[agreed.agent], symbol: agreed.symbol, to: agreed.to, amount: agreed.amount, reason: agreed.refusedBecause, x402: shopUrl(item) }) }),
    suspend: () => session.suspend(), resume: () => session.resume(), revoke: (agent) => session.revoke(rules[agent]),
  };
}
