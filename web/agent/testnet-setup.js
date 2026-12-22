// Creates a throwaway agent treasury on Stellar TESTNET: smart account, test money, two agents with one shared budget.
// All keys are made here and stay with the caller's `state` (the page keeps it in this tab's session storage). They are worth nothing.
// Every step looks at the ledger before it acts, so an interrupted set-up can be continued instead of started again.
import { AgentSession, buyTestnetUsdc, parseAmount, throwawayAccount } from '../../sdk/src/index.js';
import { TESTNET_PAYEES } from './testnet-backend.js';

export const LIVE = { usdc: '40', xlm: 50, shared: '12', daily: '8', perPayment: '5', hours: 72 };
const AGENTS = { research: [TESTNET_PAYEES.shop], operations: [TESTNET_PAYEES.ops] };
export const STEPS = ['Smart account with two owner keys', 'Stop switch', `${LIVE.usdc} USDC from the testnet exchange`, 'Research Agent and its limits', 'Operations Agent and its limits', 'Agents\' records kept for 30 days, paid now instead of in their first payment'];
export const isReady = (state) => !!state?.session?.account && state.session.emergencyRuleId != null && state.session.agents?.length === 2 && !!state.funded;

/**
 * state = { session, payer, funded, txs } and is changed in place; save() is called after every step. onStep(index, 'now' | 'done').
 * owner = { passkey, factory } makes a real passkey the owner's first factor (owner-passkey.js); without it the first factor is a
 * disposable software key. The choice is made when the account is created and cannot change afterwards.
 */
export async function setUpTreasury({ state = {}, save = () => {}, onStep = () => {}, owner = null } = {}) {
  const s = new AgentSession({ state: state.session?.account ? state.session : {} }); state.txs ??= [];
  if (owner?.factory) s.passkeyFactory = owner.factory;
  const tx = (what, hash) => { if (hash) state.txs.push({ what, hash }); if (s.account) state.session = s.toJSON(); save(); };
  const step = async (i, done, fn) => { if (!done) { onStep(i, 'now'); await fn(); tx(); } onStep(i, 'done'); };
  // A second account with two jobs: it buys the USDC, and it pays the network fee of one agent when both pay at the same moment.
  const second = (async () => { const key = await throwawayAccount(state.payer); state.payer = key.secret(); save(); if (!state.funded) tx('bought USDC with test XLM on the testnet exchange', (await buyTestnetUsdc(key, LIVE.usdc)).hash); return key; })();
  second.catch(() => {}); // runs next to the steps below; its failure is reported in step 3
  await step(0, !!s.account, async () => { const r = await s.create({ startXlm: LIVE.xlm, ...(owner?.passkey ? { ownerKind: 'passkey', passkey: owner.passkey } : {}) }); tx('created the smart account', r.deployHash); tx(`moved ${LIVE.xlm} test XLM into it`, r.fundHash); });
  await step(1, s.state.emergencyRuleId != null, async () => tx('enabled the stop switch', (await s.enableEmergency()).hash));
  await step(2, !!state.funded, async () => {
    const key = await second;
    if (parseAmount(await s.balance('USDC')) < parseAmount(LIVE.usdc)) tx(`moved ${LIVE.usdc} USDC into the treasury`, (await new AgentSession({ state: { feePayer: key.secret() } }).fundToken({ symbol: 'USDC', to: s.account, amount: LIVE.usdc })).hash);
    state.funded = true;
  });
  const limits = (recipients) => ({ symbols: ['USDC', 'XLM'], maxPerTxUnits: 1000, dailyUnits: 1000, maxPerTxUsd: LIVE.perPayment, dailyLimitUsd: LIVE.daily, poolLimitUsd: LIVE.shared, recipients, lifetimeSeconds: LIVE.hours * 3600 });
  for (const [i, [name, to]] of Object.entries(AGENTS).entries()) await step(3 + i, s.state.agents.some((a) => a.name === name), async () => tx(`added the ${name} agent`, (await s.addAgent(name, limits(to))).hash));
  // agent-policy v7 extends an agent's records to 30 days in its first payment, and that rent can exceed a facilitator's fee limit
  // (22 December 2026). Paid here once by the fee account instead; the first payment then finds 30 days left. See sdk/src/ttl.js.
  await step(5, !!state.kept, async () => { for (const a of s.state.agents) { const r = await s.keepAgentRecordsAlive(a.ruleId, { send: true }); tx(`kept the ${a.name} agent's ${r.sent.entries} records for 30 days (${(r.sent.feeStroops / 1e7).toFixed(4)} XLM of rent, paid by the fee account)`, r.sent.hash); } state.kept = true; });
  return { session: s, secondPayer: await second, rules: Object.fromEntries(s.state.agents.map((a) => [a.name, a.ruleId])) };
}
