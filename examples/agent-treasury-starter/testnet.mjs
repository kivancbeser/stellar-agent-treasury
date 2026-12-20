// The same idea on Stellar testnet: real contracts, throwaway keys, test XLM from Friendbot. About one minute.
//   E2E_TESTNET_WRITE=1 node testnet.mjs
import { AgentSession } from '../../sdk/src/index.js';
import { PAYEES } from '../../web/agent/simulation.js';
if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }

const session = new AgentSession(); // keys are made in memory and are gone when this process ends
await session.create({ startXlm: 20 });
await session.enableEmergency(); // a rule that can stop agents and can never pay
const limits = (recipient) => ({ symbols: ['XLM'], maxPerTxUnits: 1, maxPerTxUsd: '1', dailyLimitUsd: '2', poolLimitUsd: '3', recipients: [recipient], lifetimeSeconds: 3600 });
const research = await session.addAgent('research', limits(PAYEES.shop));
await session.addAgent('operations', limits(PAYEES.ops));

const show = (what, r) => console.log(`${what}: ${r.outcome}${r.name ? ` (${r.name}, contract error ${r.code})` : ''}${r.hash ? ` https://stellar.expert/explorer/testnet/tx/${r.hash}` : ''}`);
show('approved shop   ', await session.agentPay(research.ruleId, { to: PAYEES.shop, amount: '0.5' }));
show('unknown address ', await session.agentPay(research.ruleId, { to: PAYEES.unlisted, amount: '0.5' }));
show('above the limit ', await session.agentPay(research.ruleId, { to: PAYEES.shop, amount: '1.5' }));
show('all agents stop ', await session.suspend());
show('after the stop  ', await session.agentPay(research.ruleId, { to: PAYEES.shop, amount: '0.5' }));
