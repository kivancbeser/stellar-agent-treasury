// The recorded contests for the last dollar: taken from the records, checked, and shown only when they are what they claim. Offline.
//   node --test scripts/test-races.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { raceProblems, racesHtml, racesOf } from '../web/agent/races.js';

const ROOT = new URL('..', import.meta.url), text = (f) => readFileSync(new URL(f, ROOT), 'utf8'), read = (f) => JSON.parse(text(f));
const records = () => [read('docs/full-orbit/treasury-testnet.json'), read('docs/full-orbit/races-testnet.json')], check = read('docs/full-orbit/races-check.json');

test('five contests, each one ledger, one paid, one refused by the shared limit, and room in both own budgets', () => {
  const races = racesOf(records()); assert.equal(races.length, 5); assert.equal(new Set(races.map((r) => r.account)).size, 5);
  for (const r of races) { assert.deepEqual(raceProblems(r), []); const no = r.requests.find((x) => x.outcome !== 'confirmed'); assert.deepEqual([no.name, no.code], ['PoolLimitExceeded', 5216]); }
});
test('the later look at the ledger covers the same ten transactions and agrees', () => {
  assert.deepEqual(check.contests.flatMap((c) => c.transactions.map((t) => t.hash)).sort(), racesOf(records()).flatMap((r) => r.requests.map((x) => x.hash)).sort());
  assert.ok(check.contests.every((c) => c.ok));
});
test('the page shows every transaction with its link, the ledger, the policy version, the date and that no model took part', () => {
  const races = racesOf(records()), html = racesHtml(races, check);
  for (const r of races) { assert.ok(html.includes(`<td>${r.requests[0].ledger}</td>`)); for (const x of r.requests) assert.ok(html.includes(`https://stellar.expert/explorer/testnet/tx/${x.hash}`), x.hash); }
  for (const x of ['agent-policy v7', 'AI model: none', '20 December 2026', 'PoolLimitExceeded #5216', '5 of 5 match the ledger']) assert.ok(html.includes(x), x);
});
test('the outcome is not written in the page: another winner in the record is another winner on the screen', () => {
  assert.ok(!/[0-9a-f]{16}|63535|63536/.test(text('web/agent/races.js')), 'no hash and no ledger number in the code');
  const [r] = racesOf(records()), swapped = structuredClone(r), [a, b] = swapped.requests; for (const k of ['outcome', 'name', 'code']) [a[k], b[k]] = [b[k], a[k]];
  const paid = (h) => h.match(/tr-race-req yes"><b>([^<]+)/)[1]; assert.notEqual(paid(racesHtml([r])), paid(racesHtml([swapped])));
});
test('a record that does not show the contest is not shown', () => {
  const [r] = racesOf(records()), bad = (f) => { const x = structuredClone(r); f(x); return x; };
  for (const f of [(x) => { x.requests[0].ledger++; }, (x) => { for (const q of x.requests) q.outcome = 'confirmed'; }, (x) => { x.requests.pop(); }, (x) => { x.before = '2.5'; }, (x) => { x.requests[0].ownLeft = '0.5'; }, (x) => { x.requests[1].hash = null; }, (x) => { x.after = x.before; }]) {
    const x = bad(f); assert.ok(raceProblems(x).length); assert.match(racesHtml([x]), /no contest is shown/);
  }
});
test('the kept ledger record proves itself without a network: each envelope hashes to its transaction, results and refusal codes agree', () => {
  const { TransactionBuilder, xdr, scValToNative } = createRequire(import.meta.url)('@stellar/stellar-sdk'), kept = read('docs/full-orbit/ledger-records.json');
  const requests = racesOf(records()).flatMap((r) => r.requests), run = [...new Set(['v5', 'v6'].flatMap((v) => text(`docs/full-orbit/agent-run-${v}.json`).match(/\b[0-9a-f]{64}\b/g)))];
  assert.equal(run.length, 4); assert.deepEqual(Object.keys(kept.raw).sort(), [...run, ...requests.map((x) => x.hash)].sort());
  const call = (t) => t.operations[0].func.invokeContract(), amounts = [];
  for (const [hash, r] of Object.entries(kept.raw)) {
    const t = TransactionBuilder.fromXDR(r.envelopeXdr, kept.network), ok = /^tx(FeeBumpInner)?Success$/.test(xdr.TransactionResult.fromXDR(r.resultXdr, 'base64').result().switch().name), index = kept.transactions[hash], race = requests.find((x) => x.hash === hash);
    assert.equal(t.hash().toString('hex'), hash); assert.equal(ok, r.status === 'SUCCESS'); assert.equal(index.successful, ok); assert.equal(index.ledger, r.ledger);
    if (!race) { assert.ok(ok); amounts.push(scValToNative(call(t).args()[2])); continue; }
    assert.equal(race.ledger, r.ledger); assert.equal(race.outcome === 'confirmed', ok);
    const codes = r.diagnosticEventsXdr.flatMap((e) => { const b = xdr.DiagnosticEvent.fromXDR(e, 'base64').event().body().v0(); return [...b.topics(), b.data()]; }).flatMap((v) => (v.switch().name === 'scvVec' ? v.vec() : [v])).filter((v) => v.switch().name === 'scvError' && v.error().switch().name === 'sceContract').map((v) => v.error().contractCode());
    assert.equal(codes.includes(5216), !ok, hash);
  }
  assert.deepEqual(amounts.sort(), [20000000n, 20000000n, 60000000n, 60000000n]);
});
