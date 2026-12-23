// The guide of the treasury page: which step the visitor is at, what happens now, what comes next. Pure. Run: node --test scripts/test-guide.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { guideOf, setupLine, startTitle } from '../web/agent/guide.js';
import { STEPS } from '../web/agent/testnet-setup.js';

const S = { testnet: true, ready: true, model: true, busy: false, waiting: 0, signing: false, done: false }, at = (x) => guideOf({ ...S, ...x });
test('one step is current, and the line says what to do', () => {
  for (const [x, step, line] of [[{ ready: false }, 1, /Create your test treasury/], [{}, 2, /real testnet payments/], [{ testnet: false }, 2, /simulated/], [{ model: false }, 2, /not possible here/], [{ busy: true }, 3, /Nothing to do/], [{ busy: true, waiting: 1 }, 3, /needs your decision/], [{ busy: true, waiting: 2 }, 3, /2 payments need/], [{ busy: true, signing: true }, 3, /being paid/], [{ done: true }, 4, /Finished/]]) {
    const g = at(x); assert.equal(g.step, step, JSON.stringify(x)); assert.match(g.line, line); assert.equal(g.review, !!x.waiting);
  }
});
test('a simulated page never says real, and a run without a treasury is not offered', () => { assert.doesNotMatch(at({ testnet: false }).line, /\breal\b/i); assert.equal(at({ ready: false, done: true }).step, 1); });
test('every set-up step has its own line; the passkey is announced where it will ask, and only there', () => {
  const lines = STEPS.map((_, i) => setupLine(i, true)); assert.equal(new Set(lines).size, STEPS.length); assert.deepEqual(lines.map((l) => /Touch ID/.test(l)), [false, true, false, true, true, false, false]);
  assert.ok(STEPS.every((_, i) => !/Touch ID/.test(setupLine(i, false))), 'software keys never announce a prompt');
});
test('the question before a run names where the payments happen', () => { assert.match(startTitle('testnet'), /real testnet payments/); assert.match(startTitle('simulated'), /simulated/); });
