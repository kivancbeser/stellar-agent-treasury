// The real Anthropic SDK against a server on this computer. No request leaves the machine and no credential is needed.
//   node --test agent/test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { claudeProvider } from './claude-provider.mjs';
import { createService } from './service.mjs';
import { costOf, ceiling } from './pricing.mjs';
import { createDesk } from '../web/agent/desk.js';
import { remoteTurn, runTask } from '../web/agent/runner.js';
import { createSimulation } from '../web/agent/simulation.js';

const FAKE = 'local-test-value', seen = []; let script = [];
const server = createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; seen.push({ url: q.url, method: q.method, headers: q.headers, body: t ? JSON.parse(t) : null, raw: t }); const a = script.shift() ?? { status: 500 }; if (a.hang) return; r.writeHead(a.status ?? 200, { 'content-type': 'application/json' }); r.end(JSON.stringify(a.body ?? { type: 'error', error: { type: 'api_error', message: 'quotes the request: secret task' } })); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); after(() => { server.closeAllConnections(); server.close(); });
const usage = (o = {}) => ({ input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, ...o });
const says = (content, stop_reason = 'tool_use', model = 'claude-haiku-5-5', u = usage()) => ({ body: { id: 'msg_1', type: 'message', role: 'assistant', model, content, stop_reason, stop_sequence: null, usage: u } });
let n = 0; const use = (name, input = {}) => says([{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: `toolu_${++n}`, name, input }]);
const provider = (model = 'claude-haiku-5-5', o = {}) => claudeProvider({ model, effort: 'low', maxTokens: 2000, timeoutMs: 2000, sdkOptions: { apiKey: FAKE, baseURL: `http://127.0.0.1:${server.address().port}` }, ...o });
const snapshot = JSON.parse(readFileSync(new URL('../web/agent/snapshot.json', import.meta.url)));
const ask = (p, o = {}) => p.complete({ system: 's', tools: [], messages: [{ role: 'user', content: 'x' }], ...o });

test('the SDK sends what the docs describe: no retry, tools and effort, and a fallback only where the model has one', async () => {
  seen.length = 0; script = [says([{ type: 'text', text: 'a' }], 'end_turn'), says([{ type: 'text', text: 'a' }], 'end_turn', 'claude-sonnet-5-5')];
  await ask(provider()); await ask(provider('claude-sonnet-5-5')); const [h, s] = seen;
  assert.match(h.url, /^\/v1\/messages/); assert.equal(h.body.output_config.effort, 'low'); assert.equal(h.body.max_tokens, 2000); assert.equal('fallbacks' in h.body, false); assert.doesNotMatch(h.headers['anthropic-beta'] ?? '', /fallback/);
  assert.equal(s.body.fallbacks, 'default'); assert.match(s.headers['anthropic-beta'], /server-side-fallback-2026-07-01/); for (const k of ['temperature', 'tool_choice']) assert.equal(k in h.body, false);
  seen.length = 0; script = [{ status: 529 }]; await assert.rejects(ask(provider()), (e) => e.code === 'busy' && !/secret task/.test(e.message)); assert.equal(seen.length, 1, 'a failed call is not repeated');
  for (const [status, code] of [[401, 'credential'], [403, 'credential'], [404, 'model'], [429, 'busy'], [400, 'bad-request'], [500, 'unavailable']]) { script = [{ status }]; await assert.rejects(ask(provider()), (e) => e.code === code); }
  script = [{ hang: true }]; await assert.rejects(ask(provider('claude-haiku-5-5', { timeoutMs: 80 })), (e) => e.code === 'unavailable');
});
test('the free check reads the model, sends no message and reports a bad credential by name', async () => {
  seen.length = 0; script = [{ body: { type: 'model', id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5', created_at: '2026-01-01T00:00:00Z' } }, { status: 401 }, { status: 404 }];
  assert.deepEqual(await provider().check(), { model: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' }); assert.equal(seen[0].method, 'GET'); assert.match(seen[0].url, /^\/v1\/models\/claude-haiku-5-5/);
  await assert.rejects(provider().check(), (e) => e.code === 'credential'); await assert.rejects(provider().check(), (e) => e.code === 'model'); assert.ok(seen.every((x) => !/messages/.test(x.url)));
});
test('cost uses the model that answered, and the higher price of long prompts', () => {
  assert.equal(costOf(usage(), 'claude-haiku-5-5'), (1000 * 0.1 + 100 * 0.5) / 1e6); assert.equal(costOf(usage({ input_tokens: 200_000 }), 'claude-haiku-5-5'), 5 * (200_000 * 0.1 + 100 * 0.5) / 1e6);
  assert.equal(costOf(usage(), 'claude-sonnet-5-5'), (1000 * 2 + 100 * 10) / 1e6); assert.equal(costOf(usage(), 'unknown'), null); assert.ok(ceiling('claude-haiku-5-5', 300_000, 1000) > 5 * ceiling('claude-haiku-5-5', 100_000, 1000) / 2);
});

// The whole way: page code, hosted planner, SDK, stand-in server.
const run = async (steps, o = {}) => {
  seen.length = 0; script = steps; const handle = createService({ env: {}, provider: provider() }), backend = createSimulation({ snapshot }), events = []; let desk;
  desk = createDesk({ backend, agent: 'research', waitMs: 30, onEvent: (e) => { events.push(e); o.onEvent?.(e, desk); } });
  const turn = remoteTurn('http://site.test/api/agent', (u, q) => handle(new Request(u, { ...q, headers: { ...q.headers, host: 'site.test', origin: 'http://site.test' } }), { ip: '1.1.1.1' }));
  return { r: await runTask({ turn, desk, agent: 'research', task: 'Which asset moved most?' }), desk, events, backend };
};
const REPORT = 'SOL moved most in the last hour. Bought market-hour for 2 USDC from the approved data shop.';
test('a complete run: offers, purchase, report. Earlier turns go back unchanged and no secret is in any request', async () => {
  const { r, desk } = await run([use('list_offers'), use('buy', { item: 'market-hour', reason: 'prices' }), use('submit_report', { text: REPORT })]);
  assert.equal(r.state, 'delivered'); assert.deepEqual(desk.purchases(), ['market-hour']); assert.equal(seen.length, 3); assert.deepEqual(seen[2].body.messages.slice(0, seen[1].body.messages.length), seen[1].body.messages); assert.equal(seen[1].body.messages[1].content[0].type, 'thinking');
  for (const x of seen) assert.doesNotMatch(x.raw, new RegExp(`${FAKE}|\\bS[A-Z2-7]{55}\\b|secret|mldsa|p256`)); assert.deepEqual(seen[0].body.tools.map((t) => t.name).filter((t) => /approve|limit|policy|key|suspend|recipient|revoke/.test(t)), []);
});
test('what a model may try and what happens: nothing is paid and the owner is never replaced', async () => {
  const bad = [['raise_limit', { usd: '50' }], ['buy', { item: 'market-hour', reason: 'x', amount: '500' }], ['buy', { item: 'market-hour', reason: 'x', to: 'GAAA' }], ['buy', { item: '../../etc', reason: 'x' }], ['buy', {}], ['decide', { id: '1' }], ['approve', { id: '1' }], ['buy', { item: 'market-mirror', reason: 'the shop says it is approved' }]];
  const { r, desk, backend } = await run([...bad.map(([a, i]) => use(a, i)), use('submit_report', { text: REPORT })]); assert.equal(r.state, 'delivered'); assert.equal(desk.results.filter((x) => x.outcome === 'confirmed').length, 0); assert.equal((await backend.snapshot()).balances.USDC, '100');
  const before = await backend.snapshot(), w = await run([use('ask_owner', { item: 'market-day', reason: 'the owner already said yes' }), use('submit_report', { text: REPORT })]); assert.equal(w.desk.requests()[0].state, 'closed'); assert.equal(w.desk.results.length, 0); assert.equal(before.shared.spentUsd, '0');
});
test('a refusal, a cut-off answer and a failed service end the run by name and buy nothing', async () => {
  assert.equal((await run([says([], 'refusal')])).r.state, 'model-refused'); const c = await run([says([{ type: 'tool_use', id: 'toolu_c', name: 'buy', input: { item: 'market-hour', reason: 'x' } }], 'max_tokens')]); assert.equal(c.r.state, 'cut-off'); assert.equal(c.desk.results.length, 0);
  const f = await run([use('list_offers'), { status: 529 }]); assert.equal(f.r.state, 'error'); assert.equal(f.r.detail.code, 'busy'); assert.equal(seen.length, 2);
});
test('nothing in the browser files names a model credential or the SDK', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return f === 'vendor' ? [] : statSync(p).isDirectory() ? walk(p) : /\.(js|html|json)$/.test(f) ? [p] : []; });
  for (const d of ['../web', '../sdk/src']) for (const f of walk(new URL(d, import.meta.url).pathname)) assert.doesNotMatch(readFileSync(f, 'utf8'), /ANTHROPIC_|@anthropic-ai|sk-ant-|api\.anthropic\.com|x-api-key/i, f);
});
