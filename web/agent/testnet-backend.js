// The same treasury on Stellar testnet: an AgentSession signs, the contracts decide, a real x402 shop settles.
// Same shape as createSimulation(). Every answer here comes from a contract or from the ledger, and says which (`evidence`):
//   contract-simulation   the contracts refused the signed call in a simulation, so nothing was sent
//   ledger                confirmed in a ledger            ledger-failed   in a ledger, but it failed: no payment, only a network fee
//   open                  sent or signed, and not answered yet    not-accepted    the network rejected it at the door
import { checkOutcome, isOpen, purchase, resolveDeclined, settleUnknown } from '../reconcile.js';
import { agentRefusalAdvice, formatAmount, parseAmount, readPaymentRequired, simulateAgentPayment } from '../../sdk/src/index.js';

/** Payees that can receive testnet USDC. The keys of `shop` and `unlisted` were discarded. */
export const TESTNET_PAYEES = { shop: 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA', ops: 'GAAE63C7RHBHBY7LFLM7GQRIPZMY2YIWWQBVOXFVFSZ2VOBNXL2N43CF', unlisted: 'GD4Z7WPCVFVKSYV4LR375ZTILNJZ7S7W3EDJ6CQZWGYHKM75IBFI7TQW' };
export const TESTNET_ITEMS = ['market-hour-usdc', 'market-day-usdc', 'market-mirror-usdc', 'network-report-usdc', 'network-health'];
//   fee-estimate          not sent: the fee estimated from the simulation was above the shop's limit
//   ledger-expired        the shop declined, the signature expired and the ledger shows no transfer (lapsed)
export const evidenceOf = (r) => (r.outcome === 'not-sent' && r.name === 'FeeAboveShopLimit' ? 'fee-estimate' : { refused: 'contract-simulation', confirmed: 'ledger', paid: 'ledger', 'failed-on-chain': 'ledger-failed', 'not-sent': 'not-accepted', lapsed: 'ledger-expired' }[r.outcome] ?? 'open');
const isPaid = (r) => ['confirmed', 'paid'].includes(r.outcome), moved = (r) => (isPaid(r) ? true : ['refused', 'failed-on-chain', 'not-sent', 'lapsed'].includes(r.outcome) ? false : null);

/** A shop that never answers must not hold a run forever. After a signed payment, a timeout is an open outcome: it is looked up on the ledger and never sent again. */
export const SHOP_TIMEOUT_MS = 75_000;
const shopFetch = (url, o = {}) => fetch(url, { signal: AbortSignal.timeout(SHOP_TIMEOUT_MS), ...o });

export function createTestnetBackend({ session, rules, items = TESTNET_ITEMS, secondPayer = null, journal = null, shopUrl = (item) => `${location.origin}/api/x402?item=${item}`, buyWith = purchase, fetchImpl = shopFetch, known = () => [], id = () => crypto.randomUUID(), settleWait = {} }) {
  const offer = async (item) => { if (!items.includes(item)) throw new Error('This item is not on sale.'); return readPaymentRequired(await fetchImpl(shopUrl(item)), session.contracts); };
  const terms = async (item) => { const o = await offer(item); return { to: o.requirement.payTo, symbol: o.symbol, amount: o.amount, token: o.requirement.asset, units: String(o.requirement.amount) }; };
  const left = (a, b) => { const x = parseAmount(String(a)) - parseAmount(String(b)); return formatAmount(x > 0n ? x : 0n); };
  async function snapshot() {
    const st = await Promise.all(Object.entries(rules).map(async ([k, rule]) => [k, await session.readAgent(rule)])), one = st[0][1];
    const [XLM, USDC] = await Promise.all(['XLM', 'USDC'].map((s) => session.balance(s)));
    return { kind: 'testnet', suspended: one.suspended, balances: { XLM, USDC }, shared: { limitUsd: one.pool.limitUsd, spentUsd: one.pool.spentUsd24h, leftUsd: left(one.pool.limitUsd, one.pool.spentUsd24h) },
      agents: Object.fromEntries(st.map(([k, x]) => [k, { perPaymentUsd: x.agent.maxPerTxUsd, dailyUsd: x.agent.dailyLimitUsd, spentUsd: x.agent.spentUsd24h, leftUsd: left(x.agent.dailyLimitUsd, x.agent.spentUsd24h), payees: x.agent.recipients, revoked: x.agent.revoked }])) };
  }
  /** The budgets after a payment. When they cannot be read the payment still stands: it must not be reported as failed or not sent. */
  const afterwards = () => snapshot().catch(() => null);
  /** Who pays the fee of an x402 payment: the shop's facilitator, not the treasury. Read from the ledger, or left out. */
  const feeOf = async (hash) => { try { return { stroops: Number((await session.client.server.getTransaction(hash)).resultXdr.feeCharged()), paidBy: 'the shop\'s facilitator' }; } catch { return null; } };
  async function go(item, o, note = () => {}, progress = () => {}) {
    const before = await snapshot(); let sent = false, trace = null;
    let p; try {
      p = await buyWith(session, shopUrl(item), { ...o, fetchImpl, known: known(), onStep: (k, t, f) => {
        if (k === '402' && f?.requirement) trace = { asset: f.requirement.asset, payTo: f.requirement.payTo, amount: String(f.requirement.amount) };
        if (k === 'signed') { sent = true; note({ x402: { ...trace, ...(f?.expiresLedger > 0 ? { fromLedger: f.fromLedger, expiresLedger: f.expiresLedger } : {}) } }); } // written down before the shop gets the signature
      } });
    } catch (e) { throw Object.assign(e, { maybeSent: sent }); }
    if (p.outcome === 'declined') p = await resolveDeclined(session, p, { known: known(), onWait: (why) => progress('waiting for the ledger', { why }), ...settleWait });
    const t = p.offer, paid = isPaid(p);
    return { simulated: false, evidence: evidenceOf(p), outcome: p.outcome, name: p.name ?? null, code: p.code ?? null, why: p.why ?? p.message ?? null, symbol: t.symbol, amount: t.amount, to: t.requirement.payTo, hash: p.hash ?? null, networkFee: paid ? await feeOf(p.hash) : null, feeEstimate: p.fee ?? null, fundsMoved: moved(p), before, after: await afterwards(), data: p.data, x402: p.x402 };
  }

  // ---- direct payments (no shop), used by the policy challenge
  const base = (p) => ({ simulated: false, symbol: p.symbol, amount: p.amount, to: p.to });
  const result = (p, r, before) => { const s = settleUnknown(r); return { ...base(p), outcome: s.outcome, evidence: evidenceOf(s), name: s.name ?? null, code: s.code ?? null, why: s.why ?? null, hash: s.hash ?? null, ledger: s.ledger ?? null, networkFee: s.feeStroops >= 0 ? { stroops: s.feeStroops, paidBy: 'the treasury\'s fee account' } : null, needsHuman: ['refused', 'failed-on-chain'].includes(s.outcome) && agentRefusalAdvice(s.name).human, fundsMoved: moved(s), before }; };
  /** One payment per set of terms at a time, in all tabs. While its outcome is open, the same payment is not sent again. */
  const once = (by, agent, p, fn, run = id()) => (journal ? journal.once(`${by}:${agent}:${p.symbol}:${p.amount}:${p.to}`, fn, run, { agent, ...base(p), by }) : fn(() => {}));
  const lost = (e, hash) => { if (/^send failed/.test(e?.message ?? '')) return { outcome: 'not-sent', hash: null, why: 'The network did not accept the transaction.' }; return { outcome: 'unknown', hash, why: 'It was sent, but the connection failed before Stellar answered.' }; };
  async function sendPrepared(x, note) { if (x.refused) return x.refused; note({ hash: x.hash }); try { return await x.send(); } catch (e) { return lost(e, x.hash); } }
  async function pay(agent, p) {
    const before = await snapshot();
    const r = await once('pay', agent, p, async (note) => result(p, await sendPrepared(await session.prepareAgentPay(rules[agent], p), note), before));
    return { ...r, after: await afterwards() };
  }
  /**
   * Two agents ask at the same moment. Both payments are signed and accepted by the contracts in a simulation first, against the same
   * ledger state. Then both are sent together, each with its own fee account, and the ledger decides. Nothing here picks a winner.
   */
  async function race(asks) {
    const before = await snapshot(), payers = [session.feePayer, secondPayer];
    const ready = await Promise.all(asks.map((a, i) => session.prepareAgentPay(rules[a.agent], { ...a, feePayer: payers[i] })));
    const r = await Promise.all(asks.map((a, i) => once('pay', a.agent, a, async (note) => result(a, await sendPrepared(ready[i], note), before)).then((x) => ({ ...x, agent: a.agent, acceptedAlone: !ready[i].refused })))), after = await snapshot();
    return { before, after, results: r.map((x) => ({ ...x, after })) };
  }
  /** One exact payment with both owner keys. Only a button of the page calls this. `request` = the id shown to the owner: it pays once. */
  async function ownerPay(q) {
    const before = await snapshot(), p = { symbol: q.symbol, to: q.to, amount: q.amount };
    const request = session.requestApproval({ ruleId: rules[q.agent], ...p, reason: q.refusedBecause });
    const r = await once('owner', q.agent, p, async (note) => result(p, await sendPrepared(await session.prepareApproval(request), note), before), q.id);
    return { ...r, authorizedBy: 'owner', after: await afterwards() };
  }
  /** Looks at the ledger for one open journal entry. Sends nothing. Throws when the ledger cannot be read. */
  const settle = (key) => journal.settle(key, async (e) => {
    if (!e.hash && !e.x402) return { state: 'not-sent', why: 'It was never sent.' }; // both are written down before anything leaves the page
    const d = e.x402 ? { outcome: 'unverified-receipt', hash: e.hash, at: e.at, x402: e.x402 } : { outcome: 'unknown', hash: e.hash, at: e.at }, r = await checkOutcome(session, d, { known: known().filter((h) => h !== e.hash) });
    return r.open ? { why: r.why, at: e.at } : { state: r.outcome, hash: r.hash === undefined ? e.hash : r.hash, why: r.why };
  });
  return {
    kind: 'testnet', payees: TESTNET_PAYEES, snapshot, terms, pay, race, ownerPay, settle, open: () => journal?.open() ?? [], account: () => session.account,
    payeeName: (to) => ({ [TESTNET_PAYEES.shop]: 'Data shop', [TESTNET_PAYEES.ops]: 'Network health service' }[to] ?? null),
    /** The seller's licence for reuse, read from its offer (no payment). No licence stated: no reuse. */
    license: async (item) => { if (!items.includes(item)) return null; const b = await (await fetchImpl(shopUrl(item))).json().catch(() => ({})); const reuse = b?.extensions?.dataLicense?.reuse; return { reuse: typeof reuse === 'string' ? reuse.slice(0, 40) : 'none', source: 'merchant' }; },
    /** The highest network fee the shop pays for one payment, as its offer states it (stroops), or null. A free request. */
    feeLimit: async () => (await offer(items[0])).feeLimitStroops ?? null,
    offers: () => Promise.all(items.map(async (item) => { const r = await fetchImpl(shopUrl(item)), o = await readPaymentRequired(r.clone(), session.contracts); const b = await r.json().catch(() => ({})); return { item, merchantDescription: String(b.resource?.description ?? '').slice(0, 200), price: `${o.amount} ${o.symbol}`, payTo: o.requirement.payTo }; })),
    evaluate: async (agent, item) => { const t = await terms(item), r = simulateAgentPayment(await session.readAgent(rules[agent]), { token: t.token, to: t.to, amount: t.amount }); return { decision: r.decision, name: r.error ?? null, why: r.why }; },
    buy: (agent, item, note, progress) => go(item, { by: rules[agent] }, note, progress),
    /** The SDK compares payee, amount, token and address of the approval with the shop's new offer before the owner keys sign. */
    ownerBuy: (item, agreed, note, progress) => go(item, { by: 'owner', approved: session.requestApproval({ ruleId: rules[agreed.agent], symbol: agreed.symbol, to: agreed.to, amount: agreed.amount, reason: agreed.refusedBecause, x402: shopUrl(item) }) }, note, progress),
    suspend: () => session.suspend(), resume: () => session.resume(), revoke: (agent) => session.revoke(rules[agent]),
  };
}
