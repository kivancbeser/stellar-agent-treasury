#!/usr/bin/env node
// Looks up the ten transactions of the five recorded shared-budget contests on Stellar testnet. READ-ONLY.
//   node scripts/check-races.mjs [--write]     --write: docs/full-orbit/races-check.json
// Success, ledger and time come from Horizon. The error code comes from the RPC's diagnostic events, which it keeps for about a week.
import { readFileSync, writeFileSync } from 'node:fs';
import { rpc } from '@stellar/stellar-sdk';
import { TESTNET } from '../sdk/src/index.js';
import { racesOf, raceProblems } from '../web/agent/races.js';

const DIR = new URL('../docs/full-orbit/', import.meta.url), read = (f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const races = racesOf([read('treasury-testnet.json'), read('races-testnet.json')]), server = new rpc.Server(TESTNET.rpcUrl);
/** Contract error codes in the diagnostic events of a transaction. */
function codesOf(t) {
  const found = new Set(), walk = (v) => {
    const kind = v.switch().name;
    if (kind === 'scvError' && v.error().switch().name === 'sceContract') found.add(v.error().contractCode());
    if (kind === 'scvVec') (v.vec() ?? []).forEach(walk);
  };
  for (const e of t?.diagnosticEventsXdr ?? []) { const b = e.event().body().v0(); [...b.topics(), b.data()].forEach(walk); }
  return [...found];
}
async function look(x) {
  const h = await (await fetch(`https://horizon-testnet.stellar.org/transactions/${x.hash}`)).json(), codes = codesOf(await server.getTransaction(x.hash).catch(() => null)), paid = x.outcome === 'confirmed';
  return { agent: x.agent, hash: x.hash, successful: h.successful, ledger: h.ledger, at: h.created_at, errorCodes: codes, ok: h.successful === paid && h.ledger === x.ledger && (paid ? !codes.length : codes.includes(x.code)) };
}
const contests = await Promise.all(races.map(async (r) => { const transactions = await Promise.all(r.requests.map(look)), problems = raceProblems(r); return { ledger: r.requests[0].ledger, account: r.account, problems, transactions, ok: !problems.length && transactions.every((x) => x.ok) }; }));
for (const c of contests) console.log(c.ok ? 'ok  ' : 'FAIL', c.ledger, c.transactions.map((t) => `${t.agent} ${t.successful ? 'paid' : 'failed'} ${t.errorCodes.join()}`).join(' | '), c.problems.join());
if (process.argv.includes('--write')) writeFileSync(new URL('races-check.json', DIR), JSON.stringify({ what: 'A later, read-only look at the recorded transactions', at: new Date().toISOString(), contests }, null, 1) + '\n');
process.exit(contests.length === 5 && contests.every((c) => c.ok) ? 0 : 1);
