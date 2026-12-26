// The same work done twice: once with data sharing between the agents switched on, once with it off. A controlled SIMULATION.
// Nothing here knows a result. Both runs go through the parts the treasury itself uses: the desk (desk.js), the registry (registry.js)
// and the SDK's model of the contract (simulation.js). Only the registry's `sharing` switch differs. No model decides: both agents
// follow the same fixed steps, so that no other difference can enter.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';
import { CATALOGUE, PAYEES, createSimulation } from './simulation.js';
import { MAX_AGE_MS, REUSE_OK, createRegistry } from './registry.js';
import { createDesk } from './desk.js';

const ITEMS = ['market-hour', 'market-day'], ORDER = ['research', 'operations'], START = Date.UTC(2026, 11, 26, 12);
/** What a visitor may change, with its limits. The budgets are those of the recorded testnet treasury. */
export const LAB = Object.freeze({
  hourPrice: { min: 0.5, max: 5, step: 0.5, value: 2 }, dayPrice: { min: 1, max: 12, step: 1, value: 6 }, tasks: { min: 1, max: 4, step: 1, value: 1 },
  blocks: { none: 'Reuse is allowed', licence: 'The seller forbids reuse', age: 'The second agent asks 20 minutes later' }, budgets: { shared: '12', perPayment: '5', daily: '8', balance: '1000' },
});
const within = (v, r, name) => { const n = Number(v); if (!(n >= r.min && n <= r.max) || !Number.isInteger(n / r.step)) throw new Error(`${name}: ${r.min} to ${r.max}, in steps of ${r.step}`); return n; };

async function run({ snapshot, sharing, hourPrice, dayPrice, tasks, block }) {
  let clock = START; const now = () => clock, budget = { perPayment: LAB.budgets.perPayment, daily: LAB.budgets.daily, payees: [PAYEES.shop] }; // both agents may use the same shop
  const catalogue = Object.fromEntries(ITEMS.map((k, i) => [k, { ...CATALOGUE[k], amount: String([hourPrice, dayPrice][i]), reuse: block === 'licence' ? undefined : REUSE_OK }]));
  const backend = createSimulation({ snapshot, catalogue, now, config: { shared: LAB.budgets.shared, balances: { USDC: LAB.budgets.balance, XLM: '0' }, agents: { research: budget, operations: budget } } });
  const paid = [], line = [], had = []; let reuses = 0, asked = 0;
  for (let t = 1; t <= tasks; t++) {
    const registry = createRegistry({ treasury: backend.account(), task: `task-${t}`, sharing, now });
    for (const agent of ORDER) {
      if (agent === 'operations' && block === 'age') clock += MAX_AGE_MS.market + 5 * 60_000;
      const desk = createDesk({ backend, agent, registry, run: `task-${t}`, waitMs: 1, id: () => `${t}-${agent}-${desk.requests().length}` });
      const call = async (tool, input) => JSON.parse((await desk.call(tool, input)).content), reason = 'fixed step: the task needs it';
      for (const item of ITEMS) {
        // The same three steps for every agent and item: look, buy if the limits allow it, ask the owner if only the owner can.
        const { decision } = await call('evaluate_offer', { item }), out = decision === 'allow' ? await call('buy', { item, reason }) : decision === 'needs-human' ? await call('ask_owner', { item, reason }) : { outcome: 'refused' };
        if (out.state === 'waiting') { asked++; await desk.decide(out.id, 'approve'); await call('approval_status', { id: out.id }); } // the owner approves every request, in both runs
        const r = desk.results.filter((x) => x.item === item).at(-1), got = desk.received().includes(item);
        line.push({ task: t, agent, item, how: got ? 'reused' : r?.fundsMoved ? (r.authorizedBy === 'owner' ? 'owner paid' : 'agent paid') : 'not obtained', amount: got || !r?.fundsMoved ? '0' : r.amount });
      }
      paid.push(...desk.results.filter((r) => r.fundsMoved).map((r) => ({ ...r, task: t }))); reuses += desk.received().length;
      had.push(desk.items().filter((i) => ['delivered', 'reused'].includes(i.status)).length === ITEMS.length); desk.close();
    }
  }
  const end = await backend.snapshot(), sum = (who) => formatAmount(paid.filter((r) => !who || r.authorizedBy === who).reduce((n, r) => n + parseAmount(r.amount), 0n)), unique = new Set(paid.map((r) => `${r.task} ${r.item}`)).size;
  return { sharing, uniqueProducts: unique, purchases: paid.length, repeated: paid.length - unique, spent: sum(), fromAgents: sum('agent'), byOwner: sum('owner'), ownerApprovals: asked, reuses,
    leftResearch: end.agents.research.leftUsd, leftOperations: end.agents.operations.leftUsd, leftShared: end.shared.leftUsd, limits: { own: end.agents.research.dailyUsd, shared: end.shared.limitUsd }, agentsWithAllData: had.filter(Boolean).length, agentTasks: had.length, line };
}

/** Runs the work twice. Returns both results and what the visitor set. Throws on a setting outside its limits. */
export async function compareSharing({ snapshot, hourPrice = LAB.hourPrice.value, dayPrice = LAB.dayPrice.value, tasks = LAB.tasks.value, block = 'none' }) {
  if (!Object.hasOwn(LAB.blocks, block)) throw new Error('unknown condition');
  const set = { hourPrice: within(hourPrice, LAB.hourPrice, 'Hourly prices'), dayPrice: within(dayPrice, LAB.dayPrice, 'Daily prices'), tasks: within(tasks, LAB.tasks, 'Tasks'), block };
  const [on, off] = [await run({ snapshot, sharing: true, ...set }), await run({ snapshot, sharing: false, ...set })];
  return { settings: set, on, off, difference: formatAmount(parseAmount(off.spent) - parseAmount(on.spent)) };
}
export const ROWS = [
  ['Different data products needed', (r) => r.uniqueProducts], ['Purchases', (r) => r.purchases], ['Repeated purchases', (r) => r.repeated], ['Reused without a payment', (r) => r.reuses],
  ['Spent in total', (r) => `${r.spent} USDC`], ['From the agents\' budgets', (r) => `${r.fromAgents} USDC`], ['Paid by the owner', (r) => `${r.byOwner} USDC`], ['Approvals you had to give', (r) => r.ownerApprovals],
  ['Research Agent\'s budget left', (r) => `$${r.leftResearch} of $${r.limits.own}`], ['Operations Agent\'s budget left', (r) => `$${r.leftOperations} of $${r.limits.own}`], ['Shared budget left', (r) => `$${r.leftShared} of $${r.limits.shared}`],
  ['Agents that got all their data', (r) => `${r.agentsWithAllData} of ${r.agentTasks}`],
];
