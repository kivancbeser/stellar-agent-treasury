#!/usr/bin/env node
// What the same operations would cost NOW on agent-policy v7 and v8, by simulation on Stellar testnet. SENDS NOTHING.
//   node scripts/economics-simulate.mjs [> docs/full-orbit/economics-simulated.json]
// Uses the throwaway accounts that scripts/measure-v8-day.mjs created on 20 December 2026 (keys in ~/.hpq-measure, outside the
// repository, never printed). Each operation is signed and simulated with its signatures, so the real account, policy, brake, oracle and
// token code runs against the current ledger. sendTransaction is replaced by a function that throws, signatures expire after 5 ledgers,
// and the state file is only read. A simulation returns the resource fee the network asks for, including the RPC's own margin.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { rpc, Keypair, Operation, Address, TransactionBuilder, Account, xdr, nativeToScVal } from '@stellar/stellar-sdk';
import { AgentSession, AGENT_TESTNET, SESSION_TESTNET, TESTNET, addr, agentRecordKeys, boundAgentKeyData, createClient, nextContextRuleId, planAgentDelegation, planEmergencyCall, planEmergencyRule, planResumeAgents, readRuleIds, signerScVal, unhex } from '../sdk/src/index.js';
import { readPrices } from './lib/network-prices.mjs';

const SHOP = 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA', DAY = 86_400, XLM = SESSION_TESTNET.tokens.XLM.token;
const file = `${process.env.HPQ_MEASURE_DIR ?? `${homedir()}/.hpq-measure`}/v8-day.json`, saved = JSON.parse(readFileSync(file, 'utf8'));
const never = () => { throw new Error('this script never sends'); }; rpc.Server.prototype.sendTransaction = never;
const server = new rpc.Server(TESTNET.rpcUrl), prices = await readPrices(server);

/** Splits a simulated resource fee: what the declared resources cost, and the rest (rent, events, the RPC's margin). */
function split(p) {
  const r = p.data.resources(), f = prices.fees, kb = (n, x) => Math.ceil((n * x) / 1024), env = p.bytes;
  const fixed = Math.ceil((r.instructions() * f.instruction) / 10_000) + r.footprint().readWrite().length * f.writeEntry + kb(r.writeBytes(), f.write1kb) + kb(r.diskReadBytes(), f.read1kb) + kb(env + 300, f.historical1kb) + kb(env, f.txSize1kb);
  return { feeStroops: p.fee, rentEventsAndMarginStroops: Math.max(0, p.fee - fixed), instructions: r.instructions(), writeBytes: r.writeBytes(), entriesWritten: r.footprint().readWrite().length };
}
async function one(a) {
  const c = createClient({ readSource: SHOP, authValidityLedgers: 5 }), s = new AgentSession({ client: c, state: structuredClone(a.session) }), account = s.account, out = {};
  const live = a.session.agents, A = live.find((x) => x.ruleId === a.ids[0]), limits = a.limits, admin = [s.state.adminRuleId];
  const call = async (name, o) => { try { const p = await c.prepareAccountCall({ feePayer: s.feePayer, account, ...o }), data = p.tx.toEnvelope().v1().tx().ext().sorobanData(); out[name] = split({ fee: p.minResourceFee, data, bytes: p.unsignedEnvelopeBytes }); } catch (e) { out[name] = { error: `${String(e.message).split('\n')[0].slice(0, 160)}${e.codes?.length ? ` codes ${e.codes}` : ''}` }; } };
  const plain = async (name, op) => { const tx = new TransactionBuilder(new Account(s.feePayer.publicKey(), '0'), { fee: '100', networkPassphrase: TESTNET.passphrase }).addOperation(op).setTimeout(60).build(), sim = await server.simulateTransaction(tx); out[name] = rpc.Api.isSimulationError(sim) ? { error: sim.error.split('\n')[0].slice(0, 160) } : split({ fee: Number(sim.minResourceFee), data: sim.transactionData.build(), bytes: tx.toEnvelope().toXDR().length }); };
  const transfer = { contractId: XLM, fn: 'transfer', args: s.transferArgs({ to: SHOP, amount: 10_000_000n }) };
  // set-up, the same for both versions
  await plain('create the smart account', Operation.createCustomContract({ address: new Address(s.feePayer.publicKey()), wasmHash: unhex(SESSION_TESTNET.accountWasm), salt: crypto.getRandomValues(new Uint8Array(32)), constructorArgs: [xdr.ScVal.scvVec(s.owner.map(signerScVal)), xdr.ScVal.scvMap([])] }));
  const em = planEmergencyRule({ agentBrake: AGENT_TESTNET.agentBrake, passkeySigner: s.firstFactor }).steps[0];
  await call('add the emergency rule', { contractId: account, fn: em.fn, args: em.args, signers: s.owner, ruleIds: admin });
  // one more agent with this treasury's own limits
  const ruleId = await nextContextRuleId(c, account, s.feePayer.publicKey()), key = Keypair.random(), { sequence } = await server.getLatestLedger();
  const config = { oracle: SESSION_TESTNET.reflector, maxPriceAge: 900, tokens: limits.symbols.map((n) => { const t = SESSION_TESTNET.tokens[n]; return { token: t.token, asset: n, symbol: n, decimals: t.decimals, maxPerTxUnits: String(limits.maxPerTxUnits), dailyUnits: String(limits.maxPerTxUnits * 16), priceBandUsd: t.band }; }), recipients: limits.recipients, maxPerTxUsd: limits.maxPerTxUsd, dailyLimitUsd: limits.dailyLimitUsd, poolLimitUsd: limits.poolLimitUsd, expiresAt: Math.floor(Date.now() / 1000) + 3 * DAY };
  const add = planAgentDelegation({ agentPolicy: s.policy, agentSigner: { verifier: s.policy, keyData: boundAgentKeyData({ publicKey: new Uint8Array(key.rawPublicKey()), ruleId, account }) }, config, account, ruleId, name: 'economics', validUntilLedger: sequence + 60_000 }).steps[0];
  await call('register one more agent', { contractId: account, fn: add.fn, args: add.args, signers: s.owner, ruleIds: admin });
  // payments
  await call('agent payment, next day', { ...transfer, signers: [s.agentSigner(A.ruleId)], ruleIds: [A.ruleId] });
  await call('owner-approved payment', { ...transfer, signers: s.owner, ruleIds: admin });
  // controls
  for (const action of ['suspend', 'revoke']) { const p = planEmergencyCall({ agentBrake: AGENT_TESTNET.agentBrake, agentPolicy: s.policy, account, emergencyRuleId: s.state.emergencyRuleId, action, agentRuleId: A.ruleId }); await call(action, { contractId: p.contractId, fn: p.fn, args: p.args, signers: [s.firstFactor], ruleIds: p.ruleIds }); }
  const res = planResumeAgents({ agentPolicy: s.policy, account, adminRuleId: admin[0] }); await call('resume', { contractId: res.contractId, fn: res.fn, args: res.args, signers: s.owner, ruleIds: res.ruleIds });
  await call('change the shared limit', { contractId: s.policy, fn: 'set_pool_limit', args: [addr(account), nativeToScVal(100_000_000n, { type: 'i128' })], signers: s.owner, ruleIds: admin });
  return { version: a.version, account, operations: out };
}
const accounts = []; for (const a of saved.accounts) accounts.push(await one(a));
const report = { what: 'SIMULATION on current testnet state, nothing sent', at: prices.at, unit: 'stroops (1 XLM = 10,000,000)', prices, accounts };
console.log(JSON.stringify(report, null, 1));
const names = Object.keys(accounts[0].operations), x = (o) => (o.error ? o.error.slice(0, 40) : (o.feeStroops / 1e7).toFixed(4));
for (const n of names) console.error(n.padEnd(28), accounts.map((a) => `${a.version} ${x(a.operations[n])}`).join(' | '));
