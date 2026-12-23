// Offline tests: the settings of a run, as shown before it starts and as kept in its recording. No network, no key, no model.
// Run: node --test scripts/test-run-config.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation, PAYEE_NAMES } from '../web/agent/simulation.js';
import { configRows, runConfig } from '../web/agent/run-config.js';
import { checkRecording } from '../web/agent/recording.js';
import { decisionsFromEvents } from '../web/agent/status.js';
import { checkClaims, factsOf } from '../web/agent/claims.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url))), snapshot = load('../web/agent/snapshot.json');
const base = async (o = {}) => runConfig({ agents: ['research', 'operations'], snapshot: await createSimulation({ snapshot }).snapshot(), sharing: true, payments: 'testnet', ownerMethod: 'passkey', planner: { kind: 'model', name: 'M' }, modelLimits: { runUsd: 0.5, maxTurns: 14 }, shopFeeLimitStroops: 20_000_000, policyVersion: 7, software: { version: '0.4.0', commit: 'a'.repeat(40), modified: false }, ...o });
const text = (c) => configRows(c, { who: (a) => PAYEE_NAMES[a] ?? a }).map((r) => `${r.label}: ${r.value} ${r.note ?? ''}`).join('\n');

test('the review names agents, limits, shared budget, sharing, owner approval, payments, model and fee limits', async () => {
  const t = text(await base());
  for (const x of [/Research Agent.*\$5 a payment, \$20 a day/, /Operations Agent/, /Shared budget.*\$30.*\$30 left/, /Data sharing: On/, /passkey/i, /testnet/, /Model: M/, /\$0\.5/, /2 XLM/, /v7/]) assert.match(t, x);
});
test('sharing off is said plainly, with what it means; it is not used with one agent', async () => {
  const off = configRows(await base({ sharing: false })).find((r) => r.key === 'sharing'); assert.equal(off.value, 'Off'); assert.equal(off.kind, 'warn'); assert.match(off.note, /may each buy the same data/);
  const one = configRows(await base({ agents: ['research'], sharing: true })).find((r) => r.key === 'sharing'); assert.match(one.value, /Not used/); assert.equal((await base({ agents: ['research'], sharing: true })).sharing, false);
});
test('a simulation and unknown figures are not dressed up', async () => {
  const t = text(await base({ payments: 'simulated', ownerMethod: null, planner: { kind: 'script', name: 'Fixed script (no AI)' }, modelLimits: null, shopFeeLimitStroops: null, policyVersion: null }));
  assert.match(t, /Simulated/); assert.match(t, /no key/i); assert.match(t, /No model/); assert.doesNotMatch(t, /passkey|null|undefined|NaN/i); assert.match(text(await base({ shopFeeLimitStroops: null })), /not read/);
});
test('the settings are a copy: a later change of the budgets does not reach them', async () => {
  const s = await createSimulation({ snapshot }).snapshot(), c = await base({ snapshot: s }); s.shared.leftUsd = '1'; s.agents.research.perPaymentUsd = '9'; assert.equal(c.shared.leftUsd, '30'); assert.equal(c.agents.research.perPaymentUsd, '5'); assert.ok(Object.isFrozen(c));
});
test('older recordings without settings still pass, and settings outside the allowlist do not', async () => {
  const old = load('../docs/full-orbit/agent-run-v5.json'); assert.equal(checkRecording(old).meta.config, undefined);
  const c = await base(), ok = checkRecording({ ...old, meta: { ...old.meta, sharing: true, config: c } }); assert.deepEqual(ok.meta.config, JSON.parse(JSON.stringify(c)));
  assert.throws(() => checkRecording({ ...old, meta: { ...old.meta, config: { ...c, session: 'x' } } }), /not a public field/);
  assert.throws(() => checkRecording({ ...old, meta: { ...old.meta, sharing: false, config: c } }), /sharing/, 'the two statements about sharing must agree');
});
test('neither recorded run is accused of blaming the owner, and a report like the one of 23 December is', () => {
  for (const r of ['v5', 'v6'].map((v) => load(`../docs/full-orbit/agent-run-${v}.json`))) for (const x of r.runs) assert.deepEqual(checkClaims(x.report, factsOf({ econ: x.econ, prices: r.events.filter((e) => e.amount).map((e) => e.amount), fees: [], decisions: decisionsFromEvents(r.events, x.agent) })).flags.filter((f) => /owner/.test(f.problem) && /said no/.test(f.problem)), []);
  const events = [{ event: 'approval request is waiting', agent: 'operations', item: 'd' }, { event: 'waits for the other agent\'s owner request', agent: 'research', item: 'd' }, { event: 'approved one exact payment', agent: 'operations', item: 'd' }];
  assert.deepEqual(decisionsFromEvents(events, 'research'), { asked: [], approved: [], declined: [] });
  assert.equal(checkClaims('It is missing because the owner did not approve the purchase.', factsOf({ econ: {}, decisions: decisionsFromEvents(events, 'research') })).flags.length, 1);
  assert.deepEqual(decisionsFromEvents([...events.slice(0, 2), { event: 'declined the request', agent: 'operations', item: 'd' }], 'research').declined, ['d']);
});
