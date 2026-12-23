// The overview of the treasury, checked against the published recording and against edge cases.   node --test scripts/test-overview.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { overviewOf } from '../web/agent/overview.js';
const rec = JSON.parse(readFileSync(new URL('../docs/full-orbit/agent-run-v6.json', import.meta.url)));
const receipts = (ev) => ev.filter((e) => e.layer === 'contract' || (e.layer === 'settlement' && e.authorizedBy)), at = (n) => overviewOf({ events: rec.events.slice(0, n), receipts: receipts(rec.events.slice(0, n)) });

test('the recorded run at its end: two payments, two reuses, nothing waiting or open; an agent that reported without all its data is not shown as simply finished', () => {
  const o = at(rec.events.length); assert.deepEqual(o.agents, { research: 'finished', operations: 'finished, data missing' });
  assert.deepEqual([o.paid, o.reused, o.waiting, o.open, o.stopped, o.never], [2, 2, 0, 0, 0, 0]); assert.deepEqual([o.byAgents, o.byOwner], [{ USDC: '2' }, { USDC: '6' }]);
});
test('in the middle: one agent waits for the owner, the other for shared data', () => {
  const o = at(1 + rec.events.findIndex((e) => e.event === 'waits for the other agent\'s owner request'));
  assert.deepEqual(o.agents, { research: 'waiting for shared data', operations: 'waiting for the owner' }); assert.equal(o.waiting, 1); assert.equal(o.last.kind, 'reused');
});
test('nothing yet, assets kept apart, an unknown outcome is neither paid nor stopped', () => {
  assert.deepEqual(overviewOf({}).agents, {});
  const o = overviewOf({ receipts: [{ outcome: 'paid', amount: '0.1', symbol: 'USDC' }, { outcome: 'paid', amount: '0.2', symbol: 'USDC' }, { outcome: 'paid', amount: '1', symbol: 'XLM' }, { outcome: 'declined', amount: '9', symbol: 'USDC' }, { outcome: 'refused', amount: '7', symbol: 'USDC' }] });
  assert.deepEqual(o.byAgents, { USDC: '0.3', XLM: '1' }); assert.deepEqual([o.paid, o.open, o.stopped], [3, 1, 1]);
});
test('a finished agent stays finished when its payment settles later; a declined request no longer waits', () => {
  const e = (event, x = {}) => ({ agent: 'research', item: 'i', layer: 'desk', event, ...x });
  const o = overviewOf({ events: [e('received the task'), e('approval request is waiting', { layer: 'owner' }), e('finished', { layer: 'model' }), e('declined the request', { layer: 'owner' })] });
  assert.equal(o.agents.research, 'finished'); assert.equal(o.waiting, 0); assert.equal(o.last.kind, 'blocked');
});
