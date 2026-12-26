// Two agents, their limits and one shared budget: the settings, the answer to a payment, and code that uses them.
// Pure. The answer comes from the SDK's simulateAgentPayment, the settings are checked by its validateAgentConfig, and the code
// uses exported SDK functions only: scripts/test-policy-code.mjs runs both examples for several settings.
import { SESSION_TESTNET, simulateAgentPayment, validateAgentConfig } from '../sdk/src/index.js';

const USDC = SESSION_TESTNET.tokens.USDC, HOUR = 3600;
export const TEST_SHOP = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA'; // this site's testnet data shop
const ELSEWHERE = 'GAEFCNIMNRUMSH462SVZGQHNEL44OGCZPJ6YC6PXA3Z3B7ZYEXWYDY3N';
/** An address that is not the approved merchant, whatever merchant the visitor typed. */
export const otherAddress = (c) => (c.merchant === ELSEWHERE ? TEST_SHOP : ELSEWHERE);
export const START = Object.freeze({ shared: '10', merchant: TEST_SHOP, agents: [{ name: 'research', perPayment: '5', daily: '8' }, { name: 'operations', perPayment: '2', daily: '6' }] });
const money = (v) => /^\d{1,6}(\.\d{1,7})?$/.test(v) && Number(v) > 0;

/** The limits argument of AgentSession.addAgent() for one agent. */
export const limitsOf = (c, a) => ({ symbols: ['USDC'], maxPerTxUnits: a.perPayment, dailyUnits: a.daily, maxPerTxUsd: a.perPayment, dailyLimitUsd: a.daily, poolLimitUsd: c.shared, recipients: [c.merchant], lifetimeSeconds: 24 * HOUR });
/** What is wrong with the settings, in words. Empty: they can be used. */
export function problemsOf(c) {
  const p = [];
  if (!/^[GC][A-Z2-7]{55}$/.test(c.merchant)) p.push('Merchant: a Stellar address, G… or C…, 56 characters');
  if (!money(c.shared)) p.push('Shared budget: an amount above zero');
  if (c.agents[0].name === c.agents[1].name) p.push('The two agents need different names');
  for (const a of c.agents) {
    if (!/^[a-z][a-z0-9-]{0,18}$/.test(a.name)) { p.push('Name: small letters, digits and hyphens, at most 19'); continue; }
    if (!money(a.perPayment) || !money(a.daily)) { p.push(`${a.name}: amounts above zero`); continue; }
    if (p.length) continue;
    const l = limitsOf(c, a), now = Math.floor(Date.now() / 1000);
    p.push(...validateAgentConfig({ tokens: [{ token: USDC.token, symbol: 'USDC', maxPerTxUnits: l.maxPerTxUnits, dailyUnits: l.dailyUnits, priceBandUsd: USDC.band }], recipients: l.recipients, maxPerTxUsd: l.maxPerTxUsd, dailyLimitUsd: l.dailyLimitUsd, poolLimitUsd: l.poolLimitUsd, expiresAt: now + l.lifetimeSeconds }, now).map((x) => `${a.name}: ${x}`));
  }
  return [...new Set(p)];
}
const sum = (a, b) => String(Math.round((Number(a) + Number(b)) * 1e7) / 1e7);
/** One payment of agent `i`. `spent`: what each agent has spent in the last 24 hours. */
export function decide(c, spent, { agent: i, amount, to = c.merchant }) {
  const now = Math.floor(Date.now() / 1000), a = c.agents[i];
  return simulateAgentPayment({ now, suspended: false, agent: { revoked: false, expiresAt: now + HOUR, maxPerTxUsd: a.perPayment, dailyLimitUsd: a.daily, spentUsd24h: spent[i], recipients: [c.merchant],
    tokens: { USDC: { symbol: 'USDC', decimals: 7, maxPerTxUnits: a.perPayment, dailyUnits: a.daily, spentUnits24h: spent[i], priceBandUsd: USDC.band } } }, pool: { limitUsd: c.shared, spentUsd24h: sum(...spent) }, prices: { USDC: { price: '1', timestamp: now } } }, { token: 'USDC', to, amount });
}
export const afterPayment = (spent, i, amount) => spent.map((s, k) => (k === i ? sum(s, amount) : s));

const q = (v) => `'${v}'`;
export function offlineCode(c, spent, { agent: i, amount, to = c.merchant }) {
  const a = c.agents[i];
  return `import { simulateAgentPayment } from 'hybrid-pq-signer-sdk';

const now = Math.floor(Date.now() / 1000), merchant = ${q(c.merchant)};
const usdc = { symbol: 'USDC', decimals: 7, maxPerTxUnits: ${q(a.perPayment)}, dailyUnits: ${q(a.daily)},
  spentUnits24h: ${q(spent[i])}, priceBandUsd: ${`['${USDC.band.join("', '")}']`} };
const state = {
  now, suspended: false,
  // the limits of ${a.name}, then the budget of both agents together
  agent: { revoked: false, expiresAt: now + 3600, maxPerTxUsd: ${q(a.perPayment)}, dailyLimitUsd: ${q(a.daily)},
    spentUsd24h: ${q(spent[i])}, recipients: [merchant], tokens: { usdc } },
  pool: { limitUsd: ${q(c.shared)}, spentUsd24h: ${q(sum(...spent))} },
  prices: { usdc: { price: '1', timestamp: now } },
};
const r = simulateAgentPayment(state, { token: 'usdc', to: ${to === c.merchant ? 'merchant' : q(to)}, amount: ${q(amount)} });
console.log(r.decision, r.error ?? 'none');`;
}
const VARS = ['firstAgent', 'secondAgent']; // fixed: a name such as "class" or "session" would not work as a variable
const agentText = (a, i) => `const ${VARS[i]} = await session.addAgent(${q(a.name)}, { ...shared,
  maxPerTxUnits: ${q(a.perPayment)}, dailyUnits: ${q(a.daily)}, maxPerTxUsd: ${q(a.perPayment)}, dailyLimitUsd: ${q(a.daily)} });`;
const TEST_FUNDS = '20'; // USDC that the testnet example puts into the new treasury
/** How the testnet example differs from the answer on the page, in words. */
export function testnetNotes(c, spent, pay) {
  const total = sum(...spent), empty = ['0', '0'], differs = Number(total) > 0 && decide(c, spent, pay).error !== decide(c, empty, pay).error;
  return ['It creates a new treasury, so nothing has been spent and both budgets are full.',
    ...(Number(total) > 0 ? [`The $${total} you counted here is not part of it${differs ? ', so its answer can differ from the one above' : ''}.`] : []),
    `The treasury holds ${TEST_FUNDS} test USDC, and the contract uses the oracle's price. This page looks at no balance and counts 1 USDC as $1.`];
}
export function testnetCode(c, { agent: i, amount, to = c.merchant }) {
  return `import { AgentSession, agentRefusalAdvice, buyTestnetUsdc, throwawayAccount } from 'hybrid-pq-signer-sdk';

const merchant = ${q(c.merchant)};
const session = new AgentSession();          // owner and agent keys, in memory only
await session.create({ startXlm: 50 });      // a smart account on testnet, paid by Friendbot

const buyer = await throwawayAccount();      // test USDC from the testnet exchange
await buyTestnetUsdc(buyer, '${TEST_FUNDS}');
await new AgentSession({ state: { feePayer: buyer.secret() } })
  .fundToken({ symbol: 'USDC', to: session.account, amount: '${TEST_FUNDS}' });

// A new treasury: nothing has been spent from it, so both budgets are full.
const shared = { symbols: ['USDC'], recipients: [merchant], poolLimitUsd: ${q(c.shared)}, lifetimeSeconds: 86400 };
${c.agents.map(agentText).join('\n')}

const payment = { symbol: 'USDC', to: ${to === c.merchant ? 'merchant' : q(to)}, amount: ${q(amount)} };
const r = await session.agentPay(${VARS[i]}.ruleId, payment);
console.log(r.outcome, r.hash ?? r.name);    // confirmed | refused | failed-on-chain

if (r.outcome === 'refused' && agentRefusalAdvice(r.name).human) {
  const request = session.requestApproval({ ...payment, ruleId: ${VARS[i]}.ruleId, reason: 'why it is needed' });
  console.log('Ask a person about', request); // after a yes: await session.approve(request)
}`;
}
