// Offline tests: agent-policy v7 and v8 side by side. An account keeps the policy it was created with, and nothing
// silently starts a second shared budget (each policy contract counts its own). Run: node --test scripts/test-policy-versions.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AgentSession, AGENT_TESTNET, AGENT_POLICY_VERSIONS, SESSION_TESTNET, TxError, agentBudgets, assertOneBudget, authorizationProfile, policyVersion } from '../sdk/src/index.js';

const ACCOUNT = 'CDIKYKPIVP3TK5AILOAGUJQEBKZRBF7TWOQANIP2AWO6LXMVXYWCVPIW', SHOP = 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA';
const { agentPolicy: V7, agentPolicyV6: V6, agentPolicyV8: V8 } = AGENT_TESTNET;
const useV8 = { ...SESSION_TESTNET, ...AGENT_TESTNET, agentPolicy: V8 };
const LIMITS = { symbols: ['XLM'], maxPerTxUnits: 1, maxPerTxUsd: '0.5', dailyLimitUsd: '1', poolLimitUsd: '2', recipients: [SHOP], lifetimeSeconds: 3600 };
/** A chain with the given pools: { [policy]: { agents, spent } }. A policy without one answers NotInstalled, as the contracts do. */
const chain = (pools, sent = []) => ({ sent, server: { getLatestLedger: async () => ({ sequence: 1000 }) },
  view: async (c, fn) => { if (fn === 'add_context_rule') return { id: 5 }; if (fn !== 'get_pool') throw new Error(`unexpected ${fn}`); const p = pools[c]; if (p instanceof Error) throw p; if (!p) throw new TxError('not installed', [5200]); return { limit: 100n, history: [], ...p }; },
  invokeAsAccount: async (o) => { sent.push(o); return { hash: 'a'.repeat(64) }; } });
const state = (o = {}) => ({ account: ACCOUNT, adminRuleId: 0, emergencyRuleId: 1, ownerKind: 'software', p256: '11'.repeat(32), mldsaSeed: '22'.repeat(32), feePayer: 'S' + 'A'.repeat(55), ...o });
const session = (client, st, contracts) => { const s = new AgentSession({ client, state: st, contracts }); Object.defineProperty(s, 'feePayer', { value: { publicKey: () => SHOP } }); return s; };

test('v7 stays the default and the v8 address equals the recorded deployment', () => {
  const dep = JSON.parse(readFileSync(new URL('../deployments/testnet-v8-experiment.json', import.meta.url)));
  assert.equal(V8, dep.agentPolicyV8.address); assert.equal(policyVersion(V7), 7); assert.equal(policyVersion(V8), 8); assert.equal(policyVersion(V6), 6); assert.equal(policyVersion(SHOP), null);
  assert.equal(new AgentSession({ client: {} }).contracts.agentPolicy, V7); assert.deepEqual(Object.values(AGENT_POLICY_VERSIONS).map((x) => x.version).sort(), [6, 7, 8]);
});
test('an existing account keeps its policy when the default changes', () => {
  assert.equal(session(chain({}), state(), useV8).policy, V7, 'an account from before the address was stored is never treated as v8');
  assert.equal(session(chain({}), state({ agentPolicy: V8 })).policy, V8);
  assert.equal(session(chain({}), state({ agentPolicy: V7 }), useV8).policy, V7);
  assert.equal(session(chain({}), state({ agentPolicy: V8 })).toJSON().agentPolicy, V8, 'the address survives a reload');
});
test('the stored policy is the one that signs, pays, revokes and resumes', async () => {
  const c = chain({}), s = session(c, state({ agentPolicy: V8, agents: [{ name: 'a', ruleId: 2, secret: null, publicKey: '33'.repeat(32) }] }));
  await s.resume(); assert.equal(c.sent[0].contractId, V8);
  await s.suspend(); assert.equal(c.sent[1].contractId, AGENT_TESTNET.agentBrake, 'one brake stops the agents of every version');
});
test('a second shared budget is refused while the first still counts', async () => {
  for (const [pools, why] of [[{ [V7]: { agents: 1, spent: 0n } }, 'an agent is still installed'], [{ [V7]: { agents: 0, spent: 5n } }, 'money was spent in the last 24 hours'], [{ [V6]: { agents: 2, spent: 0n } }, 'v6 counts too']]) {
    const c = chain(pools), s = session(c, state({ agentPolicy: V8 }), useV8);
    await assert.rejects(() => s.addAgent('x', LIMITS), (e) => e.code === 'SECOND_AGENT_BUDGET', why); assert.equal(c.sent.length, 0, 'nothing was signed');
  }
  const back = chain({ [V8]: { agents: 1, spent: 0n } }); await assert.rejects(() => session(back, state({ agentPolicy: V7 })).addAgent('x', LIMITS), (e) => e.code === 'SECOND_AGENT_BUDGET', 'the other direction as well');
  const clear = chain({ [V7]: { agents: 0, spent: 0n } }), s = session(clear, state({ agentPolicy: V8 }), useV8); await s.addAgent('x', LIMITS); assert.equal(clear.sent.length, 1, 'allowed once the old budget is empty and unused');
});
test('a budget that cannot be read is not treated as empty', async () => {
  await assert.rejects(() => assertOneBudget(chain({ [V7]: new Error('network') }), ACCOUNT, V8), /network/);
  const list = await agentBudgets(chain({ [V7]: { agents: 1, spent: 30_000_000n } }), ACCOUNT); assert.deepEqual(list.map((x) => [x.version, x.agents, x.spentUsd24h]), [[7, 1, '3.0000000']]);
});
test('the scanner warns when agents of two versions share an account', () => {
  const rule = (id, p) => ({ level: 'review', reason: '', rule: { id, name: `r${id}`, context_type: ['Default'], signers: [['External', p, Array.from({ length: 76 }, (_, i) => (i === 35 ? id : i < 32 ? id : 0))]], policies: [p], valid_until: 9 } });
  const profile = (rules) => authorizationProfile({ supported: true, trust: {}, scan: { authorization: 'review', issues: [], caveats: [], results: rules, approvals: { coverage: 'complete', active: [] } } }, { agentPolicies: [V6, V7, V8], ruleBoundAgentPolicies: [V6, V7, V8] });
  const two = profile([rule(2, V7), rule(3, V8)]).find((x) => x.key === 'agent-budgets'); assert.ok(two); assert.match(two.risk, /add up/); assert.deepEqual(two.ruleIds, [2, 3]); assert.match(two.details.join(), /v7/); assert.match(two.details.join(), /v8/);
  assert.equal(profile([rule(2, V8), rule(3, V8)]).some((x) => x.key === 'agent-budgets'), false);
});

test('the 24 hour measurement refuses to run early, and its record holds no keys', async () => {
  const { due, plan, publicRecord, HOUR, DAY } = await import('./measure-v8-day.mjs'), t0 = 1_800_000_000, st = { lastPaidAt: t0 };
  assert.deepEqual(due(null, t0), { next: 'start', ready: true }); assert.equal(due(st, t0 + HOUR).ready, false); assert.equal(due(st, t0 + 9 * HOUR).next, 'mid'); assert.equal(due(st, t0 + 9 * HOUR).ready, true);
  assert.equal(due({ ...st, mid: 'x' }, t0 + DAY).ready, false, 'a margin after 24 hours'); assert.equal(due({ ...st, mid: 'x' }, t0 + DAY + 301).next, 'finish'); assert.equal(due({ ...st, mid: 'x', finish: 'y' }, t0 + 9 * DAY).next, null);
  assert.ok(plan().transactions > 0 && plan().estimatedFeeXlm.total > 0);
  const rec = JSON.stringify(publicRecord({ source: {}, started: 'x', accounts: [{ version: 'v8', session: state({ agents: [{ secret: 'AGENT-SECRET' }] }), steps: [], checks: [] }] })); for (const k of ['11'.repeat(32), '22'.repeat(32), 'SAAAA', 'AGENT-SECRET']) assert.ok(!rec.includes(k), k);
});

test('payments seconds apart leave the window in steps, and the staggered scenario only finishes while the later payment still counts', async () => {
  const { steps } = await import('./measure-v8-day.mjs'), { PLAN, dueStagger } = await import('./measure-stagger.mjs'), H = 3600;
  assert.deepEqual(steps([{ pool: 4, own: 2 }, { pool: 4, own: 2 }, { pool: 3, own: 1 }, { pool: 2, own: 0 }]).map((x) => x.pool), [4, 3, 2]);
  assert.equal(PLAN.start.concat(PLAN.second, PLAN.finish).filter((x) => !/not sent|read/.test(x)).length * PLAN.accounts, PLAN.transactions);
  assert.equal(dueStagger(null, 0).next, 'start'); assert.equal(dueStagger({ t0: 0 }, H).ready, false); assert.equal(dueStagger({ t0: 0 }, 3 * H).ready, true);
  const st = { t0: 0, second: 'x', t1: 3 * H }; assert.equal(dueStagger(st, 24 * H).ready, false); assert.equal(dueStagger(st, 25 * H).ready, true); assert.equal(dueStagger(st, 27 * H).ready, false);
});
