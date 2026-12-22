#!/usr/bin/env node
// Extends the time that this project's shared contracts stay live on Stellar testnet. Nothing else: the only operation is ExtendFootprintTtl.
//   node scripts/extend-lifetimes.mjs                              checks and simulates, SENDS NOTHING
//   E2E_TESTNET_WRITE=1 node scripts/extend-lifetimes.mjs --first  one inexpensive extension, then reads the ledger
//   E2E_TESTNET_WRITE=1 node scripts/extend-lifetimes.mjs --rest   the others, one at a time, each checked on the ledger
//   ... --earlier                                                the three older contracts that only the signer demo and the Build Your Bridge version use
// Limits approved by the owner on 22 December 2026, testnet only: 300 XLM and 15 transactions; --earlier 100 XLM and 6 transactions, same account.
// Every attempt is written down before it is sent. An attempt without an answer stops everything; it is never sent again by itself.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rpc, xdr, Address, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, Account } from '@stellar/stellar-sdk';
import { AGENT_TESTNET, SESSION_TESTNET, TESTNET, TESTNET_CONTRACTS } from '../sdk/src/index.js';

const DAY = 17_280, DAYS = 30, EARLIER = process.argv.includes('--earlier'), MAX_XLM = EARLIER ? 100 : 300, MAX_TX = EARLIER ? 6 : 15, PASSPHRASE = 'Test SDF Network ; September 2015', mode = process.argv.slice(2).find((x) => x !== '--earlier') ?? 'plan';
const ROOT = new URL('..', import.meta.url).pathname, RECORD = `${ROOT}docs/full-orbit/ttl-extensions${EARLIER ? '-earlier' : ''}.json`, KEY = `${process.env.HOME}/.hpq-measure/ttl-payer.json`, SIM_SOURCE = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA';
const stop = (why) => { console.error(`STOPPED: ${why}`); process.exit(1); }, json = (f) => JSON.parse(readFileSync(`${ROOT}deployments/${f}`, 'utf8')), sha = (b) => createHash('sha256').update(b).digest('hex'), xlm = (s) => (s / 1e7).toFixed(4);
if (!['plan', '--first', '--rest'].includes(mode)) stop('unknown option'); if (mode !== 'plan' && process.env.E2E_TESTNET_WRITE !== '1') stop('sending needs E2E_TESTNET_WRITE=1');

// What the records in deployments/ say. The verifier's hash was never recorded there, so its code is only checked against its own hash.
const v3 = json('testnet-v030-exp.json'), v8 = json('testnet-v8-experiment.json').agentPolicyV8, base = json('testnet.json');
const v2 = json('testnet-v2.json'), at = (a) => Object.values(v2).find((x) => x?.address === a) ?? {}, ORACLE = 'CDR6YHSWFVDL53CD4I37XNEWPLC5ICOEV2Q5TK4DKR2ZJHOVWHND3L5F';
const CONTRACTS = EARLIER ? [['USD policy v1', TESTNET_CONTRACTS.usdTierPolicy, base.usd_tier_policy, 'ddba3aee2f75cbbfcd0586150cfea4a13b617db1c58f5ab3208cc60cca761b34'], ['dual-limit policy v2', TESTNET_CONTRACTS.dualLimitPolicy, at(TESTNET_CONTRACTS.dualLimitPolicy).address, at(TESTNET_CONTRACTS.dualLimitPolicy).wasmHash], ['test oracle', ORACLE, at(ORACLE).address, at(ORACLE).wasmHash]] : [['ML-DSA-44 verifier', SESSION_TESTNET.mldsaVerifier, base.mldsa_verifier, null], ['agent-policy v7', AGENT_TESTNET.agentPolicy, v3.agentPolicy.address, v3.agentPolicy.wasmHash], ['agent-policy v8', AGENT_TESTNET.agentPolicyV8, v8.address, v8.wasmHash], ['agent-brake', AGENT_TESTNET.agentBrake, v3.agentBrake.address, v3.agentBrake.wasmHash]];
const server = new rpc.Server(TESTNET.rpcUrl), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const instance = (c) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(c).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent() })), code = (h) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, 'hex') }));
const read = async (key) => { const r = await server.getLedgerEntries(key), e = r.entries[0]; return e ? { ledger: r.latestLedger, until: e.liveUntilLedgerSeq, valueSha256: sha(e.val.toXDR()), val: e.val } : null; };

if ((await server.getNetwork()).passphrase !== PASSPHRASE || TESTNET.passphrase !== PASSPHRASE) stop('this is not Stellar testnet');
const entries = [];
for (const [name, used, recorded, hash] of CONTRACTS) {
  if (used !== recorded) stop(`${name}: the SDK and deployments/ name different contracts`);
  const i = await read(instance(used)); if (!i) stop(`${name}: the instance is not on the ledger`);
  const h = i.val.contractData().val().instance().executable().wasmHash().toString('hex'); if (hash && h !== hash) stop(`${name}: runs ${h}, recorded ${hash}`);
  entries.push({ name: `${name}, instance`, contract: used, key: instance(used), ...i }, { name: `${name}, code`, contract: used, wasmHash: h, key: code(h), ...await read(code(h)) });
}
if (!EARLIER) entries.push({ name: 'smart account code', wasmHash: SESSION_TESTNET.accountWasm, key: code(SESSION_TESTNET.accountWasm), ...await read(code(SESSION_TESTNET.accountWasm)) });
for (const e of entries) {
  if (!e.until || e.until <= e.ledger) stop(`${e.name} is not live: it needs a restoration, which is not approved`);
  if (e.wasmHash && sha(e.val.contractCode().code()) !== e.wasmHash) stop(`${e.name}: the code does not match its hash`);
}

const record = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : { what: 'Lifetime extensions of the shared contracts on Stellar testnet. ExtendFootprintTtl only; no contract was deployed, called or changed.', limits: { xlm: MAX_XLM, transactions: MAX_TX, days: DAYS }, before: null, transactions: [], after: null };
const save = () => writeFileSync(RECORD, JSON.stringify(record, null, 1) + '\n'), open = record.transactions.find((t) => t.status === 'sent'); if (open) stop(`the outcome of ${open.hash} is not known. Look it up first; nothing is sent again by itself`);
const spent = () => record.transactions.reduce((n, t) => n + (t.feeStroops ?? t.maxFeeStroops), 0), needs = (e) => e.until - e.ledger < (DAYS - 0.5) * DAY;
const build = (source, sequence, key) => new TransactionBuilder(new Account(source, sequence), { fee: '1000', networkPassphrase: PASSPHRASE }).setSorobanData(new SorobanDataBuilder().setReadOnly([key]).build()).addOperation(Operation.extendFootprintTtl({ extendTo: DAYS * DAY })).setTimeout(60).build();
const simulate = async (tx, name) => { const s = await server.simulateTransaction(tx); if (rpc.Api.isSimulationError(s)) stop(`simulation of ${name} failed: ${s.error}`); if (rpc.Api.isSimulationRestore(s)) stop(`${name} needs a restoration`); return s; };
/** Prices everything that is still to do, and stops when the whole would leave the approved limits. */
async function plan(todo) {
  const prices = await Promise.all(todo.map(async (e) => Number((await simulate(build(SIM_SOURCE, '0', e.key), e.name)).minResourceFee) + 1000)), total = spent() + prices.reduce((a, b) => a + b, 0), count = record.transactions.length + todo.length;
  if (total > MAX_XLM * 1e7) stop(`the total would be ${xlm(total)} XLM, more than ${MAX_XLM}`); if (count > MAX_TX) stop(`${count} transactions, more than ${MAX_TX}`);
  return { prices, total, count };
}
let todo = entries.filter(needs); const p = await plan(todo);
console.log(`Testnet confirmed, ledger ${entries.at(-1).ledger}. Contracts, hashes and live state checked.`);
for (const e of entries) { const i = todo.indexOf(e); console.log(e.name.padEnd(30), `live until ${e.until}, ${((e.until - e.ledger) / DAY).toFixed(2)} days`, i < 0 ? 'enough' : `extension simulated at ${xlm(p.prices[i])} XLM`); }
console.log(`${record.transactions.length} sent before. All together: ${p.count} transactions, at most ${xlm(p.total)} XLM.`);
if (mode === 'plan' || !todo.length) process.exit(0);

record.before ??= Object.fromEntries(entries.map((e) => [e.name, { contract: e.contract, wasmHash: e.wasmHash, liveUntilLedgerSeq: e.until, readAtLedger: e.ledger, valueSha256: e.valueSha256 }]));
let payer;
if (existsSync(KEY)) { payer = Keypair.fromSecret(JSON.parse(readFileSync(KEY, 'utf8')).secret); record.payer ??= payer.publicKey(); } else if (EARLIER) stop('the approved account does not exist');
else { payer = Keypair.random(); mkdirSync(`${process.env.HOME}/.hpq-measure`, { recursive: true, mode: 0o700 }); writeFileSync(KEY, JSON.stringify({ secret: payer.secret() }), { mode: 0o600 }); chmodSync(KEY, 0o600); const r = await fetch(`${TESTNET.friendbot}?addr=${payer.publicKey()}`); if (!r.ok) stop(`Friendbot answered ${r.status}`); record.payer = payer.publicKey(); save(); console.log('temporary account funded by Friendbot:', payer.publicKey()); }

if (mode === '--first') todo = [todo.reduce((a, b) => (p.prices[todo.indexOf(a)] <= p.prices[todo.indexOf(b)] ? a : b))]; else if (!record.transactions.length) stop('run --first before');
else todo.sort((a, b) => a.until - b.until); // what ends first comes first
for (const [i, e] of todo.entries()) {
  await plan(todo.slice(i)); // the price again, right before sending
  const acct = await server.getAccount(payer.publicKey()), raw = build(payer.publicKey(), acct.sequenceNumber(), e.key), tx = rpc.assembleTransaction(raw, await simulate(raw, e.name)).build();
  if (tx.operations.length !== 1 || tx.operations[0].type !== 'extendFootprintTtl' || spent() + Number(tx.fee) > MAX_XLM * 1e7) stop('the transaction is not what was approved');
  tx.sign(payer); const t = { entry: e.name, hash: tx.hash().toString('hex'), maxFeeStroops: Number(tx.fee), status: 'sent', at: new Date().toISOString() }; record.transactions.push(t); save();
  const s = await server.sendTransaction(tx); if (s.status !== 'PENDING') { if (s.status === 'ERROR') { t.status = 'not accepted'; t.feeStroops = 0; } save(); stop(`${e.name}: the network answered ${s.status}`); }
  let r; for (let n = 0; n < 60; n++) { await wait(1000); r = await server.getTransaction(t.hash); if (r.status !== 'NOT_FOUND') break; }
  if (r.status === 'NOT_FOUND') stop(`no answer for ${t.hash}`);
  t.status = r.status === 'SUCCESS' ? 'confirmed' : 'failed'; t.feeStroops = Number(r.resultXdr.feeCharged().toString()); t.ledger = r.ledger; save(); if (r.status !== 'SUCCESS') stop(`${e.name} failed on the ledger`);
  let now; for (let n = 0; n < 10; n++) { now = await read(e.key); if (now.ledger >= r.ledger && now.until > e.until) break; await wait(1000); } t.liveUntilLedgerSeq = now.until; t.valueUnchanged = now.valueSha256 === e.valueSha256; save();
  console.log(`${e.name}: confirmed in ledger ${r.ledger}, fee ${xlm(t.feeStroops)} XLM, live until ${now.until}. ${t.hash}`);
  if (!t.valueUnchanged || now.until < r.ledger + DAYS * DAY - 1) stop(`${e.name}: the ledger does not show the expected result`);
}

if (!entries.some((e) => needs({ ...e, until: record.transactions.find((t) => t.entry === e.name && t.status === 'confirmed')?.liveUntilLedgerSeq ?? e.until }))) {
  const latest = await server.getLatestLedger(), past = await server.getLedgers({ startLedger: latest.sequence - 5000, pagination: { limit: 1 } }), last = await server.getLedgers({ startLedger: latest.sequence - 1, pagination: { limit: 1 } });
  const a = past.ledgers[0], b = last.ledgers[0], close = (Number(b.ledgerCloseTime) - Number(a.ledgerCloseTime)) / (b.sequence - a.sequence);
  record.after = { at: new Date().toISOString(), secondsPerLedger: Number(close.toFixed(3)), measuredOverLedgers: b.sequence - a.sequence, entries: {} };
  for (const e of entries) { const n = await read(e.key); record.after.entries[e.name] = { liveUntilLedgerSeq: n.until, readAtLedger: n.ledger, endsAbout: new Date((Number(b.ledgerCloseTime) + (n.until - b.sequence) * close) * 1000).toISOString().slice(0, 16) + 'Z', unchanged: n.valueSha256 === record.before[e.name].valueSha256 }; }
  record.feesStroops = spent(); save(); console.log(`Done: ${record.transactions.length} transactions, ${xlm(spent())} XLM. One ledger takes ${close.toFixed(3)} s.`); console.table(record.after.entries);
}
