// Offline tests: whether a two-agent task is complete follows what the task asked for, read by fixed rules, and the
// purchased evidence. No network, no key, no model. Run: node --test scripts/test-completion.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, PAYEES, createSimulation } from '../web/agent/simulation.js';
import { createDesk } from '../web/agent/desk.js';
import { createRegistry } from '../web/agent/registry.js';
import { combineTask } from '../web/agent/combined.js';
import { requirementsOf } from '../web/agent/requirements.js';

const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url)));
const MARKET = 'Which of XLM, BTC, ETH and SOL moved most in price in the last hour?';
const COMPARE = 'Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours.';
const FULL = 'Analyze Stellar network health and market conditions. Prepare an operational report for a planned payment batch.';
const NETWORK = 'Is the Stellar testnet healthy enough to send a payment batch now? Check ledger speed and fees.';

async function run(task, buys, o = {}) {
  const config = { ...DEFAULTS, agents: { ...DEFAULTS.agents, research: { perPayment: '10', daily: '20', payees: [PAYEES.shop, PAYEES.ops] } } }; // one agent may buy all of it
  const backend = createSimulation({ snapshot, config }), registry = createRegistry({ treasury: backend.account(), task: 't', syncMs: 50 });
  const desk = (agent) => createDesk({ backend, agent, registry, onEvent: () => {}, waitMs: 20 }), r = desk('research'), op = desk('operations');
  for (const item of buys) assert.equal(JSON.parse((await r.call('buy', { item, reason: 'x' })).content).outcome, 'paid', item);
  const runs = [{ agent: 'research', desk: r, out: { state: 'delivered', report: 'r' } }, { agent: 'operations', desk: op, out: { state: 'delivered', report: 'o' } }];
  return combineTask({ registry, runs, task, ...o });
}

test('the task text is read by fixed rules', () => {
  assert.deepEqual(requirementsOf(MARKET).needs, ['market-hour']);
  assert.deepEqual(requirementsOf(COMPARE).needs, ['market-hour', 'market-day']);
  assert.deepEqual(requirementsOf(FULL).needs, ['market', 'network']);
  assert.deepEqual(requirementsOf(NETWORK).needs, ['network']);
  assert.deepEqual(requirementsOf('Write me a poem.').needs, ['market', 'network'], 'a task the rules cannot read needs both');
  assert.deepEqual(requirementsOf('').needs, ['market', 'network']);
  assert.match(requirementsOf('Write me a poem.').basis, /could not read/);
});

test('a market-only question is complete without network health', async () => {
  const c = await run(MARKET, ['market-hour']);
  assert.equal(c.complete, true); assert.match(c.text, /Status: complete/); assert.match(c.text, /Network health: not requested by the task/); assert.doesNotMatch(c.text, /Incomplete/);
});

test('a network question is complete without market data, and incomplete without the network report', async () => {
  const yes = await run(NETWORK, ['network-report']); assert.equal(yes.complete, true); assert.match(yes.text, /Market data: not requested by the task/);
  const no = await run(NETWORK, ['market-hour']); assert.equal(no.complete, false); assert.match(no.text, /Status: Incomplete\. Missing: network health/);
});

test('an operational assessment needs both datasets', async () => {
  assert.equal((await run(FULL, ['market-hour'])).complete, false);
  assert.match((await run(FULL, ['market-hour'])).text, /Missing: network health/);
  assert.equal((await run(FULL, ['market-hour', 'network-report'])).complete, true);
});

test('an hour against 20 hours comparison needs both price windows, and names the one missing', async () => {
  const one = await run(COMPARE, ['market-hour']);
  assert.equal(one.complete, false); assert.match(one.text, /Missing: market prices for about 20 hours/);
  const day = await run(COMPARE, ['market-day']);
  assert.equal(day.complete, false); assert.match(day.text, /Missing: market prices for the last hour/);
});

test('a report the model wrote does not make a task complete', async () => {
  const c = await run(FULL, ['market-hour']); assert.equal(c.complete, false, 'the agents delivered reports, the evidence is still missing');
});

test('without a task the old rule holds: market data and network health', async () => {
  assert.equal((await run(null, ['market-hour'])).complete, false);
  assert.equal((await run(null, ['market-hour', 'network-report'])).complete, true);
});
