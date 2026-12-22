// The owner's passkey through the REAL payment code (payX402 -> AgentSession -> client -> signer), offline: the RPC, the shop and the
// authenticator are stand-ins, everything between them is the product. Shows that the passkey signs the approved payment and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { rpc, xdr, Account, Address, Keypair, SorobanDataBuilder, StrKey, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';
import { AGENT_TESTNET, AgentSession, planEmergencyRule, readArg, SESSION_TESTNET, TxError, hex, parseAmount, payX402 } from '../src/index.js';
import { createGate, ownerCall, passkeyOwner } from '../../web/agent/owner-passkey.js';
import { describeSetup, fixedOf, planSetup, setupCalls, verifySetup } from '../../web/agent/setup-terms.js';
import { setupRows } from '../../web/agent/setup-view.js';
import { isReady, setUpTreasury } from '../../web/agent/testnet-setup.js';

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

// ---- the set-up: planned once, shown, signed only as shown, read back
const LIMITS = { symbols: ['USDC', 'XLM'], maxPerTxUnits: 1000, dailyUnits: 1000, maxPerTxUsd: '5', dailyLimitUsd: '8', poolLimitUsd: '12', lifetimeSeconds: 72 * 3600 };
const fresh = (o = {}) => new AgentSession({ passkeySigner: (s, v) => passkeyOwner(s, v, gate), state: { account: ACCOUNT, agentPolicy: AGENT_TESTNET.agentPolicy, ownerKind: 'passkey', passkey: stored, mldsaSeed: '11'.repeat(32), feePayer: Keypair.random().secret(), adminRuleId: 0, agents: [], ...o } });
const plan = planSetup({ agents: { research: [SHOP], operations: [OTHER] }, limits: LIMITS, ledger: 1000 });
const sign = (s, c) => s.client.prepareAccountCall({ feePayer: s.feePayer, account: ACCOUNT, contractId: c.contractId, fn: c.fn, args: (c.args ?? c.argsXdr.map((x) => xdr.ScVal.fromXDR(x, 'base64'))), signers: s.owner, ruleIds: [0] });
const refused = async (s, c, why) => { const n = prompts.length; await assert.rejects(sign(s, c), (e) => e.code === 'not-armed', why); assert.equal(prompts.length, n, why); };

test('set-up: the terms shown are decoded from the exact calls, and cover every setting', () => {
  const t = describeSetup(setupCalls(fresh(), plan)), [r, o] = t.agents;
  assert.equal(t.account, ACCOUNT); assert.equal(t.stop.contract, AGENT_TESTNET.agentBrake); assert.equal(t.stop.signer.key, stored.publicKey);
  assert.deepEqual([r.name, r.ruleId, r.policy, r.policyVersion, r.perPaymentUsd, r.dailyUsd, r.sharedUsd, r.recipients, r.expiresAt, r.validUntilLedger], ['research', 2, AGENT_TESTNET.agentPolicy, 7, '5', '8', '12', [SHOP], plan.expiresAt, plan.validUntilLedger]);
  assert.deepEqual(r.assets.map((a) => [a.symbol, a.token, a.perPayment, a.daily]), [['USDC', USDC, '1000', '1000'], ['XLM', SESSION_TESTNET.tokens.XLM.token, '1000', '1000']]);
  assert.equal(r.publicKey, hex(new Uint8Array(Keypair.fromSecret(plan.agents[0].secret).rawPublicKey()))); assert.notEqual(r.publicKey, o.publicKey); assert.deepEqual(o.recipients, [OTHER]);
  const html = setupRows(t); for (const x of ['$12 for both', '$5 per payment, $8 in any 24 hours', 'v7, default', ACCOUNT, SHOP, OTHER, USDC, r.publicKey, AGENT_TESTNET.agentBrake, String(plan.validUntilLedger)]) assert.ok(html.includes(x), x);
});
test('set-up: the passkey signs the three approved calls once each, and nothing that differs in any setting', async () => {
  const s = fresh(), calls = setupCalls(s, plan), agent = (limits, fixed = {}, a = plan.agents[0]) => s.planAgent(a.name, { ...LIMITS, recipients: a.recipients, ...limits }, { ...fixedOf(plan, a), ...fixed });
  const arm = () => { reset(); gate.arm({ purpose: 'set-up', calls }); }; arm();
  const other = { 'limit per payment': [{ maxPerTxUsd: '5.01' }], 'agent budget': [{ dailyLimitUsd: '9' }], 'shared budget': [{ poolLimitUsd: '13' }], 'token amount': [{ maxPerTxUnits: 1001, dailyUnits: 1001 }], assets: [{ symbols: ['USDC'] }], recipient: [{ recipients: [OTHER] }], 'one more recipient': [{ recipients: [SHOP, OTHER] }], expiry: [{}, { expiresAt: plan.expiresAt + 1 }], 'last ledger': [{}, { validUntilLedger: plan.validUntilLedger + 1 }], 'agent key': [{}, { secret: Keypair.random().secret() }], rule: [{}, { ruleId: 4 }] };
  for (const [why, a] of Object.entries(other)) await refused(s, agent(...a), why);
  const v8 = fresh({ agentPolicy: AGENT_TESTNET.agentPolicyV8 }); await refused(v8, v8.planAgent('research', { ...LIMITS, recipients: [SHOP] }, fixedOf(plan, plan.agents[0])), 'policy version');
  await assert.rejects(s.prepareApproval(ask()), (e) => e.code === 'not-armed', 'no payment during the set-up'); assert.equal(prompts.length, 0);
  for (const c of calls) await sign(s, c); assert.equal(prompts.length, 3); for (const c of calls) await refused(s, c, 'a second time');
});
test('set-up: a gate entry that does not say its arguments matches nothing', () => {
  const g = createGate(), c = setupCalls(fresh(), plan)[1], { argsXdr, ...open } = c; g.arm({ purpose: 'x', calls: [open] }); assert.equal(g.take({ ...c, args: [] }), null);
});
test('set-up: what cannot be shown completely cannot be approved', () => {
  const s = fresh(), calls = setupCalls(s, plan), b64 = (l) => l.map((x) => x.toXDR('base64')), bad = (i, c) => assert.throws(() => describeSetup(calls.map((x, j) => (j === i ? { ...x, ...c } : x))), (e) => e.code === 'SETUP_NOT_SHOWABLE');
  const args = calls[1].argsXdr.map((x) => xdr.ScVal.fromXDR(x, 'base64')), pol = args[4].map(), swapArg = (n, v) => b64(args.map((x, i) => (i === n ? v : x)));
  bad(1, { argsXdr: swapArg(4, xdr.ScVal.scvMap([])) }); // an agent key with no policy would have full control
  bad(1, { argsXdr: swapArg(4, xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: new Address(ACCOUNT).toScVal(), val: pol[0].val() })])) }); // an unknown policy contract
  bad(1, { ruleId: 9 }); bad(1, { fn: 'remove_context_rule' }); bad(1, { contractId: USDC });
  bad(0, { argsXdr: b64(planEmergencyRule({ agentBrake: AGENT_TESTNET.agentPolicy, passkeySigner: s.firstFactor }).steps[0].args) }); // the stop key could then resume
  bad(2, { argsXdr: b64(s.planAgent('operations', { ...LIMITS, poolLimitUsd: '13', recipients: [OTHER] }, fixedOf(plan, plan.agents[1])).args) }); // two different shared budgets
});
test('set-up: the ledger is read back and compared; any difference is found', async () => {
  const s = fresh(), calls = setupCalls(s, plan), dec = (c) => c.argsXdr.map(readArg), ext = (x) => ['External', x.verifier, Buffer.from(x.keyData)];
  const ledger = (change = () => {}) => {
    const L = { count: 4, version: 7, brake: AGENT_TESTNET.agentBrake, pool: { limit: 120_000_000n, spent: 0n, agents: 2 }, rules: { 0: { context_type: ['Default'], name: 'admin', signers: s.owner.map(ext), policies: [], valid_until: undefined } }, params: {}, status: {} };
    for (const c of calls) { const [scope, name, until, signers, policies] = dec(c); L.rules[c.ruleId] = { context_type: scope, name, signers, policies: Object.keys(policies ?? {}), valid_until: until ?? undefined }; if (c.what !== 'stop') { L.params[c.ruleId] = { params: Object.values(policies)[0] }; L.status[c.ruleId] = { revoked: false, expired: false }; } }
    change(L); s.client.view = async (c, fn, a) => { const id = a.length ? readArg(a.at(-1).toXDR('base64')) : null; return { get_context_rules_count: () => L.count, get_context_rule: () => L.rules[id], version: () => L.version, get_brake: () => L.brake, get_pool: () => L.pool, get_agent: () => L.params[id], status: () => L.status[id] }[fn](); }; return verifySetup(s, calls);
  };
  const good = await ledger(); assert.deepEqual(good.checks.filter((c) => !c.ok), []); assert.equal(good.ok, true); assert.equal(good.ledger, 1000);
  const wrong = { 'an extra rule': (L) => { L.count = 5; }, 'an extra owner key': (L) => { L.rules[0].signers.push(['External', AGENT_TESTNET.agentPolicy, Buffer.alloc(32)]); }, 'one owner key': (L) => { L.rules[0].signers.pop(); }, 'shared budget': (L) => { L.pool.limit = 120_000_001n; }, version: (L) => { L.version = 8; }, 'stop contract': (L) => { L.brake = USDC; },
    'agent limit': (L) => { L.params[2].params.max_per_tx_usd = 50_000_001n; }, recipient: (L) => { L.params[3].params.recipients = [SHOP]; }, policy: (L) => { L.rules[2].policies = []; }, 'agent key': (L) => { L.rules[2].signers = L.rules[3].signers; }, revoked: (L) => { L.status[2].revoked = true; }, 'stop scope': (L) => { L.rules[1].context_type = ['Default']; } };
  for (const [why, f] of Object.entries(wrong)) { const r = await ledger(f); assert.equal(r.ok, false, why); assert.ok(r.checks.some((c) => !c.ok && c.expected !== c.found), why); }
});
test('set-up through setUpTreasury: declined means no prompt and nothing sent; a retry shows the same terms', async () => {
  reset(); let n = 0; const real = P.sendTransaction; P.sendTransaction = async () => { n++; throw new Error('sent'); }; const seen = [], s = fresh(), state = { session: s.toJSON(), funded: true, xlm: true, payer: Keypair.random().secret() };
  const go = () => setUpTreasury({ state, owner: { passkey: stored, factory: (x, v) => passkeyOwner(x, v, gate) }, approve: async (x) => { seen.push(x); return false; } });
  for (let i = 0; i < 2; i++) await assert.rejects(go(), (e) => e.code === 'setup-declined'); P.sendTransaction = real;
  assert.equal(n, 0); assert.equal(prompts.length, 0); assert.equal(seen[0].calls.length, 3); assert.deepEqual(seen[0], seen[1]); assert.equal(isReady(state), false); assert.equal(seen[0].terms.agents[0].policyVersion, 7, 'v7 is the default');
});

test('set-up: an account that was created but got no XLM is not passed over; a retry moves it once, and never twice', async () => {
  // 22 December 2026, treasury CDQAUMJX…: the account existed, the 50 XLM did not, and the set-up said nothing.
  const run = async (balance) => {
    const s = fresh(), moved = [], state = { session: s.toJSON(), funded: true, payer: Keypair.random().secret() }, { fundToken, balance: read } = AgentSession.prototype;
    AgentSession.prototype.balance = async () => balance; AgentSession.prototype.fundToken = async (o) => { moved.push(o); return { hash: 'h' }; };
    try { await assert.rejects(setUpTreasury({ state, owner: { passkey: stored, factory: (x, v) => passkeyOwner(x, v, gate) }, approve: async () => false }), (e) => e.code === 'setup-declined'); } finally { Object.assign(AgentSession.prototype, { fundToken, balance: read }); }
    return { moved, state };
  };
  const none = await run('0'); assert.deepEqual(none.moved, [{ symbol: 'XLM', to: ACCOUNT, amount: '50' }]); assert.equal(none.state.xlm, true); assert.ok(none.state.txs.some((t) => t.what.includes('50 test XLM')));
  const there = await run('50'); assert.deepEqual(there.moved, []); assert.equal(there.state.xlm, true);
  const ready = { session: { account: 'C', emergencyRuleId: 1, agents: [1, 2] }, funded: true, verified: { ok: true }, kept: true }; assert.equal(isReady(ready), false); assert.equal(isReady({ ...ready, xlm: true }), true);
});
