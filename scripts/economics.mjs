#!/usr/bin/env node
// agent-policy v7 and v8: what a two-agent treasury costs over 1, 10 and 100 payments at the network's CURRENT prices. SENDS NOTHING.
//   node scripts/economics.mjs                     reads prices and the deployed policy Wasm from testnet, runs both locally, prints a table
//   node scripts/economics.mjs --write             also writes docs/full-orbit/economics.json
//   node scripts/economics.mjs --price 10000       the same resources at another rent price (stroops per KB)
// Three kinds of numbers, never mixed in one column:
//   simulated   the deployed contracts on the current testnet ledger (scripts/economics-simulate.mjs, needs the throwaway accounts)
//   local       the deployed policy Wasm on a local ledger, priced with the current network settings (contracts/agent-policy-compare)
//   projection  the local resources at another rent price
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { rpc, xdr } from '@stellar/stellar-sdk';
import { TESTNET } from '../sdk/src/index.js';
import { readPrices } from './lib/network-prices.mjs';
const ROOT = new URL('..', import.meta.url).pathname, arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const WASM = { 'agent_policy.wasm': '18965535de154c3c7e854c08bc80df892bef0412a88ae4f986d7a29d4048132a', 'agent_policy_v8.wasm': JSON.parse(readFileSync(`${ROOT}deployments/testnet-v8-experiment.json`, 'utf8')).agentPolicyV8.wasmHash }; // v7: deployments/testnet-v030-exp.json
const server = new rpc.Server(TESTNET.rpcUrl), prices = await readPrices(server), dir = mkdtempSync(`${tmpdir()}/hpq-economics-`);
let lines; try {
  for (const [name, hash] of Object.entries(WASM)) {
    const e = (await server.getLedgerEntries(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, 'hex') })))).entries[0]; if (!e) throw new Error(`${name} is archived on testnet`);
    const code = e.val.contractCode().code(); if (createHash('sha256').update(code).digest('hex') !== hash) throw new Error(`${name}: wrong hash`); writeFileSync(`${dir}/${name}`, code);
  }
  const f = prices.fees, a = prices.archival, now = Number(arg('--price') ?? prices.rent1kb), levels = [now, prices.rent1kbAtTarget];
  const r = spawnSync('cargo', ['test', '--offline', '--quiet', 'lifecycle', '--', '--ignored', '--nocapture'], { cwd: `${ROOT}contracts/agent-policy-compare`, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, POLICY_WASM_DIR: dir, FEES: [f.instruction, f.readEntry, f.writeEntry, f.read1kb, f.write1kb, f.historical1kb, f.event1kb, f.txSize1kb].join(), RENT_DENOMINATORS: `${a.persistentDenominator},${a.temporaryDenominator}`, MIN_TTLS: `${a.minPersistentTtl},${a.minTemporaryTtl}`, RENT_PRICES: levels.join() } });
  if (r.status !== 0) throw new Error(r.stderr.slice(-800));
  lines = r.stdout.split('\n').filter((l) => l[0] === '{').map((l) => JSON.parse(l)); lines.levels = levels;
} finally { rmSync(dir, { recursive: true, force: true }); }
const xlm = (s) => Number((s / 1e7).toFixed(4)), LIMIT = 20_000_000, table = [];
// The local test host keeps the owner's one-time number (72 B) of a set-up step for the longest possible time. A real signature of the SDK is
// valid for minutes, so the network charges its minimum lifetime. Without this correction every set-up step would look about 38 XLM too expensive.
const nonceExcess = (r, k) => (r.what.startsWith('first') || r.what.startsWith('later') ? 0 : Math.max(0, Math.round(((r.temporaryLedgerBytes - 72 * prices.archival.minTemporaryTtl) * lines.levels[k]) / 1024 / prices.archival.temporaryDenominator)));
const total = (r, k) => (r.rentAndTotal ? r.rentAndTotal[k][1] - nonceExcess(r, k) : Math.ceil((r.persistentLedgerBytes * lines.levels[k]) / 1024 / prices.archival.persistentDenominator));
for (const schedule of [...new Set(lines.map((l) => l.schedule))]) for (const version of ['v7', 'v8']) {
  const g = lines.filter((l) => l.schedule === schedule && l.version === version), pay = g.filter((l) => /payment/.test(l.what)), sum = (rows, k) => xlm(rows.reduce((n, r) => n + total(r, k), 0)), of = (re) => g.filter((l) => re.test(l.what));
  const at = (k) => { const later = pay.slice(2).map((r) => total(r, k)).sort((x, y) => x - y); return { registerAgents: sum(of(/^register/), k), emergencyRule: sum(of(/^add the emergency/), k), keepAlive: sum(of(/^keep/), k), firstPayments: pay.slice(0, 2).map((r) => xlm(total(r, k))), laterMedian: later.length ? xlm(later[later.length >> 1]) : null, laterHighest: later.length ? xlm(later.at(-1)) : null, largestSetupStep: xlm(Math.max(...of(/^register|^add/).map((r) => total(r, k)))), allPayments: sum(pay, k), total: sum(g, k), paymentsAboveShopLimit: pay.filter((r) => total(r, k) > LIMIT).length }; };
  table.push({ schedule, version, payments: pay.length, now: at(0), atTargetPrice: at(1) });
}
const sims = `${ROOT}docs/full-orbit/economics-simulated.json`;
const report = { what: 'LOCAL measurement of the deployed policy Wasm, priced with current testnet settings. No transaction.', at: prices.at, prices, rentPrices: { now: lines.levels[0], atTarget: lines.levels[1] }, unit: 'test XLM', shopFeeLimitXlm: 2,
  notIncluded: ['creating the smart account (equal for both, simulated separately)', 'transaction size and inclusion fee', 'the RPC margin on refundable fees', 'keeping the shared contracts live (scripts/contract-lifetimes.mjs)', 'owner payments, stop and revoke (equal for both, simulated separately)'], wasm: WASM, simulated: existsSync(sims) ? 'economics-simulated.json' : null, table };
if (process.argv.includes('--write')) writeFileSync(`${ROOT}docs/full-orbit/economics.json`, JSON.stringify(report, null, 1) + '\n');
for (const [k, name] of [['now', `rent price ${lines.levels[0]} stroops per KB`], ['atTargetPrice', `PROJECTION: rent price ${lines.levels[1]}, the network at its target size`]]) {
  console.log(`\n${name}, in test XLM`); console.table(Object.fromEntries(table.map((t) => [`${t.version} ${t.schedule}`, { 'register 2': t[k].registerAgents, 'largest step': t[k].largestSetupStep, stop: t[k].emergencyRule, 'keep alive': t[k].keepAlive, 'first payments': t[k].firstPayments.join(' + '), 'later, median': t[k].laterMedian, highest: t[k].laterHighest, 'all payments': t[k].allPayments, TOTAL: t[k].total, 'above 2 XLM': t[k].paymentsAboveShopLimit }])));
}
