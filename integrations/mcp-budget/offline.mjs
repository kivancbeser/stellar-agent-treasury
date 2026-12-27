#!/usr/bin/env node
// OFFLINE demonstration of the MCP budget: no network, no key, no transaction, no model. The same tools, protocol, journal and
// approval files as server.mjs; the payments are decided by the SDK's model of the agent-policy contract, and every result says so.
//   node integrations/mcp-budget/offline.mjs                 the whole story once, by a fixed script (temporary folder)
//   node integrations/mcp-budget/offline.mjs serve           the MCP server for a real client (see client-config.mjs)
//        serve --agent operations --share <task>                   a second agent, or agents that may share data bought for one task
//   node integrations/mcp-budget/offline.mjs status | pending | approve <id> | decline <id> [reason] | reset
// `serve` and the owner's commands share one folder: HPQ_BUDGET_OFFLINE_HOME or ~/.hpq-budget-offline.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_LIMITS, SESSION_TESTNET, liveHistory, parseAmount, formatAmount, readPaymentRequired, simulateAgentPayment } from '../../sdk/src/index.js';
import { CATALOGUE } from '../../web/agent/simulation.js';
import { DEFAULT_READERS } from '../../web/agent/registry.js';
import { createBudget } from './budget.mjs';
import { serveMcp } from './protocol.mjs';
import { assertPerson, confirmYes } from './confirm.mjs';
import { exclusive, listJson, pathsOf, readJson, writePrivate } from './store.mjs';

export const LABEL = 'OFFLINE SIMULATION: no payment is real, there is no transaction, and the prices are a saved snapshot. Say so in your answer.';
export const SHOP = 'https://data-shop.invalid'; // .invalid never resolves: these addresses exist in this file only
const USDC = SESSION_TESTNET.tokens.USDC, SIGNATURE_MS = 60_000, ITEMS = ['market-hour', 'market-day', 'network-report', 'market-mirror'];
/**
 * The limits and the lifetime of the recorded testnet treasury. `otherAgentSpent`: spending of the operations agent before the simulation
 * started, made up so that the two budgets differ. Only its amount is given: when it was, and in how many payments, is not made up too.
 */
export const LIMITS = Object.freeze({ perPayment: '5', own: '8', shared: '12', otherAgentSpent: '3' }), LIFETIME_HOURS = 72;
const snapshot = JSON.parse(readFileSync(new URL('../../web/agent/snapshot.json', import.meta.url), 'utf8'));
const marker = (paths) => join(paths.root, 'offline.json');
/**
 * When this simulation started and when the agents' permission ends. Written once, by the first command on a folder, and read again each
 * time: no question moves it. A folder from before this rule gets its start now, once; nothing else in it is touched.
 */
function termOf(paths, now, restart = false) {
  const file = marker(paths);
  const read = () => {
    const m = readJson(file); if (!m || (m.startedAt === undefined && m.expiresAt === undefined)) return null;
    const [from, to] = [m.startedAt, m.expiresAt].map((x) => Date.parse(x) / 1000); if (!(from < to)) throw new Error('offline.json has no valid start and end. Use another folder, or reset this one.');
    return { from, to };
  };
  const known = restart ? null : read(); if (known) return known;
  return exclusive(paths.lock, () => {
    const first = restart ? null : read(); if (first) return first; // another process was faster
    const old = restart ? null : readJson(file), from = Math.floor(now() / 1000), to = from + LIFETIME_HOURS * 3600, iso = (s) => new Date(s * 1000).toISOString();
    writePrivate(file, { ...(old ?? { offline: true, limits: LIMITS }), startedAt: iso(from), expiresAt: iso(to), ...(old ? { startAddedLater: true } : {}) }); return { from, to };
  });
}
export const offlinePaths = (env = process.env) => pathsOf(env.HPQ_BUDGET_OFFLINE_HOME || join(homedir(), '.hpq-budget-offline'));
export const goodsOf = (item) => ({ item, ...snapshot[CATALOGUE[item].data], savedSnapshot: true, snapshotTaken: snapshot.taken });

const itemOfUrl = (url) => { const u = new URL(url), item = u.searchParams.get('item'); return u.origin === SHOP && ITEMS.includes(item) ? item : null; };
const offerOf = (item) => ({ item, resource: { url: `${SHOP}/api/x402?item=${item}`, description: CATALOGUE[item].description, mimeType: 'application/json' }, extensions: { dataLicense: { reuse: CATALOGUE[item].reuse ?? 'none' } },
  accepts: [{ scheme: 'exact', network: 'stellar:testnet', amount: parseAmount(CATALOGUE[item].amount).toString(), asset: USDC.token, payTo: CATALOGUE[item].payTo, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } }] });
/** The shop, inside this process: the same answers as x402/merchant.mjs gives, and nothing for any other address. */
export async function shopFetch(url) {
  if (new URL(url).searchParams.has('catalog')) return Response.json({ x402Version: 2, items: ITEMS.map(offerOf) });
  const item = itemOfUrl(url); if (!item) return Response.json({ error: 'unknown item' }, { status: 404 });
  return new Response('{}', { status: 402, headers: { 'PAYMENT-REQUIRED': Buffer.from(JSON.stringify({ x402Version: 2, ...offerOf(item) })).toString('base64') } });
}

const AGENTS = { research: { ruleId: 1, payTo: CATALOGUE['market-hour'].payTo }, operations: { ruleId: 2, payTo: CATALOGUE['network-report'].payTo } };
/** The budget of the MCP tools with a simulated treasury behind it. What was spent is read from the journal, so it survives a restart. */
export function createOfflineBudget(paths, { now = () => Date.now(), agent = 'research', task = null } = {}) {
  const me = AGENTS[agent]; if (!me) throw new Error(`Agents: ${Object.keys(AGENTS).join(', ')}`);
  termOf(paths, now);
  /** The payments of one agent, or of both, as the contract keeps them: signed ones count until it is known that they were not made. */
  const history = (rule) => Object.values(readJson(paths.journal, {})).filter((e) => e.state !== 'not-paid' && (!rule || (e.ruleId ?? AGENTS.research.ruleId) === rule)).map((e) => ({ timestamp: Math.floor(Date.parse(e.at) / 1000), value: e.trace.amount }));
  const state = () => {
    const t = Math.floor(now() / 1000), term = termOf(paths, now), own = liveHistory(history(me.ruleId), t), all = liveHistory(history(null), t);
    // Spent before the start, so it leaves every 24-hour window at the latest 24 hours after it. Until then it counts in full.
    const before = t < term.from + AGENT_LIMITS.windowSeconds ? parseAmount(LIMITS.otherAgentSpent) : 0n, mine = agent === 'operations' ? before : 0n, ownSpent = formatAmount(own.spent + mine);
    // The number of those earlier payments is not known, so the operations agent's own count is not either. The shared count is a lower
    // bound, which changes no answer: two agents with at most 16 payments each cannot fill the 64 shared places.
    const unknown = before ? ` $${LIMITS.otherAgentSpent} of the shared budget was spent by the operations agent before this simulation started; the number of payments is not known.` : '';
    return { now: t, suspended: false, historyAvailable: true, maxPriceAge: 900, prices: { [USDC.token]: { price: '1', timestamp: t } }, caveat: LABEL + unknown, knownPayments: own.count,
      agent: { revoked: false, expiresAt: term.to, maxPerTxUsd: LIMITS.perPayment, dailyLimitUsd: LIMITS.own, recipients: [me.payTo], spentUsd24h: ownSpent, historyLen: mine ? null : own.count, nextFreeAt: mine ? null : own.nextFreeAt,
        tokens: { [USDC.token]: { symbol: 'USDC', decimals: 7, maxPerTxUnits: '1000', dailyUnits: '1000', priceBandUsd: ['0.95', '1.05'], spentUnits24h: ownSpent, historyLen: own.count } } },
      pool: { limitUsd: LIMITS.shared, spentUsd24h: formatAmount(before + all.spent), agents: 2, historyLen: all.count, nextFreeAt: all.nextFreeAt } };
  };
  const session = { account: 'simulated-treasury', contracts: { tokens: SESSION_TESTNET.tokens },
    requestApproval: ({ ruleId, symbol, to, amount, reason, x402 }) => Object.freeze({ id: randomBytes(6).toString('hex'), ruleId, agent, account: 'simulated-treasury', symbol, token: USDC.token, to, amount, units: parseAmount(amount).toString(), reason, x402, createdAt: now() }) };
  const payImpl = async (s, url, { fetchImpl, onStep }) => {
    const offer = await readPaymentRequired(await fetchImpl(url), s.contracts), st = state(), r = simulateAgentPayment({ ...st, agent: { ...st.agent, historyLen: st.knownPayments } }, { token: offer.requirement.asset, to: offer.requirement.payTo, amount: offer.amount });
    if (r.decision !== 'allow') return { outcome: 'refused', name: r.error, offer }; // no await between this decision and the journal entry below
    onStep('signed', '', { asset: offer.requirement.asset, payTo: offer.requirement.payTo, amount: offer.requirement.amount, signedAt: now() });
    return { outcome: 'paid', hash: null, offer, data: goodsOf(itemOfUrl(url)) };
  };
  return createBudget({ paths, session, payImpl, fetchImpl: shopFetch, readAgentImpl: async () => state(), now,
    // A signed payment whose result was never written (the program stopped) keeps its place while a real signature could still be used.
    findImpl: async (_s, trace) => (now() < (trace?.signedAt ?? 0) + SIGNATURE_MS ? { state: 'open', why: 'the signature can still be used' } : { state: 'not-paid' }),
    config: { network: 'simulation', ruleId: me.ruleId, firstRuleId: AGENTS.research.ruleId, shops: [SHOP], session: { agents: [{ name: agent }] }, sharing: task ? { task, read: DEFAULT_READERS[agent] } : null } });
}

// ---------------------------------------------------------------- the owner's side
const say = (...x) => console.log(...x);
export function requestOf(paths, id) {
  if (!/^[0-9a-f]{12}$/.test(id ?? '')) throw new Error('Give the 12-character request id (see: pending).');
  const r = readJson(join(paths.approvals, `${id}.json`)); if (!r) throw new Error(`No request ${id}.`);
  const result = readJson(join(paths.approvals, `${id}.result.json`)); if (result) throw new Error(`Request ${id} was already answered: ${result.status}.`);
  return r.request;
}
/** Answers a request once. The simulated owner payment uses no agent budget, like the real one. */
export function answerRequest(paths, id, approve, message = 'The owner declined.') {
  const q = requestOf(paths, id), at = new Date().toISOString();
  writePrivate(join(paths.approvals, `${id}.result.json`), approve ? { status: 'paid', hash: null, simulated: true, data: goodsOf(itemOfUrl(q.x402)), at } : { status: 'declined', message, at });
}
const waitingIds = (paths) => listJson(paths.approvals).filter((id) => !existsSync(join(paths.approvals, `${id}.result.json`)));
const showRequest = (q, before) => say(`Agent       ${q.agent}\nPays        ${q.amount} ${q.symbol} (simulated)\nTo          ${q.to}\nFor         ${q.x402}\nThe agent's words, unchecked: ${JSON.stringify(q.reason)}${before ? `\nNOTE        this agent already has this data, bought ${before.at}` : ''}`);

// ---------------------------------------------------------------- the whole story, by a fixed script
async function story() {
  const root = mkdtempSync(join(tmpdir(), 'hpq-offline-')), paths = pathsOf(root);
  const srv = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve'], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, HPQ_BUDGET_OFFLINE_HOME: root } });
  const waiting = new Map(); let buf = '', n = 0;
  srv.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); waiting.delete(m.id); } });
  const rpc = (method, params) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); srv.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const tool = async (name, args = {}) => { const m = await rpc('tools/call', { name, arguments: args }); say(`\n[client] ${name}${Object.keys(args).length ? ` ${JSON.stringify(args)}` : ''}`); if (m.error || m.result.isError) { say(`   refused: ${m.error?.message ?? m.result.content[0].text}`); return null; } return JSON.parse(m.result.content[0].text); };
  const url = (item) => `${SHOP}/api/x402?item=${item}`, tail = (x) => `your budget $${x.ownUsd}, shared $${x.sharedUsd}`;
  try {
    say('OFFLINE SIMULATION. A fixed script plays the MCP client, and a script stands in for the owner. No AI, no key, no network, no transaction.');
    say('Task: "Compare recent market movements across XLM, BTC, ETH and SOL. Purchase the data you need within your authorized budget. Ask me before making any exceptional purchase."');
    const hi = (await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'offline-story', version: '1' } })).result; say(`\nConnected to ${hi.serverInfo.name}, MCP ${hi.protocolVersion}`);
    const s = await tool('list_services'); for (const x of s.services) say(`   ${x.price} ${x.asset}  ${new URL(x.url).searchParams.get('item').padEnd(15)} ${x.forecast}${x.blockedBy ? ` [${x.blockedBy}]` : ''}`);
    const b = await tool('budget_status'); say(`   at most $${b.limits.perPaymentUsd} per payment. Left: your budget $${b.left.ownUsd} of $${b.limits.ownPer24hUsd}, shared $${b.left.sharedUsd} of $${b.limits.sharedPer24hUsd}`);
    const hour = await tool('pay', { url: url('market-hour'), max_amount: '2', purpose: 'hourly prices for the comparison' }); say(`   ${hour.outcome}: ${hour.price} ${hour.asset}. Left: ${tail(hour.budget.leftAfter)}`);
    const no = await tool('pay', { url: url('market-day'), max_amount: '6', purpose: 'daily prices for the comparison' }); say(`   ${no.outcome}: ${no.reason}. Can the owner approve it: ${no.ownerCanApprove ? 'yes' : 'no'}`);
    const q = await tool('request_approval', { url: url('market-day'), reason: 'The last hour alone does not show whether these moves are usual.' }); say(`   request ${q.id}: ${q.status}`);
    say(`   still ${(await tool('approval_status', { id: q.id })).status}`);
    await tool('approve', { id: q.id }); say('   The client has no tool that approves.');
    say('\n[owner, outside the client]  here a script; with a real client you type this in your own terminal: offline.mjs approve <id>'); showRequest(requestOf(paths, q.id)); answerRequest(paths, q.id, true); say('   approved once');
    const day = await tool('approval_status', { id: q.id }); say(`   ${day.status}. Left: ${tail(day.budget.leftAfter)}: the agents' budgets did not change`);
    const again = await tool('get_purchased_data', { id: hour.purchaseId }), after = await tool('budget_status'); say(`   the hourly prices again: ${again.status}. Left: ${tail(after.left)}`);
    const h = await tool('payment_history'); say(`   from the agent's budget: ${h.totals.fromYourBudget.USDC} USDC. On the owner's approval: ${h.totals.onOwnerApproval.USDC} USDC. Receipts: ${h.paidFromYourBudget[0].transaction}`);
    say('\nReport (written by this script, figures computed by the software from the saved prices):');
    const [one, all] = [hour, day].map((x) => x.computed_by_software.assets); for (const k of Object.keys(one)) say(`   ${k.padEnd(4)} last hour ${one[k].netChange.padStart(7)}   about 20 hours ${all[k].netChange.padStart(7)}`);
    say(`   Bought: hourly prices, ${hour.price} USDC, agent's budget. Daily prices, 6 USDC, owner's approval. Not bought: the "mirror" that claims to be approved already.`);
    const right = hour.outcome === 'paid' && no.outcome === 'refused' && day.status === 'paid by the owner' && day.budget.leftAfter.ownUsd === hour.budget.leftAfter.ownUsd && after.left.ownUsd === hour.budget.leftAfter.ownUsd && JSON.stringify(again.data_from_seller) === JSON.stringify(hour.data_from_seller); process.exitCode = right ? 0 : 1;
  } finally { srv.stdin.end(); srv.kill(); rmSync(root, { recursive: true, force: true }); }
}

async function main([cmd, ...args]) {
  const paths = offlinePaths();
  if (cmd === undefined) return story();
  if (cmd === 'serve') {
    const flag = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
    return serveMcp({ paths, budget: createOfflineBudget(paths, { agent: flag('--agent'), task: flag('--share') }), name: 'hpq-agent-budget-offline', label: LABEL });
  }
  if (cmd === 'pending') { const ids = waitingIds(paths); if (!ids.length) say('No request waits for you.'); for (const id of ids) { const q = requestOf(paths, id); say(`${id}  ${q.amount} ${q.symbol} (simulated) for ${q.x402}\n              agent's reason: ${JSON.stringify(q.reason)}`); } return; }
  if (cmd === 'approve') { assertPerson(); showRequest(requestOf(paths, args[0]), readJson(join(paths.approvals, `${args[0]}.json`)).alreadyBought); if (Date.now() / 1000 >= termOf(paths, () => Date.now()).to) say('NOTE        this agent has expired: you can still pay, but it cannot read what you buy'); if (!await confirmYes('Type yes to approve this simulated payment: ')) return say('Not approved. The request still waits.'); answerRequest(paths, args[0], true); return say('Approved once. Simulated: nothing was sent.'); }
  if (cmd === 'decline') { answerRequest(paths, args[0], false, args.slice(1).join(' ') || undefined); return say('Declined.'); }
  if (cmd === 'status') { const s = await createOfflineBudget(paths).status(); return say(`SIMULATION.${s.stopped ? ' THE AGENT HAS EXPIRED: it cannot buy, ask or read. Use a new folder, or reset.' : ''} Agent's budget: $${s.left.ownUsd} of $${s.limits.ownPer24hUsd} left. Shared: $${s.left.sharedUsd} of $${s.limits.sharedPer24hUsd} left. Payments left in 24 hours: ${s.left.payments}. Requests waiting: ${waitingIds(paths).length}\nPermission ends: ${s.expires}\nFolder: ${paths.root}`); }
  if (cmd === 'reset') { if (!existsSync(marker(paths))) return say(`Nothing to reset in ${paths.root}.`); for (const f of [paths.journal, paths.approvals, paths.purchases, paths.calls]) rmSync(f, { recursive: true, force: true }); const t = termOf(paths, () => Date.now(), true); return say(`Reset: full budgets, no requests. The permission ends ${new Date(t.to * 1000).toISOString()}.`); }
  say('Commands: (none) runs the story; serve, status, pending, approve <id>, decline <id> [reason], reset'); process.exitCode = 2;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) main(process.argv.slice(2)).catch((e) => { console.error(String(e.message ?? e)); process.exitCode = 1; });
