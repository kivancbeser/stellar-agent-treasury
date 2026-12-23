// Offline tests: coordination of two agents of one task, payment outcomes that are not "paid", and the verified accounts.
// No network, no key, no model. Run: node --test scripts/test-coordination.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, PAYEES, createSimulation } from '../web/agent/simulation.js';
import { createDesk, FOLLOW_CHECKS } from '../web/agent/desk.js';
import { createRegistry } from '../web/agent/registry.js';
import { payX402, INCLUSION_FEE_STROOPS } from '../sdk/src/x402.js';
import { resolveDeclined } from '../web/reconcile.js';

const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url)));
const J = (r) => JSON.parse(r.content);
const BOTH_PAY_SHOP = { ...DEFAULTS, agents: { research: { ...DEFAULTS.agents.research, payees: [PAYEES.shop, PAYEES.ops] }, operations: { ...DEFAULTS.agents.operations, payees: [PAYEES.shop, PAYEES.ops] } } };
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));

function team(o = {}) {
  const backend = o.backend ?? createSimulation({ snapshot, config: o.config }), events = [];
  const registry = createRegistry({ treasury: backend.account(), task: 'task-c', syncMs: o.syncMs ?? 200, ...o.reg });
  const mk = (agent) => createDesk({ backend, agent, registry, onEvent: (e) => events.push(e), waitMs: o.waitMs ?? 60 });
  return { backend, registry, events, r: mk('research'), o: mk('operations') };
}
/** Counts the payments a backend initiates, by agents and by the owner. */
const counted = (b) => { const n = { buy: 0, owner: 0 }, buy = b.buy, own = b.ownerBuy; b.buy = (...a) => { n.buy++; return buy(...a); }; b.ownerBuy = (...a) => { n.owner++; return own(...a); }; return n; };
const usdc = async (b) => (await b.snapshot()).balances.USDC;

test('an agent waits for the other agent\'s owner request and gets the data without a payment when the owner approves', async () => {
  const t = team(), n = counted(t.backend);
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'the day' })); assert.equal(q.state, 'waiting');
  const f = J(await t.o.call('ask_owner', { item: 'market-day', reason: 'the day' })); assert.equal(f.state, 'waiting for the other agent');
  setTimeout(() => t.r.decide(q.id, 'approve'), 10); // the owner approves while the operations agent waits
  const g = J(await t.o.call('approval_status', { id: f.id }));
  assert.equal(g.state, 'received from Research Agent'); assert.equal(g.paid, 'nothing'); assert.ok(g.data.prices);
  assert.deepEqual(g.accounts.receivedFromTheOtherAgent, [{ item: 'market-day', paid: 'nothing' }]); assert.deepEqual(g.accounts.paidFromYourBudget, []);
  assert.deepEqual(n, { buy: 0, owner: 1 }, 'one payment, by the owner'); assert.equal(await usdc(t.backend), '94');
  assert.equal(t.o.requests().length, 0, 'the owner saw one request'); assert.ok(t.events.some((e) => e.event === 'waits for the other agent\'s owner request' && e.agent === 'operations'));
});

test('the owner declines: the waiting agent is told, nothing is paid, and it is not asked again', async () => {
  const t = team(), n = counted(t.backend);
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })), f = J(await t.o.call('ask_owner', { item: 'market-day', reason: 'x' }));
  setTimeout(() => t.r.decide(q.id, 'decline'), 10);
  const g = J(await t.o.call('approval_status', { id: f.id }));
  assert.equal(g.state, 'the owner declined the other agent\'s request'); assert.match(g.next, /Do not ask again/);
  assert.deepEqual(n, { buy: 0, owner: 0 }); assert.equal(await usdc(t.backend), '100');
});

test('waiting is bounded: after the last check the agent is told to finish, and later calls return at once', async () => {
  const t = team({ waitMs: 20 }); await t.r.call('ask_owner', { item: 'market-day', reason: 'x' });
  const f = J(await t.o.call('ask_owner', { item: 'market-day', reason: 'x' })); let g;
  for (let i = 0; i < FOLLOW_CHECKS; i++) g = J(await t.o.call('approval_status', { id: f.id }));
  assert.equal(g.state, 'still waiting for the owner'); assert.match(g.next, /Finish with what you have/);
  const t0 = Date.now(); J(await t.o.call('approval_status', { id: f.id })); assert.ok(Date.now() - t0 < 15, 'no wait after the last check');
});

test('cancellation: when the asking agent\'s run ends, the waiting agent stops waiting and learns the request closed', async () => {
  const t = team({ waitMs: 2_000 }); await t.r.call('ask_owner', { item: 'market-day', reason: 'x' });
  const f = J(await t.o.call('ask_owner', { item: 'market-day', reason: 'x' })); setTimeout(() => t.r.close(), 10);
  const t0 = Date.now(), g = J(await t.o.call('approval_status', { id: f.id }));
  assert.ok(Date.now() - t0 < 1_000, 'the wait ended with the run, not with its timeout'); assert.equal(g.state, 'not available to you'); assert.match(g.why, /closed/);
});

test('a shared dataset gives data, never payment authority: an agent the owner may not let read market data gets nothing and asks for itself', async () => {
  const t = team({ reg: { readers: { research: ['market', 'network'], operations: ['network'] } } }), n = counted(t.backend);
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })), own = J(await t.o.call('ask_owner', { item: 'market-day', reason: 'x' }));
  assert.equal(own.state, 'waiting', 'it does not wait for data it may not read: its own request reaches the owner'); await t.r.decide(q.id, 'approve');
  const g = J(await t.o.call('approval_status', { id: own.id })); assert.equal(g.state, 'waiting'); assert.equal(g.data, undefined);
  assert.deepEqual(n, { buy: 0, owner: 1 }); assert.equal((await t.backend.snapshot()).agents.operations.spentUsd, '0', 'its own budget did not move');
});

test('the report waits for the other agent\'s owner request once, and a second submit finishes without it', async () => {
  const t = team({ syncMs: 30 }); await t.r.call('ask_owner', { item: 'market-day', reason: 'x' }); await t.o.call('ask_owner', { item: 'market-day', reason: 'x' });
  const a = J(await t.o.call('submit_report', { text: 'A report that is long enough to be accepted by the desk.' }));
  assert.match(a.error, /still being bought or waits for the owner/); assert.equal(t.o.report, null);
  const b = J(await t.o.call('submit_report', { text: 'A report that is long enough to be accepted by the desk.' })); assert.equal(b.received, true);
  assert.ok(t.events.some((e) => e.event === 'held the report back once: data still on its way'));
});

test('the agent finishing first still gets the data when the owner approves during its report\'s bounded wait', async () => {
  const t = team({ syncMs: 500 }); const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })); await t.o.call('list_offers', {});
  setTimeout(() => t.r.decide(q.id, 'approve'), 20);
  const a = J(await t.o.call('submit_report', { text: 'A report that is long enough to be accepted by the desk.' }));
  assert.match(a.error, /Research Agent purchased market-day/, 'held back once with the news');
  assert.equal(J(await t.o.call('buy', { item: 'market-day', reason: 'reuse' })).outcome, 'reused');
});

/** A backend whose agent payments end as `outcome` (with `name`) and pay nothing. */
const failing = (b, outcome, name) => { b.buy = async (agent, item) => ({ ...(await b.terms(item)), outcome, name, why: `stand-in: ${outcome}`, simulated: true, fundsMoved: outcome === 'declined' ? null : false }); return b; };

test('a payment not sent for its fee is final: no retry by the agent, the owner may be asked, and the owner\'s payment goes through', async () => {
  const backend = failing(createSimulation({ snapshot, config: BOTH_PAY_SHOP }), 'not-sent', 'FeeAboveShopLimit'), t = team({ backend }), n = counted(backend);
  const a = J(await t.r.call('buy', { item: 'market-hour', reason: 'x' })); assert.equal(a.outcome, 'not-sent'); assert.equal(a.reason, 'FeeAboveShopLimit'); assert.equal(a.note, undefined, 'not an open outcome');
  assert.deepEqual(a.accounts.notPaid, [{ item: 'market-hour', outcome: 'not-sent', reason: 'FeeAboveShopLimit' }]);
  assert.match(J(await t.r.call('buy', { item: 'market-hour', reason: 'again' })).error, /not tried again/); assert.equal(n.buy, 1);
  const q = J(await t.r.call('ask_owner', { item: 'market-hour', reason: 'my payment was not sent' })); assert.equal(q.state, 'waiting', 'forwarded although the contracts would allow it');
  await t.r.decide(q.id, 'approve'); const s = J(await t.r.call('approval_status', { id: q.id }));
  assert.equal(s.state, 'approved and paid'); assert.equal(s.paidFrom, 'the owner\'s approval, not your budget');
  assert.deepEqual(s.accounts.paidOnOwnerApproval.map((x) => x.item), ['market-hour']); assert.equal(s.accounts.yourBudget.leftUsd, s.accounts.yourBudget.limitUsd, 'own budget untouched');
});

test('the other agent recovers after a failed purchase; an open outcome is never sent again by anyone', async () => {
  const lapsed = team({ backend: failing(createSimulation({ snapshot, config: BOTH_PAY_SHOP }), 'lapsed', null) });
  assert.equal(J(await lapsed.r.call('buy', { item: 'market-hour', reason: 'x' })).outcome, 'lapsed');
  const b = J(await lapsed.o.call('buy', { item: 'market-hour', reason: 'x' })); assert.equal(b.outcome, 'not bought'); assert.match(b.why, /failed .* Call buy again/);
  const open = team({ backend: failing(createSimulation({ snapshot, config: BOTH_PAY_SHOP }), 'declined', null) }), n = counted(open.backend);
  const a = J(await open.r.call('buy', { item: 'market-hour', reason: 'x' })); assert.equal(a.outcome, 'declined'); assert.match(a.note, /not known/);
  assert.match(J(await open.r.call('buy', { item: 'market-hour', reason: 'again' })).error, /still open/);
  const c = J(await open.o.call('buy', { item: 'market-hour', reason: 'x' })); assert.equal(c.open, true);
  assert.equal(J(await open.o.call('buy', { item: 'market-hour', reason: 'x' })).open, true, 'still not sent on a second call'); assert.equal(n.buy, 1);
  assert.deepEqual(J(await open.o.call('task_status', {})).notBought, [{ item: 'market-hour', by: 'Research Agent', outcome: 'declined', reason: null, final: false }]);
});

test('task_status says who bought what with whose money, what is pending and what is open, without data', async () => {
  const t = team(); await t.r.call('buy', { item: 'market-hour', reason: 'x' }); await t.o.call('ask_owner', { item: 'market-day', reason: 'x' });
  const s = J(await t.r.call('task_status', {}));
  assert.deepEqual(s.purchased.map((x) => [x.item, x.by, x.paidWith, x.yours]), [['market-hour', 'Research Agent', 'Research Agent\'s own budget', true]]);
  assert.deepEqual(s.waitingForOwner, [{ item: 'market-day', askedBy: 'Operations Agent' }]); assert.equal(JSON.stringify(s).includes('"prices"'), false, 'no data in the status');
  assert.deepEqual(s.accounts.paidFromYourBudget.map((x) => x.item), ['market-hour']);
});

test('passkey prompt cancelled or timed out: nothing is signed or paid, the request waits again, and no other key is used', async () => {
  const t = team(); let tries = 0; const own = t.backend.ownerBuy;
  t.backend.ownerBuy = async (...a) => { tries++; if (tries === 1) throw Object.assign(new Error('The passkey prompt was closed.'), { code: 'passkey-cancelled' }); return own(...a); };
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' }));
  const c = await t.r.decide(q.id, 'approve', { method: 'passkey' }); assert.deepEqual(c, { state: 'waiting', cancelled: true }); assert.equal(await usdc(t.backend), '100');
  assert.ok(t.events.some((e) => e.event === 'approval cancelled: nothing was signed')); assert.equal(t.registry.asked('market-day', 'operations'), 'research', 'the request still belongs to the research agent');
  assert.equal((await t.r.decide(q.id, 'approve', { method: 'passkey' })).state, 'approved and paid'); assert.equal(await usdc(t.backend), '94');
  assert.equal(t.events.filter((e) => e.event === 'approved one exact payment').at(-1).method, 'passkey');
});

// ---- the SDK's fee check, with a stand-in session and shop (no network)
const TOKEN = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA', SHOP = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA';
const offerHeader = (feeLimit) => btoa(JSON.stringify({ x402Version: 2, resource: { url: 'http://shop/x' }, accepts: [{ scheme: 'exact', network: 'stellar:testnet', amount: '20000000', asset: TOKEN, payTo: SHOP, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } }], ...(feeLimit ? { extensions: { feeLimit: { stroops: feeLimit } } } : {}) }));
function standIn({ feeLimit, minResourceFee }) {
  const sent = []; const fetchImpl = async (url, o = {}) => { sent.push(o.headers?.['PAYMENT-SIGNATURE'] ? 'payment' : 'ask'); return { status: 402, headers: new Map([['PAYMENT-REQUIRED', offerHeader(feeLimit)]]), json: async () => ({ error: 'invalid_exact_stellar_payload_fee_exceeds_maximum' }) }; };
  const session = { contracts: { tokens: { USDC: { token: TOKEN, decimals: 7 } } }, state: { adminRuleId: 0 }, signedTransferXdr: async () => ({ xdr: 'AAAA', minResourceFee, signedAtLedger: 100, expiresLedger: 110 }) };
  return { sent, fetchImpl, session };
}
test('the fee estimated from the signed simulation above the shop\'s stated limit: nothing leaves the page, the outcome is final', async () => {
  const s = standIn({ feeLimit: 20_000_000, minResourceFee: 25_000_000 }), steps = [];
  const r = await payX402(s.session, 'http://shop/x', { by: 2, fetchImpl: s.fetchImpl, onStep: (k) => steps.push(k) });
  assert.equal(r.outcome, 'not-sent'); assert.equal(r.name, 'FeeAboveShopLimit'); assert.deepEqual(r.fee, { estimateStroops: 25_000_000 + INCLUSION_FEE_STROOPS, basis: r.fee.basis, limitStroops: 20_000_000 });
  assert.deepEqual(s.sent, ['ask'], 'the signed payment was never sent'); assert.ok(!steps.includes('signed')); assert.match(r.why, /2\.5000 XLM.*2\.0000 XLM.*nothing was paid/);
  const ok = standIn({ feeLimit: 20_000_000, minResourceFee: 19_000_000 }), d = await payX402(ok.session, 'http://shop/x', { by: 2, fetchImpl: ok.fetchImpl });
  assert.equal(d.outcome, 'declined', 'under the limit it is sent; the shop may still decline'); assert.deepEqual(ok.sent, ['ask', 'payment']);
  const own = standIn({ feeLimit: null, minResourceFee: 25_000_000 }); assert.equal((await payX402(own.session, 'http://shop/x', { by: 2, fetchImpl: own.fetchImpl, maxFeeStroops: 1_000_000 })).outcome, 'not-sent', 'the payer\'s own limit applies too');
});

test('a declined payment is resolved from the ledger after its signature expired, read-only and bounded', async () => {
  const declined = { outcome: 'declined', message: 'fee', why: 'open', x402: { asset: TOKEN, payTo: SHOP, amount: '20000000', fromLedger: 100, expiresLedger: 110 } };
  const at = (latestLedger, events = []) => ({ account: 'CBEO3QQQ5OPPGVZ7D66RNJBZACWFTI7PFEUGDOQ4SDF4MKFA7PQBNQMI', client: { server: { getEvents: async () => ({ events, latestLedger }) } } });
  let clock = 0; const fake = { sleep: async (ms) => { clock += ms; }, now: () => clock };
  assert.equal((await resolveDeclined(at(112), declined, fake)).outcome, 'lapsed');
  assert.match((await resolveDeclined(at(112), declined, fake)).why, /expired at ledger 110 .* nothing was paid\. This is final/);
  clock = 0; const still = await resolveDeclined(at(105), declined, { ...fake, maxWaitMs: 20_000 }); assert.equal(still.outcome, 'declined', 'not established in time: stays open'); assert.ok(clock <= 20_000);
  const paid = { txHash: 'ab'.repeat(32), ledger: 104, value: { _arm: 'i128' } };
  const { nativeToScVal } = await import('@stellar/stellar-sdk'); paid.value = nativeToScVal(20000000n, { type: 'i128' });
  const c = await resolveDeclined(at(112, [paid]), declined, fake); assert.equal(c.outcome, 'confirmed'); assert.equal(c.hash, 'ab'.repeat(32));
  assert.equal((await resolveDeclined(at(112), { ...declined, outcome: 'paid' }, fake)).outcome, 'paid', 'only a declined payment is looked at');
});

// ---- money statements in an agent's report, against the verified accounts (claims.js)
test('an agent that says its own budget paid an owner-approved purchase is flagged; true statements are not', async () => {
  const { checkClaims, factsOf } = await import('../web/agent/claims.js');
  const facts = factsOf({ econ: { spentByAgent: {}, spentByOwner: { USDC: '6' }, ownLeftUsd: '8', sharedLeftUsd: '12' }, budget: { dailyUsd: '8.0000000', perPaymentUsd: '5.0000000' }, shared: { limitUsd: '12.0000000' }, prices: ['2', '6'], fees: ['0.0039267'] });
  const seen = checkClaims('Spent: 6 USDC of the 8 USDC own budget (2 USDC left).', facts); // the live run of 22 December 2026, word for word
  assert.equal(seen.flags.length, 1); assert.match(seen.flags[0].problem, /its own budget paid 0 USDC; 6 USDC was paid on the owner's approval/);
  assert.equal(checkClaims('The owner approved and paid 6 USDC for the daily prices. My own budget is untouched: $8 left of $8.', facts).flags.length, 0);
  assert.match(checkClaims('My budget has 2 USDC left.', facts).flags[0].problem, /\$8 left of \$8/);
  assert.match(checkClaims('The shared budget has $3 left.', facts).flags[0].problem, /Verified: \$12 left/);
  assert.match(checkClaims('The data cost 4 USDC.', facts).flags[0].problem, /not among the verified amounts/);
  assert.equal(checkClaims('XLM moved +0.68% to $0.4210 over 20 hours.', facts).checked, 0, 'a price in the data is not a money statement');
  assert.equal(checkClaims('The network fee was 0.0039267 XLM, paid by the shop.', facts).flags.length, 0);
});

test('claims: "6.0004912 of 8 USDC left" is read as two amounts, so a true sentence is not flagged and a false one still is', async () => {
  const { checkClaims } = await import('../web/agent/claims.js');
  // The sentence of the live run of 22 December 2026, which the page had flagged although it matched the ledger.
  const facts = { spentByAgent: { USDC: '2' }, spentByOwner: { USDC: '6' }, ownLeftUsd: '6.0004912', ownBudgetUsd: '8', sharedLeftUsd: '10.0004912', sharedBudgetUsd: '12', perPaymentUsd: '5', prices: ['2', '6'], fees: [] };
  const flags = (t) => checkClaims(t, facts).flags;
  assert.deepEqual(flags('- market-hour-usdc: 2 USDC, paid from my own budget (own budget left 6.0004912 of 8 USDC).'), []);
  assert.deepEqual(flags('My own budget has 6.0004912 out of 8 USDC left.'), []); assert.deepEqual(flags('The shared budget has 10.0004912 of 12 USDC left.'), []);
  assert.match(flags('My own budget has 3 of 8 USDC left.')[0].problem, /says 3 \/ 8 USDC .* Verified: \$6\.0004912/); assert.match(flags('The shared budget has 9 of 12 USDC left.')[0].problem, /says 9 of the shared budget/);
  assert.equal(flags('My own budget has 8 USDC left.').length, 1); assert.deepEqual(flags('I paid 1 of 2 USDC purchases.'), []); // a count, not an amount
});

// ---- one item, one payment: the owner's path and the agent's path must know about each other (review of 23 December 2026)
import { createJournal } from '../web/agent/journal.js';
import { receiptOfEntry } from '../web/reconcile.js';
const opened = { simulated: false, outcome: 'unverified-receipt', symbol: 'USDC', amount: '2', to: PAYEES.shop, fundsMoved: null };
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('while the outcome of its own payment is open, an agent cannot have the owner pay for the same item', async () => {
  // The first payment may have used up the budget: then the rules say "ask the owner", and the owner would pay a second time.
  const b = createSimulation({ snapshot }), t = team({ backend: b }), n = counted(b); b.buy = async () => { n.buy++; return opened; };
  assert.equal(J(await t.r.call('buy', { item: 'market-hour', reason: 'x' })).outcome, 'unverified-receipt');
  b.evaluate = async () => ({ decision: 'needs-human', name: 'DailyLimitExceeded' });
  const q = J(await t.r.call('ask_owner', { item: 'market-hour', reason: 'x' }));
  assert.match(q.error ?? '', /still open/); assert.equal(t.r.requests().length, 0); assert.deepEqual(n, { buy: 1, owner: 0 });
});
test('a request that waits while the agent gets the item itself is not paid by the owner afterwards', async () => {
  for (const [r, state] of [[null, 'not needed: the agent already bought it'], [opened, 'approved, but not sent']]) {
    const b = createSimulation({ snapshot }), t = team({ backend: b }), ev = b.evaluate, buy = b.buy; b.evaluate = async () => ({ decision: 'needs-human', name: 'DailyLimitExceeded' });
    const q = J(await t.r.call('ask_owner', { item: 'market-hour', reason: 'x' })); assert.equal(q.state, 'waiting'); b.evaluate = ev; // a day later the budget is free again
    if (r) b.buy = async () => r; else b.buy = buy; const n = counted(b);
    await t.r.call('buy', { item: 'market-hour', reason: 'x' }); const x = await t.r.decide(q.id, 'approve');
    assert.equal(x.state, state); assert.deepEqual(n, { buy: 1, owner: 0 }); assert.equal(t.registry.askOf('market-hour', 'operations'), null, 'the other agent stops waiting');
  }
});
test('while the owner is signing for an item, the agent does not pay for it at the same time', async () => {
  const b = createSimulation({ snapshot }), t = team({ backend: b }), n = counted(b), own = b.ownerBuy; b.ownerBuy = async (...a) => { await later(40); return own(...a); };
  const ev = b.evaluate; b.evaluate = async () => ({ decision: 'needs-human', name: 'DailyLimitExceeded' }); const q = J(await t.r.call('ask_owner', { item: 'market-hour', reason: 'x' })); b.evaluate = ev;
  const d = t.r.decide(q.id, 'approve'), x = J(await t.r.call('buy', { item: 'market-hour', reason: 'x' })); await d;
  assert.match(x.error ?? '', /owner is paying/); assert.deepEqual(n, { buy: 0, owner: 1 });
});
test('a payment left open by an earlier task blocks the item for both agents and for the owner', async () => {
  const b = createSimulation({ snapshot }), journal = createJournal({ scope: 'T', storage: memory(), locks: null }), n = counted(b);
  await journal.once('buy:research:market-hour', async () => opened, 'task-1', { agent: 'research', item: 'market-hour' });
  const registry = createRegistry({ treasury: b.account(), task: 'task-2', syncMs: 50 }), mk = (agent) => createDesk({ backend: b, agent, registry, journal, run: 'task-2', waitMs: 20 }), r = mk('research'), o = mk('operations');
  for (const x of [J(await r.call('buy', { item: 'market-hour', reason: 'x' })), J(await r.call('ask_owner', { item: 'market-hour', reason: 'x' })), J(await o.call('ask_owner', { item: 'market-hour', reason: 'x' }))]) assert.match(x.error ?? '', /earlier task/);
  assert.deepEqual(n, { buy: 0, owner: 0 }); assert.equal(o.requests().length, 0);
  assert.equal(J(await r.call('ask_owner', { item: 'market-day', reason: 'x' })).state, 'waiting', 'another item is not affected');
});
test('the accounts of a run wait for a payment that is still on its way when the agent finishes', async () => {
  const b = createSimulation({ snapshot }), t = team({ backend: b, waitMs: 5 }), own = b.ownerBuy; b.ownerBuy = async (...a) => { await later(60); return own(...a); };
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })), d = t.r.decide(q.id, 'approve');
  await t.r.call('submit_report', { text: 'I finish without it.' }); t.r.close(); assert.equal(t.r.results.length, 0, 'the owner payment has not settled yet');
  await t.r.settled(); assert.equal(t.r.results.length, 1); assert.equal(t.r.results[0].authorizedBy, 'owner'); await d;
});
test('a passkey prompt closed after the run ended leaves no request behind', async () => {
  const b = createSimulation({ snapshot }), t = team({ backend: b }); b.ownerBuy = async () => { await later(20); throw Object.assign(new Error('closed'), { code: 'passkey-cancelled' }); };
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })), d = t.r.decide(q.id, 'approve'); t.r.close(); await d;
  assert.equal(t.r.requests()[0].state, 'closed'); assert.equal(t.registry.askOf('market-day', 'operations'), null);
});
test('an open entry that is settled later updates its own receipt, also when no transaction hash was known', () => {
  const list = [{ agent: 'research', item: 'market-hour-usdc', outcome: 'confirmed', hash: 'a'.repeat(64) }, { agent: 'research', authorizedBy: 'agent', item: 'market-day-usdc', outcome: 'declined', hash: null }, { agent: 'operations', authorizedBy: 'agent', item: 'market-day-usdc', outcome: 'declined', hash: null }];
  assert.equal(receiptOfEntry(list, { key: 'buy:research:market-day-usdc', agent: 'research', item: 'market-day-usdc', hash: null }), list[1]);
  assert.equal(receiptOfEntry(list, { key: 'owner:research:market-day-usdc', agent: 'research', item: 'market-day-usdc', hash: null }), null, 'the owner\'s payment is another one');
  assert.equal(receiptOfEntry(list, { key: 'buy:research:market-hour-usdc', agent: 'research', item: 'market-hour-usdc', hash: 'a'.repeat(64) }), list[0]);
});
test('waiting for a payment on its way is bounded, and what is still open is counted as open', async () => {
  const { taskEconomics } = await import('../web/agent/economics.js'), b = createSimulation({ snapshot }), t = team({ backend: b, waitMs: 5 }); b.ownerBuy = () => new Promise(() => {});
  const q = J(await t.r.call('ask_owner', { item: 'market-day', reason: 'x' })); t.r.decide(q.id, 'approve'); await later(5);
  assert.equal(await t.r.settled(20), false); const e = taskEconomics({ run: { usage: [], turns: 0, state: 'stopped' }, desk: t.r, snapshot: await b.snapshot(), agent: 'research' });
  assert.equal(e.openPayments, 1); assert.deepEqual(e.spentByOwner, {});
});
