// The hosted planner behind POST /api/agent. One request is one model turn; it keeps no conversation and can move no money.
// It never sees a key, an account or a signature: the browser's desk executes the calls and the contracts decide.
//
// Limits here protect the model budget. The counters live in this process, so a host that runs several instances counts in
// each of them. The hard limit must be a monthly spend limit on the API workspace itself (docs/full-orbit/MODEL-OPERATIONS.md).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AGENTS, CallError, TOOLS, appendResults, startMessages, systemPrompt } from '../web/agent/tools.js';
import { scriptProvider } from '../web/agent/script-provider.js';
import { claudeProvider, ProviderError } from './claude-provider.mjs';
import { PRICES, ceiling } from './pricing.mjs';

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
export function configOf(env = {}) {
  return {
    provider: ['claude', 'script'].includes(env.AGENT_PROVIDER) ? env.AGENT_PROVIDER : 'off', // live calls need an explicit choice; a key alone starts nothing
    model: env.AGENT_MODEL || 'claude-haiku-5-5', effort: ['low', 'medium', 'high'].includes(env.AGENT_EFFORT) ? env.AGENT_EFFORT : 'low',
    maxTokens: num(env.AGENT_MAX_TOKENS, 6000), timeoutMs: num(env.AGENT_TIMEOUT_MS, 50_000), maxTurns: num(env.AGENT_MAX_TURNS, 14), maxRunMs: num(env.AGENT_MAX_RUN_MS, 300_000),
    runUsd: num(env.AGENT_RUN_USD, 0.5), dayUsd: num(env.AGENT_DAY_USD, 5), runsPerHour: num(env.AGENT_RUNS_PER_HOUR, 4), runsPerDay: num(env.AGENT_RUNS_PER_DAY, 60), parallel: num(env.AGENT_PARALLEL, 4), maxBody: num(env.AGENT_MAX_BODY, 250_000),
    paused: env.AGENT_PAUSED === '1', secret: env.AGENT_RUN_SECRET || null,
  };
}
class Refusal extends Error { constructor(status, code, message) { super(message); Object.assign(this, { status, code }); } }
const sha = (x) => createHash('sha256').update(x).digest('hex');

export function createService({ env = process.env, provider = null, now = () => Date.now(), log = () => {} } = {}) {
  const c = configOf(env), secret = c.secret ?? randomBytes(32).toString('hex');
  const planner = provider ?? (c.provider === 'claude' ? claudeProvider(c) : c.provider === 'script' ? scriptProvider : null);
  const day = () => Math.floor(now() / 86_400_000); let today = { day: day(), usd: 0, runs: 0 }, active = 0; const starts = new Map(), steps = new Map();
  const roll = () => { if (today.day !== day()) today = { day: day(), usd: 0, runs: 0 }; return today; };

  async function status() {
    const p = { agents: Object.keys(AGENTS), limits: { maxTurns: c.maxTurns, maxRunSeconds: c.maxRunMs / 1000, runUsd: c.runUsd } };
    if (!planner) return { available: false, code: 'not-configured', message: 'No model is configured on this server.', provider: null, ...p };
    const who = { kind: planner.kind, name: planner.name };
    if (c.paused) return { available: false, code: 'paused', message: 'Live runs are paused.', provider: who, ...p };
    if (planner.kind === 'model') {
      if (!provider && !PRICES[c.model]) return { available: false, code: 'no-price', message: 'The cost of this model is not known, so its budget cannot be enforced.', provider: who, ...p };
      if (planner.ready && !await planner.ready()) return { available: false, code: 'sdk-missing', message: 'The model client is not installed on this server.', provider: who, ...p };
      if (roll().usd >= c.dayUsd || today.runs >= c.runsPerDay) return { available: false, code: 'day-budget', message: 'Today\'s budget for live runs is used up.', provider: who, ...p };
    }
    return { available: true, provider: who, ...p };
  }
  // A run continues only with the exact conversation this server returned: the token carries its hash and what the run has spent.
  const sign = (x) => { const b = Buffer.from(JSON.stringify(x)).toString('base64url'); return `${b}.${createHmac('sha256', secret).update(b).digest('base64url')}`; };
  function open(token, messages) {
    const [b, m] = String(token).split('.'), want = createHmac('sha256', secret).update(b ?? '').digest(), got = Buffer.from(m ?? '', 'base64url');
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new Refusal(400, 'run', 'This run is not known here. Start again.');
    const x = JSON.parse(Buffer.from(b, 'base64url').toString());
    if (now() > x.until) throw new Refusal(410, 'run-time', 'The run reached its time limit.');
    if (x.hash !== sha(JSON.stringify(messages))) throw new Refusal(400, 'run', 'The conversation was changed. Start again.');
    if (x.step >= c.maxTurns) throw new Refusal(429, 'run-turns', 'The run reached its limit of steps.');
    if ((steps.get(x.id) ?? 0) >= x.step + 1) throw new Refusal(409, 'run-step', 'This step was already answered.');
    return x;
  }
  function admit(ip) {
    const t = now(), k = sha(`${secret}${ip}`).slice(0, 16), mine = (starts.get(k) ?? []).filter((x) => x > t - 3_600_000);
    if (mine.length >= c.runsPerHour) throw new Refusal(429, 'rate', 'Too many runs from your address this hour.');
    if (roll().runs >= c.runsPerDay) throw new Refusal(429, 'day-budget', 'Today\'s budget for live runs is used up.');
    starts.set(k, [...mine, t]); if (starts.size > 5000) starts.delete(starts.keys().next().value); today.runs++;
  }
  async function turn(body, ip, signal) {
    const s = await status(); if (!s.available) throw new Refusal(503, s.code, s.message);
    if (!Object.hasOwn(AGENTS, body.agent ?? '')) throw new Refusal(400, 'input', 'Unknown agent.');
    let run, messages;
    if (body.token) { run = open(body.token, body.messages); if (run.agent !== body.agent) throw new Refusal(400, 'run', 'This run belongs to another agent.'); messages = appendResults(body.messages, body.results); }
    else { messages = startMessages(body.task); admit(ip); run = { id: randomBytes(9).toString('hex'), agent: body.agent, step: 0, usd: 0, until: now() + c.maxRunMs }; }
    const system = systemPrompt(run.agent), live = planner.kind === 'model';
    const hold = live ? ceiling(c.model, system.length + JSON.stringify(TOOLS).length + JSON.stringify(messages).length, c.maxTokens) ?? 0 : 0;
    if (live && run.usd + hold > c.runUsd) throw new Refusal(429, 'run-budget', 'The run reached its cost limit.');
    if (live && roll().usd + hold > c.dayUsd) throw new Refusal(429, 'day-budget', 'Today\'s budget for live runs is used up.');
    if (active >= c.parallel) throw new Refusal(503, 'busy', 'Too many runs at the same time. Try again in a minute.');
    active++; today.usd += hold; steps.set(run.id, run.step + 1); if (steps.size > 5000) steps.delete(steps.keys().next().value);
    let r = null;
    try { r = await planner.complete({ agent: run.agent, system, tools: TOOLS, messages, signal }); } finally {
      active--; // a failed or unpriced call keeps its full reservation: it may have been billed
      const cost = live ? r?.usage?.costUsd ?? hold : 0; if (live && r) { today.usd += cost - hold; } run.usd += cost;
      log({ run: run.id, agent: run.agent, step: run.step + 1, provider: planner.kind, stop: r?.stop ?? 'error', usage: r?.usage ?? null }); // no task text, no tool data
    }
    const all = [...messages, { role: 'assistant', content: r.content }];
    return { token: sign({ ...run, step: run.step + 1, hash: sha(JSON.stringify(all)) }), messages: all, stop: r.stop, usage: r.usage, provider: { kind: planner.kind, name: planner.name, answeredBy: r.model ?? null } };
  }
  const json = (code, x) => new Response(JSON.stringify(x), { status: code, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  return async function handle(request, { ip } = {}) {
    try {
      if (request.method === 'GET') return json(200, await status());
      if (request.method !== 'POST') throw new Refusal(405, 'method', 'Use GET or POST.');
      const origin = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
      if (!origin || new URL(origin).host !== host) throw new Refusal(403, 'origin', 'Only this site\'s own page can use this.');
      const text = await request.text(); if (text.length > c.maxBody) throw new Refusal(413, 'size', 'The request is too large.');
      let body; try { body = JSON.parse(text); } catch { throw new Refusal(400, 'input', 'Not valid JSON.'); }
      return json(200, await turn(body ?? {}, ip ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown', request.signal));
    } catch (e) {
      const [code, name, message] = e instanceof Refusal ? [e.status, e.code, e.message] : e instanceof CallError ? [400, 'input', e.message] : e instanceof ProviderError ? [502, e.code, e.message] : [500, 'internal', 'Something went wrong on the server.'];
      return json(code, { error: { code: name, message } });
    }
  };
}
