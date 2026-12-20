#!/usr/bin/env node
// Two payments of different age on Stellar TESTNET: the older one leaves the 24 hour window, the younger one still counts.
// Separate accounts, so the measurement of measure-v8-day.mjs is not touched.
//   node scripts/measure-stagger.mjs plan                         prints the steps. Sends nothing
//   E2E_TESTNET_WRITE=1 node scripts/measure-stagger.mjs start    T0: agent A pays 1 XLM
//   E2E_TESTNET_WRITE=1 node scripts/measure-stagger.mjs second   T0 + 2 h to 20 h (T1): A and B pay 1 XLM each, then both budgets are full
//   E2E_TESTNET_WRITE=1 node scripts/measure-stagger.mjs finish   T0 + 24 h 5 min, but before T1 + 23 h 50 min: exactly one payment is free again
// Keys are kept in ~/.hpq-measure/stagger.json (mode 600), outside the repository.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { AgentSession, AGENT_TESTNET, SESSION_TESTNET } from '../sdk/src/index.js';
import { DAY, HOUR, MARGIN, VERSIONS, tools } from './measure-v8-day.mjs';

const SHOP = 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA', DIR = `${homedir()}/.hpq-measure`, STATE = `${DIR}/stagger.json`, OUT = new URL('../docs/full-orbit/measure-stagger.json', import.meta.url);
export const PLAN = { accounts: 2, transactions: 16, estimatedFeeXlm: 4, ownPayments: 2, sharedPayments: 3, paidBy: 'Friendbot test XLM. Test funds have no value.',
  start: ['create', 'fund with 10 test XLM', 'add agent A', 'add agent B', 'A pays 1'], second: ['A pays 1', 'B pays 1', 'A is refused by its own budget, not sent', 'B is refused by the shared budget, not sent'], finish: ['budgets read: one payment free for A, one in the shared budget', 'A pays 1', 'A is refused again, not sent', 'B is refused by the shared budget, not sent'] };
/** Times in seconds. The last step needs T0 outside the window and T1 inside it. */
export function dueStagger(st, now) {
  if (!st || st.t0 == null) return { next: 'start', ready: true }; if (st.finish) return { next: null, ready: false };
  if (!st.second) return { next: 'second', ready: now >= st.t0 + 2 * HOUR && now <= st.t0 + 20 * HOUR, from: st.t0 + 2 * HOUR, to: st.t0 + 20 * HOUR };
  return { next: 'finish', ready: now >= st.t0 + DAY + MARGIN && now <= st.t1 + DAY - 600, from: st.t0 + DAY + MARGIN, to: st.t1 + DAY - 600 };
}
const load = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null), now = () => Math.floor(Date.now() / 1000);
function save(st) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 }); writeFileSync(STATE, JSON.stringify(st, null, 2), { mode: 0o600 }); chmodSync(STATE, 0o600);
  writeFileSync(OUT, JSON.stringify({ network: 'Stellar testnet', plan: PLAN, t0: st.t0, t1: st.t1 ?? null, finish: st.finish ?? null, accounts: st.accounts.map((a) => ({ version: a.version, account: a.session?.account ?? null, steps: a.steps, budgets: a.budgets ?? [], checks: a.checks, error: a.error ?? null })) }, null, 2) + '\n');
}
async function go(name) {
  const st = load() ?? { accounts: Object.keys(VERSIONS).map((version) => ({ version, steps: [], checks: [] })) }, d = dueStagger(load(), now());
  if (d.next !== name || !d.ready) throw new Error(`Not now. Next: ${d.next ?? 'nothing'}${d.from ? `, ${new Date(d.from * 1000).toISOString()} to ${new Date(d.to * 1000).toISOString()}` : ''}`);
  if (name === 'start') for (const a of st.accounts) delete a.error; // a start that stopped half way continues with the same accounts
  for (const a of st.accounts.filter((x) => !x.error)) {
    const s = a.session ? new AgentSession({ state: a.session }) : new AgentSession({ contracts: { ...SESSION_TESTNET, ...AGENT_TESTNET, agentPolicy: VERSIONS[a.version] } }); a.session = s.toJSON(); const t = tools(a, s);
    // The budgets of both agents and the price, read from the contracts and the oracle. Recorded before and after every step, never computed.
    const price = async () => { const { xdr } = await import('@stellar/stellar-sdk'); const r = await s.client.view(SESSION_TESTNET.reflector, 'lastprice', [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol('XLM')])]); return { xlmUsd: Number(r.price) / 1e14, priceTime: Number(r.timestamp) }; };
    const snap = async (label) => { const [x, y] = await Promise.all(a.ids.map((id) => s.readAgent(id))), l = await s.client.server.getLatestLedger(); (a.budgets ??= []).push({ phase: name, label, readAt: new Date().toISOString(), latestLedger: l.sequence, ...await price(), historyAvailable: x.historyAvailable && y.historyAvailable, A: x.agent, B: y.agent, shared: x.pool }); };
    const pay = async (k, what) => { await snap(`before: ${what}`); const at = (await t.step(name, what, await s.agentPay(a.ids[k], { to: SHOP, amount: '1' }))).at; await snap(`after: ${what}`); return at; };
    try {
      if (name === 'start') {
        const done = (n) => a.steps.some((x) => x.name === n);
        if (!done('create')) { const made = await s.create({ startXlm: 10 }); await t.step(name, 'create', { hash: made.deployHash }); await t.step(name, 'fund', { hash: made.fundHash }); save(st); }
        const { xdr } = await import('@stellar/stellar-sdk'), p = Number((await s.client.view(SESSION_TESTNET.reflector, 'lastprice', [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol('XLM')])])).price) / 1e14, f = (n) => (n * p).toFixed(5);
        // Unit limits decide the agent's own budget, so a price move cannot change that answer. The shared one has half a payment of room.
        const limits = { symbols: ['XLM'], maxPerTxUnits: 1, dailyUnits: PLAN.ownPayments, maxPerTxUsd: f(2), dailyLimitUsd: f(3), poolLimitUsd: f(PLAN.sharedPayments + 0.5), recipients: [SHOP], lifetimeSeconds: 3 * DAY };
        a.ids ??= []; for (const n of ['stagger-a', 'stagger-b']) { if (done(`add ${n}`)) continue; const x = await s.addAgent(n, limits); a.ids.push(x.ruleId); await t.step(name, `add ${n}`, x); save(st); }
        if (!done('A pays at T0')) a.t0 = await pay(0, 'A pays at T0');
      } else if (name === 'second') {
        const at = await pay(0, 'A pays at T1'); st.t1 = Math.min(st.t1 ?? Infinity, at); await pay(1, 'B pays at T1');
        await t.refused(name, a.ids[0], 'AgentUnitLimitExceeded', 'A used its own budget'); await t.refused(name, a.ids[1], 'PoolLimitExceeded', 'the shared budget is used up, B still has its own'); await snap('after both refusals');
      } else {
        await snap('at the start of finish, before any payment'); const before = await t.spent(a.ids[0]); t.check(name, 'the payment of T0 is gone, those of T1 count', before.historyAvailable && before.own > 0 && before.pool > before.own * 1.5, JSON.stringify(before));
        await pay(0, 'A pays again'); await t.refused(name, a.ids[0], 'AgentUnitLimitExceeded', 'only one payment was free for A'); await t.refused(name, a.ids[1], 'PoolLimitExceeded', 'only one payment was free in the shared budget'); await snap('at the end');
      }
    } catch (e) { a.error = `${name}: ${String(e.message).slice(0, 240)}`; console.error(a.version, a.error); }
    a.session = s.toJSON(); save(st);
  }
  if (name === 'start' && st.accounts.every((a) => a.t0)) st.t0 = Math.max(...st.accounts.map((a) => a.t0)); // the later of the two, so both have left the window at finish
  st[name] = new Date().toISOString(); save(st); process.exitCode = st.accounts.some((a) => a.error || a.checks.some((c) => !c.ok)) ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2] ?? 'plan';
  if (cmd === 'plan') console.log(JSON.stringify({ ...PLAN, due: dueStagger(load(), now()) }, null, 2));
  else if (!['start', 'second', 'finish'].includes(cmd)) { console.error('plan | start | second | finish'); process.exit(2); }
  else if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
  else await go(cmd);
}
