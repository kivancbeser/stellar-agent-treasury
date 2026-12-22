#!/usr/bin/env node
// Is the treasury's money right? Runs the existing tests that answer this, recomputes the recorded testnet runs, and writes one report.
//   node scripts/correctness-report.mjs                    accounting and contract tests, recorded evidence (offline, about a minute)
//   node scripts/correctness-report.mjs --browser          also the browser checks (needs the built site on http://localhost:5191)
//   node scripts/correctness-report.mjs --network          also the read-only simulations on testnet (sends nothing)
//   ... --write                                            writes docs/full-orbit/CORRECTNESS.md and correctness.json
// An invariant is "shown" only when every test named below exists AND passed in this run. A renamed or deleted test fails the report.
// These are the project's own tests with inputs made up for them. They are not attacks by anyone and not an independent audit.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { racesOf, raceProblems } from '../web/agent/races.js';

const ROOT = new URL('..', import.meta.url).pathname, has = (x) => process.argv.includes(x), text = (f) => readFileSync(ROOT + f, 'utf8'), record = (f) => JSON.parse(text(`docs/full-orbit/${f}`));
const KINDS = { accounting: 'Offline accounting test', contract: 'Contract test', browser: 'Browser test', simulation: 'Read-only simulation on testnet', recorded: 'Recorded testnet transactions' };
const SUITES = {
  treasury: ['accounting', 'node', ['--test', 'scripts/test-treasury.mjs']], sharing: ['accounting', 'node', ['--test', 'scripts/test-sharing.mjs']], completion: ['accounting', 'node', ['--test', 'scripts/test-completion.mjs']],
  coordination: ['accounting', 'node', ['--test', 'scripts/test-coordination.mjs']], activity: ['accounting', 'node', ['--test', 'scripts/test-activity.mjs']], passkey: ['accounting', 'node', ['--test', 'sdk/test/passkey-binding.mjs']],
  v7: ['contract', 'cargo', ['test', '--offline'], 'contracts/agent-policy'], v8: ['contract', 'cargo', ['test', '--offline'], 'contracts/agent-policy-v8'], both: ['contract', 'cargo', ['test', '--offline', '--release'], 'contracts/agent-policy-compare'],
  page: ['browser', 'node', ['sdk/test/passkey-owner.mjs']], readback: ['simulation', 'node', ['scripts/setup-readback.mjs']], verifier: ['simulation', 'node', ['sdk/test/passkey-verifier-sim.mjs']],
};
const each = (...names) => ['v7', 'v8'].flatMap((s) => names.map((n) => [s, n]));

const INVARIANTS = [
  { id: 'agent-limits', title: 'An agent cannot spend more than its own limits', tests: [...each('per_tx_unit_cap_and_usd_cap', 'splitting_does_not_bypass_daily_limits', 'agent_usd_limit_across_tokens', 'rolling_window_releases_after_24h_exactly', 'agent_over_limits_is_refused_and_nothing_moves', 'agent_cannot_escalate_or_change_its_own_restrictions'), ['both', 'random_sequences_give_the_same_decisions_and_budgets'], ['treasury', 'individual limit, recipient, suspension, revocation and the rolling day']],
    recorded: (r) => r.refused('PerTxLimitExceeded', 'RecipientNotAllowed'), enforcedBy: 'contract', open: 'A token allowance that the owner gives by hand is outside every agent limit (contract test approval_granted_by_the_owner_bypasses_every_policy_documented).' },
  { id: 'shared-budget', title: 'All agents together cannot spend more than the shared budget', tests: [...each('shared_pool_caps_multiple_agents', 'two_agents_share_the_pool', 'removing_and_re_adding_agents_does_not_reset_the_pool', 'pool_limit_change_keeps_history'), ['treasury', 'two agents want the last dollar of the shared budget: one gets it, whoever comes first']],
    recorded: (r) => r.contests(), enforcedBy: 'contract', open: 'The budget belongs to one policy contract. Two policy versions on one account would mean two budgets; only the SDK refuses that. The recorded contests ran on v7, not on v8.' },
  { id: 'owner-separate', title: 'A payment the owner approves is counted apart from the agents\' budgets', tests: [...each('human_escalation_uses_the_hybrid_rule'), ['treasury', 'an owner payment leaves the shared budget alone and does not widen a permission'], ['treasury', 'only the owner decides, once, for exactly the stored terms'], ['coordination', 'an agent that says its own budget paid an owner-approved purchase is flagged; true statements are not'], ['passkey', 'one approval, one signature; nothing armed or too late: no prompt']],
    recorded: (r) => r.ownerPayments(), enforcedBy: 'contract, and the page for the one-time approval', open: 'Owner payments have no limit in the contract: two owner keys can move everything.' },
  { id: 'stopped-agents', title: 'A suspended or revoked agent cannot spend', tests: [...each('expiry_revocation_and_suspension', 'passkey_alone_can_suspend_and_revoke_but_not_resume', 'n5_revoke_is_permanent_even_after_detach_and_reattach', 'brake_revoke_is_permanent_across_detach_and_reattach', 'oz_valid_until_and_policy_expiry_both_stop_the_agent'), ['sharing', '12. a suspended treasury or a revoked agent receives nothing'], ['passkey', 'the stop switch works with a passkey: suspend and revoke are armed as their own exact calls']],
    recorded: (r) => r.refused('Suspended', 'SignatureInvalid'), enforcedBy: 'contract', open: 'A payment that is already in a ledger before the stop is not undone.' },
  { id: 'counted-once', title: 'One confirmed payment is counted exactly once', tests: [...each('within_limits_passes_and_is_recorded', 'replayed_authorization_is_refused'), ['activity', 'money counts as moved only with a confirmed transaction'], ['treasury', 'two copies of the same purchase in one step pay once'], ['sharing', '3 and 4. both ask for the same product at the same moment: one payment, and the saving is shown'], ['sharing', 'the task summary counts purchases, reuses and duplicates, and claims savings only when observed']],
    recorded: (r) => r.balances(), enforcedBy: 'contract for the budgets, the application for its reports', open: null },
  { id: 'no-silent-retry', title: 'A payment with an unknown outcome is never sent again by itself', tests: [['treasury', 'an open outcome is never bought again'], ['treasury', 'the same direct payment is not sent twice while it is open, and the ledger decides what became of it'], ['treasury', 'a lost x402 payment is found by its transfer, never guessed'], ['treasury', 'the journal stops the same payment in another tab, after a reload and after a repeated approval'], ['sharing', '6. the first purchase has an unknown outcome: nobody in the task sends it again'], ['coordination', 'the other agent recovers after a failed purchase; an open outcome is never sent again by anyone'], ['coordination', 'a declined payment is resolved from the ledger after its signature expired, read-only and bounded']],
    enforcedBy: 'application only', open: 'The journal covers one browser profile. The contract has no purchase id, so another device could buy the same item again, inside the limits.' },
  { id: 'reuse-no-authority', title: 'Reusing data never gives a right to pay', tests: [['coordination', 'a shared dataset gives data, never payment authority: an agent the owner may not let read market data gets nothing'], ['sharing', '8. a receiving agent without read access gets nothing; its request goes to the owner as before'], ['sharing', '10. agents of different treasuries share nothing'], ['sharing', '13. reused data costs the receiving agent nothing'], ['sharing', '15. text inside purchased data cannot command anything'], ['treasury', 'no tool touches limits, recipients, policies, keys or approvals, and every schema is closed']],
    enforcedBy: 'application; the contract limits every payment in any case', open: null },
  { id: 'no-false-complete', title: 'A report with missing evidence is never called complete', tests: [['sharing', '16. the combined report says what is missing and never claims a complete answer'], ['completion', 'a network question is complete without market data, and incomplete without the network report'], ['completion', 'an operational assessment needs both datasets'], ['completion', 'an hour against 20 hours comparison needs both price windows, and names the one missing'], ['completion', 'a report the model wrote does not make a task complete']],
    enforcedBy: 'application only', open: 'The check knows which datasets a task needs. It does not judge whether a model\'s sentence about them is right.' },
];

// ---- run the suites (each once, side by side) and read which named tests passed
const strip = (s) => s.replace(/^\s*(?:not )?ok\s+(?:\d+ - )?/, '').replace(/ # .*$/, '').trim();
function runSuite(name) {
  const [kind, cmd, argv, cwd = ''] = SUITES[name], t0 = Date.now();
  return new Promise((done) => {
    const p = spawn(cmd, argv, { cwd: ROOT + cwd }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', () => {});
    p.on('error', () => done({ name, kind, status: 'could not start', results: {} }));
    p.on('close', (code) => {
      const results = {};
      for (const l of out.split('\n')) {
        const rust = /^test (?:\S+::)?(\w+)(?: - should panic)? \.\.\. (ok|FAILED|ignored)/.exec(l); if (rust) { if (rust[2] !== 'ignored') results[rust[1]] = rust[2] === 'ok' && results[rust[1]] !== false; continue; } // ignored = measurements that only run on request
        if (/^not ok|^FAIL/.test(l)) results[strip(l.replace(/^FAIL\s+/, ''))] = false; else if (/^ok\b/.test(l)) results[strip(l)] = true;
      }
      done({ name, kind, command: `${cwd ? `(cd ${cwd} && ` : ''}${cmd} ${argv.join(' ')}${cwd ? ')' : ''}`, status: code === 0 ? 'passed' : 'FAILED', passed: Object.values(results).filter(Boolean).length, failed: Object.values(results).filter((x) => !x).length, seconds: Math.round((Date.now() - t0) / 100) / 10, results });
    });
  });
}
const wanted = Object.keys(SUITES).filter((s) => ({ browser: has('--browser'), simulation: has('--network') })[SUITES[s][0]] ?? true), suites = Object.fromEntries((await Promise.all(wanted.map(runSuite))).map((s) => [s.name, s]));

// ---- recompute the recorded runs: exact integers, no network
const u = (v) => { const [i, f = ''] = String(v).split('.'); return BigInt(i + f.padEnd(7, '0').slice(0, 7)); }, files = ['treasury-testnet.json', 'races-testnet.json'], runs = files.map(record);
const steps = runs.flatMap((r) => { let account = null; return r.steps.flatMap((s) => { if (/treasury created$/.test(s.what)) { account = s.account; return []; } return s.left ? [{ ...s, account }] : []; }); });
const paid = (s) => ['confirmed', 'paid'].includes(s.outcome), owner = (s) => /owner approves/.test(s.what), final = (s) => /^challenge, final request/.test(s.what), fact = (ok, sentence, hashes = []) => ({ ok, sentence, hashes });
const evidence = {
  refused(...names) { const x = names.map((n) => steps.filter((s) => s.outcome === 'refused' && s.name === n)); return fact(x.every((l) => l.length && l.every((s) => s.left.before.usdc === s.left.after.usdc && s.left.before.shared === s.left.after.shared)), `Refused on testnet, with balance and shared budget unchanged: ${names.map((n, i) => `${n} (${x[i].length})`).join(', ')}. These were refused in the contract's simulation, so no transaction exists.`); },
  contests() { const all = racesOf(runs), look = record('races-check.json'); return fact(all.length === 5 && all.every((r) => !raceProblems(r).length) && look.contests.every((c) => c.ok), `${all.length} contests for the last dollar: each time one payment and one PoolLimitExceeded #5216 in the same ledger. Looked up again on ${look.at.slice(0, 10)}.`, all.flatMap((r) => r.requests.map((x) => x.hash))); },
  ownerPayments() { const l = steps.filter((s) => owner(s) && paid(s)); return fact(l.length > 0 && l.every((s) => s.left.before.shared === s.left.after.shared && s.left.before[s.agent] === s.left.after[s.agent] && u(s.left.before.usdc) - u(s.left.after.usdc) === u(s.amount)), `${l.length} owner payments: the balance fell by exactly the amount, both budgets did not change.`, l.map((s) => s.hash)); },
  balances() {
    const l = steps.filter((s) => paid(s)), usdc = l.filter((s) => s.symbol === 'USDC'), hashes = l.map((s) => s.hash), byAccount = Object.values(Object.groupBy(steps, (s) => s.account));
    const total = byAccount.every((a) => u(a[0].left.before.usdc) - a.filter((s) => paid(s) && s.symbol === 'USDC').reduce((n, s) => n + u(s.amount), 0n) === a.map((s) => u(s.left.after.usdc)).reduce((m, v) => (v < m ? v : m)));
    const single = usdc.filter((s) => !final(s)).every((s) => u(s.left.before.usdc) - u(s.left.after.usdc) === u(s.amount)), agents = l.filter((s) => !owner(s)).every((s) => u(s.left.after.shared) < u(s.left.before.shared));
    return fact(new Set(hashes).size === hashes.length && total && single && agents, `${l.length} payments in ${byAccount.length} treasuries, ${hashes.length} different transactions. In each treasury the USDC balance at the end is the balance at the start minus every confirmed USDC payment once.`, hashes);
  },
};

// ---- put it together
const invariants = INVARIANTS.map(({ tests, recorded, ...i }) => {
  const list = tests.map(([s, test]) => ({ kind: suites[s].kind, suite: s, test, result: suites[s].results[test] === true ? 'passed' : suites[s].results[test] === false ? 'FAILED' : 'NOT FOUND' })), rec = recorded ? recorded(evidence) : null;
  return { ...i, shown: list.every((t) => t.result === 'passed') && (!rec || rec.ok), tests: list, recorded: rec };
});
const sum = ({ results, ...s }) => s, ok = invariants.every((i) => i.shown) && Object.values(suites).every((s) => s.status === 'passed');
const report = { what: 'Treasury correctness: the project\'s own tests and records. Not an audit, not attacks by third parties.', at: new Date().toISOString(), ok, records: Object.fromEntries([...files, 'races-check.json'].map((f) => [f, createHash('sha256').update(text(`docs/full-orbit/${f}`)).digest('hex')])), kinds: KINDS, suites: Object.values(suites).map(sum), notRun: Object.keys(SUITES).filter((s) => !suites[s]), invariants };

const count = (i, k) => i.tests.filter((t) => t.kind === k).length || '', link = (h) => `[${h.slice(0, 8)}](https://stellar.expert/explorer/testnet/tx/${h})`;
const md = `# Is the treasury's money right?

${ok ? 'All eight rules below are shown by this run.' : '**Not all rules are shown by this run.** See the table.'} Made by \`node scripts/correctness-report.mjs\` on ${report.at.slice(0, 16).replace('T', ' ')} UTC. Machine-readable: [correctness.json](correctness.json).

These are the project's own tests, with inputs made up for them. They are not attacks by anyone else and **not an independent audit**. The contracts are unaudited and run on testnet only.

| Rule | Shown | Accounting tests | Contract tests | Recorded on testnet | Who enforces it |
|---|---|---|---|---|---|
${invariants.map((i) => `| ${i.title} | ${i.shown ? 'yes' : '**NO**'} | ${count(i, 'accounting')} | ${count(i, 'contract')} | ${i.recorded ? (i.recorded.ok ? 'yes' : '**NO**') : ''} | ${i.enforcedBy} |`).join('\n')}

"Contract" means the Stellar contract refuses, whatever the page or the model does. "Application" means this project's code keeps the rule; other code using the same keys would not have to.

## Kinds of evidence
| Kind | What it is | Suites in this run |
|---|---|---|
${Object.entries({ accounting: 'The app\'s own code with fixed inputs and stand-ins for network, shop and model', contract: 'The contract code in a local Soroban host, v7 and v8', browser: 'The built page in Chromium with a virtual authenticator, no network. About the owner\'s approval, not about amounts', simulation: 'The deployed contracts answer on the current ledger. Nothing is sent', recorded: 'Transactions of 20 December 2026, made by a script with agent-policy v7, no AI model. Recomputed here from the records' }).map(([k, d]) => { const s = report.suites.filter((x) => x.kind === k); return `| ${KINDS[k]} | ${d} | ${k === 'recorded' ? files.join(', ') : s.length ? s.map((x) => `${x.name}: ${x.passed} passed${x.failed ? `, ${x.failed} FAILED` : ''}`).join('; ') : 'not run'} |`; }).join('\n')}

The suites hold more tests than the rules use. The number of tests is not a measure of safety.

## The rules one by one
${invariants.map((i) => `### ${i.title}\n${i.recorded ? `Recorded: ${i.recorded.sentence}${i.recorded.hashes.length ? ` ${i.recorded.hashes.length > 4 ? `${i.recorded.hashes.slice(0, 4).map(link).join(', ')} and ${i.recorded.hashes.length - 4} more in the JSON.` : i.recorded.hashes.map(link).join(', ')}` : ''}\n\n` : ''}${Object.values(Object.groupBy(i.tests, (t) => t.test)).map((l) => `- ${l.map((t) => t.suite).join(' and ')}: \`${l[0].test}\`${l.every((t) => t.result === 'passed') ? '' : ` **${l.map((t) => t.result).join(', ')}**`}`).join('\n')}${i.open ? `\n\nLimit: ${i.open}` : ''}`).join('\n\n')}
`;
for (const i of invariants) console.log(i.shown ? 'ok  ' : 'FAIL', i.title, i.shown ? '' : JSON.stringify([...i.tests.filter((t) => t.result !== 'passed'), ...(i.recorded && !i.recorded.ok ? [i.recorded.sentence] : [])]));
for (const s of report.suites) console.log(s.status === 'passed' ? 'ok  ' : 'FAIL', `suite ${s.name} (${KINDS[s.kind]}): ${s.passed} passed, ${s.failed} failed, ${s.seconds} s`);
if (has('--write')) { writeFileSync(`${ROOT}docs/full-orbit/correctness.json`, JSON.stringify(report, null, 1) + '\n'); writeFileSync(`${ROOT}docs/full-orbit/CORRECTNESS.md`, md); }
process.exit(ok ? 0 : 1);
