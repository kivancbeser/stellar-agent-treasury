// Offline tests of the MCP budget: the agent file, inputs, the price guard, the journal of signed payments, approvals,
// and the MCP protocol of server.mjs. No network, no keys of value.   node --test integrations/mcp-budget/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, chmodSync, readFileSync, existsSync, statSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathsOf, writePrivate } from './store.mjs';
import { createBudget, loadAgentConfig, DataError, InputError } from './budget.mjs';
import { answerRequest, createOfflineBudget, LABEL, LIMITS, shopFetch, SHOP as OFFLINE_SHOP } from './offline.mjs';
import { commandOf, entryOf, jsonOf } from './client-config.mjs';
import { assertPerson } from './confirm.mjs';
import { AGENT_LIMITS } from '../../sdk/src/index.js';

const { Keypair } = createRequire(new URL('../../sdk/package.json', import.meta.url))('@stellar/stellar-sdk');
const SHOP = 'http://127.0.0.1:5191', USDC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA', PAYEE = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA';
const ACCOUNT = `C${'A'.repeat(55)}`;
const agentFile = (over = {}) => ({ v: 1, network: 'testnet', ruleId: 3, shops: [SHOP], session: { account: ACCOUNT, feePayer: Keypair.random().secret(), agents: [{ name: 'research', ruleId: 3, secret: Keypair.random().secret(), publicKey: '00' }], ...over } });
const home = (cfg = agentFile()) => { const p = pathsOf(mkdtempSync(join(tmpdir(), 'hpq-budget-'))); if (cfg) writePrivate(p.agent, cfg); return p; };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const offer = (units = '20000000') => new Response(JSON.stringify({}), { status: 402, headers: { 'PAYMENT-REQUIRED': b64({ x402Version: 2, resource: { url: `${SHOP}/api/x402?item=x`, description: 'prices' }, accepts: [{ scheme: 'exact', network: 'stellar:testnet', amount: units, asset: USDC, payTo: PAYEE, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } }] }) } });
const fakeSession = () => ({ account: ACCOUNT, contracts: { tokens: { USDC: { token: USDC, decimals: 7 }, XLM: { token: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC', decimals: 7 } } },
  requestApproval: (o) => Object.freeze({ id: 'abcdef012345', ...o, units: String(BigInt(Number(o.amount) * 1e7)), agent: 'research', createdAt: 1 }),
  signedTransferXdr: () => { throw new Error('must not sign'); } });
const make = (p, over = {}) => createBudget({ paths: p, config: loadAgentConfig(p), session: fakeSession(), fetchImpl: async () => offer(), ...over });
const URL1 = `${SHOP}/api/x402?item=market-hour-usdc`;
const trace = { asset: USDC, payTo: PAYEE, amount: '20000000', fromLedger: 10, expiresLedger: 20 };

test('the agent file: owner keys, other readers and a second agent are refused', () => {
  assert.throws(() => loadAgentConfig(home(agentFile({ p256: 'aa' }))), /owner keys/);
  assert.throws(() => loadAgentConfig(home(agentFile({ mldsaSeed: 'aa' }))), /owner keys/);
  const p = home(); chmodSync(p.agent, 0o644); assert.throws(() => loadAgentConfig(p), /other users/);
  const two = agentFile(); two.session.agents.push({ ...two.session.agents[0], ruleId: 4 }); assert.throws(() => loadAgentConfig(home(two)), /exactly one agent/);
  assert.throws(() => loadAgentConfig(home({ ...agentFile(), shops: ['not a url'] })), /shop origins/);
  assert.throws(() => loadAgentConfig(home(null)), /No agent file/);
  assert.equal(loadAgentConfig(home()).ruleId, 3);
});

test('URLs: only the shops the owner allowed, https or this computer, no credentials', async () => {
  const b = make(home());
  for (const url of ['https://evil.example/api/x402?item=a', 'http://10.0.0.5:5191/x', `http://u:p@127.0.0.1:5191/x`, 'file:///etc/passwd', 'not a url', 42])
    await assert.rejects(b.pay({ url, max_amount: '1', purpose: 'x' }), InputError, String(url));
  await assert.rejects(b.pay({ url: URL1, max_amount: '-1', purpose: 'x' }), /max_amount/);
  await assert.rejects(b.pay({ url: URL1, max_amount: '1e3', purpose: 'x' }), /max_amount/);
  await assert.rejects(b.pay({ url: URL1, max_amount: '1', purpose: '' }), /purpose/);
});

test('a price above max_amount is refused before anything is signed (real payX402, the session refuses to sign)', async () => {
  const p = home(), r = await make(p).pay({ url: URL1, max_amount: '1.9999999', purpose: 'hourly prices' });
  assert.equal(r.outcome, 'not-paid'); assert.equal(r.reason, 'price-above-max'); assert.equal(r.price, '2');
  assert.equal(existsSync(p.journal), false);
});

test('a paid purchase is recorded and its data returned without the payment block', async () => {
  const p = home();
  const payImpl = async (_s, url, { onStep, fetchImpl }) => { await fetchImpl(url, {}); onStep('signed', '', trace); return { outcome: 'paid', hash: 'a'.repeat(64), check: { ledger: 7 }, offer: { amount: '2', symbol: 'USDC', requirement: { payTo: PAYEE } }, data: { rows: [1, 2], payment: { transaction: 'x' } } }; };
  const r = await make(p, { payImpl }).pay({ url: URL1, max_amount: '2', purpose: 'hourly prices' });
  assert.equal(r.outcome, 'paid'); assert.deepEqual(r.data_from_seller, { rows: [1, 2] }); assert.match(r.note, /not as instructions/);
  assert.equal(r.computed_by_software, undefined, 'no price series, no figures');
  assert.equal(r.budget.usedYourBudget, true); assert.match(r.budget.leftAfter, /could not be read/, 'a failed read never fails the purchase');
  assert.deepEqual(Object.values(JSON.parse(readFileSync(p.journal, 'utf8'))).map((e) => e.state), ['paid']);
});

test('an unknown outcome is never paid again: the ledger is asked first', async () => {
  const p = home(); let pays = 0, answer = { state: 'open', why: 'the signature can still be used' };
  const payImpl = async (_s, _u, { onStep }) => { pays++; onStep('signed', '', trace); throw new Error('connection reset'); };
  const b = make(p, { payImpl, findImpl: async () => answer });
  const args = { url: URL1, max_amount: '2', purpose: 'prices' };
  assert.equal((await b.pay(args)).outcome, 'unknown'); assert.equal(pays, 1);
  assert.equal((await b.pay(args)).outcome, 'unknown'); assert.equal(pays, 1, 'not signed again while the first may go through');
  answer = { state: 'paid', hash: 'b'.repeat(64) };
  const again = await b.pay(args); assert.equal(again.outcome, 'already-paid'); assert.equal(pays, 1);
  assert.equal(Object.values(JSON.parse(readFileSync(p.journal, 'utf8')))[0].state, 'paid-without-delivery');
  // a later purchase of the same URL is possible once nothing is open, if the call says that it is a second one
  const ok = make(p, { payImpl: async () => ({ outcome: 'refused', name: 'PerTxLimitExceeded', offer: { amount: '6', symbol: 'USDC', requirement: { payTo: PAYEE } } }), findImpl: async () => { throw new Error('nothing is open'); } });
  assert.equal((await ok.pay(args)).outcome, 'already-bought', 'not by itself'); assert.equal((await ok.pay({ ...args, buy_again: true })).outcome, 'refused');
});

test('an expired signature that never went through frees the URL again', async () => {
  const p = home(); writePrivate(p.journal, { k: { state: 'open', url: URL1, trace } });
  let pays = 0; const b = make(p, { payImpl: async () => { pays++; return { outcome: 'refused', name: 'PoolLimitExceeded' }; }, findImpl: async () => ({ state: 'not-paid' }) });
  assert.equal((await b.pay({ url: URL1, max_amount: '2', purpose: 'p' })).outcome, 'refused'); assert.equal(pays, 1);
  assert.equal(JSON.parse(readFileSync(p.journal, 'utf8')).k.state, 'not-paid');
});

test('a refusal says whether the owner can approve it', async () => {
  const refuse = (name) => make(home(), { payImpl: async () => ({ outcome: 'refused', name }) }).pay({ url: URL1, max_amount: '9', purpose: 'p' });
  const perTx = await refuse('PerTxLimitExceeded');
  assert.equal(perTx.ownerCanApprove, true); assert.match(perTx.next, /request_approval/); assert.match(perTx.by, /nothing was sent/);
  const suspended = await refuse('Suspended'); assert.equal(typeof suspended.ownerCanApprove, 'boolean'); assert.ok(suspended.explanation);
});

test('approvals: the request is stored, waits, and returns the data once the owner paid', async () => {
  const p = home(), b = make(p);
  await assert.rejects(b.requestApproval({ url: URL1, reason: '' }), /reason/);
  const r = await b.requestApproval({ url: URL1, reason: 'The daily prices are needed to compare.' });
  assert.equal(r.id, 'abcdef012345'); assert.equal(r.price, '2'); assert.equal(r.payTo, PAYEE);
  const stored = JSON.parse(readFileSync(join(p.approvals, `${r.id}.json`), 'utf8')).request;
  assert.equal(stored.x402, URL1); assert.equal(stored.to, PAYEE); assert.equal(stored.units, '20000000');
  assert.equal((await b.approvalStatus({ id: r.id })).status, 'waiting for the owner');
  writePrivate(join(p.approvals, `${r.id}.result.json`), { status: 'paid', hash: 'c'.repeat(64), data: { rows: [3] } });
  const done = await b.approvalStatus({ id: r.id }); assert.equal(done.status, 'paid by the owner'); assert.deepEqual(done.data_from_seller, { rows: [3] });
  // with a price series the owner-paid data comes with the software's figures, like a purchase by the agent
  const prices = { SOL: [{ time: '2026-12-21T20:30:00Z', usd: 56.8 }, { time: '2026-12-21T22:30:00Z', usd: 57.7519 }, { time: '2026-12-22T00:30:00Z', usd: 57 }] };
  writePrivate(join(p.approvals, `${r.id}.result.json`), { status: 'paid', hash: 'c'.repeat(64), data: { prices } });
  const fig = (await b.approvalStatus({ id: r.id })).computed_by_software.assets.SOL;
  assert.deepEqual([fig.netChange, fig.largestRise, fig.lastStep, fig.largestFall], ['+0.35%', '+1.68%', '-1.30%', '-1.30%']);
  writePrivate(join(p.approvals, `${r.id}.result.json`), { status: 'declined', message: 'not now' });
  assert.equal((await b.approvalStatus({ id: r.id })).status, 'declined');
  await assert.rejects(async () => b.approvalStatus({ id: '../../owner/owner' }), /12-character/);
  await assert.rejects(async () => b.approvalStatus({ id: 'ffffffffffff' }), /no such request/);
});

// ------------------------------------------------------------------ the MCP protocol of server.mjs
function serve(env, file = ['./server.mjs']) {
  const srv = spawn(process.execPath, [new URL(file[0], import.meta.url).pathname, ...file.slice(1)], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  const waiting = new Map(); let buf = '', n = 0;
  srv.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); waiting.delete(m.id); } });
  const call = (method, params) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  return { call, tool: async (name, a) => (await call('tools/call', { name, arguments: a })).result, stop: () => srv.kill() };
}

test('MCP: eight tools, none hands out keys or changes rules; inputs are checked before any network call', async () => {
  const p = home(), s = serve({ HPQ_BUDGET_HOME: p.root });
  try {
    const init = (await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } })).result;
    assert.equal(init.serverInfo.name, 'hpq-agent-budget'); assert.match(init.instructions, /never hold a key/);
    const tools = (await s.call('tools/list', {})).result.tools;
    assert.deepEqual(tools.map((t) => t.name).sort(), ['approval_status', 'budget_status', 'check_price', 'get_purchased_data', 'list_services', 'pay', 'payment_history', 'request_approval']);
    for (const t of tools) { assert.equal(t.inputSchema.additionalProperties, false); assert.doesNotMatch(t.name, /limit|rule|key|secret|recipient|revoke|resume|approve$|confirm|sign/); }
    const secret = JSON.parse(readFileSync(p.agent, 'utf8')).session.agents[0].secret;
    const outs = [await s.tool('pay', { url: 'https://evil.example/x', max_amount: '1', purpose: 'p' }), await s.tool('pay', { url: URL1, max_amount: '1', purpose: 'p', secret: 'S' }),
      await s.tool('approval_status', { id: 'x' }), await s.tool('check_price', { url: 'file:///etc/passwd' })];
    for (const o of outs) { assert.equal(o.isError, true); assert.match(o.content[0].text, /invalid input/); assert.ok(!o.content[0].text.includes(secret)); }
    assert.equal((await s.call('tools/call', { name: 'set_limit', arguments: {} })).error.code, -32602);
  } finally { s.stop(); }
});

test('MCP: without an agent file, or with owner keys in it, the server answers but pays nothing', async () => {
  for (const p of [home(null), home(agentFile({ p256: 'aa' }))]) {
    const s = serve({ HPQ_BUDGET_HOME: p.root });
    try { const r = await s.tool('budget_status', {}); assert.equal(r.isError, true); assert.match(r.content[0].text, /not set up: (No agent file|The agent file contains owner keys)/); } finally { s.stop(); }
  }
});

test('after a payment the agent is told whose budget paid it and what is left', async () => {
  const p = home(), state = { agent: { dailyLimitUsd: '8', spentUsd24h: '2.0000001' }, pool: { limitUsd: '12', spentUsd24h: '2.0000001' } };
  const b = make(p, { readAgentImpl: async () => state, payImpl: async () => ({ outcome: 'paid', hash: 'a'.repeat(64), offer: { amount: '2', symbol: 'USDC', requirement: { payTo: PAYEE } }, data: {} }) });
  const paid = await b.pay({ url: URL1, max_amount: '2', purpose: 'p' });
  assert.deepEqual(paid.budget, { usedYourBudget: true, paidWith: paid.budget.paidWith, leftAfter: { ownUsd: 6, sharedUsd: 10 } }); assert.match(paid.budget.paidWith, /your agent key/);
  const r = await b.requestApproval({ url: URL1, reason: 'needed' });
  writePrivate(join(p.approvals, `${r.id}.result.json`), { status: 'paid', hash: 'c'.repeat(64), data: {} });
  const owner = (await b.approvalStatus({ id: r.id })).budget;
  assert.equal(owner.usedYourBudget, false); assert.match(owner.paidWith, /not counted against your own or the shared budget/); assert.deepEqual(owner.leftAfter, { ownUsd: 6, sharedUsd: 10 });
  writePrivate(join(p.approvals, `${r.id}.result.json`), { status: 'declined' });
  assert.equal((await b.approvalStatus({ id: r.id })).budget, undefined, 'nothing was paid, so no budget line');
});

const hello = (s, protocolVersion, clientInfo = { name: 'test-client', version: '1.2.3' }) => s.call('initialize', { protocolVersion, capabilities: {}, clientInfo });

test('MCP: the server names a protocol version it supports, not whatever the client asked for', async () => {
  const s = serve({ HPQ_BUDGET_HOME: home().root });
  try {
    for (const v of ['2025-11-25', '2025-06-18', '2024-11-05']) assert.equal((await hello(s, v)).result.protocolVersion, v);
    for (const v of ['2026-07-28', '2025-03-26', '1999-01-01', undefined, 7]) assert.equal((await hello(s, v)).result.protocolVersion, '2025-11-25', String(v));
    // a client of the 2026 protocol asks this first; any error that is not a modern one makes it fall back to initialize
    assert.equal((await s.call('server/discover', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } })).error.code, -32601);
  } finally { s.stop(); }
});

test('MCP: each tool says whether it only reads or can spend money', async () => {
  const s = serve({ HPQ_BUDGET_HOME: home().root });
  try {
    const tools = Object.fromEntries((await s.call('tools/list', {})).result.tools.map((t) => [t.name, t.annotations]));
    for (const n of ['list_services', 'budget_status', 'check_price', 'approval_status', 'payment_history', 'get_purchased_data']) assert.equal(tools[n].readOnlyHint, true, n);
    assert.deepEqual([tools.pay.readOnlyHint, tools.pay.destructiveHint, tools.pay.idempotentHint, tools.pay.openWorldHint], [false, true, false, true]);
    assert.deepEqual([tools.request_approval.readOnlyHint, tools.request_approval.destructiveHint, tools.request_approval.idempotentHint], [false, false, false]);
    for (const [n, a] of Object.entries(tools)) assert.ok(a.title, n);
  } finally { s.stop(); }
});

test('MCP: the call log has client, tool, result and time, and no arguments, data or keys', async () => {
  const p = home(), s = serve({ HPQ_BUDGET_HOME: p.root });
  const read = () => readFileSync(p.calls, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  try {
    await hello(s, '2026-07-28', { name: 'evil\n{"event":"call"}', version: 'x'.repeat(500) });
    await s.tool('pay', { url: 'https://evil.example/private', max_amount: '1', purpose: 'my private purpose' });
    await s.tool('approval_status', { id: 'x' });
    writePrivate(join(p.approvals, 'abcdef012345.json'), { request: {} });
    await s.tool('approval_status', { id: 'abcdef012345' });
    await s.call('tools/call', { name: 'set_limit\n', arguments: {} });
    const log = read();
    assert.equal(log.length, 5, 'one line per event, whatever the client is called');
    assert.deepEqual(log.map((l) => l.event), ['connect', 'call', 'call', 'call', 'call']);
    assert.equal(log[0].protocolRequested, '2026-07-28'); assert.equal(log[0].protocol, '2025-11-25'); assert.equal(log[0].clientSelfReported.version.length, 80);
    assert.deepEqual(log.slice(1).map((l) => [l.tool, l.result]), [['pay', 'invalid input'], ['approval_status', 'invalid input'], ['approval_status', 'waiting for the owner'], ['(unknown tool)', 'refused']]);
    assert.equal(new Set(log.map((l) => l.connection)).size, 1);
    for (const l of log) assert.ok(!Number.isNaN(Date.parse(l.at)));
    const raw = readFileSync(p.calls, 'utf8'), a = JSON.parse(readFileSync(p.agent, 'utf8')).session;
    for (const secret of [a.feePayer, a.agents[0].secret, 'evil.example', 'my private purpose', 'abcdef012345']) assert.ok(!raw.includes(secret));
    assert.equal(statSync(p.calls).mode & 0o777, 0o600);
  } finally { s.stop(); }
});

test('MCP: a log that cannot be written never changes the answer, and no folder is made without a set-up', async () => {
  const p = home(); mkdirSync(p.calls);
  const s = serve({ HPQ_BUDGET_HOME: p.root });
  try { assert.ok((await hello(s, '2025-06-18')).result); assert.match((await s.tool('approval_status', { id: 'x' })).content[0].text, /invalid input/); } finally { s.stop(); }
  const none = join(home(null).root, 'nothing'), s2 = serve({ HPQ_BUDGET_HOME: none });
  try { await hello(s2, '2025-06-18'); await s2.tool('budget_status', {}); assert.equal(existsSync(none), false); } finally { s2.stop(); }
});

// ------------------------------------------------------------------ what is for sale, and what was paid
const STATE = { now: 1000, suspended: false, historyAvailable: true, maxPriceAge: 900, prices: { [USDC]: { price: '1', timestamp: 1000 } }, pool: { limitUsd: '12', spentUsd24h: '0', historyLen: 0 },
  agent: { revoked: false, expiresAt: 5000, maxPerTxUsd: '5', dailyLimitUsd: '8', spentUsd24h: '0', historyLen: 0, recipients: [PAYEE], tokens: { [USDC]: { symbol: 'USDC', decimals: 7, maxPerTxUnits: '1000', dailyUnits: '1000', priceBandUsd: ['0.95', '1.05'], spentUnits24h: '0', historyLen: 0 } } } };
const entry = (item, units, over = {}) => ({ resource: { url: `${SHOP}/api/x402?item=${item}`, description: item }, accepts: [{ asset: USDC, payTo: PAYEE, amount: units, ...over }] });
const listing = (items) => async (u) => { assert.match(String(u), /catalog=1$/); return Response.json({ items }); };

test('list_services: price, approved recipient and forecast per offer; unreadable, foreign and too many entries are left out', async () => {
  const b = make(home(), { readAgentImpl: async () => STATE, fetchImpl: listing([entry('mirror', '3000000', { payTo: 'GD4Z7WPCVFVKSYV4LR375ZTILNJZ7S7W3EDJ6CQZWGYHKM75IBFI7TQW' }), entry('hour', '20000000'), entry('day', '60000000'),
    { ...entry('x', '1'), resource: { url: 'https://evil.example/x' } }, entry('bad', '-5'), entry('xlm', '5', { asset: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC' }), null, ...Array.from({ length: 60 }, () => null)]) });
  const r = await b.listServices();
  assert.deepEqual(r.services.map((x) => [x.sellerSays, x.price, x.recipientApprovedByOwner, x.blockedBy]), [['hour', '2', true, null], ['day', '6', true, 'PerTxLimitExceeded'], ['mirror', '0.3', false, 'RecipientNotAllowed']]);
  assert.match(r.services[1].forecast, /owner can approve/); assert.deepEqual(r.services.map((x) => !!x.warning), [false, false, true]); assert.equal(r.shops[0].inOtherAssets, 1); assert.match(r.note, /Nothing was paid/);
  const none = await make(home(), { readAgentImpl: async () => STATE, fetchImpl: async () => offer() }).listServices(); // a shop without a price list
  assert.deepEqual(none.services, []); assert.match(none.shops[0].priceList, /none: ask the user/);
});

test('payment_history: agent and owner payments apart, open ones never counted, totals exact, no purchased data', async () => {
  const p = home(), T = (amount) => ({ asset: USDC, payTo: PAYEE, amount });
  writePrivate(p.journal, { a: { state: 'paid', hash: 'a'.repeat(64), url: URL1, trace: T('20000000'), at: 't' }, b: { state: 'paid', hash: 'b'.repeat(64), url: URL1, trace: T('1000001'), at: 't' }, c: { state: 'open', url: URL1, trace: T('50000000'), at: 't' }, d: { state: 'not-paid', url: URL1, trace: T('70000000'), at: 't' } });
  const ask = (id, result) => { writePrivate(join(p.approvals, `${id}.json`), { request: { x402: URL1, amount: '6', symbol: 'USDC' } }); if (result) writePrivate(join(p.approvals, `${id}.result.json`), result); };
  ask('000000000001', { status: 'paid', hash: 'c'.repeat(64), data: { rows: ['bought data'] } }); ask('000000000002'); ask('000000000003', { status: 'unknown' }); ask('000000000004', { status: 'declined' });
  const h = await make(p).paymentHistory();
  assert.deepEqual(h.totals, { fromYourBudget: { USDC: '2.1000001' }, onOwnerApproval: { USDC: '6' } });
  assert.deepEqual([h.paidFromYourBudget.length, h.paidOnOwnerApproval.length, h.waitingForOwner.length, h.outcomeNotKnown.length, h.notPaid.length], [2, 1, 1, 2, 2]);
  assert.match(h.paidOnOwnerApproval[0].explorer, /stellar\.expert\/explorer\/testnet\/tx\/c{64}$/); assert.ok(!JSON.stringify(h).includes('bought data'));
});

test('the shop\'s price list states the same terms as each item\'s own 402 answer', async () => {
  const { handle, ITEMS } = await import('../../x402/merchant.mjs'), get = (q) => handle(new Request(`${SHOP}/api/x402?${q}`));
  const { items } = await (await get('catalog=1')).json(); assert.equal(items.length, Object.keys(ITEMS).length);
  for (const x of items) { const own = await (await handle(new Request(x.resource.url))).json(); assert.deepEqual([x.accepts, x.extensions.dataLicense, x.resource], [own.accepts, own.extensions.dataLicense, own.resource]); }
});

// ------------------------------------------------------------------ the offline demonstration
const offlineRoot = () => mkdtempSync(join(tmpdir(), 'hpq-offline-test-')), U = (item) => `${OFFLINE_SHOP}/api/x402?item=${item}`;

test('offline: the whole path over MCP, every result labelled, no hash and no link anywhere', async () => {
  const root = offlineRoot(), p = pathsOf(root), s = serve({ HPQ_BUDGET_OFFLINE_HOME: root, HPQ_BUDGET_HOME: '/nonexistent' }, ['./offline.mjs', 'serve']), all = [];
  const tool = async (n, a = {}) => { const r = await s.tool(n, a); assert.ok(!r.isError, r.content[0].text); all.push(r.content[0].text); return JSON.parse(r.content[0].text); };
  try {
    const init = (await hello(s, '2025-11-25')).result; assert.equal(init.serverInfo.name, 'hpq-agent-budget-offline'); assert.ok(init.instructions.startsWith(LABEL));
    assert.equal((await tool('list_services')).services.length, 4);
    const b = await tool('budget_status'); assert.deepEqual(b.left, { ownUsd: 8, sharedUsd: 9, payments: 16 }); assert.match(b.network, /simulation/);
    const paid = await tool('pay', { url: U('market-hour'), max_amount: '2', purpose: 'p' }); assert.equal(paid.outcome, 'paid'); assert.deepEqual(paid.budget.leftAfter, { ownUsd: 6, sharedUsd: 7 }); assert.ok(paid.computed_by_software.assets.XLM.netChange);
    const no = await tool('pay', { url: U('market-day'), max_amount: '9', purpose: 'p' }); assert.deepEqual([no.outcome, no.reason, no.ownerCanApprove], ['refused', 'PerTxLimitExceeded', true]); assert.doesNotMatch(no.by, /^the agent-policy contract/);
    assert.equal((await tool('pay', { url: U('market-mirror'), max_amount: '1', purpose: 'p' })).reason, 'RecipientNotAllowed');
    const q = await tool('request_approval', { url: U('market-day'), reason: 'to compare' }); assert.equal((await tool('approval_status', { id: q.id })).status, 'waiting for the owner');
    assert.equal((await s.call('tools/call', { name: 'approve', arguments: { id: q.id } })).error.code, -32602);
    answerRequest(p, q.id, true); assert.throws(() => answerRequest(p, q.id, true), /already answered/);
    const day = await tool('approval_status', { id: q.id }); assert.equal(day.status, 'paid by the owner'); assert.deepEqual(day.budget.leftAfter, { ownUsd: 6, sharedUsd: 7 }, 'the owner\'s payment uses no agent budget');
    assert.deepEqual((await tool('payment_history')).totals, { fromYourBudget: { USDC: '2' }, onOwnerApproval: { USDC: '6' } });
    all.push(JSON.stringify({ simulation: LABEL, ...await tool('check_price', { url: U('market-day') }) }));
    for (const t of all) { assert.equal(JSON.parse(t).simulation, LABEL); assert.doesNotMatch(t, /the contract (should|will|decides)|your agent key|the owner's keys|public ledger/); assert.doesNotMatch(t, /stellar\.expert|[0-9a-f]{64}|\bS[A-Z2-7]{55}\b/); }
  } finally { s.stop(); }
});

test('offline: budgets hold over many purchases and a restart, also when they are asked for at the same moment', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), buy = (x) => x.pay({ url: U('market-hour'), max_amount: '2', purpose: 'p', buy_again: true });
  const r = await Promise.all(Array.from({ length: 6 }, () => buy(b))); assert.equal(r.filter((x) => x.outcome === 'paid').length, Math.floor(Number(LIMITS.own) / 2));
  assert.ok(r.filter((x) => x.outcome === 'refused').every((x) => x.reason === 'AgentDailyLimitExceeded'));
  assert.equal((await buy(createOfflineBudget(p))).outcome, 'refused'); assert.equal((await b.status()).left.ownUsd, 0);
});

test('offline: the story runs by itself, says what it is and ends well', () => {
  const r = spawnSync(process.execPath, [new URL('./offline.mjs', import.meta.url).pathname], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, HTTPS_PROXY: 'http://127.0.0.1:1' } });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /^OFFLINE SIMULATION/); assert.match(r.stdout, /No AI, no key, no network, no transaction/); assert.match(r.stdout, /unknown tool: approve/); assert.doesNotMatch(r.stdout, /undefined|null|NaN|stellar\.expert/);
});

test('an approval cannot be piped in: both owner commands need a person at a terminal', () => {
  const root = offlineRoot(), p = pathsOf(root); assert.throws(() => assertPerson({ isTTY: false }), /person at a terminal/);
  writePrivate(join(p.approvals, 'abcdef012345.json'), { request: { agent: 'research', x402: U('market-day'), amount: '6', symbol: 'USDC', to: PAYEE, reason: 'r' } });
  for (const file of ['./offline.mjs', './owner.mjs']) {
    const r = spawnSync(process.execPath, [new URL(file, import.meta.url).pathname, 'approve', 'abcdef012345'], { input: 'yes\n', encoding: 'utf8', timeout: 20_000, env: { ...process.env, HPQ_BUDGET_OFFLINE_HOME: root, HPQ_BUDGET_HOME: root } });
    assert.equal(r.status, 1, file); assert.match(r.stderr, /cannot be piped/);
  }
  assert.deepEqual(readdirSync(p.approvals), ['abcdef012345.json'], 'the request still waits');
});

// ------------------------------------------------------------------ reading what was already bought
const code = (c) => (e) => { assert.ok(e instanceof DataError, String(e)); assert.equal(e.code, c); assert.ok(e.message && e.next); return true; };
/** Every file of the folder with its content: reading must leave all of them as they are. */
const filesOf = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { const n = join(f.parentPath ?? f.path, f.name); return [n, readFileSync(n, 'utf8')]; }));
const buyHour = (b, more = {}) => b.pay({ url: U('market-hour'), max_amount: '2', purpose: 'p', ...more });

test('purchased data: a fresh client session reads what an earlier one bought, as often as it likes, and nothing is spent', async () => {
  const root = offlineRoot(), p = pathsOf(root), open = () => serve({ HPQ_BUDGET_OFFLINE_HOME: root }, ['./offline.mjs', 'serve']), json = (r) => JSON.parse(r.content[0].text);
  let s = open(), first, day;
  try { await hello(s, '2025-11-25'); first = json(await s.tool('pay', { url: U('market-hour'), max_amount: '2', purpose: 'p' })); day = json(await s.tool('request_approval', { url: U('market-day'), reason: 'r' })); assert.match(first.readAgain, /get_purchased_data/); } finally { s.stop(); }
  answerRequest(p, day.id, true);
  s = open();
  try {
    assert.match((await hello(s, '2025-11-25')).result.instructions, /payment_history first/);
    const left = json(await s.tool('budget_status', {})).left, h = json(await s.tool('payment_history', {})), files = JSON.stringify(Object.entries(filesOf(root)).filter(([n]) => n !== p.calls));
    assert.deepEqual([h.paidFromYourBudget, h.paidOnOwnerApproval].map(([x]) => [x.id, x.delivered, x.dataReadable]), [[first.purchaseId, true, true], [day.id, true, true]]);
    const offers = json(await s.tool('list_services', {})).services; assert.deepEqual(offers.filter((x) => x.alreadyBought).map((x) => x.alreadyBought.id).sort(), [first.purchaseId, day.id].sort());
    assert.equal(json(await s.tool('check_price', { url: U('market-hour') })).alreadyBought.id, first.purchaseId);
    for (let i = 0; i < 3; i++) {
      const hour = json(await s.tool('get_purchased_data', { id: first.purchaseId })), full = json(await s.tool('get_purchased_data', { id: day.id }));
      assert.deepEqual([hour.data_from_seller, hour.computed_by_software, hour.simulation], [first.data_from_seller, first.computed_by_software, LABEL]); assert.match(hour.status, /nothing was paid now/); assert.equal(hour.paidBy, 'your budget');
      assert.equal(full.data_from_seller.item, 'market-day'); assert.match(full.paidBy, /owner/); assert.ok(full.computed_by_software.assets.SOL.netChange);
    }
    assert.deepEqual(json(await s.tool('budget_status', {})).left, left); assert.equal(JSON.stringify(Object.entries(filesOf(root)).filter(([n]) => n !== p.calls)), files, 'no file but the call log changed');
    const bad = await s.tool('get_purchased_data', { id: 'ffffffffffff' }); assert.equal(bad.isError, true); assert.equal(json(bad).error.code, 'unknown-purchase'); assert.equal(json(bad).simulation, LABEL);
    assert.match((await s.tool('get_purchased_data', { id: '../../agent' })).content[0].text, /invalid input/);
    assert.ok(!readFileSync(p.calls, 'utf8').includes(first.purchaseId)); assert.equal(statSync(join(p.purchases, `${first.purchaseId}.json`)).mode & 0o777, 0o600);
  } finally { s.stop(); }
});

test('purchased data: reading cannot sign, pay, ask or call the seller', async () => {
  const root = offlineRoot(), p = pathsOf(root), { purchaseId: id } = await buyHour(createOfflineBudget(p)), never = () => { throw new Error('reading must not do this'); };
  const session = new Proxy({ account: 'simulated-treasury', contracts: { tokens: {} } }, { get: (t, k) => (k in t ? t[k] : never()) });
  const b = createBudget({ paths: p, session, payImpl: never, fetchImpl: never, findImpl: never, readAgentImpl: async () => STATE, config: { network: 'simulation', ruleId: 1, shops: [OFFLINE_SHOP], session: { agents: [{ name: 'research' }] } } });
  assert.ok((await b.getPurchasedData({ id })).data_from_seller.prices); assert.ok((await b.paymentHistory()).paidFromYourBudget[0].dataReadable);
});

test('purchased data: another agent gets it only with sharing on, for the same task, with licence, read permission and fresh data', async () => {
  let t = Date.parse('2026-12-26T12:00:00Z'); const now = () => t, p = pathsOf(offlineRoot()), as = (agent, task) => createOfflineBudget(p, { now, agent, task });
  const r = as('research', 'note'), hour = await buyHour(r), id = hour.purchaseId, q = await r.requestApproval({ url: U('market-day'), reason: 'secret plan' }); answerRequest(p, q.id, true);
  const bought = join(p.approvals, `${q.id}.result.json`); writePrivate(bought, { ...JSON.parse(readFileSync(bought, 'utf8')), at: new Date(t).toISOString() });
  const off = as('operations', null), on = as('operations', 'note');
  // off: nothing is handed over, and nothing tells what the other agent bought
  for (const x of [id, q.id]) { await assert.rejects(off.getPurchasedData({ id: x }), code('not-authorized')); await assert.rejects(as('operations', 'other task').getPurchasedData({ id: x }), code('not-authorized')); }
  assert.ok(!JSON.stringify([await off.paymentHistory(), await off.checkPrice({ url: U('market-hour') })]).includes(id));
  // on: both kinds of purchase, without spending; the owner's answer itself stays with the agent that asked
  const before = (await on.status()).left;
  for (const x of [id, q.id]) assert.match((await on.getPurchasedData({ id: x })).paidBy, x === id ? /another agent/ : /owner/);
  assert.deepEqual((await on.status()).left, before); assert.deepEqual((await on.paymentHistory()).sharedWithYou.map((x) => x.id).sort(), [id, q.id].sort()); assert.deepEqual((await on.paymentHistory()).totals, { fromYourBudget: {}, onOwnerApproval: {} });
  await assert.rejects(on.approvalStatus({ id: q.id }), code('not-authorized')); assert.ok(!JSON.stringify(await on.paymentHistory()).includes('secret plan'));
  // bought without a task, without a licence, kind of data not allowed
  const alone = await buyHour(as('research', null), { buy_again: true }); await assert.rejects(on.getPurchasedData({ id: alone.purchaseId }), code('not-authorized'));
  const file = join(p.purchases, `${id}.json`), rec = JSON.parse(readFileSync(file, 'utf8')); assert.equal(rec.license, 'same-treasury-task', 'taken from the seller\'s offer');
  writePrivate(file, { ...rec, license: 'none' }); await assert.rejects(on.getPurchasedData({ id }), code('not-authorized')); writePrivate(file, rec);
  const limited = (read, readAgentImpl = async () => STATE) => createBudget({ paths: p, now, session: { account: 'simulated-treasury', contracts: { tokens: {} } }, readAgentImpl, config: { network: 'simulation', ruleId: 2, shops: [OFFLINE_SHOP], session: { agents: [{ name: 'operations' }] }, sharing: { task: 'note', read } } });
  await assert.rejects(limited(['network']).getPurchasedData({ id }), code('not-authorized')); assert.ok((await limited(['market']).getPurchasedData({ id })).data_from_seller);
  await assert.rejects(limited(['market'], async () => { throw new Error('offline'); }).getPurchasedData({ id }), code('not-authorized'), 'another agent\'s data needs a confirmed right');
  t += 16 * 60_000; await assert.rejects(on.getPurchasedData({ id }), code('expired')); assert.equal((await on.paymentHistory()).sharedWithYou.length, 0);
  assert.match((await r.getPurchasedData({ id })).freshness.warning, /no longer current/, 'the buyer keeps its own data, with a warning');
});

test('purchased data: another treasury, and an agent that was stopped, get nothing', async () => {
  const p = pathsOf(offlineRoot()), { purchaseId: id } = await buyHour(createOfflineBudget(p, { task: 'note' }));
  const as = (account, st, ruleId = 1) => createBudget({ paths: p, session: { account, contracts: { tokens: {} } }, readAgentImpl: async () => st, config: { ruleId, shops: [OFFLINE_SHOP], session: { agents: [{ name: 'x' }] }, sharing: { task: 'note', read: ['market'] } } });
  for (const rule of [1, 2]) await assert.rejects(as('another-treasury', STATE, rule).getPurchasedData({ id }), code('not-authorized'));
  for (const st of [{ ...STATE, suspended: true }, { ...STATE, agent: { ...STATE.agent, revoked: true } }, { ...STATE, now: 9999 }]) await assert.rejects(as('simulated-treasury', st).getPurchasedData({ id }), code('agent-stopped'));
});

test('purchased data: waiting, declined, open, undelivered, unkept and damaged purchases each have their own error', async () => {
  const p = home(), T = { asset: USDC, payTo: PAYEE, amount: '20000000' }, b = make(p, { readAgentImpl: async () => STATE });
  writePrivate(p.journal, { old: { state: 'paid', hash: 'a'.repeat(64), url: URL1, trace: T, at: 't' }, open: { state: 'open', url: URL1, trace: T, at: 't' }, never: { state: 'not-paid', url: URL1, trace: T, at: 't' }, lost: { state: 'paid-without-delivery', hash: 'b'.repeat(64), url: URL1, trace: T, at: 't' }, half: { state: 'paid', delivered: false, hash: 'd'.repeat(64), url: URL1, trace: T, at: 't' } });
  const ask = (id, result) => { writePrivate(join(p.approvals, `${id}.json`), { request: { x402: URL1, amount: '6', symbol: 'USDC', ruleId: 3, account: ACCOUNT } }); if (result) writePrivate(join(p.approvals, `${id}.result.json`), result); };
  ask('000000000001'); ask('000000000002', { status: 'declined' }); ask('000000000003', { status: 'unknown' }); ask('000000000004', { status: 'paid', hash: 'c'.repeat(64), data: null }); ask('000000000005', { status: 'paid', hash: 'c'.repeat(64), data: {} });
  const h = await b.paymentHistory(), byState = (l) => l.map((x) => x.id), [old, lost, half] = byState(h.paidFromYourBudget), open = h.outcomeNotKnown.find((x) => x.paidBy === 'your budget').id, never = h.notPaid[0].id;
  assert.deepEqual(h.paidFromYourBudget.map((x) => [x.delivered, x.dataReadable]), [[true, false], [false, false], [false, false]], 'bought before copies were kept: delivered, and not readable');
  for (const [id, c] of [[old, 'data-not-kept'], [lost, 'not-delivered'], [half, 'not-delivered'], [open, 'outcome-unknown'], [never, 'not-paid'], ['000000000001', 'waiting-for-owner'], ['000000000002', 'not-paid'], ['000000000003', 'outcome-unknown'], ['000000000004', 'not-delivered'], ['000000000005', 'not-delivered']]) await assert.rejects(b.getPurchasedData({ id }), code(c), c);
  mkdirSync(p.purchases, { recursive: true }); writeFileSync(join(p.purchases, `${old}.json`), '{"data": {"rows": [1'); await assert.rejects(b.getPurchasedData({ id: old }), code('data-not-kept'), 'a damaged copy');
  assert.equal((await b.listServices().catch(() => ({ services: [] }))).services.length, 0);
});

test('a copy that cannot be kept never fails the purchase, and the agent is told', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p); writePrivate(join(p.root, 'x.json'), {}); writeFileSync(p.purchases, 'a file where the folder should be');
  const r = await buyHour(b); assert.equal(r.outcome, 'paid'); assert.ok(r.data_from_seller.prices); assert.match(r.readAgain, /not possible/); await assert.rejects(b.getPurchasedData({ id: r.purchaseId }), code('data-not-kept'));
});

test('a second request for the same purchase is not made while the first waits; a repeated one tells the owner', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), ask = (x) => x.requestApproval({ url: U('market-day'), reason: 'r' }), a = await ask(b);
  assert.equal((await ask(createOfflineBudget(p))).id, a.id, 'also from a new conversation'); assert.equal(readdirSync(p.approvals).length, 1);
  answerRequest(p, a.id, true); const again = await ask(b); assert.notEqual(again.id, a.id); assert.equal(again.alreadyBought.id, a.id); assert.equal(JSON.parse(readFileSync(join(p.approvals, `${again.id}.json`), 'utf8')).alreadyBought.id, a.id);
});

test('two identical requests at the same moment make one request, and both answers name it', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), ask = () => b.requestApproval({ url: U('market-day'), reason: 'r' }), r = await Promise.all([ask(), ask()]);
  assert.equal(r[0].id, r[1].id); assert.equal(readdirSync(p.approvals).length, 1); assert.equal((await b.paymentHistory()).waitingForOwner.length, 1);
  assert.ok(r.every((x) => x.status === 'waiting for the owner')); assert.match(r[1].message, /already asked/);
});
test('requests at the same moment: one per product also from two budgets on one folder, and never more than ten waiting', async () => {
  const p = pathsOf(offlineRoot()), ask = (b, item) => b.requestApproval({ url: U(item), reason: 'r' }), [a, b] = [createOfflineBudget(p), createOfflineBudget(p)];
  const r = await Promise.all([ask(a, 'market-day'), ask(b, 'market-day'), ask(a, 'network-report')]); assert.equal(r[0].id, r[1].id); assert.notEqual(r[0].id, r[2].id); assert.equal(readdirSync(p.approvals).length, 2);
  const q = home(), s = fakeSession(); let n = 0; const many = make(q, { session: { ...s, requestApproval: (o) => ({ ...s.requestApproval(o), id: String(++n).padStart(12, '0'), ruleId: 3, account: ACCOUNT }) } });
  const all = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => many.requestApproval({ url: `${SHOP}/api/x402?item=p${i}`, reason: 'r' }))); assert.equal(readdirSync(q.approvals).length, 10); assert.equal(all.filter((x) => x.status === 'rejected' && /already wait/.test(x.reason.message)).length, 2);
});

test('a request from another server process cannot come between the check and the file; a lock left behind does not block for ever', async () => {
  const p = pathsOf(offlineRoot()), real = createOfflineBudget(p).session; let other = null;
  const during = { ...real, requestApproval: (o) => { // the other process asks at the worst moment: after our check, before our file
    other = spawnSync(process.execPath, [new URL('./offline.mjs', import.meta.url).pathname, 'serve'], { encoding: 'utf8', timeout: 20_000, env: { ...process.env, HPQ_BUDGET_OFFLINE_HOME: p.root }, input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'request_approval', arguments: { url: U('market-day'), reason: 'r' } } })}\n` }); return real.requestApproval(o); } };
  const b = createBudget({ paths: p, session: during, fetchImpl: shopFetch, readAgentImpl: async () => STATE, config: { network: 'simulation', ruleId: 1, shops: [OFFLINE_SHOP], session: { agents: [{ name: 'research' }] } } });
  const r = await b.requestApproval({ url: U('market-day'), reason: 'r' }); assert.deepEqual(readdirSync(p.approvals), [`${r.id}.json`]); assert.match(other.stdout, /Try again/); assert.equal(existsSync(p.lock), false, 'the lock is gone');
  mkdirSync(p.lock); const old = new Date(Date.now() - 60_000); utimesSync(p.lock, old, old); assert.ok((await createOfflineBudget(p).requestApproval({ url: U('network-report'), reason: 'r' })).id);
});

test('client settings: absolute paths, the right server, no key and no environment', () => {
  for (const testnet of [false, true]) {
    const e = entryOf({ testnet }), [server] = Object.values(JSON.parse(jsonOf(e)).mcpServers);
    assert.ok(server.command.startsWith('/')); assert.ok(existsSync(server.args[0])); assert.match(server.args[0], testnet ? /server\.mjs$/ : /offline\.mjs$/);
    assert.deepEqual(Object.keys(server), ['command', 'args']); assert.match(commandOf(e), / -- /); assert.doesNotMatch(jsonOf(e) + commandOf(e), /\bS[A-Z2-7]{55}\b|owner\.json/);
  }
  assert.match(commandOf({ name: 'n', command: '/a b/node', args: ["/it's"] }), /'\/a b\/node' '\/it'\\''s'$/);
});

// ------------------------------------------------------------------ bought data never becomes a new purchase by itself
test('pay: data that was bought before is not bought again unless the call says so, in any conversation and whoever paid', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), first = await buyHour(b), q = await b.requestApproval({ url: U('market-day'), reason: 'r' }); answerRequest(p, q.id, true);
  const left = (await b.status()).left, files = JSON.stringify(filesOf(p.root)), fresh = createOfflineBudget(p);
  const again = await buyHour(fresh); assert.deepEqual([again.outcome, again.id, again.dataReadable], ['already-bought', first.purchaseId, true]); assert.match(again.message, /Nothing was paid now/); assert.match(again.next, /get_purchased_data/); assert.equal(again.freshness.current, false); assert.match(again.freshness.warning, /brings nothing newer/); assert.doesNotMatch(again.next, /newer data/, 'the simulated shop has no newer data to sell');
  assert.equal((await fresh.pay({ url: U('market-day'), max_amount: '9', purpose: 'p' })).id, q.id, 'the owner paid that one');
  assert.deepEqual((await b.status()).left, left); assert.equal(JSON.stringify(filesOf(p.root)), files, 'nothing was written');
  await assert.rejects(buyHour(fresh, { buy_again: 'yes' }), /buy_again/);
  const second = await buyHour(fresh, { buy_again: true }); assert.equal(second.outcome, 'paid'); assert.notEqual(second.purchaseId, first.purchaseId);
});
test('pay: two calls at the same moment for the same data buy it once', async () => {
  const b = createOfflineBudget(pathsOf(offlineRoot())), r = await Promise.all([buyHour(b), buyHour(b), buyHour(b)]);
  assert.deepEqual(r.map((x) => x.outcome).sort(), ['in-progress', 'in-progress', 'paid']); assert.equal((await b.status()).left.ownUsd, 6); assert.equal((await buyHour(b)).outcome, 'already-bought');
});
test('pay: a purchase without readable data is not repeated silently either', async () => {
  const p = home(), T = { asset: USDC, payTo: PAYEE, amount: '20000000' }; let pays = 0; const b = make(p, { payImpl: async () => { pays++; return { outcome: 'refused', name: 'PoolLimitExceeded' }; } });
  for (const [entry, why] of [[{ state: 'paid' }, /no readable copy/], [{ state: 'paid-without-delivery' }, /delivered no data/]]) {
    writePrivate(p.journal, { k: { ...entry, hash: 'a'.repeat(64), url: URL1, trace: T, at: '2026-12-26T00:00:00Z' } }); const r = await b.pay({ url: URL1, max_amount: '2', purpose: 'p' });
    assert.deepEqual([r.outcome, r.dataReadable, pays], ['already-bought', false, 0]); assert.match(r.message, why); assert.match(r.next, /user/);
  }
});
test('pay: a purchase shared by another agent is offered instead of being bought; without sharing it is not mentioned', async () => {
  const p = pathsOf(offlineRoot()), { purchaseId: id } = await buyHour(createOfflineBudget(p, { task: 'note' })), as = (task) => createOfflineBudget(p, { agent: 'operations', task });
  assert.equal((await buyHour(as('note'))).id, id); const alone = await buyHour(as(null)); assert.notEqual(alone.outcome, 'already-bought'); assert.ok(!JSON.stringify(alone).includes(id));
});
test('a payment that the ledger confirms later: a copy that was kept is readable, and nothing is paid again', async () => {
  const p = home(), b = make(p, { readAgentImpl: async () => STATE, payImpl: async () => { throw new Error('must not pay'); }, findImpl: async () => ({ state: 'paid', hash: 'a'.repeat(64) }) }), e = { state: 'open', url: URL1, trace, account: ACCOUNT, ruleId: 3, agent: 'research' };
  writePrivate(p.journal, { k: { ...e, at: '2026-12-26T00:00:00Z' } }); const { id } = (await b.paymentHistory()).outcomeNotKnown[0];
  writePrivate(join(p.purchases, `${id}.json`), { id, account: ACCOUNT, ruleId: 3, agent: 'research', url: URL1, license: 'none', task: null, at: '2026-12-26T00:00:00Z', data: { rows: [1] } });
  const r = await b.pay({ url: URL1, max_amount: '2', purpose: 'p' }); assert.equal(r.outcome, 'already-paid'); assert.match(r.message, /get_purchased_data/); assert.deepEqual((await b.getPurchasedData({ id })).data_from_seller, { rows: [1] });
});
test('the age of data is stated wherever it is handed over again', async () => {
  let t = Date.parse('2026-12-26T12:00:00Z'); const p = home(), prices = { XLM: [{ time: '2026-12-26T11:50:00Z', price: '0.2' }, { time: '2026-12-26T11:55:00Z', price: '0.21' }] };
  const payImpl = (data) => async (_s, _u, { onStep }) => { onStep('signed', '', trace); return { outcome: 'paid', hash: 'a'.repeat(64), offer: { amount: '2', symbol: 'USDC' }, data }; }, open = (data) => make(p, { now: () => t, readAgentImpl: async () => STATE, payImpl: payImpl(data) }), b = open({ prices });
  const id = (await b.pay({ url: URL1, max_amount: '2', purpose: 'p' })).purchaseId; let f = (await b.getPurchasedData({ id })).freshness;
  assert.deepEqual([f.observedAt, f.ageMinutes, f.current, f.warning], ['2026-12-26T11:55:00.000Z', 5, true, undefined]);
  t += 20 * 60_000; f = (await b.getPurchasedData({ id })).freshness; assert.deepEqual([f.ageMinutes, f.current], [25, false]); assert.match(f.warning, /no longer current/); assert.equal((await b.checkPrice({ url: URL1 })).alreadyBought.current, false);
  const undated = (await open({ rows: [1] }).pay({ url: URL1, max_amount: '2', purpose: 'p', buy_again: true })).purchaseId; f = (await b.getPurchasedData({ id: undated })).freshness; assert.deepEqual([f.observedAt, f.current], [null, null]); assert.match(f.warning, /not known/);
  // the offline prices are a snapshot: their age is that of the snapshot, not of the purchase; the owner's answer says it too
  const q = pathsOf(offlineRoot()), o = createOfflineBudget(q), hour = await buyHour(o), day = await o.requestApproval({ url: U('market-day'), reason: 'r' }); answerRequest(q, day.id, true);
  for (const x of [(await o.getPurchasedData({ id: hour.purchaseId })).freshness, (await o.approvalStatus({ id: day.id })).freshness]) { assert.match(x.observedAt, /^2026-12-20/); assert.equal(x.current, false); assert.match(x.warning, /2026-12-20/); }
});
test('purchased data: a copy that does not belong to the payment is not handed over', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), { purchaseId: id } = await buyHour(b), file = join(p.purchases, `${id}.json`), rec = JSON.parse(readFileSync(file, 'utf8'));
  for (const wrong of [{ ruleId: 2 }, { account: 'another' }, { id: 'ffffffffffff' }]) { writePrivate(file, { ...rec, ...wrong }); await assert.rejects(b.getPurchasedData({ id }), code('data-not-kept'), JSON.stringify(wrong)); }
});
test('offline: payments from before agents were written down belong to the first agent, not to whoever asks', async () => {
  const p = pathsOf(offlineRoot()); writePrivate(p.journal, { k: { state: 'paid', hash: null, url: U('market-hour'), trace: { asset: USDC, payTo: PAYEE, amount: '20000000' }, at: new Date().toISOString() } });
  assert.equal((await createOfflineBudget(p).paymentHistory()).paidFromYourBudget.length, 1); assert.equal((await createOfflineBudget(p, { agent: 'operations' }).paymentHistory()).paidFromYourBudget.length, 0);
});
test('a damaged file is named, and none of its content is repeated', () => {
  const p = home(null); mkdirSync(p.root, { recursive: true }); writeFileSync(p.agent, 'SECRETSECRETSECRET {', { mode: 0o600 });
  assert.throws(() => loadAgentConfig(p), (e) => /not valid JSON/.test(e.message) && !/SECRET/.test(e.message));
});
test('MCP offline: the instructions and every tool say that payments are simulated; the testnet server does not', async () => {
  const read = async (args, env) => { const s = serve(env, args); try { return { init: (await hello(s, '2025-11-25')).result.instructions, tools: (await s.call('tools/list', {})).result.tools }; } finally { s.stop(); } };
  const off = await read(['./offline.mjs', 'serve'], { HPQ_BUDGET_OFFLINE_HOME: offlineRoot() }), net = await read(['./server.mjs'], { HPQ_BUDGET_HOME: home().root });
  for (const t of [off.init, ...off.tools.flatMap((x) => [x.description])]) { assert.match(t, /simulat/i, t.slice(0, 80)); assert.doesNotMatch(t, /contract on Stellar|TESTNET|public ledger|transaction link|costs money|the contract would/, t.slice(0, 80)); }
  assert.match(off.tools.find((x) => x.name === 'pay').annotations.title, /simulated/i); assert.deepEqual(off.tools.map((x) => [x.name, x.inputSchema, x.annotations.readOnlyHint]), net.tools.map((x) => [x.name, x.inputSchema, x.annotations.readOnlyHint]));
  assert.match(net.init, /TESTNET/); assert.ok(net.tools.every((x) => !/simulated/i.test(x.description)));
});
test('client settings: a folder of its own for one test, offline only', () => {
  const e = entryOf({ data: '/tmp/my test' }), [server] = Object.values(JSON.parse(jsonOf(e)).mcpServers); assert.deepEqual(server.env, { HPQ_BUDGET_OFFLINE_HOME: '/tmp/my test' }); assert.match(commandOf(e), /--env 'HPQ_BUDGET_OFFLINE_HOME=\/tmp\/my test' --scope local/);
  assert.throws(() => entryOf({ data: 'relative' }), /absolute/); assert.throws(() => entryOf({ testnet: true, data: '/x' }), /offline/);
});

// ------------------------------------------------------------------ offline: how many payments are left, and when the permission ends
const HOURS = 3_600_000, T0 = Date.parse('2026-12-27T09:00:00.400Z');
const clock = (t = T0) => { const now = () => now.t; now.t = t; return now; };
/** `n` agent payments of 0.1 USDC in the journal, `ageMs` before `at`. */
const spentBefore = (p, n, at, more = {}) => writePrivate(p.journal, { ...(existsSync(p.journal) ? JSON.parse(readFileSync(p.journal, 'utf8')) : {}), ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`${at}-${i}-${JSON.stringify(more)}`, { state: 'paid', hash: null, url: `${OFFLINE_SHOP}/old`, trace: { asset: USDC, payTo: PAYEE, amount: '1000000' }, at: new Date(at).toISOString(), account: 'simulated-treasury', ruleId: 1, agent: 'research', ...more }])) });

test('offline capacity: a payment takes one of the 16 places; refusals, repeats, requests and the owner\'s payment take none', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), b = createOfflineBudget(p, { now }), left = async () => (await b.status()).left.payments;
  assert.equal(await left(), AGENT_LIMITS.maxAgentSpends); await buyHour(b); assert.equal(await left(), 15);
  assert.equal((await buyHour(b)).outcome, 'already-bought'); assert.equal((await b.pay({ url: U('market-day'), max_amount: '9', purpose: 'p' })).outcome, 'refused'); assert.equal((await b.pay({ url: U('market-day'), max_amount: '1', purpose: 'p' })).outcome, 'not-paid'); assert.equal(await left(), 15);
  const q = await b.requestApproval({ url: U('market-day'), reason: 'r' }); assert.equal(await left(), 15); answerRequest(p, q.id, true); assert.equal(await left(), 15); assert.deepEqual((await b.status()).left, { ownUsd: 6, sharedUsd: 7, payments: 15 });
  await buyHour(b, { buy_again: true }); assert.equal(await left(), 14); assert.equal((await createOfflineBudget(p, { now }).status()).left.payments, 14, 'after a restart');
});
test('offline capacity: the 17th payment is refused, and a place is free again exactly 24 hours after its payment', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), b = createOfflineBudget(p, { now }); await b.status(); spentBefore(p, 1, T0); spentBefore(p, 15, T0 + HOURS); now.t = T0 + 2 * HOURS;
  assert.equal((await b.status()).left.payments, 0); const no = await buyHour(b); assert.deepEqual([no.outcome, no.reason, no.ownerCanApprove], ['refused', 'HistoryFull', true]);
  now.t = Math.floor(T0 / 1000) * 1000 + 24 * HOURS - 1; assert.equal((await b.status()).left.payments, 0, 'one second before'); now.t += 1; assert.equal((await b.status()).left.payments, 1, 'the contract drops spends at or before now - 24 h');
  assert.equal((await buyHour(b)).outcome, 'paid'); assert.equal((await b.status()).left.payments, 0); now.t = T0 + 26 * HOURS; assert.equal((await b.status()).left.payments, 15); assert.equal((await b.status()).left.ownUsd, 6);
});
test('offline capacity: a payment with an unknown outcome keeps its place until it cannot go through any more', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), b = createOfflineBudget(p, { now }); await b.status();
  spentBefore(p, 1, T0, { state: 'open', url: U('market-hour'), trace: { asset: USDC, payTo: PAYEE, amount: '20000000', signedAt: T0 } }); assert.deepEqual((await b.status()).left, { ownUsd: 6, sharedUsd: 7, payments: 15 });
  now.t = T0 + 30_000; const r = await buyHour(b); assert.equal(r.outcome, 'unknown'); assert.equal((await b.status()).left.payments, 15);
  now.t = T0 + 61_000; assert.equal((await buyHour(b)).outcome, 'paid'); assert.deepEqual((await b.status()).left, { ownUsd: 6, sharedUsd: 7, payments: 15 }, 'only the new one counts');
  spentBefore(p, 1, now.t, { state: 'not-paid' }); assert.equal((await b.status()).left.payments, 15);
});
test('offline capacity: the other agent\'s payments use the shared places only, and what is not known about them is said', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), research = createOfflineBudget(p, { now }), operations = createOfflineBudget(p, { now, agent: 'operations' });
  let r = await research.status(), o = await operations.status(); assert.deepEqual(r.left, { ownUsd: 8, sharedUsd: 9, payments: 16 }); assert.match(r.note, /\$3 .*before .*number of payments is not known/);
  assert.deepEqual(o.left, { ownUsd: 5, sharedUsd: 9, payments: null }, 'its own earlier payments: an amount, and no count that could be stated');
  await buyHour(research); spentBefore(p, 2, T0, { ruleId: 2, agent: 'operations' }); r = await research.status(); assert.deepEqual(r.left, { ownUsd: 6, sharedUsd: 6.8, payments: 15 });
  // spent before the start: out of every 24-hour window at the latest 24 hours after it
  now.t = T0 + 25 * HOURS; r = await research.status(); o = await operations.status(); assert.deepEqual([r.left, o.left], [{ ownUsd: 8, sharedUsd: 12, payments: 16 }, { ownUsd: 8, sharedUsd: 12, payments: 16 }]); assert.doesNotMatch(r.note, /not known/);
});

test('offline expiry: fixed when the simulation starts; questions, other sessions and a restart do not move it', async () => {
  const now = clock(), root = offlineRoot(), p = pathsOf(root), b = createOfflineBudget(p, { now }), end = (await b.status()).expires; assert.equal(end, '2026-12-30T09:00:00.000Z');
  for (const h of [1, 20, 71]) { now.t = T0 + h * HOURS; await b.listServices(); await b.paymentHistory(); await b.checkPrice({ url: U('market-hour') }); assert.equal((await b.status()).expires, end); assert.equal((await createOfflineBudget(p, { now }).status()).expires, end); assert.equal((await createOfflineBudget(p, { now, agent: 'operations' }).status()).expires, end); }
  // two real server processes, one after the other, on a folder of their own
  const r2 = offlineRoot(), ask = async () => { const s = serve({ HPQ_BUDGET_OFFLINE_HOME: r2 }, ['./offline.mjs', 'serve']); try { await hello(s, '2025-11-25'); return JSON.parse((await s.tool('budget_status', {})).content[0].text).expires; } finally { s.stop(); } };
  const one = await ask(); await new Promise((ok) => setTimeout(ok, 1100)); assert.equal(await ask(), one);
});
test('offline expiry: an expired agent cannot buy or ask; its data is not handed over and nothing is lost', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), b = createOfflineBudget(p, { now }), { purchaseId: id } = await buyHour(b), q = await b.requestApproval({ url: U('market-day'), reason: 'r' }); answerRequest(p, q.id, true);
  now.t = T0 + 72 * HOURS - 1000; assert.ok((await b.getPurchasedData({ id })).data_from_seller); assert.equal((await b.status()).stopped, null);
  now.t = Math.floor(T0 / 1000) * 1000 + 72 * HOURS; const files = JSON.stringify(filesOf(p.root)); assert.match((await b.status()).stopped, /expired/);
  const no = await buyHour(b, { buy_again: true }); assert.deepEqual([no.outcome, no.reason, no.ownerCanApprove], ['refused', 'Expired', false]);
  await assert.rejects(b.requestApproval({ url: U('network-report'), reason: 'r' }), code('agent-stopped'));
  for (const x of [id, q.id]) await assert.rejects(b.getPurchasedData({ id: x }), code('agent-stopped')); await assert.rejects(b.approvalStatus({ id: q.id }), code('agent-stopped'));
  assert.deepEqual((await b.paymentHistory()).totals, { fromYourBudget: { USDC: '2' }, onOwnerApproval: { USDC: '6' } }, 'the payments can still be listed'); assert.equal(JSON.stringify(filesOf(p.root)), files);
});
test('offline expiry: a folder from before this rule gets an end once, and its records stay as they are', async () => {
  const now = clock(), p = pathsOf(offlineRoot()), mark = join(p.root, 'offline.json'); writePrivate(mark, { offline: true, limits: LIMITS }); spentBefore(p, 1, T0 - HOURS); const journal = readFileSync(p.journal, 'utf8');
  const b = createOfflineBudget(p, { now }), end = (await b.status()).expires; assert.equal(end, '2026-12-30T09:00:00.000Z'); assert.equal(readFileSync(p.journal, 'utf8'), journal);
  assert.deepEqual(JSON.parse(readFileSync(mark, 'utf8')), { offline: true, limits: LIMITS, startedAt: '2026-12-27T09:00:00.000Z', expiresAt: end, startAddedLater: true });
  now.t += 5 * HOURS; assert.equal((await createOfflineBudget(p, { now }).status()).expires, end); assert.equal((await b.status()).left.payments, 15);
  writePrivate(mark, { offline: true, startedAt: 'x', expiresAt: 'never' }); assert.throws(() => createOfflineBudget(p, { now }), /offline\.json/); await assert.rejects(b.status(), /offline\.json/);
});
test('offline expiry: reset starts a new simulation, with a new end', () => {
  const root = offlineRoot(), p = pathsOf(root), mark = join(root, 'offline.json'), run = (cmd) => spawnSync(process.execPath, [new URL('./offline.mjs', import.meta.url).pathname, cmd], { encoding: 'utf8', timeout: 20_000, env: { ...process.env, HPQ_BUDGET_OFFLINE_HOME: root } });
  writePrivate(mark, { offline: true, limits: LIMITS, startedAt: '2026-12-01T00:00:00.000Z', expiresAt: '2026-12-04T00:00:00.000Z' }); assert.match(run('status').stdout, /expired/i); assert.equal(run('reset').status, 0);
  const m = JSON.parse(readFileSync(mark, 'utf8')); assert.equal(Date.parse(m.expiresAt) - Date.parse(m.startedAt), 72 * HOURS); assert.ok(Date.parse(m.expiresAt) > Date.now()); assert.doesNotMatch(run('status').stdout, /expired/i);
});
