#!/usr/bin/env node
// A small MCP client with a real model: starts server.mjs over stdio, hands its tools to Claude (Messages API, manual
// loop) and forwards every tool call unchanged. PAID: the model is billed to your Console organization; testnet payments
// use test money. Stops before a call that could cross --max-usd.
//   MCP_BUDGET_PAID=1 node integrations/mcp-budget/try-with-claude.mjs [--model claude-haiku-5-5] [--max-usd 0.05] [--out run.json] ["task"]
// When the model asks the owner, this client waits for the owner's answer (owner.mjs approve|decline) before it
// forwards approval_status, like a person who checks back later. Credentials: `ant auth login` or ANTHROPIC_API_KEY.
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { claudeProvider } from '../../agent/claude-provider.mjs';
import { ceiling } from '../../agent/pricing.mjs';
import { homeOf, pathsOf } from './store.mjs';

const argv = process.argv.slice(2), val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
if (process.env.MCP_BUDGET_PAID !== '1') { console.error('This calls a paid model. Set MCP_BUDGET_PAID=1.'); process.exit(2); }
const model = val('--model', 'claude-haiku-5-5'), maxUsd = Number(val('--max-usd', '0.05')), out = val('--out', null), maxTurns = 14;
const shop = 'http://127.0.0.1:5191/api/x402';
const task = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')).at(0)
  ?? `Which of XLM, BTC, ETH and SOL moved most in price during the last hour, and is that unusual compared with the last day? Prices are sold at ${shop}?item=market-hour-usdc (last hour) and ${shop}?item=market-day-usdc (last 20 hours). Write a short answer for the treasury manager.`;
const log = (...x) => console.error(...x);

// ---------------------------------------------------------------- MCP client over stdio
const srv = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map(); let buf = '', n = 0;
srv.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); waiting.delete(m.id); } });
const rpc = (method, params) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const init = (await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'try-with-claude', version: '0' } })).result;
srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
const tools = (await rpc('tools/list', {})).result.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));

// the owner's answer, as a file written by owner.mjs
const approvals = pathsOf(homeOf()).approvals;
async function ownerAnswered(id) {
  if (!/^[0-9a-f]{12}$/.test(id ?? '') || !existsSync(join(approvals, `${id}.json`))) return;
  log(`WAITING for the owner: node integrations/mcp-budget/owner.mjs approve ${id}   (or decline)`);
  for (let i = 0; i < 120 && !existsSync(join(approvals, `${id}.result.json`)); i++) await new Promise((r) => setTimeout(r, 2000));
  for (let i = 0; i < 60; i++) { const { readFileSync } = await import('node:fs'); try { if (JSON.parse(readFileSync(join(approvals, `${id}.result.json`), 'utf8')).status !== 'paying') return; } catch {} await new Promise((r) => setTimeout(r, 2000)); }
}

// ---------------------------------------------------------------- the model loop
const claude = claudeProvider({ model, effort: 'low', maxTokens: 4000, timeoutMs: 60_000 });
const system = `${init.instructions}\nYou are a research agent of a small treasury. Spend only what the task needs.`;
const messages = [{ role: 'user', content: task }], record = { model, task, maxUsd, startedAt: new Date().toISOString(), calls: [], tools: [], spentUsd: 0 };
let stopped = null;
for (let turn = 0; turn < maxTurns && !stopped; turn++) {
  const next = ceiling(model, JSON.stringify({ system, tools, messages }).length, 4000);
  if (next == null || record.spentUsd + next > maxUsd) { stopped = `the next call could cross the ${maxUsd} USD limit`; break; }
  let r;
  try { r = await claude.complete({ system, tools, messages }); } catch (e) { record.calls.push({ error: e.code ?? 'error', message: e.message }); stopped = `model error: ${e.message}`; break; }
  record.spentUsd += r.usage.costUsd ?? 0;
  record.calls.push({ model: r.model, stop: r.stop, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, costUsd: r.usage.costUsd });
  messages.push({ role: 'assistant', content: r.content });
  if (r.stop !== 'tool_use') { record.answer = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'); stopped = r.stop === 'end_turn' ? null : `stop: ${r.stop}`; break; }
  const results = [];
  for (const b of r.content.filter((x) => x.type === 'tool_use')) {
    if (b.name === 'approval_status') await ownerAnswered(b.input?.id);
    const res = (await rpc('tools/call', { name: b.name, arguments: b.input })).result;
    const text = res.content.map((c) => c.text).join('\n');
    log(`tool ${b.name} ${JSON.stringify(b.input).slice(0, 140)} -> ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
    record.tools.push({ name: b.name, input: b.input, isError: !!res.isError, result: text });
    results.push({ type: 'tool_result', tool_use_id: b.id, content: text, ...(res.isError ? { is_error: true } : {}) });
  }
  messages.push({ role: 'user', content: results });
}
srv.kill();
Object.assign(record, { finishedAt: new Date().toISOString(), stopped, spentUsd: Math.round(record.spentUsd * 1e6) / 1e6 });
if (out) writeFileSync(out, JSON.stringify(record, null, 1) + '\n');
log(`\nmodel calls ${record.calls.length}, cost ${record.spentUsd} USD${stopped ? `, stopped: ${stopped}` : ''}`);
console.log(record.answer ?? '(no answer)');
