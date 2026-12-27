#!/usr/bin/env node
// The owner's side of the MCP budget (Stellar TESTNET, throwaway software keys, not a passkey).
//   node integrations/mcp-budget/owner.mjs setup [--shop http://127.0.0.1:5191]   new treasury, one agent, the agent file
//   node integrations/mcp-budget/owner.mjs status                                  limits, what is left, waiting requests
//   node integrations/mcp-budget/owner.mjs pending                                 requests that wait for you
//   node integrations/mcp-budget/owner.mjs approve <id>                            shows the exact payment, asks, pays it once
//   node integrations/mcp-budget/owner.mjs decline <id> [reason]
//   node integrations/mcp-budget/owner.mjs check <id>                              asks the ledger about an approval with an unknown outcome
//   node integrations/mcp-budget/owner.mjs suspend | resume | revoke
// Approving asks a person at a terminal and pays only if the answer is "yes". An answer that is piped in is refused.
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { AgentSession, payX402, readPaymentRequired, findTransfer, readAgentState, throwawayAccount } from '../../sdk/src/index.js';
import { assertPerson, confirmYes } from './confirm.mjs';
import { homeOf, pathsOf, readJson, writePrivate, assertPrivate, listJson } from './store.mjs';

const EXPLORER = 'https://stellar.expert/explorer/testnet/tx/';
const paths = pathsOf(homeOf()), [cmd, ...args] = process.argv.slice(2);
const flag = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);
const say = (...x) => console.log(...x);

function ownerSession() {
  const o = readJson(paths.owner);
  if (!o) throw new Error(`No owner file at ${paths.owner}. Run: node integrations/mcp-budget/owner.mjs setup`);
  assertPrivate(paths.owner);
  return { o, s: new AgentSession({ state: o.session }) };
}
const request = (id) => {
  if (!/^[0-9a-f]{12}$/.test(id ?? '')) throw new Error('Give the 12-character request id (see: pending).');
  const r = readJson(join(paths.approvals, `${id}.json`)); if (!r) throw new Error(`No request ${id}.`);
  return { ...r, result: readJson(join(paths.approvals, `${id}.result.json`)) };
};
const answer = (id, value) => writePrivate(join(paths.approvals, `${id}.result.json`), { ...value, at: new Date().toISOString() });

async function setup() {
  if (existsSync(paths.owner) || existsSync(paths.agent)) throw new Error(`${paths.root} already holds a treasury. Move it away to start a new one.`);
  const shop = new URL(flag('--shop', 'http://127.0.0.1:5191')).origin;
  if (process.env.E2E_TESTNET_WRITE !== '1') throw new Error('Set-up sends testnet transactions. Run it with E2E_TESTNET_WRITE=1.');
  const { setUpTreasury, STEPS, LIVE } = await import('../../web/agent/testnet-setup.js');
  const state = {};
  say(`Creating a throwaway treasury on Stellar testnet: ${LIVE.usdc} test USDC, shared budget $${LIVE.shared}, per agent $${LIVE.daily} per 24 h, at most $${LIVE.perPayment} per payment.`);
  const { session, rules } = await setUpTreasury({ state, save: () => state.session?.account && writePrivate(paths.owner, { v: 1, ...state }), onStep: (i, st) => st === 'done' && say(`  done: ${STEPS[i]}`) });
  writePrivate(paths.owner, { v: 1, ...state, session: session.toJSON() });
  // The agent gets its own fee payer: an ordinary testnet account with test XLM and no rights over the treasury.
  const payer = await throwawayAccount();
  const research = session.state.agents.find((a) => a.ruleId === rules.research);
  const agentState = { v: 1, account: session.account, agentPolicy: session.policy, feePayer: payer.secret(), agents: [research] };
  writePrivate(paths.agent, { v: 1, network: 'testnet', ruleId: research.ruleId, shops: [shop], session: agentState, createdAt: new Date().toISOString() });
  say(`\nTreasury ${session.account}`);
  say(`Agent "${research.name}" (rule ${research.ruleId}) may pay ${research.recipients.join(', ')}; shops: ${shop}`);
  say(`Agent file: ${paths.agent}\nOwner file: ${paths.owner} (the MCP server never reads it)`);
  say('\nSettings for Claude Desktop or Claude Code (printed only, nothing is changed):');
  say('  node integrations/mcp-budget/client-config.mjs desktop --testnet\n  node integrations/mcp-budget/client-config.mjs code --testnet');
}

async function status() {
  const { s } = ownerSession();
  for (const a of s.state.agents) {
    const st = await readAgentState(s.client, s.policy, s.account, a.ruleId);
    say(`${a.name.padEnd(11)} rule ${a.ruleId}: $${(st.agent.dailyLimitUsd - st.agent.spentUsd24h).toFixed(2)} of $${Number(st.agent.dailyLimitUsd).toFixed(2)} left${st.agent.revoked ? ', revoked' : ''}`);
    if (a === s.state.agents.at(-1)) say(`shared      $${(st.pool.limitUsd - st.pool.spentUsd24h).toFixed(2)} of $${Number(st.pool.limitUsd).toFixed(2)} left${st.suspended ? ', ALL AGENTS SUSPENDED' : ''}`);
  }
  say(`treasury    ${await s.balance('USDC')} USDC, ${await s.balance('XLM')} XLM  (${s.account})`);
  pending();
}

function pending() {
  const open = listJson(paths.approvals).map(request).filter((r) => !r.result);
  if (!open.length) return say('No request waits for you.');
  for (const { request: q } of open) say(`${q.id}  ${q.amount} ${q.symbol} to ${q.to}  from ${q.agent}, ${new Date(q.createdAt).toISOString()}\n              agent's reason: ${JSON.stringify(q.reason)}`);
}

async function approve(id) {
  assertPerson();
  const r = request(id), q = r.request;
  if (r.result) throw new Error(`Request ${id} was already answered: ${r.result.status}.`);
  const { s } = ownerSession();
  if (q.account !== s.account) throw new Error('This request is for another treasury.');
  const offer = await readPaymentRequired(await fetch(q.x402, { cache: 'no-store' }), s.contracts);
  const same = offer.requirement.payTo === q.to && String(offer.requirement.amount) === q.units && offer.requirement.asset === q.token;
  say(`Agent       ${q.agent} (rule ${q.ruleId})\nPays        ${q.amount} ${q.symbol}\nTo          ${q.to}\nFor         ${q.x402}${r.description ? `\n            ${r.description}` : ''}`);
  say(`The agent's words, unchecked: ${JSON.stringify(q.reason)}`);
  if (r.alreadyBought) say(`NOTE        this agent already has this data, bought ${r.alreadyBought.at} (${r.alreadyBought.paidBy}). Approving buys it again.`);
  say(`The seller now asks ${offer.amount} ${offer.symbol} to ${offer.requirement.payTo}${same ? ': the same terms.' : ': DIFFERENT terms. Nothing can be paid.'}`);
  if (!same) { answer(id, { status: 'declined', message: 'The seller changed its terms after the request.' }); return say('Declined: the seller changed its terms.'); }
  say('Approving signs this one transfer with both owner keys. It changes no limit and grants nothing else.');
  if (!(await confirmYes('Type yes to approve: '))) return say('Not approved. The request still waits.');
  answer(id, { status: 'paying' });
  let trace = null;
  try {
    const p = await payX402(s, q.x402, { by: 'owner', approved: q, onStep: (step, _d, t) => { if (step === 'signed') trace = t; } });
    if (p.outcome === 'paid') { const { payment: _x, ...data } = p.data ?? {}; answer(id, { status: 'paid', hash: p.hash, data }); return say(`Paid: ${EXPLORER}${p.hash}`); }
    answer(id, { status: trace ? 'unknown' : 'failed', trace, message: p.message ?? p.outcome });
    say(trace ? `The outcome is not known (${p.outcome}). Check it later with: owner.mjs check ${id}` : `Not paid: ${p.name ?? p.outcome}`);
  } catch (e) {
    answer(id, { status: trace ? 'unknown' : 'failed', trace, message: String(e.message ?? e).slice(0, 200) });
    say(trace ? `Signed, but the outcome is not known. Do not approve again. Check later with: owner.mjs check ${id}` : `Not paid: ${e.message}`);
  }
}

async function check(id) {
  const r = request(id);
  if (r.result?.status !== 'unknown') return say(`Request ${id}: ${r.result?.status ?? 'waiting'}.`);
  const { s } = ownerSession(), f = await findTransfer(s, r.result.trace);
  if (f.state === 'paid') { answer(id, { status: 'paid', hash: f.hash, data: null, message: 'paid, but the seller did not deliver the data' }); return say(`Paid on the ledger: ${EXPLORER}${f.hash}. The data was not delivered.`); }
  if (f.state === 'not-paid') { answer(id, { status: 'failed', message: 'the signature expired; nothing was paid' }); return say('Nothing was paid; the signature has expired.'); }
  say(`Still open: ${f.why}. Check again in a minute.`);
}

async function emergency(what) {
  const { s } = ownerSession();
  if (what === 'revoke') { const a = s.state.agents.find((x) => x.ruleId === Number(args[0])); if (!a) throw new Error(`Give the rule id of the agent: ${s.state.agents.map((x) => `${x.name} ${x.ruleId}`).join(', ')}`); say(`Revoked ${a.name}: ${EXPLORER}${(await s.revoke(a.ruleId)).hash}`); return; }
  say(`${what}: ${EXPLORER}${(await (what === 'suspend' ? s.suspend() : s.resume())).hash}`);
}

const RUN = { setup, status, pending, approve: () => approve(args[0]), decline: () => { const r = request(args[0]); if (r.result) throw new Error(`Already answered: ${r.result.status}`); answer(args[0], { status: 'declined', message: args.slice(1).join(' ') || 'The owner declined.' }); say('Declined.'); }, check: () => check(args[0]), suspend: () => emergency('suspend'), resume: () => emergency('resume'), revoke: () => emergency('revoke') };
if (!Object.hasOwn(RUN, cmd ?? '')) { say('Commands: setup, status, pending, approve <id>, decline <id> [reason], check <id>, suspend, resume, revoke <rule id>'); process.exit(cmd ? 2 : 0); }
try { await RUN[cmd](); } catch (e) { console.error(String(e.message ?? e)); process.exitCode = 1; }
