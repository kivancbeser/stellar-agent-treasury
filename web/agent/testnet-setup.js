// Creates a throwaway agent treasury on Stellar TESTNET: smart account, test money, two agents with one shared budget.
// All keys are made here and stay with the caller's `state` (the page keeps it in this tab's session storage). They are worth nothing.
// Every step looks at the ledger before it acts, so an interrupted set-up can be continued instead of started again.
import { AGENT_TESTNET, AgentSession, SESSION_TESTNET, buyTestnetUsdc, parseAmount, throwawayAccount } from '../../sdk/src/index.js';
import { TESTNET_PAYEES } from './testnet-backend.js';
import { agentLimits, describeSetup, fixedOf, planSetup, setupCalls, verifySetup } from './setup-terms.js';

export const LIVE = { usdc: '40', xlm: 50, shared: '12', daily: '8', perPayment: '5', hours: 72 };
export const AGENTS = { research: [TESTNET_PAYEES.shop], operations: [TESTNET_PAYEES.ops] };
export const STEPS = ['Smart account with two owner keys', 'Stop switch', `${LIVE.usdc} USDC from the testnet exchange`, 'Research Agent and its limits', 'Operations Agent and its limits', 'The rules on the ledger are the ones you approved', 'Agents\' records kept for 30 days, paid now instead of in their first payment'];
export const isReady = (state) => !!state?.session?.account && state.session.emergencyRuleId != null && state.session.agents?.length === 2 && !!state.xlm && !!state.funded && !!state.verified?.ok && !!state.kept;

/**
 * state = { session, payer, funded, txs } and is changed in place; save() is called after every step. onStep(index, 'now' | 'done').
 * owner = { passkey, factory } makes a real passkey the owner's first factor (owner-passkey.js); without it the first factor is a
 * disposable software key. The choice is made when the account is created and cannot change afterwards.
 * policyVersion: 7 is the default. 8 is EXPERIMENTAL and used only when asked for by name (docs/full-orbit/V8-READINESS.md); it counts
 * for a new account only: an existing one keeps the policy it was made with.
 * approve({ terms, calls }) is asked once the account exists and before any rule is signed: `terms` is decoded from the exact `calls`.
 * Anything but true stops the set-up. Without it the caller (a script) approves by calling. The plan is fixed once and reused on a retry.
 */
export async function setUpTreasury({ state = {}, save = () => {}, onStep = () => {}, owner = null, policyVersion = 7, approve = null } = {}) {
  if (![7, 8].includes(policyVersion)) throw new Error('agent-policy 7 or 8');
  const contracts = { ...SESSION_TESTNET, ...AGENT_TESTNET, ...(policyVersion === 8 ? { agentPolicy: AGENT_TESTNET.agentPolicyV8 } : {}) };
  const s = new AgentSession({ contracts, state: state.session?.account ? state.session : {} }); state.txs ??= [];
  if (owner?.factory) s.passkeyFactory = owner.factory;
  const tx = (what, hash) => { if (hash) state.txs.push({ what, hash }); if (s.account) state.session = s.toJSON(); save(); };
  const step = async (i, done, fn) => { if (!done) { onStep(i, 'now'); await fn(); tx(); } onStep(i, 'done'); };
  // A second account with two jobs: it buys the USDC, and it pays the network fee of one agent when both pay at the same moment.
  const second = (async () => { const key = await throwawayAccount(state.payer); state.payer = key.secret(); save(); if (!state.funded) tx('bought USDC with test XLM on the testnet exchange', (await buyTestnetUsdc(key, LIVE.usdc)).hash); return key; })();
  second.catch(() => {}); // runs next to the steps below; its failure is reported in step 3
  // Two transactions: when the second one fails, the account exists and a retry must still move the XLM. The balance decides, so it moves once.
  await step(0, !!s.account && !!state.xlm, async () => {
    if (!s.account) { const r = await s.create({ startXlm: 0, ...(owner?.passkey ? { ownerKind: 'passkey', passkey: owner.passkey } : {}) }); tx('created the smart account', r.deployHash); }
    if (parseAmount(await s.balance('XLM')) < parseAmount(String(LIVE.xlm))) tx(`moved ${LIVE.xlm} test XLM into it`, (await s.fundToken({ symbol: 'XLM', to: s.account, amount: String(LIVE.xlm) })).hash);
    state.xlm = true;
  });
  const limits = { symbols: ['USDC', 'XLM'], maxPerTxUnits: 1000, dailyUnits: 1000, maxPerTxUsd: LIVE.perPayment, dailyLimitUsd: LIVE.daily, poolLimitUsd: LIVE.shared, lifetimeSeconds: LIVE.hours * 3600 };
  if (!state.plan) { state.plan = planSetup({ agents: AGENTS, limits, ledger: (await s.client.server.getLatestLedger()).sequence }); save(); }
  const calls = setupCalls(s, state.plan), made = (c) => (c.what === 'stop' ? s.state.emergencyRuleId != null : s.state.agents.some((a) => a.name === c.what)), open = calls.filter((c) => !made(c));
  if (open.length && approve && await approve({ terms: describeSetup(calls), calls: open }) !== true) throw Object.assign(new Error('You did not approve the settings. No rule was signed.'), { code: 'setup-declined' });
  await step(1, s.state.emergencyRuleId != null, async () => tx('enabled the stop switch', (await s.enableEmergency()).hash));
  await step(2, !!state.funded, async () => {
    const key = await second;
    if (parseAmount(await s.balance('USDC')) < parseAmount(LIVE.usdc)) tx(`moved ${LIVE.usdc} USDC into the treasury`, (await new AgentSession({ state: { feePayer: key.secret() } }).fundToken({ symbol: 'USDC', to: s.account, amount: LIVE.usdc })).hash);
    state.funded = true;
  });
  for (const [i, a] of state.plan.agents.entries()) await step(3 + i, s.state.agents.some((x) => x.name === a.name), async () => tx(`added the ${a.name} agent`, (await s.addAgent(a.name, agentLimits(state.plan, a), null, fixedOf(state.plan, a))).hash));
  await step(5, !!state.verified?.ok, async () => {
    state.verified = await verifySetup(s, calls); const bad = state.verified.checks.filter((c) => !c.ok);
    if (bad.length) { save(); throw Object.assign(new Error(`The ledger does not match what you approved: ${bad.map((c) => c.what).join('; ')}. Do not use this treasury.`), { code: 'SETUP_MISMATCH' }); }
  });
  // agent-policy v7 extends an agent's records to 30 days in its first payment, and that rent can exceed a facilitator's fee limit
  // (22 December 2026). Paid here once by the fee account instead; the first payment then finds 30 days left. See sdk/src/ttl.js.
  await step(6, !!state.kept, async () => { for (const a of s.state.agents) { const r = await s.keepAgentRecordsAlive(a.ruleId, { lifeDays: Math.ceil(LIVE.hours / 24), send: true }); tx(`kept the ${a.name} agent's ${r.sent.entries} records live (${(r.sent.feeStroops / 1e7).toFixed(4)} XLM of rent, paid by the fee account)`, r.sent.hash); } state.kept = true; });
  return { session: s, secondPayer: await second, rules: Object.fromEntries(s.state.agents.map((a) => [a.name, a.ruleId])) };
}
