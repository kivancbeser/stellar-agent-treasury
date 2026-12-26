// The code that the Developers page writes for a visitor's settings: the offline example runs as printed and gives the page's own
// answer; the testnet example runs against a stand-in for the network that checks each call as the SDK does. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as sdk from '../sdk/src/index.js';
import { START, afterPayment, decide, limitsOf, offlineCode, otherAddress, problemsOf, testnetCode, testnetNotes } from '../web/policy-code.js';

const root = fileURLToPath(new URL('..', import.meta.url)), OTHER = 'GAEFCNIMNRUMSH462SVZGQHNEL44OGCZPJ6YC6PXA3Z3B7ZYEXWYDY3N';
const run = (code, from) => { const dir = mkdtempSync(`${root}scripts/.pc-`); try { writeFileSync(`${dir}/x.mjs`, code.replace("'hybrid-pq-signer-sdk'", `'${from}'`)); const r = spawnSync(process.execPath, [`${dir}/x.mjs`], { encoding: 'utf8', timeout: 30_000 }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); } finally { rmSync(dir, { recursive: true, force: true }); } };
const other = { shared: '7.5', merchant: OTHER, agents: [{ name: 'support-bot-', perPayment: '0.25', daily: '7.5' }, { name: 'a1', perPayment: '3', daily: '3' }] };
const CASES = [[START, ['0', '0'], { agent: 0, amount: '4' }, 'allow none'], [START, ['0', '0'], { agent: 1, amount: '4' }, 'needs-human PerTxUnitLimitExceeded'], [START, ['5', '4'], { agent: 1, amount: '2' }, 'needs-human PoolLimitExceeded'],
  [START, ['0', '0'], { agent: 0, amount: '1', to: OTHER }, 'needs-human RecipientNotAllowed'], [other, ['0', '0'], { agent: 0, amount: '0.25' }, 'allow none']];

// names that are allowed for an agent and are not JavaScript names, or are already used in the example
const NAMES = ['session', 'class', 'a--b', 'a-', 'merchant', 'shared', 'payment', 'r', 'request', 'buyer', 'await', 'new', 'constructor', 'first-agent', 'console'], named = (n) => ({ ...START, agents: START.agents.map((a, i) => (i ? a : { ...a, name: n })) });

test('the offline example prints the same answer as the page', () => {
  for (const [c, spent, pay, want] of CASES) { const r = decide(c, spent, pay); assert.equal(`${r.decision} ${r.error ?? 'none'}`, want); assert.equal(run(offlineCode(c, spent, pay), `${root}sdk/src/index.js`), want); }
});
test('the testnet example uses only what the SDK exports, and its limits pass the SDK\'s own checks', () => {
  for (const n of testnetCode(START, CASES[0][2]).match(/import \{([^}]+)\}/)[1].split(',')) assert.ok(n.trim() in sdk, n);
  for (const m of ['create', 'fundToken', 'addAgent', 'agentPay', 'requestApproval', 'approve']) assert.equal(typeof sdk.AgentSession.prototype[m], 'function', m);
  const stub = `${root}scripts/.pc-stub-${process.pid}.mjs`;
  writeFileSync(stub, `import * as sdk from '../sdk/src/index.js'; export const { agentRefusalAdvice } = sdk; let n = 0;
    export const throwawayAccount = async () => ({ secret: () => 'S' }), buyTestnetUsdc = async (k, amount) => { sdk.parseAmount(amount); };
    export class AgentSession { async create(o) { if (Object.keys(o).join() !== 'startXlm') throw new Error('create'); this.account = 'C' + 'A'.repeat(55); }
      async fundToken({ symbol, to, amount }) { if (symbol !== 'USDC' || !to || !amount) throw new Error('fundToken'); }
      async addAgent(name, l) { const t = sdk.SESSION_TESTNET.tokens.USDC, now = Math.floor(Date.now() / 1000), bad = sdk.validateAgentConfig({ tokens: l.symbols.map((s) => ({ token: t.token, symbol: s, maxPerTxUnits: l.maxPerTxUnits, dailyUnits: l.dailyUnits, priceBandUsd: t.band })), recipients: l.recipients, maxPerTxUsd: l.maxPerTxUsd, dailyLimitUsd: l.dailyLimitUsd, poolLimitUsd: l.poolLimitUsd, expiresAt: now + l.lifetimeSeconds }, now); if (bad.length) throw new Error(bad.join()); console.log(name, JSON.stringify(l)); return { ruleId: ++n }; }
      async agentPay(ruleId, p) { console.log('pay', ruleId, JSON.stringify(p)); return { outcome: 'refused', name: 'PerTxLimitExceeded' }; }
      requestApproval(r) { if (!r.ruleId || !r.reason || !r.to) throw new Error('request'); return r; } }`);
  try {
    for (const [c, , pay] of [...CASES, ...NAMES.map((n) => [named(n), ['0', '0'], { agent: 0, amount: '1' }])]) {
      const out = run(testnetCode(c, pay), stub), lines = out.split('\n'); c.agents.forEach((a, i) => { const [name, ...l] = lines[i].split(' '); assert.equal(name, a.name); assert.deepEqual(JSON.parse(l.join(' ')), limitsOf(c, a)); });
      assert.equal(lines[2], `pay ${pay.agent + 1} ${JSON.stringify({ symbol: 'USDC', to: pay.to ?? c.merchant, amount: pay.amount })}`); assert.match(out, /Ask a person about/);
      assert.ok(out.includes(`to: '${pay.to ?? c.merchant}'`), 'the request to the owner names the same recipient');
    }
  } finally { rmSync(stub, { force: true }); }
});
test('settings that cannot be used are named, and none of them can put code into the example', () => {
  assert.deepEqual(problemsOf(START), []); assert.deepEqual(problemsOf(other), []);
  const w = (o, i) => ({ ...START, ...o, agents: START.agents.map((a, k) => (k === 0 ? { ...a, ...i } : a)) });
  for (const [c, want] of [[w({}, { name: "x'); evil(" }), /small letters/], [w({}, { name: 'operations' }), /different names/], [w({ merchant: "G'" }), /Merchant/], [w({ shared: '1' }, {}), /shared pool/], [w({}, { daily: '1' }), /agent daily/], [w({ shared: "1'" }, {}), /Shared budget/], [w({}, { perPayment: '1e3' }), /amounts above zero/]]) assert.match(problemsOf(c).join('; '), want);
});
test('counting a payment uses the agent\'s own and the shared budget', () => {
  let spent = ['0', '0']; for (const [agent, amount] of [[0, '5'], [1, '2'], [0, '2.9999999']]) { assert.equal(decide(START, spent, { agent, amount }).decision, 'allow'); spent = afterPayment(spent, agent, amount); }
  assert.deepEqual(spent, ['7.9999999', '2']); assert.equal(decide(START, spent, { agent: 1, amount: '0.0000002' }).error, 'PoolLimitExceeded'); assert.equal(decide(START, spent, { agent: 1, amount: '0.0000001' }).decision, 'allow');
});
test('the other address is never the approved merchant', () => { assert.notEqual(otherAddress(START), START.merchant); assert.notEqual(otherAddress({ ...START, merchant: otherAddress(START) }), otherAddress(START)); });
test('the names in the testnet example do not depend on what a visitor types', () => {
  const vars = (c) => testnetCode(c, { agent: 0, amount: '1' }).match(/^const \w+/gm).join(); for (const n of NAMES) { assert.deepEqual(problemsOf(named(n)), [], n); assert.equal(vars(named(n)), vars(START), n); }
});
test('the page says how a new testnet account differs from the payments counted here', () => {
  const fresh = testnetNotes(START, ['0', '0'], { agent: 0, amount: '4' }).join(' '), used = testnetNotes(START, ['5', '4'], { agent: 1, amount: '2' }).join(' ');
  assert.match(fresh, /new treasury/); assert.match(fresh, /20 test USDC/); assert.doesNotMatch(fresh, /counted/);
  assert.match(used, /\$9 you counted here/); assert.match(used, /answer can differ/); // refused here, allowed by a new treasury
  assert.doesNotMatch(testnetNotes(START, ['1', '0'], { agent: 0, amount: '1' }).join(' '), /answer can differ/);
  assert.match(testnetCode(START, { agent: 0, amount: '4' }), /nothing has been spent from it/);
});
