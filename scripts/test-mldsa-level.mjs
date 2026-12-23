// Offline tests: the size of the owner's post-quantum key. New accounts use ML-DSA-65; an account keeps the size it was created
// with, and a size that is not known is refused, never replaced. Run: node --test scripts/test-mldsa-level.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ml_dsa44, ml_dsa65 } from '../sdk/node_modules/@noble/post-quantum/ml-dsa.js';
import { scValToNative } from '../sdk/node_modules/@stellar/stellar-sdk/lib/esm/index.js';
import { AgentSession, MLDSA_CONTEXT, SESSION_TESTNET, hex, mldsa44Signer, mldsa65Signer } from '../sdk/src/index.js';

// the vectors that the contract tests check against the real verifier code (seed = 32 bytes of 7)
const VECTORS = JSON.parse(readFileSync(new URL('../contracts/ml-dsa-verifier/test_vectors/mldsa.json', import.meta.url))).sets;
const SEED = '07'.repeat(32), DIGEST = new Uint8Array(32).fill(5), VERIFIER = SESSION_TESTNET.mldsaVerifier;
const ACCOUNT = 'CDIKYKPIVP3TK5AILOAGUJQEBKZRBF7TWOQANIP2AWO6LXMVXYWCVPIW';
const session = (o = {}) => new AgentSession({ client: {}, state: { account: ACCOUNT, ownerKind: 'software', p256: '11'.repeat(32), mldsaSeed: SEED, ...o } });

test('both signers make the keys and the format that the verifier contract is tested with', async () => {
  for (const [make, alg, set, pk, total, kind] of [[mldsa44Signer, ml_dsa44, VECTORS.ml_dsa_44, 1312, 3732, 'ml-dsa-44'], [mldsa65Signer, ml_dsa65, VECTORS.ml_dsa_65, 1952, 5261, 'ml-dsa-65']]) {
    const s = make(SEED, VERIFIER), data = await s.sign(DIGEST), sig = data.slice(pk);
    assert.equal(s.kind, kind); assert.equal(hex(s.publicKey), set.public_key); assert.equal(hex(s.keyData), set.key_data);
    assert.equal(data.length, total); assert.equal(hex(data.slice(0, pk)), set.public_key);
    assert.equal(alg.verify(sig, DIGEST, s.publicKey, { context: MLDSA_CONTEXT }), true);
    assert.equal(alg.verify(sig, DIGEST, s.publicKey), false, 'another context is refused');
    assert.equal(alg.verify(sig, new Uint8Array(32).fill(6), s.publicKey, { context: MLDSA_CONTEXT }), false, 'another payment is refused');
  }
});

test('an account keeps the size it was created with, also after a reload', () => {
  assert.equal(hex(session().pq.keyData), VECTORS.ml_dsa_44.key_data, 'accounts from before the size was stored use ML-DSA-44');
  assert.equal(hex(session({ mldsaLevel: 44 }).pq.keyData), VECTORS.ml_dsa_44.key_data);
  const s = session({ mldsaLevel: 65 }), again = new AgentSession({ client: {}, state: JSON.parse(JSON.stringify(s)) });
  assert.equal(hex(again.pq.keyData), VECTORS.ml_dsa_65.key_data); assert.equal(again.owner[1].kind, 'ml-dsa-65');
});

test('an unknown size is refused, not replaced by a weaker one', () => {
  for (const mldsaLevel of [87, 0, '65', null, 'ml-dsa-65']) assert.throws(() => session({ mldsaLevel }).pq, /ML-DSA size/, String(mldsaLevel));
});

/** Runs create() without a network and returns what would be deployed. */
async function created(o) {
  const ops = [], fake = { sendOp: async (_payer, op) => { ops.push(op); return { hash: 'a'.repeat(64), result: { switch: () => ({ name: 'none' }) } }; } };
  const s = new AgentSession({ client: fake, fetchImpl: async () => ({ ok: true, status: 200 }) });
  Object.defineProperty(s, 'client', { get: () => fake, set() {} });
  await s.create({ startXlm: 0, ...o }).catch((e) => { if (!ops.length) throw e; }); // the fake result holds no address; the deployment was already built
  const args = ops[0].body().invokeHostFunctionOp().hostFunction().createContractV2().constructorArgs();
  return { s, signers: scValToNative(args[0]) };
}

test('a new account is deployed with an ML-DSA-65 owner key next to the first factor', async () => {
  const { s, signers } = await created({});
  assert.equal(s.toJSON().mldsaLevel, 65); assert.equal(signers.length, 2, 'both owner keys');
  assert.equal(signers[1][1], VERIFIER, 'the same verifier contract as before'); assert.equal(hex(signers[1][2]), hex(mldsa65Signer(s.state.mldsaSeed, VERIFIER).keyData));
});

test('ML-DSA-44 stays available by name, and a wrong choice stops before anything is funded', async () => {
  const { s, signers } = await created({ mldsaLevel: 44 }); assert.equal(s.toJSON().mldsaLevel, 44); assert.equal(hex(signers[1][2]), hex(mldsa44Signer(s.state.mldsaSeed, VERIFIER).keyData));
  let asked = 0; const bad = new AgentSession({ client: {}, fetchImpl: async () => { asked++; return { ok: true }; } });
  await assert.rejects(() => bad.create({ mldsaLevel: 87 }), /ML-DSA size/); assert.equal(asked, 0); assert.equal(bad.state.mldsaSeed, undefined);
});

test('the testnet run stops before it goes over its limits', async () => {
  const { guard } = await import('./run-mldsa65-testnet.mjs'), out = [], tx = (n, fee) => ({ fee: String(fee), hash: () => Buffer.alloc(32, n) });
  const server = () => ({ sendTransaction: async (t) => { out.push(t); return {}; }, getTransaction: async () => ({ status: 'SUCCESS', ledger: 1, resultXdr: { feeCharged: () => 100n } }) });
  const a = server(), g = guard(a, { transactions: 2, feesXlm: 1 }); await a.sendTransaction(tx(1, 9_000_000)); await assert.rejects(() => a.sendTransaction(tx(2, 2_000_000)), /fees/);
  await a.getTransaction('01'.repeat(32)); assert.equal(g.total(), 100, 'the charged fee replaces the highest possible one');
  await a.sendTransaction(tx(2, 2_000_000)); await assert.rejects(() => a.sendTransaction(tx(3, 1)), /2 transactions/); assert.equal(out.length, 2, 'refused ones never left');
});
