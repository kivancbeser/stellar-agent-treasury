// An app that runs several agents on one treasury: they share purchases, and larger payments wait for the owner. Offline, no key.
// Your model would make the `call(tool, input)` calls. Here they are written out, so this file needs no API provider: no AI is involved.
import { readFileSync } from 'node:fs';
import { createSimulation } from '../../web/agent/simulation.js';
import { createRegistry } from '../../web/agent/registry.js';
import { createDesk } from '../../web/agent/desk.js';

const snapshot = JSON.parse(readFileSync(new URL('../../web/agent/snapshot.json', import.meta.url), 'utf8'));
const treasury = createSimulation({ snapshot }); // the SDK's model of the contract; testnet-backend.js has the same methods with real contracts
const registry = createRegistry({ treasury: treasury.account(), task: 'task-1' }); // one per treasury and task: what one agent bought, the other may reuse
const agent = (name) => createDesk({ backend: treasury, agent: name, registry, run: 'task-1', waitMs: 50, onEvent: (e) => { if (e.layer === 'owner') console.log(`   [${e.agent}] ${e.event}: ${e.item}`); } });
const research = agent('research'), operations = agent('operations');
const call = async (desk, tool, input) => JSON.parse((await desk.call(tool, input)).content);

console.log('1. An agent buys alone');
const bought = await call(research, 'buy', { item: 'market-hour', reason: 'hourly prices for the report' });
console.log(`   research: ${bought.outcome}, from its own budget`);

console.log('2. The other agent needs the same data');
const reused = await call(operations, 'buy', { item: 'market-hour', reason: 'the same prices' });
console.log(`   operations: ${reused.outcome}, paid nothing`);

console.log('3. A larger payment waits for the owner');
const request = await call(research, 'ask_owner', { item: 'market-day', reason: 'the comparison needs a full day' });
console.log(`   request ${request.state}. Nothing is paid yet`);
const [open] = research.requests(); // show this to a person; the agents have no tool that approves
await research.decide(open.id, 'approve');
console.log(`   after the owner's decision: ${(await call(research, 'approval_status', { id: open.id })).state}`);

const end = await treasury.snapshot(), paid = [...research.results, ...operations.results].filter((r) => r.fundsMoved);
console.log(`4. Accounts\n   payments: ${paid.length}. Shared budget left: $${end.shared.leftUsd} of $${end.shared.limitUsd}`);
process.exitCode = paid.length === 2 && operations.results.length === 0 ? 0 : 1;
