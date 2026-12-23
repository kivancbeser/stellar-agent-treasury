// Offline tests of run recordings (agent-run/2): what a recording may hold, and what a replay may trust.
// No network, no key, no model. Run: node --test scripts/test-recording.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation } from '../web/agent/simulation.js';
import { createDesk } from '../web/agent/desk.js';
import { createRegistry } from '../web/agent/registry.js';
import { combineTask } from '../web/agent/combined.js';
import { taskEconomics } from '../web/agent/economics.js';
import { runTask } from '../web/agent/runner.js';
import { localTurn, scriptProvider } from '../web/agent/script-provider.js';
import { EVENTS, LIMITS, buildRecording, checkRecording, createRecorder } from '../web/agent/recording.js';

const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url)));
const TASK = 'Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours.';
const SECRET = ['S', 'B'.repeat(55)].join(''); // shaped like a Stellar secret seed, built here so the repository's secret scan does not flag this file

/** A whole two-agent run with the fixed script and a simulated treasury, recorded as the page records it. */
async function recorded() {
  const backend = createSimulation({ snapshot }), registry = createRegistry({ treasury: backend.account(), task: 't', syncMs: 50 }), rec = createRecorder();
  const runs = ['research', 'operations'].map((agent) => ({ agent, desk: createDesk({ backend, agent, registry, onEvent: rec.event, waitMs: 20 }) }));
  const auto = setInterval(() => { for (const r of runs) for (const q of r.desk.requests().filter((x) => x.state === 'waiting')) r.desk.decide(q.id, 'approve'); }, 10);
  await Promise.all(runs.map(async (r) => { r.out = await runTask({ turn: localTurn(scriptProvider), desk: r.desk, agent: r.agent, task: TASK }); r.econ = taskEconomics({ run: r.out, desk: r.desk, snapshot: await backend.snapshot(), agent: r.agent }); }));
  clearInterval(auto);
  const combined = combineTask({ registry, runs, snapshot: await backend.snapshot(), writer: 'the fixed script', task: TASK });
  const meta = { task: TASK, sharing: true, payments: 'simulated', planner: { kind: 'script', name: 'fixed script, no AI' }, owner: { by: 'test-script', note: 'A test script clicked Approve.' }, treasury: { network: null, account: null }, budgets: await backend.snapshot() };
  return { r: buildRecording({ meta, events: rec.events(), runs, combined }), runs, combined };
}

test('the recorder keeps public event fields with their own time, and nothing else', () => {
  const rec = createRecorder();
  rec.event({ at: 1000, agent: 'research', backend: 'simulation', layer: 'contract', event: 'payment allowed and settled', item: 'market-hour', amount: '2', symbol: 'USDC', authorizedBy: 'agent', outcome: 'confirmed', hash: null, networkFee: { stroops: 123n, paidBy: 'the shop' }, before: { x: 1 }, after: { y: 2 }, data: { prices: {} }, id: 'abc', secret: SECRET });
  const [e] = rec.events();
  assert.equal(e.at, 1000); assert.equal(e.networkFee.stroops, 123); assert.equal(e.outcome, 'confirmed');
  for (const k of ['before', 'after', 'data', 'id', 'secret', 'backend']) assert.equal(k in e, false, k);
  assert.equal(EVENTS.includes('payment allowed and settled'), true);
});

test('a recorded two-agent run passes the check, survives JSON, and replays the same facts', async () => {
  const { r, combined } = await recorded();
  const back = checkRecording(JSON.parse(JSON.stringify(r)));
  assert.equal(back.format, 'agent-run/2'); assert.equal(back.runs.length, 2); assert.equal(back.combined.complete, combined.complete);
  assert.equal(back.combined.text, combined.text); assert.ok(back.events.length > 10); assert.ok(back.events.every((e) => EVENTS.includes(e.event)));
  assert.ok(back.runs.every((x) => Array.isArray(x.computed) && x.econ && typeof x.report === 'string'));
  assert.equal(back.meta.owner.by, 'test-script'); assert.equal(back.meta.payments, 'simulated');
  assert.equal(back.meta.budgets.agents.research.leftUsd !== undefined, true);
  assert.ok(JSON.stringify(back).length < LIMITS.bytes);
});

test('the check refuses what a public recording may not hold', async () => {
  const { r } = await recorded(), copy = () => JSON.parse(JSON.stringify(r));
  const bad = [
    ['wrong format', (x) => { x.format = 'agent-run/9'; }],
    ['no events', (x) => { delete x.events; }],
    ['an unknown top-level field', (x) => { x.session = {}; }],
    ['an unknown event field', (x) => { x.events[0].authorization = 'AAAA'; }],
    ['an unknown event type', (x) => { x.events[0].event = 'paid the attacker'; }],
    ['a secret key in a report', (x) => { x.runs[0].report = `here: ${SECRET}`; }],
    ['a secret key in the task', (x) => { x.meta.task = SECRET; }],
    ['a field of the wrong type', (x) => { x.events[0].at = 'yesterday'; }],
    ['a bad hash', (x) => { x.events[0].hash = '<img src=x onerror=alert(1)>'; }],
    ['an unknown agent', (x) => { x.runs[0].agent = 'admin'; }],
    ['an unknown owner kind', (x) => { x.meta.owner.by = 'a judge'; }],
    ['a credential in the planner', (x) => { x.meta.planner.apiKey = 'sk-ant-xxx'; }],
    ['too many events', (x) => { x.events = Array.from({ length: LIMITS.events + 1 }, () => x.events[0]); }],
    ['a report that is too long', (x) => { x.runs[0].report = 'a'.repeat(LIMITS.text + 1); }],
    ['events out of time order', (x) => { x.events[1].at = x.events[0].at - 1; }],
    ['not an object', () => 'agent-run/2'],
  ];
  for (const [why, f] of bad) { const x = copy(), y = f(x) ?? x; assert.throws(() => checkRecording(y), /not a recording/, why); }
});

test('the check never returns a field it did not read', async () => {
  const { r } = await recorded(), x = JSON.parse(JSON.stringify(r)); x.events[0].note = 'x';
  assert.throws(() => checkRecording(x), /not a recording: .*note/);
});

test('the player plays, pauses, restarts, skips and changes speed, and shows each step once per pass', async () => {
  const { createPlayer, delayOf } = await import('../web/agent/player.js');
  const timers = [], shown = [], p = createPlayer({ times: [0, 4000, 4000, 100_000], show: (i) => shown.push(i), setTimer: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimer: () => {} });
  const next = () => timers.shift().f();
  p.play(); assert.deepEqual(shown, [0]); assert.equal(timers[0].ms, 1000);
  p.pause(); assert.equal(p.playing, false); p.play(); assert.deepEqual(shown, [0, 1], 'play after pause goes on from the next step');
  p.setSpeed(4); next(); assert.deepEqual(shown, [0, 1, 2]); assert.equal(timers.at(-1).ms, 1500 / 4, 'a long gap is cut to 1.5 s, then divided by the speed');
  p.skip(); assert.deepEqual(shown, [0, 1, 2, 3]); assert.equal(p.done, true); p.play(); assert.deepEqual(shown, [0, 1, 2, 3], 'nothing more after the end');
  p.restart(); assert.equal(p.position, 0); p.skip(); assert.deepEqual(shown.slice(4), [0, 1, 2, 3]);
  p.setSpeed(3); assert.equal(p.speed, 4, 'an unknown speed is ignored'); assert.equal(delayOf(-5), 100);
});

test('an API key or a bearer token anywhere in the text is refused', async () => {
  const { r } = await recorded();
  for (const t of [`key ${['sk', 'xyz', 'abcdefgh12345'].join('-')}`, 'Authorization: Bearer abcdefghijklmnop']) { const x = JSON.parse(JSON.stringify(r)); x.runs[1].report = t; assert.throws(() => checkRecording(x), /not a recording/, t); }
});

test('a recorded run keeps its settings, the status of each item and a repeat purchase the owner was warned about', async () => {
  const { runConfig } = await import('../web/agent/run-config.js'), backend = createSimulation({ snapshot }), registry = createRegistry({ treasury: backend.account(), task: 't', sharing: false, syncMs: 20 }), rec = createRecorder();
  const runs = ['research', 'operations'].map((agent) => ({ agent, desk: createDesk({ backend, agent, registry, onEvent: rec.event, waitMs: 5 }) })), [r, o] = runs.map((x) => x.desk);
  const config = runConfig({ agents: ['research', 'operations'], snapshot: await backend.snapshot(), sharing: registry.sharing, payments: 'simulated', planner: { kind: 'script', name: 's' } });
  await r.call('buy', { item: 'market-hour', reason: 'x' }); const q = JSON.parse((await o.call('ask_owner', { item: 'market-hour', reason: 'x' })).content); await o.decide(q.id, 'approve'); await r.call('ask_owner', { item: 'market-day', reason: 'x' });
  let n = 0; const turn = async () => ({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: `c${++n}`, name: 'submit_report', input: { text: 'A report that is long enough to be accepted by the desk.' } }] }], provider: { kind: 'script', name: 's' } });
  for (const x of runs) { x.out = await runTask({ turn, desk: x.desk, agent: x.agent, task: TASK }); x.econ = taskEconomics({ run: x.out, desk: x.desk, snapshot: await backend.snapshot(), agent: x.agent }); }
  const meta = { task: TASK, sharing: registry.sharing, config, payments: 'simulated', planner: { kind: 'script', name: 's' }, owner: { by: 'test-script', note: 'x' }, treasury: {}, budgets: await backend.snapshot() };
  const back = checkRecording(JSON.parse(JSON.stringify(buildRecording({ meta, events: rec.events(), runs, combined: combineTask({ registry, runs, task: TASK }) }))));
  assert.equal(back.meta.config.sharing, false); assert.equal(back.meta.config.shared.leftUsd, '30', 'the budget before the run'); assert.notEqual(back.meta.budgets.shared.leftUsd, '30');
  assert.deepEqual(back.runs[0].items.map((x) => [x.item, x.status]), [['market-hour', 'delivered'], ['market-day', 'no answer in time']]); assert.equal(back.combined.summary.duplicatePayments, 1);
  assert.equal(back.events.find((e) => e.event === 'approved one exact payment').repeat, true); assert.ok(back.events.some((e) => e.event === 'this purchase would repeat an earlier one' && e.from === 'research'));
});
test('who approved is read from the recording: a person and a test script are never confused', async () => {
  const { ownerWords, runNotes, sourceNote } = await import('../web/agent/recording.js'), load = (v) => JSON.parse(readFileSync(new URL(`../docs/full-orbit/agent-run-${v}.json`, import.meta.url), 'utf8'));
  const person = ownerWords(load('v6').meta.owner), script = ownerWords(load('v5').meta.owner), soft = ownerWords(load('v4').meta.owner);
  assert.match(person.short, /by a person, with a passkey/i); assert.match(person.notice, /cannot prove who/i); assert.doesNotMatch(JSON.stringify(person), /script|virtual/i);
  assert.match(script.short, /test script, virtual passkey/); assert.match(script.lead, /^No person approved/); assert.match(soft.short, /by a person, with a software key/i); assert.doesNotMatch(JSON.stringify(soft), /passkey/i);
  assert.equal(sourceNote(load('v5')), ''); assert.equal(sourceNote(load('v6')), 'Recorded with v0.4.0-alpha.1, source 085d53e. Later changes to the software were tested offline, not in a live run.');
  assert.deepEqual(runNotes(load('v5')), []); const [n, ...more] = runNotes(load('v6')); assert.equal(more.length, 0); assert.match(n, /^The Operations Agent sent its own report before/); assert.match(n, /That report is incomplete\. The combined report is complete\.$/);
});
