// Offline tests of the MCP budget: the agent file, inputs, the price guard, the journal of signed payments, approvals,
// and the MCP protocol of server.mjs. No network, no keys of value.   node --test integrations/mcp-budget/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, chmodSync, readFileSync, existsSync, statSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathsOf, writePrivate } from './store.mjs';
import { createBudget, loadAgentConfig, InputError } from './budget.mjs';
import { answerRequest, createOfflineBudget, LABEL, LIMITS, SHOP as OFFLINE_SHOP } from './offline.mjs';
import { commandOf, entryOf, jsonOf } from './client-config.mjs';
import { assertPerson } from './confirm.mjs';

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
  // a later purchase of the same URL is possible once nothing is open
  const ok = make(p, { payImpl: async () => ({ outcome: 'refused', name: 'PerTxLimitExceeded', offer: { amount: '6', symbol: 'USDC', requirement: { payTo: PAYEE } } }), findImpl: async () => { throw new Error('nothing is open'); } });
  assert.equal((await ok.pay(args)).outcome, 'refused');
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

test('MCP: seven tools, none hands out keys or changes rules; inputs are checked before any network call', async () => {
  const p = home(), s = serve({ HPQ_BUDGET_HOME: p.root });
  try {
    const init = (await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } })).result;
    assert.equal(init.serverInfo.name, 'hpq-agent-budget'); assert.match(init.instructions, /never hold a key/);
    const tools = (await s.call('tools/list', {})).result.tools;
    assert.deepEqual(tools.map((t) => t.name).sort(), ['approval_status', 'budget_status', 'check_price', 'list_services', 'pay', 'payment_history', 'request_approval']);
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
    for (const n of ['list_services', 'budget_status', 'check_price', 'approval_status', 'payment_history']) assert.equal(tools[n].readOnlyHint, true, n);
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
  assert.match(r.services[1].forecast, /owner can approve/); assert.equal(r.shops[0].inOtherAssets, 1); assert.match(r.note, /Nothing was paid/);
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
    const b = await tool('budget_status'); assert.deepEqual(b.left, { ownUsd: 8, sharedUsd: 9, payments: b.left.payments }); assert.match(b.network, /simulation/);
    const paid = await tool('pay', { url: U('market-hour'), max_amount: '2', purpose: 'p' }); assert.equal(paid.outcome, 'paid'); assert.deepEqual(paid.budget.leftAfter, { ownUsd: 6, sharedUsd: 7 }); assert.ok(paid.computed_by_software.assets.XLM.netChange);
    const no = await tool('pay', { url: U('market-day'), max_amount: '9', purpose: 'p' }); assert.deepEqual([no.outcome, no.reason, no.ownerCanApprove], ['refused', 'PerTxLimitExceeded', true]); assert.doesNotMatch(no.by, /^the agent-policy contract/);
    assert.equal((await tool('pay', { url: U('market-mirror'), max_amount: '1', purpose: 'p' })).reason, 'RecipientNotAllowed');
    const q = await tool('request_approval', { url: U('market-day'), reason: 'to compare' }); assert.equal((await tool('approval_status', { id: q.id })).status, 'waiting for the owner');
    assert.equal((await s.call('tools/call', { name: 'approve', arguments: { id: q.id } })).error.code, -32602);
    answerRequest(p, q.id, true); assert.throws(() => answerRequest(p, q.id, true), /already answered/);
    const day = await tool('approval_status', { id: q.id }); assert.equal(day.status, 'paid by the owner'); assert.deepEqual(day.budget.leftAfter, { ownUsd: 6, sharedUsd: 7 }, 'the owner\'s payment uses no agent budget');
    assert.deepEqual((await tool('payment_history')).totals, { fromYourBudget: { USDC: '2' }, onOwnerApproval: { USDC: '6' } });
    for (const t of all) { assert.equal(JSON.parse(t).simulation, LABEL); assert.doesNotMatch(t, /stellar\.expert|[0-9a-f]{64}|\bS[A-Z2-7]{55}\b/); }
  } finally { s.stop(); }
});

test('offline: budgets hold over many purchases and a restart, also when they are asked for at the same moment', async () => {
  const p = pathsOf(offlineRoot()), b = createOfflineBudget(p), buy = (x) => x.pay({ url: U('market-hour'), max_amount: '2', purpose: 'p' });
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

test('client settings: absolute paths, the right server, no key and no environment', () => {
  for (const testnet of [false, true]) {
    const e = entryOf({ testnet }), [server] = Object.values(JSON.parse(jsonOf(e)).mcpServers);
    assert.ok(server.command.startsWith('/')); assert.ok(existsSync(server.args[0])); assert.match(server.args[0], testnet ? /server\.mjs$/ : /offline\.mjs$/);
    assert.deepEqual(Object.keys(server), ['command', 'args']); assert.match(commandOf(e), / -- /); assert.doesNotMatch(jsonOf(e) + commandOf(e), /\bS[A-Z2-7]{55}\b|owner\.json/);
  }
  assert.match(commandOf({ name: 'n', command: '/a b/node', args: ["/it's"] }), /'\/a b\/node' '\/it'\\''s'$/);
});
