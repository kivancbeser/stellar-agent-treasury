// The comparison with and without data sharing (web/agent/sharing-lab.js): the figures are checked against the payments
// themselves and against sums made here in another way. Offline.   node --test scripts/test-sharing-lab.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAB, ROWS, compareSharing } from '../web/agent/sharing-lab.js';

const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url), 'utf8')), run = (s = {}) => compareSharing({ snapshot, ...s });
const N = Number, close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} and ${b}`);

test('every figure adds up, for every combination of settings on a grid', async () => {
  for (const hourPrice of [0.5, 2, 5]) for (const dayPrice of [1, 5, 6, 12]) for (const tasks of [1, 2, 4]) for (const block of Object.keys(LAB.blocks)) {
    const r = await run({ hourPrice, dayPrice, tasks, block }), what = JSON.stringify(r.settings), P = { 'market-hour': hourPrice, 'market-day': dayPrice };
    for (const x of [r.on, r.off]) {
      const paid = x.line.filter((l) => l.how.endsWith('paid')), by = (how) => paid.filter((l) => l.how === how).reduce((n, l) => n + P[l.item], 0);
      assert.equal(x.line.length, tasks * 4, what); assert.equal(x.purchases, paid.length, what); assert.equal(x.reuses, x.line.filter((l) => l.how === 'reused').length, what);
      close(N(x.spent), by('agent paid') + by('owner paid'), what); close(N(x.fromAgents), by('agent paid'), what); close(N(x.byOwner), by('owner paid'), what);
      assert.equal(x.ownerApprovals, paid.filter((l) => l.how === 'owner paid').length, what); assert.equal(x.repeated, x.purchases - x.uniqueProducts, what); assert.equal(x.uniqueProducts, 2 * tasks, what);
      close(N(x.leftShared), 12 - N(x.fromAgents), `${what} the owner's payments use no agent budget`); close(N(x.leftResearch) + N(x.leftOperations), 16 - N(x.fromAgents), what);
      assert.equal(x.agentsWithAllData, x.agentTasks, what); assert.ok(paid.filter((l) => l.how === 'agent paid').every((l) => P[l.item] <= 5), what);
    }
    assert.equal(r.off.reuses, 0, what); close(N(r.difference), N(r.off.spent) - N(r.on.spent), what);
    if (block !== 'none') { const { sharing: _a, ...on } = r.on, { sharing: _b, ...off } = r.off; assert.deepEqual(on, off, `${what}: without permission or with old data, sharing changes nothing`); } else assert.equal(r.on.repeated, 0, what);
  }
});
test('the settings of the page: 8 USDC and one approval with sharing, 16 USDC and two without', async () => {
  const r = await run(); assert.deepEqual([r.on.spent, r.on.ownerApprovals, r.off.spent, r.off.ownerApprovals], ['8', 1, '16', 2]); assert.deepEqual(await run(), r, 'the same every time');
});
test('settings outside the limits are refused; the card shows no percentage and no share', async () => {
  for (const s of [{ hourPrice: 0 }, { dayPrice: 13 }, { tasks: 1.5 }, { tasks: 5 }, { hourPrice: 'x' }, { block: 'toString' }]) await assert.rejects(run(s), /to|condition/);
  const r = await run(); for (const [name, get] of ROWS) for (const x of [r.on, r.off]) assert.doesNotMatch(`${name} ${get(x)}`, /%|undefined|NaN|null/);
  for (const f of ['sharing-view.js', 'agent/sharing-lab.js']) assert.doesNotMatch(readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8'), /\d%|\bsaves? \d/);
});
