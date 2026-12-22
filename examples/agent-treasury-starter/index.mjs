// Two agents, one shared budget, no network and no key. The answers come from the SDK's model of the agent-policy contract
// (simulateAgentPayment). Nothing here is a transaction. testnet.mjs does the same with real contracts.
import { agentRefusalAdvice } from '../../sdk/src/index.js';
import { createSimulation } from '../../web/agent/simulation.js';
import { load } from './config.mjs';

const config = load(), treasury = createSimulation({ config }), payments = [];
const [shop] = config.agents.research.payees, [ops] = config.agents.operations.payees;
const log = (what, r) => { payments.push(r); console.log(`   ${what}: ${r.outcome === 'confirmed' ? 'paid' : `refused, ${r.name}`}. Shared budget left: $${r.after.shared.leftUsd}`); return r; };
const pay = async (what, agent, to, amount) => log(what, { agent, ...await treasury.pay(agent, { to, amount, symbol: 'USDC' }) });

console.log(`1. Limits\n   both agents together: $${config.shared} in 24 hours`);
for (const [name, a] of Object.entries(config.agents)) console.log(`   ${name}: $${a.perPayment} per payment, $${a.daily} in 24 hours, approved payees: ${a.payees.length}`);

console.log('2. Allowed and blocked purchases');
await pay('research buys from its shop', 'research', shop, '1');
await pay('research pays somebody else', 'research', ops, '1');
await pay('operations pays its provider', 'operations', ops, '1');

console.log('3. Both ask for 1 USDC at the same time');
const both = await Promise.all([pay('research', 'research', shop, '1'), pay('operations', 'operations', ops, '1')]), refused = both.find((r) => r.outcome === 'refused');

if (refused) {
  console.log('4. The owner reviews the refused payment');
  const request = Object.freeze({ to: refused.to, amount: refused.amount, symbol: refused.symbol }), advice = agentRefusalAdvice(refused.name); // exactly this payment, nothing wider
  console.log(`   ${refused.agent} asks for ${request.amount} ${request.symbol} to ${request.to.slice(0, 6)}…\n   refused because: ${advice.text}\n   can the owner approve it: ${advice.human ? 'yes' : 'no'}`);
  if (advice.human) log('the owner approves this one', { agent: refused.agent, ...await treasury.ownerPay(request) });
} else console.log('4. Nothing for the owner to review: your limits allowed both');

console.log('5. Financial summary');
const paid = payments.filter((p) => p.fundsMoved), total = (by) => paid.filter((p) => p.authorizedBy === by).reduce((n, p) => n + Number(p.amount), 0), end = await treasury.snapshot();
console.log(`   paid by agents: ${total('agent')} USDC, by the owner: ${total('owner')} USDC, refused requests: ${payments.length - paid.length}`);
console.log(`   balance: ${config.balances.USDC} USDC before, ${end.balances.USDC} now. Shared budget used: $${end.shared.spentUsd} of $${end.shared.limitUsd}`);
const right = Number(config.balances.USDC) - total('agent') - total('owner') === Number(end.balances.USDC) && total('agent') === Number(end.shared.spentUsd);
console.log(`   each payment counted once, the owner's outside the shared budget: ${right ? 'yes' : 'NO'}`);
process.exitCode = right ? 0 : 1;
