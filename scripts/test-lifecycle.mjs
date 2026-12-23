// Offline tests: the life of a purchase when two agents of one task want the same data, with sharing on, off, or not allowed
// for this item. Starts from the order of events of the run of 23 December 2026, 09:06 UTC, in which an agent waited for an
// owner request whose data it could never receive. No network, no key, no model. Run: node --test scripts/test-lifecycle.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, PAYEES, createSimulation } from '../web/agent/simulation.js';
import { createDesk } from '../web/agent/desk.js';
import { createRegistry } from '../web/agent/registry.js';

const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url)));
const J = (r) => JSON.parse(r.content), REPORT = 'A report that is long enough to be accepted by the desk.';
const BOTH = { ...DEFAULTS, agents: { research: { ...DEFAULTS.agents.research, payees: [PAYEES.shop, PAYEES.ops] }, operations: { ...DEFAULTS.agents.operations, payees: [PAYEES.shop, PAYEES.ops] } } };
const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms)), gate = () => { let open; const p = new Promise((ok) => { open = ok; }); return { p, open }; };

/** Two desks of one treasury and task. `sharing`, `licence` (item -> reuse value), `hold` (agent -> gate its payments wait for). */
function team({ sharing = true, licence = null, reg = {}, config = DEFAULTS, hold = {}, waitMs = 30, edit = null } = {}) {
  const backend = createSimulation({ snapshot, config }), events = [], n = { buy: 0, owner: 0 }, { buy, ownerBuy } = backend;
  if (licence) backend.license = async (item) => ({ reuse: licence(item), source: 'merchant' });
  backend.buy = async (agent, item, ...a) => { n.buy++; await hold[agent]?.p; return buy(agent, item, ...a); };
  backend.ownerBuy = async (...a) => { n.owner++; await hold.owner?.p; return ownerBuy(...a); };
  edit?.(backend);
  const registry = createRegistry({ treasury: backend.account(), task: 'task-l', syncMs: 60, sharing, ...reg });
  const mk = (agent) => createDesk({ backend, agent, registry, onEvent: (e) => events.push(e), waitMs });
  return { backend, registry, events, n, r: mk('research'), o: mk('operations') };
}
const ask = async (desk, item = 'market-day') => J(await desk.call('ask_owner', { item, reason: 'x' }));
const buy = async (desk, item = 'market-hour') => J(await desk.call('buy', { item, reason: 'x' }));
const status = async (desk, id) => J(await desk.call('approval_status', { id }));
const send = async (desk) => J(await desk.call('submit_report', { text: REPORT }));
const usdc = async (b) => (await b.snapshot()).balances.USDC;

// ---- who waits for whom
test('the run of 23 December 2026: with sharing off, both agents\' requests for the same data reach the owner', async () => {
  const hold = { research: gate() }, t = team({ sharing: false, hold });
  const a = buy(t.r); await tick(); // Research pays for the hourly data; its payment is still on its way
  const hour = await Promise.race([ask(t.o, 'market-hour'), tick(200).then(() => null)]);
  assert.equal(hour?.state, 'waiting', 'Operations does not wait for a payment whose data it cannot receive');
  hold.research.open(); assert.equal((await a).outcome, 'paid');
  assert.equal((await ask(t.o, 'market-day')).state, 'waiting');
  const day = await ask(t.r, 'market-day');
  assert.equal(day.state, 'waiting', 'the request of Research reaches the owner as its own');
  assert.equal(t.r.requests().length, 1); assert.equal(t.o.requests().length, 2);
  assert.equal(t.events.some((e) => e.event === 'waits for the other agent\'s owner request'), false);
  await t.r.decide(day.id, 'approve'); const s = await status(t.r, day.id); assert.equal(s.state, 'approved and paid'); assert.ok(s.data.prices);
});

for (const [name, o, item] of [
  ['the seller does not allow reuse', { licence: () => 'none' }, 'market-day'],
  ['the seller states another licence', { licence: () => 'single-agent' }, 'market-day'],
  ['the seller states no licence at all', { edit: (b) => { b.license = async () => null; } }, 'market-day'],
  ['the owner does not let this agent read this kind of data', { reg: { readers: { research: ['network'], operations: ['market', 'network'] } } }, 'market-day'],
  ['this kind of data may never be reused', { reg: { maxAgeMs: { market: 0, network: 0, other: 0 } } }, 'market-day'],
]) test(`no waiting when ${name}: the second request reaches the owner`, async () => {
  const t = team(o); assert.equal((await ask(t.o, item)).state, 'waiting'); assert.equal((await ask(t.r, item)).state, 'waiting'); assert.equal(t.r.requests().length, 1);
});

test('desks of two tasks never wait for each other or see each other\'s purchases', async () => {
  const backend = createSimulation({ snapshot }), mk = (agent, task) => createDesk({ backend, agent, registry: createRegistry({ treasury: backend.account(), task }), waitMs: 20 });
  const r = mk('research', 'one'), o = mk('operations', 'two');
  assert.equal((await buy(r)).outcome, 'paid'); assert.equal((await ask(o, 'market-hour')).state, 'waiting'); assert.deepEqual(J(await o.call('task_status', {})).purchased, []);
});

test('sharing on: the second agent still waits for the first request, and the owner sees one request', async () => {
  const t = team(); await ask(t.o); assert.equal((await ask(t.r)).state, 'waiting for the other agent'); assert.equal(t.r.requests().length, 0);
});

test('sharing off: two payments for the same item run side by side, and neither loses the other\'s place', async () => {
  const hold = { research: gate(), operations: gate() }, t = team({ sharing: false, config: BOTH, hold }), a = buy(t.r), b = buy(t.o); await tick(5);
  assert.equal(t.n.buy, 2, 'both started');
  hold.operations.open(); assert.equal((await b).outcome, 'paid'); assert.ok(t.registry.inProgress('market-hour', 'operations'), 'Research is still paying');
  hold.research.open(); assert.equal((await a).outcome, 'paid'); assert.equal(t.registry.inProgress('market-hour', 'operations'), null);
});

test('sharing off: simultaneous owner requests are answered one by one, each for its own agent', async () => {
  const t = team({ sharing: false }), [a, b] = await Promise.all([ask(t.r), ask(t.o)]);
  assert.deepEqual([a.state, b.state], ['waiting', 'waiting']);
  await t.r.decide(a.id, 'decline'); assert.equal((await status(t.r, a.id)).state, 'declined');
  assert.equal(t.o.requests()[0].state, 'waiting', 'the other request still waits'); assert.equal(t.registry.asked('market-day', 'research'), 'operations');
  await t.o.decide(b.id, 'approve'); assert.equal((await status(t.o, b.id)).state, 'approved and paid'); assert.equal(t.n.owner, 1);
});

test('sharing off: a report does not wait for the other agent', async () => {
  const t = team({ sharing: false, reg: { syncMs: 3000 } }); await ask(t.r); await ask(t.o); const t0 = Date.now();
  assert.equal(J(await t.o.call('submit_report', { text: REPORT })).received, true); assert.ok(Date.now() - t0 < 500);
  assert.equal(t.events.some((e) => /waits before the report|held the report/.test(e.event)), false);
});

test('sharing off: the other agent\'s open or failed payment does not stop an independent purchase; its own open one does', async () => {
  const t = team({ sharing: false, config: BOTH, edit: (b) => { const real = b.buy; b.buy = async (agent, item, ...a) => (agent === 'research' ? { ...await b.terms(item), outcome: 'unknown', fundsMoved: null } : real(agent, item, ...a)); } });
  assert.equal((await buy(t.r)).outcome, 'unknown'); assert.match((await buy(t.r)).error, /still open/);
  assert.equal((await buy(t.o)).outcome, 'paid');
});

test('a request that waited and ended without data may be asked by the waiting agent itself', async () => {
  const t = team(); await ask(t.o); const f = await ask(t.r); t.o.close('stopped');
  const g = await status(t.r, f.id); assert.equal(g.state, 'not available to you'); assert.match(g.next, /ask_owner/);
  assert.equal((await ask(t.r)).state, 'waiting'); assert.equal(t.r.requests().length, 1);
});

test('a purchase that was paid but not delivered is not "data": the buyer is told, and the other agent decides itself', async () => {
  let first = true; const t = team({ config: BOTH, edit: (b) => { const real = b.buy; b.buy = async (...a) => { const x = await real(...a); if (first) { first = false; delete x.data; } return x; }; } });
  const a = await buy(t.r); assert.equal(a.outcome, 'paid, data not delivered'); assert.equal(a.data, undefined);
  assert.match((await buy(t.r)).error, /paid.*not delivered/); assert.match((await ask(t.r, 'market-hour')).error, /paid.*not delivered/);
  const b = await buy(t.o); assert.equal(b.outcome, 'not bought'); assert.match(b.why, /paid.*not delivered/);
  assert.equal((await buy(t.o)).outcome, 'paid', 'only an explicit second call buys'); assert.equal(t.n.buy, 2);
});

test('data that is too old for reuse is bought again on request, not waited for', async () => {
  let now = Date.now(); const t = team({ reg: { now: () => now } }); assert.equal((await buy(t.r)).outcome, 'paid');
  now += 16 * 60_000; assert.equal((await ask(t.o, 'market-hour')).state, 'waiting');
});

// ---- what the agent is told, and what its report may be shown as
const { runTask } = await import('../web/agent/runner.js'), { checkClaims, factsOf } = await import('../web/agent/claims.js');
const { combineTask, taskSummary } = await import('../web/agent/combined.js'), { missingOf } = await import('../web/agent/status.js');
const st = (desk, item) => desk.items().find((x) => x.item === item) ?? null;

test('statuses: every end of a request has its own name, and only an explicit decline names the owner', async () => {
  const t = team({ waitMs: 5 }); await t.r.call('evaluate_offer', { item: 'market-mirror' }); assert.equal(st(t.r, 'market-mirror').status, 'not requested');
  const q = await ask(t.r); assert.equal(st(t.r, 'market-day').status, 'waiting for the owner'); assert.equal(st(t.r, 'market-day').ownerDecision, 'none yet');
  const f = await ask(t.o); assert.equal(st(t.o, 'market-day').status, 'waiting for the other agent'); assert.match(st(t.o, 'market-day').ownerDecision, /not asked for you/);
  await t.r.decide(q.id, 'decline'); assert.equal(st(t.r, 'market-day').status, 'declined by the owner'); assert.equal(st(t.r, 'market-day').ownerDecision, 'declined');
  await status(t.o, f.id); assert.equal(st(t.o, 'market-day').status, 'declined by the owner'); assert.match(st(t.o, 'market-day').why, /Research Agent/);
  assert.equal((await buy(t.r)).outcome, 'paid'); assert.equal(st(t.r, 'market-hour').status, 'delivered');
  assert.equal((await buy(t.o)).outcome, 'reused'); assert.equal(st(t.o, 'market-hour').status, 'reused');
});

for (const [end, want] of [['stopped', 'cancelled'], ['time', 'no answer in time'], ['delivered', 'no answer in time'], ['error', 'cancelled']]) test(`a request still waiting when the run ends as "${end}" is "${want}", not a decline`, async () => {
  const t = team(); await ask(t.r); t.r.close(end); const x = st(t.r, 'market-day'); assert.equal(x.status, want); assert.equal(x.ownerDecision, 'none'); assert.equal(t.r.requests()[0].state, 'closed');
});

test('statuses of payments: refused, failed, unknown, paid without data', async () => {
  const out = { outcome: 'x' }, t = team({ config: BOTH, edit: (b) => { b.buy = async (agent, item) => ({ ...await b.terms(item), ...out }); } });
  for (const [item, o, want] of [['market-hour', { outcome: 'refused', name: 'PoolLimitExceeded' }, 'refused by the rules'], ['market-day', { outcome: 'lapsed' }, 'payment failed'], ['network-report', { outcome: 'unknown' }, 'outcome not known'], ['network-health-xlm', { outcome: 'confirmed' }, 'paid, data not delivered']]) {
    Object.assign(out, { name: null }, o); await buy(t.r, item); assert.equal(st(t.r, item).status, want);
  }
  assert.equal(missingOf(t.r.items()).length, 4);
});

test('the model gets the statuses with its accounts, and no owner decision it could misread', async () => {
  const t = team({ waitMs: 5 }); await ask(t.o); const f = await ask(t.r); t.o.close('time'); const g = await status(t.r, f.id);
  assert.equal(g.accounts.items[0].status, 'not available from the other agent'); assert.match(g.accounts.items[0].ownerDecision, /not asked for you/); assert.doesNotMatch(JSON.stringify(g), /declined the/);
});

test('an owner approval whose payment brought no data is "paid, data not delivered", not a success', async () => {
  const t = team({ edit: (b) => { const real = b.ownerBuy; b.ownerBuy = async (...a) => { const x = await real(...a); delete x.data; return x; }; } });
  const q = await ask(t.r); await t.r.decide(q.id, 'approve'); const s = await status(t.r, q.id);
  assert.equal(s.state, 'approved and paid, data not delivered'); assert.equal(s.data, undefined); assert.equal(st(t.r, 'market-day').ownerDecision, 'approved');
});

test('a run that delivers a report without all it asked for says so', async () => {
  const t = team({ sharing: false, waitMs: 5 }); let n = 0;
  const turn = async () => ({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: `c${++n}`, name: n === 1 ? 'ask_owner' : 'submit_report', input: n === 1 ? { item: 'market-day', reason: 'x' } : { text: REPORT } }] }], provider: { kind: 'script', name: 's' } });
  const out = await runTask({ turn, desk: t.r, agent: 'research', task: 'x' });
  assert.equal(out.state, 'delivered'); assert.deepEqual(out.missing.map((x) => [x.item, x.status]), [['market-day', 'no answer in time']]);
  assert.equal(t.events.at(-1).event, 'finished without all the data it asked for'); assert.match(t.events.at(-1).why, /market-day/);
  const c = combineTask({ registry: t.registry, runs: [{ agent: 'research', desk: t.r, out }, { agent: 'operations', desk: t.o, out: { state: 'delivered' } }], task: 'prices in the last 20 hours' });
  assert.equal(c.complete, false); assert.match(c.text, /its report delivered, without market-day \(no answer in time\)/); assert.match(c.text, /Research Agent's request for market-day got no answer from the owner/);
  await t.o.call('ask_owner', { item: 'market-hour', reason: 'x' }).then((x) => t.o.decide(J(x).id, 'approve')); const both = combineTask({ registry: t.registry, runs: [{ agent: 'research', desk: t.r, out }, { agent: 'operations', desk: t.o, out: { state: 'delivered' } }], task: 'prices in the last hour and the last 20 hours' });
  assert.match(both.text, /about 20 hours: not available: Research Agent's request for market-day got no answer/, 'also when another window was bought');
});

test('a report that says the owner declined, when nobody declined, is contradicted; a true one is not', async () => {
  const none = { declined: [], asked: [], approved: [] }, f = (decisions) => factsOf({ econ: {}, decisions });
  for (const s of ['The 20-hour comparison is missing because the owner did not approve the purchase.', 'The owner declined market-day-usdc.', 'My request was rejected by the owner.', "The owner didn't approve it."]) {
    const c = checkClaims(s, f(none)); assert.equal(c.flags.length, 1, s); assert.match(c.flags[0].problem, /never reached the owner/);
    assert.match(checkClaims(s, f({ declined: [], asked: ['market-day'], approved: [] })).flags[0].problem, /did not answer the request for market-day/); assert.match(checkClaims(s, f({ declined: [], asked: ['market-day'], approved: ['market-day'] })).flags[0].problem, /approved market-day/); assert.equal(checkClaims(s, f({ declined: ['market-day'], asked: ['market-day'] })).flags.length, 0, s);
  }
  for (const s of ['The owner has not answered yet.', 'Both were approved by the owner.', 'The owner needs to approve market-day.', 'Refused by the rules, so I asked the owner.']) assert.equal(checkClaims(s, f(none)).flags.length, 0, s);
  assert.equal(checkClaims('The owner declined it.', factsOf({ econ: {} })).flags.length, 0, 'without records nothing is claimed either way');
});

// ---- a second purchase of the same data
test('sharing off: the owner is warned that an approval buys the same data again, with who, when, how much and why', async () => {
  const t = team({ sharing: false }); await buy(t.r); const q = await ask(t.o, 'market-hour'), w = t.o.repeatOf(q.id);
  assert.equal(w.duplicate, true); assert.deepEqual(w.bought.map((x) => [x.item, x.agent, x.amount, x.asset, x.authorizedBy]), [['market-hour', 'research', '2', 'USDC', 'agent']]);
  assert.ok(Date.parse(w.bought[0].at)); assert.match(w.bought[0].reason, /switched off/); assert.deepEqual(w.extra, { amount: '2', symbol: 'USDC' }); assert.equal('data' in w.bought[0], false);
  assert.ok(t.events.some((e) => e.event === 'this purchase would repeat an earlier one' && e.from === 'research' && e.item === 'market-hour'));
  assert.equal(await usdc(t.backend), '98', 'nothing was approved by itself');
  assert.equal((await t.o.decide(q.id, 'approve')).state, 'approved and paid', 'an intentional repeat is allowed'); assert.equal(await usdc(t.backend), '96');
  assert.equal(t.events.find((e) => e.event === 'approved one exact payment').repeat, true); assert.equal(t.registry.purchases().length, 2);
  assert.equal(taskSummary({ registry: t.registry, runs: [{ agent: 'research', desk: t.r }, { agent: 'operations', desk: t.o }] }).duplicatePayments, 1);
});

test('the warning also appears for a purchase made after the request was shown, and for a request or payment still open', async () => {
  const hold = { research: gate() }, t = team({ sharing: false, hold }), q = await ask(t.o, 'market-hour'); assert.equal(t.o.repeatOf(q.id), null);
  const a = buy(t.r); await tick(5); assert.deepEqual(t.o.repeatOf(q.id).buying, ['research']); assert.equal(t.o.repeatOf(q.id).duplicate, false);
  hold.research.open(); await a; assert.equal(t.o.repeatOf(q.id).duplicate, true);
  const d1 = await ask(t.r), d2 = await ask(t.o); assert.deepEqual([t.r.repeatOf(d1.id).asked, t.o.repeatOf(d2.id).asked], [['operations'], ['research']]);
});

test('not a duplicate: older data, another merchant, other licence terms, another task', async () => {
  let now = Date.now(); const t = team({ sharing: false, reg: { now: () => now } }); await buy(t.r); now += 16 * 60_000;
  const q = await ask(t.o, 'market-hour'), w = t.o.repeatOf(q.id); assert.equal(w.duplicate, false); assert.match(w.bought[0].different, /older than 15 minutes/);
  await t.o.decide(q.id, 'approve'); assert.equal(taskSummary({ registry: t.registry, runs: [{ agent: 'research', desk: t.r }, { agent: 'operations', desk: t.o }] }).duplicatePayments, 0);
  const m = team({ sharing: false }); await buy(m.r); const terms = m.backend.terms; m.backend.terms = async (i) => ({ ...await terms(i), to: PAYEES.ops }); m.backend.evaluate = async () => ({ decision: 'needs-human', name: 'PerTxLimitExceeded' });
  assert.match(m.o.repeatOf((await ask(m.o, 'market-hour')).id).bought[0].different, /another merchant/);
  let lic = 'none'; const l = team({ licence: () => lic }); await buy(l.r); lic = 'resale-allowed'; assert.match(l.o.repeatOf((await ask(l.o, 'market-hour')).id).bought[0].different, /licence/);
});

test('budgets: a repeat purchase on the owner\'s approval moves the balance and no agent budget', async () => {
  const t = team({ sharing: false }); await buy(t.r); const q = await ask(t.o, 'market-hour'); await t.o.decide(q.id, 'approve'); const s = await t.backend.snapshot();
  assert.deepEqual([s.balances.USDC, s.shared.leftUsd, s.agents.research.leftUsd, s.agents.operations.leftUsd].map(Number), [96, 28, 18, 20]);
});

// ---- order of events: every order of two owner answers and one agent payment ends in the same accounts
test('sharing off: every order of answers gives the same payments and never a wrong status', async () => {
  const perms = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])));
  for (const order of perms(['r-approve', 'o-decline', 'r-pay', 'o-report'])) {
    const hold = { research: gate() }, t = team({ sharing: false, hold, waitMs: 5 }), p = await ask(t.r).then((q) => ({ r: q })), o = await ask(t.o), pay = buy(t.r);
    for (const x of order) { if (x === 'r-approve') await t.r.decide(p.r.id, 'approve'); else if (x === 'o-decline') await t.o.decide(o.id, 'decline'); else if (x === 'r-pay') { hold.research.open(); await pay; } else { await t.o.call('submit_report', { text: REPORT }); t.o.close('delivered'); } }
    const late = order.indexOf('o-report') < order.indexOf('o-decline');
    assert.equal(st(t.o, 'market-day').status, late ? 'no answer in time' : 'declined by the owner', order.join()); assert.equal(st(t.r, 'market-day').status, 'delivered'); assert.equal(await usdc(t.backend), '92', order.join());
  }
});

test('sharing on: every order of approval, the other agent\'s wait and its report pays once', async () => {
  for (const order of [['approve', 'check', 'report'], ['check', 'approve', 'report'], ['report', 'approve', 'check'], ['report', 'check', 'approve']]) {
    const t = team({ waitMs: 5, reg: { syncMs: 5 } }), q = await ask(t.r), f = await ask(t.o);
    for (const x of order) { if (x === 'approve') await t.r.decide(q.id, 'approve'); else if (x === 'check') await status(t.o, f.id); else await t.o.call('submit_report', { text: REPORT }); }
    if (!t.o.received().length) await t.o.call('buy', { item: 'market-day', reason: 'reuse' });
    assert.equal(t.n.owner, 1); assert.equal(await usdc(t.backend), '94', order.join()); assert.equal(st(t.o, 'market-day').status, 'reused', order.join());
  }
});

// ---- things that go wrong on the way
const lost = (maybeSent) => Object.assign(new Error('The connection was lost.'), { maybeSent });
test('merchant timeout before anything was signed: "payment failed", nothing is open, and a new explicit try may pay', async () => {
  let n = 0; const t = team({ edit: (b) => { const real = b.buy; b.buy = async (...a) => { if (!n++) throw lost(false); return real(...a); }; } });
  assert.match((await buy(t.r)).error, /connection was lost/); assert.equal(st(t.r, 'market-hour').status, 'payment failed'); assert.equal(await usdc(t.backend), '100');
  assert.equal((await buy(t.r)).outcome, 'paid'); assert.equal(st(t.r, 'market-hour').status, 'delivered');
});
test('merchant timeout after the signature left: the outcome is unknown, is never called "not sent", and nobody pays again', async () => {
  const t = team({ config: BOTH, edit: (b) => { b.buy = async () => { throw lost(true); }; } }), a = await buy(t.r);
  assert.equal(a.outcome, 'unknown'); assert.match(a.note, /not known/); assert.equal(st(t.r, 'market-hour').status, 'outcome not known'); assert.equal(t.events.some((e) => e.event === 'not sent'), false);
  assert.match((await buy(t.r)).error, /still open/); assert.match((await ask(t.r, 'market-hour')).error, /still open/); assert.equal((await buy(t.o)).open, true); assert.equal(t.n.buy, 0, 'the counter sits before the stand-in');
});
test('the same for a payment the owner approved', async () => {
  const t = team({ edit: (b) => { b.ownerBuy = async () => { throw lost(true); }; } }), q = await ask(t.r), d = await t.r.decide(q.id, 'approve');
  assert.equal(d.state, 'approved, outcome not known'); assert.equal(st(t.r, 'market-day').status, 'outcome not known'); assert.equal(st(t.r, 'market-day').ownerDecision, 'approved');
  assert.equal(t.events.some((e) => e.event === 'not sent'), false); assert.match((await ask(t.r)).error, /still open/); assert.equal((await ask(t.o)).open, true);
});
test('an answer cut off in the middle gives an empty object: paid, but not delivered', async () => {
  const t = team({ edit: (b) => { const real = b.buy; b.buy = async (...a) => ({ ...await real(...a), data: {} }); } }); assert.equal((await buy(t.r)).outcome, 'paid, data not delivered'); assert.deepEqual(t.registry.entries(), []);
});
test('testnet: a payment that went through stays paid when the budgets cannot be read afterwards', async () => {
  const { createTestnetBackend } = await import('../web/agent/testnet-backend.js'), { SESSION_TESTNET } = await import('../sdk/src/index.js'); let reads = 0;
  const token = SESSION_TESTNET.tokens.USDC.token, agent = { suspended: false, pool: { limitUsd: '12', spentUsd24h: '0' }, agent: { maxPerTxUsd: '5', dailyLimitUsd: '8', spentUsd24h: '0', recipients: [], revoked: false } };
  const session = { account: 'C', contracts: {}, client: { server: { getTransaction: async () => { throw new Error('rpc'); } } }, balance: async () => '1', readAgent: async () => { if (++reads > 1) throw new Error('rpc'); return agent; } };
  const b = createTestnetBackend({ session, rules: { research: 1 }, items: ['x'], shopUrl: () => 'u', buyWith: async (s, u, o) => { o.onStep('signed', '', {}); return { outcome: 'paid', hash: 'a'.repeat(64), data: { a: 1 }, offer: { symbol: 'USDC', amount: '2', requirement: { payTo: 'G', asset: token, amount: 1 } } }; } });
  const r = await b.buy('research', 'x'); assert.equal(r.outcome, 'paid'); assert.equal(r.after, null); assert.deepEqual(r.data, { a: 1 });
});
test('an approval while the other agent is paying for the same item: sharing on, one payment; sharing off, the two that were asked for', async () => {
  for (const [sharing, left] of [[true, '98'], [false, '96']]) {
    const hold = { research: gate() }, t = team({ sharing, hold }), q = await ask(t.o, 'market-hour'), a = buy(t.r); await tick(5);
    const d = t.o.decide(q.id, 'approve'); await tick(5); hold.research.open(); await a; await d;
    assert.equal(await usdc(t.backend), left, `sharing ${sharing}`); assert.equal(st(t.o, 'market-hour').status, sharing ? 'reused' : 'delivered');
  }
});
test('two purchases at once that together pass the shared budget: one is paid, one is refused, and what is left is exact', async () => {
  const t = team({ sharing: false, config: { ...BOTH, shared: '3' } }), out = await Promise.all([buy(t.r), buy(t.o)]); assert.deepEqual(out.map((x) => x.outcome).sort(), ['paid', 'refused']);
  const s = await t.backend.snapshot(); assert.deepEqual([Number(s.shared.leftUsd), Number(s.balances.USDC)], [1, 98]); assert.deepEqual([st(t.r, 'market-hour').status, st(t.o, 'market-hour').status].sort(), ['delivered', 'refused by the rules']);
});
test('stopping one agent cancels its request and leaves the other agent\'s request with the owner', async () => {
  const t = team({ sharing: false }), a = await ask(t.r), b = await ask(t.o); t.r.close('stopped');
  assert.equal((await t.r.decide(a.id, 'approve')).ignored, true, 'a late click pays nothing'); assert.equal((await t.o.decide(b.id, 'approve')).state, 'approved and paid');
  assert.equal(st(t.r, 'market-day').status, 'cancelled'); assert.equal(await usdc(t.backend), '94');
});
test('budgets that cannot be read after a purchase do not turn it into an error for the agent', async () => {
  const t = team(), real = t.backend.snapshot, b = t.backend.buy; t.backend.buy = async (...a) => { const x = await b(...a); t.backend.snapshot = async () => { throw new Error('rpc'); }; return x; };
  const a = await buy(t.r); assert.equal(a.outcome, 'paid'); assert.ok(a.data.prices); assert.match(a.accounts.budgets, /could not be read/); assert.equal(a.accounts.items[0].status, 'delivered'); assert.equal(a.accounts.paidFromYourBudget.length, 1); t.backend.snapshot = real;
});
test('"nothing was paid from my budget" is right when it paid nothing, and flagged when it did', () => {
  const f = (own) => factsOf({ econ: { spentByAgent: own ? { USDC: own } : {}, spentByOwner: { USDC: '8' }, ownLeftUsd: own ? '6' : '8', sharedLeftUsd: '10.0010702' }, budget: { dailyUsd: '8', perPaymentUsd: '5' }, shared: { limitUsd: '12' }, prices: ['2', '6'] });
  const s = 'Nothing was paid from my budget (8 USDC left of 8) or the shared budget (10.0010702 USDC left of 12).'; // the live run of 23 December 2026, word for word
  assert.deepEqual(checkClaims(s, f(null)).flags, []); assert.match(checkClaims(s, f('2')).flags[0].problem, /its own budget paid 2 USDC/);
  assert.match(checkClaims('Nothing was paid from my budget (5 USDC left of 8).', f(null)).flags[0].problem, /\$8 left of \$8/, 'the amount left is still checked');
});
test('a report sent while the agent\'s own approved payment is being made waits for it and is held back once (live run of 23 December 2026, 10:25)', async () => {
  const hold = gate(), t = team({ edit: (b) => { const real = b.ownerBuy; b.ownerBuy = async (...a) => { await hold.p; return real(...a); }; } }), q = await ask(t.r), d = t.r.decide(q.id, 'approve'); await tick(5);
  const first = send(t.r); await tick(10); assert.equal(t.r.report, null, 'not delivered while the payment is on its way'); hold.open(); await d;
  const a = await first; assert.match(a.error, /market-day/); assert.match(a.error, new RegExp(q.id)); assert.equal(t.events.some((e) => e.event === 'held the report back once: its own purchase arrived'), true);
  assert.ok(J(await t.r.call('approval_status', { id: q.id })).data.prices); assert.equal((await send(t.r)).received, true);
});
test('it is held back once only, not for a request without an answer, and not after the data was read', async () => {
  const t = team(), q = await ask(t.r); await t.r.decide(q.id, 'approve'); assert.match((await send(t.r)).error, /approval_status/); assert.equal((await send(t.r)).received, true, 'the second report is accepted as it is');
  const u = team(); await ask(u.r); assert.equal((await send(u.r)).received, true);
  const v = team(), w = await ask(v.r); await v.r.decide(w.id, 'approve'); await v.r.call('approval_status', { id: w.id }); assert.equal((await send(v.r)).received, true);
});
test('true sentences of the live run of 23 December 2026, 10:25, are not flagged: "has not declined", "cost 0 USD"', () => {
  const f = factsOf({ econ: { spentByAgent: {}, spentByOwner: { USDC: '6' }, ownLeftUsd: '8', sharedLeftUsd: '10.0004792' }, budget: { dailyUsd: '8', perPaymentUsd: '5' }, shared: { limitUsd: '12' }, prices: ['2', '6'], decisions: { asked: ['market-day-usdc'], approved: ['market-day-usdc'], declined: [] } });
  for (const s of ['The owner has not declined it; the request is still unanswered.', 'My own request was still unanswered after three checks; the owner did not decline it.', 'The owner never refused the purchase.', 'It was not declined by the owner.', 'The hourly data was reused from the Research Agent\'s earlier purchase, so it cost 0 USD.']) assert.deepEqual(checkClaims(s, f).flags, [], s);
  for (const s of ['The owner declined it.', 'It was declined by the owner.', 'The owner has rejected the purchase.', 'The owner did not approve it.']) assert.equal(checkClaims(s, f).flags.length, 1, s);
});
