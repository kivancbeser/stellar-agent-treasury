#!/usr/bin/env node
// Rolling-window and next-day measurement of agent-policy v7 and the EXPERIMENTAL v8 on Stellar TESTNET.
// It needs real time: 24 hours must pass between two steps, so it runs in separate commands and keeps its state in a file.
//
//   node scripts/measure-v8-day.mjs plan                          prints every transaction and the expected fees. Sends nothing.
//   E2E_TESTNET_WRITE=1 node scripts/measure-v8-day.mjs start     fresh accounts: fill the shared budget and record refusals
//   node scripts/measure-v8-day.mjs status                        read-only: budgets, records, time left
//   E2E_TESTNET_WRITE=1 node scripts/measure-v8-day.mjs mid       8 to 23 h after start: one payment per account, still refused above the budget
//   node scripts/measure-v8-day.mjs observe                       read-only: start it up to 10 minutes before the first payments turn 24 h old.
//                                                                 It watches the payments, made seconds apart, leave the window one by one
//   E2E_TESTNET_WRITE=1 node scripts/measure-v8-day.mjs finish    after 24 h 5 min: old spending left the window, newer spending did not
//
// Throwaway accounts, Friendbot funds. Their keys are needed on the next day, so the state file is written outside the
// repository (~/.hpq-measure/v8-day.json, mode 600). Delete it after `finish`. The result without keys goes to docs/.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { AgentSession, AGENT_TESTNET, SESSION_TESTNET, createClient } from '../sdk/src/index.js';
import { buildInfo } from './version.mjs';

const SHOP = 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA';
const DIR = process.env.HPQ_MEASURE_DIR ?? `${homedir()}/.hpq-measure`, STATE = `${DIR}/v8-day.json`, OUT = new URL('../docs/full-orbit/measure-v8-day.json', import.meta.url);
export const HOUR = 3600, DAY = 24 * HOUR, MARGIN = 300;
export const VERSIONS = { v7: AGENT_TESTNET.agentPolicy, v8: AGENT_TESTNET.agentPolicyV8 };
// Both agents may spend 3 XLM; together at most 4. Amounts are exact multiples, so every refusal has one cause.
export const DESIGN = { perVersion: 2, pay: '1', ownXlm: 3, poolXlm: 4, agents: ['measure-a', 'measure-b'] };
// Medians charged on testnet on 2026-12-19 (docs/v030/bench-v8-testnet.json), in stroops. `setup` was not measured there.
const FEES = { v7: { install1: 2_526_594, install2: 1_826_181, first: 5_676_711, second: 5_252_055, later: 726_206, day: 400_000 }, v8: { install1: 4_036_976, install2: 3_431_969, first: 1_808_451, second: 1_369_272, later: 22_037, day: 250_000 } };

/** What each phase sends, per version and account. The refusals are simulated only and cost nothing. */
export function plan({ perVersion = DESIGN.perVersion } = {}) {
  const phases = {
    start: ['Friendbot funds one throwaway fee payer', 'create the account', 'move 20 test XLM into it', 'add the emergency rule', 'add agent A', 'add agent B', 'A pays 1 XLM', 'A pays 1 XLM', 'B pays 1 XLM', 'B pays 1 XLM', 'A asks for 1 XLM more: expect refusal, not sent'],
    mid: ['A asks for 1 XLM: expect refusal, not sent', 'the owner pays 1 XLM: expect success, budget unchanged'],
    finish: ['A pays 1 XLM: expect success, the old spending has left the window', 'replace agent B', 'the new agent pays 1 XLM: expect the shared budget to keep A\'s payment'],
  };
  const sent = (l) => l.filter((x) => !x.includes('not sent') && !x.startsWith('Friendbot')).length + (l.some((x) => x.startsWith('replace')) ? 1 : 0); // a replacement is two transactions
  const fee = Object.fromEntries(Object.entries(FEES).map(([v, f]) => [v, f.install1 + 2 * f.install2 + f.first + f.second + 2 * f.later + 2 * f.day + 4_000_000])); // 0.4 XLM allowance for the unmeasured set-up steps
  const total = Object.values(fee).reduce((a, b) => a + b, 0) * perVersion;
  return { accounts: perVersion * 2, transactions: Object.values(phases).reduce((n, l) => n + sent(l), 0) * perVersion * 2, phases, estimatedFeeXlm: { perAccount: Object.fromEntries(Object.entries(fee).map(([k, v]) => [k, Number((v / 1e7).toFixed(2))])), total: Number((total / 1e7).toFixed(2)) }, paidBy: 'Friendbot test XLM. Test funds have no value.', waits: 'start, then mid 8 to 23 hours later, then finish at least 24 h 5 min after the last payment of start' };
}
/** Which phase may run now. `at` and `now` in seconds. */
export function due(state, now) {
  if (!state) return { next: 'start', ready: true };
  if (state.finish) return { next: null, ready: false };
  const age = now - state.lastPaidAt;
  if (age >= DAY + MARGIN) return { next: 'finish', ready: true, missed: state.mid ? null : 'mid' };
  if (!state.mid) return { next: 'mid', ready: age >= 8 * HOUR && age < 23 * HOUR, inSeconds: Math.max(0, 8 * HOUR - age) };
  return { next: 'finish', ready: false, inSeconds: DAY + MARGIN - age };
}

const load = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null);
const save = (s) => { mkdirSync(DIR, { recursive: true, mode: 0o700 }); writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 }); chmodSync(STATE, 0o600); };
/** The public record: the session state holds keys, so only named fields are copied. */
export const publicRecord = (s) => ({ network: 'Stellar testnet', source: s.source, started: s.started, mid: s.mid ?? null, missed: s.finish ? ['mid', 'observed'].filter((k) => !s[k]) : [], finish: s.finish ?? null, observed: s.observed ?? null, design: DESIGN, contracts: VERSIONS, unit: 'stroops charged, read back from the ledger',
  accounts: s.accounts.map((a) => ({ version: a.version, account: a.session.account, steps: a.steps, checks: a.checks, error: a.error ?? null, retried: a.retried ?? [] })) });
const write = (s) => { save(s); mkdirSync(new URL('.', OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify(publicRecord(s), null, 2) + '\n'); };
const now = () => Math.floor(Date.now() / 1000);

async function charged(server, hash) { const r = await server.getTransaction(hash); return { fee: Number(r.resultXdr.feeCharged()), at: Number(r.createdAt) }; }
export function tools(a, s) {
  const step = async (phase, name, r) => { if (!r.hash || (r.outcome && r.outcome !== 'confirmed')) throw new Error(`${a.version} ${name}: ${r.outcome} ${r.name ?? r.message ?? ''}`); const c = await charged(s.client.server, r.hash); a.steps.push({ phase, name, hash: r.hash, ...c }); a.session = s.toJSON(); console.log(a.version, phase, name.padEnd(28), c.fee); return c; };
  const check = (phase, name, ok, detail) => { a.checks.push({ phase, name, ok: !!ok, detail, at: new Date().toISOString() }); console.log(ok ? 'ok  ' : 'FAIL', a.version, name, detail ?? ''); };
  const refused = async (phase, ruleId, want, name) => { const r = await s.agentPay(ruleId, { to: SHOP, amount: DESIGN.pay }); if (r.outcome === 'confirmed') await step(phase, `UNEXPECTED payment: ${name}`, r); check(phase, name, r.outcome === 'refused' && r.name === want, r.name ?? r.outcome); };
  const spent = async (ruleId) => { const x = await s.readAgent(ruleId); return { pool: Number(x.pool.spentUsd24h), own: Number(x.agent.spentUsd24h), historyAvailable: x.historyAvailable }; };
  return { step, check, refused, spent };
}

async function start() {
  if (load()) throw new Error(`A measurement is already open (${STATE}). Run finish, or move that file away.`);
  const b = buildInfo(), st = { source: { version: b.version, commit: b.commit, modified: b.modified }, started: new Date().toISOString(), lastPaidAt: 0, accounts: [] };
  const price = async (s) => { const { xdr } = await import('@stellar/stellar-sdk'); return Number((await s.client.view(SESSION_TESTNET.reflector, 'lastprice', [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol('XLM')])])).price) / 1e14; };
  for (let i = 0; i < DESIGN.perVersion; i++) for (const [version, agentPolicy] of Object.entries(VERSIONS)) {
    const s = new AgentSession({ contracts: { ...SESSION_TESTNET, ...AGENT_TESTNET, agentPolicy } }), a = { version, session: s.toJSON(), steps: [], checks: [] }, t = tools(a, s); st.accounts.push(a);
    try {
      const made = await s.create({ startXlm: 20 }); await t.step('start', 'create', { hash: made.deployHash }); await t.step('start', 'fund', { hash: made.fundHash }); save(st);
      await t.step('start', 'emergency rule', await s.enableEmergency());
      // Budgets are in USD: 3.5 and 4.5 payments of 1 XLM at today's price, so a small price move cannot change the answers.
      const p = await price(s), f = (n) => (n * p).toFixed(5), limits = { symbols: ['XLM'], maxPerTxUnits: 1, maxPerTxUsd: f(2), dailyLimitUsd: f(DESIGN.ownXlm + 0.5), poolLimitUsd: f(DESIGN.poolXlm + 0.5), recipients: [SHOP], lifetimeSeconds: 3 * DAY };
      a.limits = limits; a.ids = [];
      for (const n of DESIGN.agents) { const x = await s.addAgent(n, limits); a.ids.push(x.ruleId); await t.step('start', `add ${n}`, x); save(st); }
      for (const [k, n] of [[0, 'first payment'], [0, 'later payment'], [1, 'second agent, first payment'], [1, 'second agent, later payment']]) { const c = await t.step('start', n, await s.agentPay(a.ids[k], { to: SHOP, amount: DESIGN.pay })); st.lastPaidAt = Math.max(st.lastPaidAt, c.at); a.lastPaidAt = c.at; save(st); }
      await t.refused('start', a.ids[0], 'PoolLimitExceeded', 'A is refused by the shared budget although its own budget has room');
    } catch (e) { a.error = `start: ${String(e.message).slice(0, 240)}`; console.error(a.version, a.error); }
    write(st);
  }
}
/** Read-only. The four payments of one account are seconds apart, so their allowance must come back in steps, not at once. */
export function steps(samples) { const out = []; for (const x of samples) if (!out.length || out.at(-1).pool !== x.pool || out.at(-1).own !== x.own) out.push(x); return out; }
async function observe() {
  const st = load(); if (!st) throw new Error('Nothing started.');
  const paid = (a) => a.steps.filter((x) => x.phase === 'start' && /payment/.test(x.name)).map((x) => x.at), list = st.accounts.filter((a) => !a.error), from = Math.min(...list.flatMap(paid)) + DAY, to = Math.max(...list.flatMap(paid)) + DAY + 30;
  if (now() < from - 600 || now() > to) throw new Error(`Run this between ${new Date((from - 600) * 1000).toISOString()} and ${new Date(from * 1000).toISOString()}.`);
  const seen = new Map(list.map((a) => [a, []])); console.log(`watching until ${new Date(to * 1000).toISOString()}, nothing is sent`);
  while (now() < to) {
    await Promise.all(list.filter((a) => now() > Math.min(...paid(a)) + DAY - 20 && now() < Math.max(...paid(a)) + DAY + 25).map(async (a) => { try { const x = await new AgentSession({ state: a.session }).readAgent(a.ids[0]); seen.get(a).push({ at: new Date().toISOString(), pool: Number(x.pool.spentUsd24h), own: Number(x.agent.spentUsd24h) }); } catch (e) { console.error(a.version, String(e.message).slice(0, 80)); } }));
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  st.observed = list.map((a) => ({ version: a.version, account: a.session.account, paidAt: paid(a).map((t) => new Date(t * 1000).toISOString()), samples: seen.get(a).length, steps: steps(seen.get(a)) })); write(st);
  for (const o of st.observed) console.log(o.version, o.samples, 'reads', o.steps.map((x) => `$${x.pool}/$${x.own}`).join(' -> '));
}
/** Accounts whose finish failed on its first read: nothing was sent or checked, so the same step may run again. */
export const unfinished = (st) => st.accounts.filter((a) => a.error?.startsWith('finish: ') && !a.steps.some((x) => x.phase === 'finish') && !a.checks.some((x) => x.phase === 'finish'));
async function phase(name) {
  const st = load(); if (!st) throw new Error('Nothing started.');
  const again = name === 'finish' && st.finish ? unfinished(st) : [];
  if (again.length) { for (const a of again) { (a.retried ??= []).push({ error: a.error, at: new Date().toISOString() }); delete a.error; } delete st.finish; write(st); }
  const d = due(st, now()); if (d.next !== name || !d.ready) throw new Error(`Not now. Next: ${d.next ?? 'nothing'}${d.inSeconds ? ` in ${(d.inSeconds / HOUR).toFixed(1)} h` : ''}`);
  for (const a of again.length ? again : st.accounts.filter((x) => !x.error)) {
    const s = new AgentSession({ state: a.session }), t = tools(a, s);
    try {
      if (name === 'mid') {
        const before = await t.spent(a.ids[0]); t.check(name, 'the spending record is still there', before.historyAvailable && before.pool > 0, `${before.pool} USD`);
        await t.refused(name, a.ids[0], 'PoolLimitExceeded', 'the shared budget is still used up hours later');
        await t.step(name, 'owner payment', await s.approve(s.requestApproval({ ruleId: a.ids[0], to: SHOP, amount: DESIGN.pay, reason: 'measurement' })));
        const after = await t.spent(a.ids[0]); t.check(name, 'an owner payment does not change the agents\' budget', after.pool === before.pool, `${before.pool} -> ${after.pool}`);
      } else {
        const before = await t.spent(a.ids[0]); t.check(name, 'spending older than 24 hours no longer counts', before.pool === 0 && before.own === 0 && before.historyAvailable, JSON.stringify(before));
        await t.step(name, 'first payment, next day', await s.agentPay(a.ids[0], { to: SHOP, amount: DESIGN.pay }));
        const paid = await t.spent(a.ids[0]); t.check(name, 'the new payment counts', paid.pool > 0 && paid.own > 0, JSON.stringify(paid));
        const r = await s.replaceAgent(a.ids[1], 'measure-c', a.limits); await t.step(name, 'remove agent B', { hash: r.removedHash }); await t.step(name, 'add agent C', r);
        const kept = await t.spent(r.ruleId); t.check(name, 'replacing an agent does not reset the shared budget', kept.pool === paid.pool && kept.own === 0, JSON.stringify(kept));
        await t.step(name, 'new agent, first payment', await s.agentPay(r.ruleId, { to: SHOP, amount: DESIGN.pay }));
      }
    } catch (e) { a.error = `${name}: ${String(e.message).slice(0, 240)}`; console.error(a.version, a.error); }
    a.session = s.toJSON(); write(st);
  }
  st[name] = new Date().toISOString(); write(st);
  const bad = st.accounts.filter((a) => a.error || a.checks.some((c) => !c.ok)).length; console.log(bad ? `${bad} account(s) with problems, see the record` : 'all checks passed'); process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2] ?? 'plan';
  if (cmd === 'plan') console.log(JSON.stringify(plan(), null, 2));
  else if (cmd === 'status') {
    const st = load(); console.log(JSON.stringify(due(st, now())));
    for (const a of st?.accounts ?? []) { const c = createClient({ readSource: SHOP }), s = new AgentSession({ client: c, state: a.session }); console.log(a.version, a.session.account, a.error ?? JSON.stringify(a.ids ? await s.readAgent(a.ids[0]).then((x) => x.pool) : null)); }
  } else if (cmd === 'observe') await observe();
  else if (!['start', 'mid', 'finish'].includes(cmd)) { console.error('plan | start | status | mid | observe | finish'); process.exit(2); }
  else if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
  else await (cmd === 'start' ? start() : phase(cmd));
}
