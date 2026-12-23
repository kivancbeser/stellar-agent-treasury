#!/usr/bin/env node
// Keeps the ledger's own record of the transactions that the documents cite, because the RPC forgets a transaction after about seven
// days and testnet itself is reset from time to time. READ-ONLY.
//   node scripts/archive-evidence.mjs     writes docs/full-orbit/ledger-records.json
// "transactions": ledger number, time and result of every cited transaction, from Horizon.
// "raw": envelope, result, metadata and diagnostic events of the payments of the last two recorded runs and the ten race transactions, from the
// RPC. Checked without a network by scripts/test-races.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { TESTNET } from '../sdk/src/index.js';
import { racesOf } from '../web/agent/races.js';

const ROOT = new URL('..', import.meta.url).pathname, OUT = 'docs/full-orbit/ledger-records.json', read = (f) => readFileSync(ROOT + f, 'utf8'), HASH = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g;
const files = execFileSync('git', ['-C', ROOT, 'ls-files', 'docs', 'deployments', 'x402', 'README.md'], { encoding: 'utf8' }).split('\n').filter((f) => /\.(md|jsonl?)$/.test(f) && !/package(-lock)?\.json$/.test(f) && f !== OUT);
const cited = [...new Set(files.flatMap((f) => read(f).match(HASH) ?? []))].sort(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function again(what, f) { for (let k = 0; ; k++) try { return await f(); } catch (e) { if (k === 4) throw new Error(`${what}: ${e.message}`); await wait(1500 * (k + 1)); } }
/** null = this 64-digit string is not a transaction (a Wasm or data hash). */
const horizon = (h) => again(h, async () => { const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${h}`); if (r.status === 404) return null; if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); return { ledger: j.ledger, at: j.created_at, successful: j.successful }; });
const transactions = {}; let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < cited.length) { const h = cited[next++], r = await horizon(h); if (r) transactions[h] = r; } }));

const keep = [...['v5', 'v6'].flatMap((v) => read(`docs/full-orbit/agent-run-${v}.json`).match(HASH)), ...racesOf(['treasury-testnet.json', 'races-testnet.json'].map((f) => JSON.parse(read(`docs/full-orbit/${f}`)))).flatMap((r) => r.requests.map((x) => x.hash))];
const raw = {};
for (const h of new Set(keep)) raw[h] = await again(h, async () => {
  const { result: t } = await (await fetch(TESTNET.rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash: h } }) })).json();
  if (!['SUCCESS', 'FAILED'].includes(t?.status)) throw new Error(`the RPC says ${t?.status}`); // never overwrite the record with less
  return { status: t.status, ledger: t.ledger, envelopeXdr: t.envelopeXdr, resultXdr: t.resultXdr, resultMetaXdr: t.resultMetaXdr, diagnosticEventsXdr: t.diagnosticEventsXdr };
});
const row = ([h, v]) => ` ${JSON.stringify(h)}: ${JSON.stringify(v)}`, sorted = Object.fromEntries(cited.filter((h) => transactions[h]).map((h) => [h, transactions[h]]));
writeFileSync(ROOT + OUT, `{"what":"The ledger's record of the cited testnet transactions, read by scripts/archive-evidence.mjs","at":${JSON.stringify(new Date().toISOString())},"network":${JSON.stringify('Test SDF Network ; September 2015')},\n"transactions":{\n${Object.entries(sorted).map(row).join(',\n')}\n},\n"raw":{\n${Object.entries(raw).map(row).join(',\n')}\n}}\n`);
console.log(`${Object.keys(sorted).length} transactions, ${Object.keys(raw).length} with their raw record; ${cited.length - Object.keys(sorted).length} other hashes`);
