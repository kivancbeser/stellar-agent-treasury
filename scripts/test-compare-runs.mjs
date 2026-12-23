// Offline tests of the comparison of two recordings. No network, no key, no model. Run: node --test scripts/test-compare-runs.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkRecording } from '../web/agent/recording.js';
import { compareRuns, comparisonText, metricsOf } from './lib/compare-runs.mjs';

const rec = checkRecording(readFileSync(new URL('../docs/full-orbit/agent-run-v5.json', import.meta.url), 'utf8')), copy = () => JSON.parse(JSON.stringify(rec));
const config = (sharing) => ({ agents: Object.fromEntries(Object.entries(rec.meta.budgets.agents).map(([k, v]) => [k, { ...v, leftUsd: v.dailyUsd }])), shared: { limitUsd: rec.meta.budgets.shared.limitUsd, leftUsd: rec.meta.budgets.shared.limitUsd }, balances: { USDC: '40', XLM: '50' }, sharing, payments: rec.meta.payments, fees: {}, software: { version: '1', commit: 'a'.repeat(40), modified: false } });
const pair = () => { const a = copy(), b = copy(); a.meta.sharing = false; a.meta.config = config(false); b.meta.config = config(true); return [a, b]; };

test('the figures come from the events of the recording and agree with its own summary', () => {
  const m = metricsOf(rec), s = rec.combined.summary, paid = rec.events.filter((e) => e.outcome === 'paid' || e.outcome === 'confirmed');
  assert.equal(m.purchases, s.payments); assert.equal(m.uniqueProducts, s.productsPurchased); assert.equal(m.duplicatePurchases, s.duplicatePayments); assert.equal(m.reuses, s.reuses); assert.deepEqual(m.ownerFunded, s.ownerAuthorized);
  assert.equal(m.networkFeeStroops, paid.reduce((n, e) => n + e.networkFee.stroops, 0)); assert.equal(m.modelUsd, s.modelUsd); assert.equal(m.ownerApprovals, rec.events.filter((e) => e.event === 'approved one exact payment').length); assert.ok(m.seconds > 0); assert.equal(m.complete, rec.combined.complete);
});
test('a figure that was not recorded is "not recorded", never zero', () => {
  const r = copy(); delete r.events.find((e) => e.networkFee).networkFee; r.runs[0].econ.model.costUsd = undefined; const m = metricsOf(r); assert.equal(m.networkFeeStroops, null); assert.equal(m.modelUsd, null); assert.match(comparisonText(compareRuns(r, rec)), /not recorded/);
});
test('equal conditions and only sharing different: comparable, and still one observation each', () => {
  const [a, b] = pair(), c = compareRuns(a, b); assert.equal(c.comparable, true, JSON.stringify(c.conditions.filter((x) => x.same !== true))); const t = comparisonText(c); assert.match(t, /one run each/i); assert.doesNotMatch(t, /\bsav(ed|es|ing|ings)\b.*\d+ ?%|caused/i); assert.doesNotMatch(t, /\d%/);
});
for (const [what, change] of [['task', (b) => { b.meta.task = 'Another task'; }], ['prices', (b) => { for (const e of b.events) if (e.amount === '2') e.amount = '3'; }], ['limits and recipients', (b) => { b.meta.budgets.agents.research.dailyUsd = '99'; }], ['starting budgets and balance', (b) => { b.meta.config.shared.leftUsd = '1'; }], ['starting budgets and balance', (b) => { delete b.meta.config; }], ['software', (b) => { b.meta.config.software.commit = 'b'.repeat(40); }], ['software', (b) => { b.meta.config.software.modified = true; }], ['model', (b) => { b.meta.planner.name = 'other'; }], ['payments', (b) => { b.meta.payments = 'simulated'; }]])
  test(`not comparable when ${what} differ or are not known (${change.toString().slice(8, 50)})`, () => { const [a, b] = pair(); change(b); const c = compareRuns(a, b); assert.equal(c.comparable, false); assert.ok(c.conditions.some((x) => x.what === what && x.same !== true), JSON.stringify(c.conditions)); assert.match(comparisonText(c), /NOT comparable/); });
test('same sharing in both is no comparison of sharing', () => { const [a] = pair(); assert.equal(compareRuns(a, a).comparable, false); });
test('a run with sharing off from before the fix is disclosed as such; differences in approval and treasury are named', () => {
  const [a, b] = pair(); delete a.meta.config; b.meta.owner.by = 'person'; b.meta.treasury.account = `C${'A'.repeat(55)}`; const t = comparisonText(compareRuns(a, b)); assert.match(t, /coordination defect/); assert.match(t, /Owner approval/); assert.match(t, /Treasury/);
});
