// The recorded contests for the last dollar: taken from the records, checked, and shown only when they are what they claim. Offline.
//   node --test scripts/test-races.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
