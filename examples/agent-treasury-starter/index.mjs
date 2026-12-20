// Two agents, one shared budget, no network and no key. The answers come from the SDK's model of the agent-policy contract.
import { createSimulation } from '../../web/agent/simulation.js';
import { load } from './config.mjs';

const config = load(), treasury = createSimulation({ config });
const show = (what, r) => console.log(`${what}: ${r.outcome === 'confirmed' ? 'paid' : `refused (${r.name})`}. Shared budget left: $${r.after.shared.leftUsd}`);
const pay = (agent, to, amount) => treasury.pay(agent, { to, amount, symbol: 'USDC' });
const [shop] = config.agents.research.payees, [ops] = config.agents.operations.payees;

show('1. Research pays an approved shop', await pay('research', shop, '1'));
show('2. Research pays somebody else   ', await pay('research', ops, '1'));
show('3. Operations pays its provider  ', await pay('operations', ops, '1'));
// $1 of the shared budget is left and each agent still has $1 of its own. Both ask at the same time.
const both = await Promise.all([pay('research', shop, '1'), pay('operations', ops, '1')]);
show('4. Research asks for the last $1 ', both[0]);
show('5. Operations asks for it as well', both[1]);
const owner = await treasury.ownerPay({ to: ops, amount: '1', symbol: 'USDC' });
console.log(`6. The owner approves that one payment: ${owner.outcome === 'confirmed' ? 'paid' : 'not paid'}. Shared budget left: $${owner.after.shared.leftUsd}, unchanged: ${owner.after.shared.leftUsd === owner.before.shared.leftUsd}`);
