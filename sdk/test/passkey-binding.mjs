// The owner's passkey through the REAL payment code (payX402 -> AgentSession -> client -> signer), offline: the RPC, the shop and the
// authenticator are stand-ins, everything between them is the product. Shows that the passkey signs the approved payment and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { rpc, xdr, Account, Address, Keypair, SorobanDataBuilder, StrKey, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';
import { AGENT_TESTNET, AgentSession, boundAgentKeyData, planAgentDelegation, planEmergencyRule, SESSION_TESTNET, TxError, hex, parseAmount, payX402 } from '../src/index.js';
import { createGate, ownerCall, passkeyOwner } from '../../web/agent/owner-passkey.js';

const USDC = SESSION_TESTNET.tokens.USDC.token, ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7)), SHOP = Keypair.random().publicKey(), OTHER = Keypair.random().publicKey();
// ---- stand-in RPC: records the auth entry of the requested call, then accepts the signed one. `swap` lets it answer with another call.
let swap = null; const P = rpc.Server.prototype;
P.getAccount = async (k) => new Account(k, '1'); P.getLatestLedger = async () => ({ sequence: 1000 });
P.simulateTransaction = async (tx) => {
  const f = tx.operations[0].func.invokeContract(), signed = tx.operations[0].auth?.length;
  const entry = () => new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(ACCOUNT).toScAddress(), nonce: xdr.Int64.fromString('42'), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() })),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(swap ?? f), subInvocations: [] }) });
  return { _parsed: true, id: '1', latestLedger: 1000, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: '1000', result: { auth: signed ? [] : [entry()], retval: xdr.ScVal.scvVoid() } };
};
// ---- stand-in authenticator (a test key, not a passkey): counts prompts and keeps what it was asked to sign
const sk = p256.utils.randomSecretKey(), prompts = []; let close = false;
const te = new TextEncoder(), get = async ({ publicKey: o }) => {
  prompts.push(o); if (close) throw Object.assign(new Error('closed'), { name: 'NotAllowedError' });
  const authenticatorData = new Uint8Array([...sha256(te.encode('localhost')), 0x05, 0, 0, 0, 0]), clientDataJSON = te.encode(JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(o.challenge).toString('base64url'), origin: 'http://localhost' }));
  return { response: { authenticatorData, clientDataJSON, signature: p256.sign(new Uint8Array([...authenticatorData, ...sha256(clientDataJSON)]), sk, { lowS: true, format: 'der' }) } };
};
Object.defineProperty(globalThis, 'navigator', { value: { credentials: { get } }, configurable: true }); globalThis.location = { hostname: 'localhost' };

const gate = createGate(), stored = { credentialId: 'aa', publicKey: hex(p256.getPublicKey(sk, false)) };
const session = new AgentSession({ passkeySigner: (s, v) => passkeyOwner(s, v, gate), state: { account: ACCOUNT, agentPolicy: AGENT_TESTNET.agentPolicy, ownerKind: 'passkey', passkey: stored, mldsaSeed: '11'.repeat(32), feePayer: Keypair.random().secret(), adminRuleId: 0, emergencyRuleId: 1, agents: [{ name: 'research', ruleId: 2 }] } });
const pay = (to = SHOP, amount = '6') => ({ purpose: `pay ${amount} USDC`, calls: [ownerCall(session.state, 'pay', { symbol: 'USDC', to, amount })] });
const ask = (to = SHOP, amount = '6', x402 = null) => session.requestApproval({ ruleId: 2, symbol: 'USDC', to, amount, reason: 'x', x402 });
const reset = () => { prompts.length = 0; close = false; swap = null; gate.disarm(); };
const URL_ = 'http://shop/x'; let sent;
const shop = async (u, o = {}) => { if (o.headers?.['PAYMENT-SIGNATURE']) sent.push(JSON.parse(atob(o.headers['PAYMENT-SIGNATURE'])));
  return { status: 402, headers: new Map([['PAYMENT-REQUIRED', btoa(JSON.stringify({ x402Version: 2, resource: { url: URL_ }, accepts: [{ scheme: 'exact', network: 'stellar:testnet', amount: '60000000', asset: USDC, payTo: SHOP, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } }] }))]]), json: async () => ({ error: 'stand-in' }) }; };

test('an approved shop payment: one prompt with user verification required, and both owner signatures are in what is sent', async () => {
  reset(); sent = []; gate.arm(pay());
  await payX402(session, URL_, { by: 'owner', approved: ask(SHOP, '6', URL_), fetchImpl: shop });
  assert.equal(prompts.length, 1); assert.equal(prompts[0].userVerification, 'required'); assert.equal(sent.length, 1);
  const tx = xdr.TransactionEnvelope.fromXDR(sent[0].payload.transaction, 'base64'), auth = tx.v1().tx().operations()[0].body().invokeHostFunctionOp().auth()[0].credentials().address();
  const map = auth.signature().map(), signers = map.find((e) => scValToNative(e.key()) === 'signers').val().map();
  assert.equal(signers.length, 2, 'passkey and ML-DSA-44');
});
test('armed for one payment, asked to sign another amount, recipient or function: refused before a prompt', async () => {
  for (const other of [ask(SHOP, '60'), ask(OTHER, '6')]) { reset(); gate.arm(pay()); await assert.rejects(session.prepareApproval(other), (e) => e.code === 'not-armed'); assert.equal(prompts.length, 0); }
  reset(); gate.arm(pay()); await assert.rejects(session.resume(), (e) => e.code === 'not-armed'); assert.equal(prompts.length, 0);
});
test('one approval, one signature; nothing armed or too late: no prompt', async () => {
  reset(); gate.arm(pay()); await session.prepareApproval(ask()); await assert.rejects(session.prepareApproval(ask()), (e) => e.code === 'not-armed'); assert.equal(prompts.length, 1);
  reset(); await assert.rejects(session.prepareApproval(ask()), (e) => e.code === 'not-armed'); assert.equal(prompts.length, 0);
  let t = 0; const g = createGate({ now: () => t }); g.arm(pay()); t = 121_000; assert.equal(g.take({ account: ACCOUNT, contractId: USDC, fn: 'transfer', args: [ACCOUNT, SHOP, parseAmount('6')], ruleIds: [0] }), null);
});
test('a digest that does not belong to its description is refused: the signer recomputes it', async () => {
  reset(); gate.arm(pay()); await assert.rejects(session.firstFactor.sign(new Uint8Array(32), undefined), /does not say what it signs/);
  let seen; const real = session.firstFactor, spy = { ...real, sign: async (d, c) => { seen = c; return real.sign(d, c); } };
  await session.client.prepareAccountCall({ feePayer: session.feePayer, account: ACCOUNT, contractId: USDC, fn: 'transfer', args: session.transferArgs({ to: SHOP, amount: parseAmount('6') }), signers: [spy, session.pq], ruleIds: [0] });
  gate.arm(pay()); await assert.rejects(session.firstFactor.sign(new Uint8Array(32).fill(9), seen), /does not match its description/); assert.equal(prompts.length, 1);
});
test('an RPC that answers with another call gets no signature', async () => {
  reset(); gate.arm(pay()); swap = new xdr.InvokeContractArgs({ contractAddress: new Address(USDC).toScAddress(), functionName: 'transfer', args: [new Address(ACCOUNT).toScVal(), new Address(OTHER).toScVal(), nativeToScVal(60_000_000n, { type: 'i128' })] });
  await assert.rejects(session.prepareApproval(ask()), /refusing to sign/); assert.equal(prompts.length, 0);
});
test('the prompt is closed: the real payment code reports a cancellation, sends nothing, and signs with no other key', async () => {
  reset(); sent = []; close = true; gate.arm(pay());
  await assert.rejects(payX402(session, URL_, { by: 'owner', approved: ask(SHOP, '6', URL_), fetchImpl: shop }), (e) => e.code === 'passkey-cancelled' && !(e instanceof TxError)); assert.equal(sent.length, 0); assert.equal(prompts.length, 1);
});
test('the stop switch works with a passkey: suspend and revoke are armed as their own exact calls', async () => {
  P.sendTransaction = async () => ({ status: 'PENDING', hash: 'ab'.repeat(32) }); P.getTransaction = async () => ({ status: 'SUCCESS', returnValue: xdr.ScVal.scvVoid(), ledger: 1 });
  for (const [what, x] of [['suspend'], ['revoke', 'research'], ['resume']]) {
    reset(); gate.arm({ purpose: what, calls: [ownerCall(session.state, what, x)] });
    assert.equal((await (what === 'revoke' ? session.revoke(2) : session[what]())).outcome, 'confirmed'); assert.equal(prompts.length, 1, what);
  }
});
test('the set-up is armed for its three rule changes and nothing else', async () => {
  const plan = planEmergencyRule({ agentBrake: AGENT_TESTNET.agentBrake, passkeySigner: { verifier: SESSION_TESTNET.p256Verifier, keyData: p256.getPublicKey(sk, false) } }).steps[0];
  const agent = planAgentDelegation({ agentPolicy: AGENT_TESTNET.agentPolicy, agentSigner: { verifier: AGENT_TESTNET.agentPolicy, keyData: boundAgentKeyData({ publicKey: new Uint8Array(32).fill(3), ruleId: 2, account: ACCOUNT }) }, account: ACCOUNT, ruleId: 2, name: 'research', validUntilLedger: 5000,
    config: { oracle: SESSION_TESTNET.reflector, maxPriceAge: 900, tokens: [{ token: USDC, asset: 'USDC', symbol: 'USDC', decimals: 7, maxPerTxUnits: '10', dailyUnits: '100', priceBandUsd: ['0.95', '1.05'] }], recipients: [SHOP], maxPerTxUsd: '5', dailyLimitUsd: '8', poolLimitUsd: '12', expiresAt: Math.floor(Date.now() / 1000) + 86400 } }).steps[0];
  const call = (x) => session.client.prepareAccountCall({ feePayer: session.feePayer, account: ACCOUNT, contractId: ACCOUNT, fn: x.fn, args: x.args, signers: session.owner, ruleIds: [0] });
  reset(); gate.arm({ purpose: 'set-up', calls: [ownerCall(null, 'setup')] }); await call(plan); await call(agent); await assert.rejects(session.prepareApproval(ask()), (e) => e.code === 'not-armed', 'no payment during the set-up');
  await call(agent); await assert.rejects(call(agent), (e) => e.code === 'not-armed'); assert.equal(prompts.length, 3);
});
