#!/usr/bin/env node
// How long the shared contracts of this project stay live on Stellar testnet, and what it would cost now to extend them. SENDS NOTHING.
//   node scripts/contract-lifetimes.mjs [days=14] [--json]
// A contract is two ledger entries, its instance and its code. When one is archived, the next transaction that needs it must also restore
// it and pay rent for a new minimum lifetime. Every treasury, the Playground and the Build Your Bridge version use the same contracts.
import { rpc, xdr, Account, Address, Operation, SorobanDataBuilder, TransactionBuilder } from '@stellar/stellar-sdk';
import { AGENT_TESTNET, TESTNET_CONTRACTS, SESSION_TESTNET, TESTNET } from '../sdk/src/index.js';
import { readPrices } from './lib/network-prices.mjs';
const DAY = 17_280, SOURCE = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA', days = Number(process.argv.slice(2).find((x) => /^\d+$/.test(x)) ?? 14), server = new rpc.Server(TESTNET.rpcUrl);
const instance = (c) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(c).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent() }));
const code = (h) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, 'hex') }));
const contracts = { 'agent-policy v7': AGENT_TESTNET.agentPolicy, 'agent-policy v8': AGENT_TESTNET.agentPolicyV8, 'agent-brake': AGENT_TESTNET.agentBrake, 'ML-DSA-44 verifier': SESSION_TESTNET.mldsaVerifier, 'WebAuthn verifier': SESSION_TESTNET.p256Verifier,
  // Only the earlier pages use these (signer demo, console, Build Your Bridge version), not the treasury.
  'earlier: USD policy v1': TESTNET_CONTRACTS.usdTierPolicy, 'earlier: dual-limit policy v2': TESTNET_CONTRACTS.dualLimitPolicy, 'earlier: test oracle': 'CDR6YHSWFVDL53CD4I37XNEWPLC5ICOEV2Q5TK4DKR2ZJHOVWHND3L5F', 'earlier: function guard': AGENT_TESTNET.fnGuardPolicy };
const want = []; let latest = 0;
const read = async (key) => { const r = await server.getLedgerEntries(key); latest = r.latestLedger; return r.entries[0]; };
for (const [name, c] of Object.entries(contracts)) { const i = await read(instance(c)); want.push({ name: `${name}, instance`, key: instance(c), e: i }); const h = i.val.contractData().val().instance().executable().wasmHash().toString('hex'); want.push({ name: `${name}, code`, key: code(h), e: await read(code(h)) }); }
want.push({ name: 'smart account code (every new treasury)', key: code(SESSION_TESTNET.accountWasm), e: await read(code(SESSION_TESTNET.accountWasm)) });
async function price(key) {
  const tx = new TransactionBuilder(new Account(SOURCE, '0'), { fee: '100', networkPassphrase: TESTNET.passphrase }).setSorobanData(new SorobanDataBuilder().setReadOnly([key]).build()).addOperation(Operation.extendFootprintTtl({ extendTo: days * DAY })).setTimeout(60).build();
  const s = await server.simulateTransaction(tx); return rpc.Api.isSimulationError(s) ? null : Number(s.minResourceFee);
}
const prices = await readPrices(server), rows = await Promise.all(want.map(async (w) => { const left = w.e.liveUntilLedgerSeq - latest; return { entry: w.name, bytes: w.e.val.toXDR().length, daysLeft: Number((left / DAY).toFixed(2)), endsAbout: new Date(Date.now() + left * 5000).toISOString().slice(0, 16) + 'Z', extendToDays: days, feeStroops: left >= days * DAY ? 0 : await price(w.key) }; }));
if (process.argv.includes('--json')) console.log(JSON.stringify({ what: 'SIMULATION, nothing sent', at: prices.at, ledger: latest, rentPerKbStroops: prices.rent1kb, rows }, null, 1));
else { console.log(`rent price now: ${prices.rent1kb} stroops per KB, ${(prices.rent1kb / prices.rent1kbAtTarget).toFixed(prices.rent1kb < 1e5 ? 2 : 0)} times the price at the network's target size`); for (const r of rows) console.log(r.entry.padEnd(42), `${r.daysLeft.toFixed(2).padStart(7)} days left (${r.endsAbout})`, r.feeStroops === null ? 'could not be priced' : r.feeStroops ? `extend to ${days} days: ${(r.feeStroops / 1e7).toFixed(1)} XLM` : 'long enough'); const t = rows.reduce((n, r) => n + (r.feeStroops ?? 0), 0); console.log(`all of them to ${days} days: ${(t / 1e7).toFixed(0)} XLM (Friendbot gives a new testnet account 10,000)`); }
