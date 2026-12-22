// The set-up of a test treasury as three exact calls: planned once, shown to the owner, signed only as shown, then read back.
//
// One source for all of it: the XDR of the calls. describeSetup() decodes what will be signed (it does not repeat what the page meant to
// ask for), the gate (owner-passkey.js) compares every byte of the arguments, verifySetup() compares the ledger with the same calls.
//
// What this proves and what not: the ledger enforces the limits. That the owner SAW these terms is this page's word: a changed page could
// show one thing and ask the passkey to sign another. WebAuthn has no trusted display; the system prompt names the site, not the terms.
import { AGENT_POLICY_VERSIONS, AGENT_TESTNET, SESSION_TESTNET, addr, hex, newAgentSecret, parseBoundAgentKeyData, readArg as decode, u32 } from '../../sdk/src/index.js';

const dec = (v, d = 7) => { const s = BigInt(v).toString().padStart(d + 1, '0'); return `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, ''); };
const plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? String(x) : x?.type === 'Buffer' ? hex(Uint8Array.from(x.data)) : x instanceof Uint8Array ? hex(x) : x));
const signer = (s) => ({ kind: s[0], verifier: String(s[1]), key: s[2] ? hex(new Uint8Array(s[2])) : null });

/** Fixes everything that would otherwise be decided while signing: agent keys, rule ids and both expiries. Kept with the treasury's keys. */
export function planSetup({ agents, limits, ledger, now = Date.now(), firstRuleId = 1 }) {
  return { emergencyRuleId: firstRuleId, expiresAt: Math.floor(now / 1000) + limits.lifetimeSeconds, validUntilLedger: ledger + Math.ceil(limits.lifetimeSeconds / 4) + 720,
    agents: Object.entries(agents).map(([name, recipients], i) => ({ name, recipients, ruleId: firstRuleId + 1 + i, secret: newAgentSecret() })), limits };
}
export const agentLimits = (plan, a) => ({ ...plan.limits, recipients: a.recipients });
export const fixedOf = (plan, a) => ({ secret: a.secret, ruleId: a.ruleId, expiresAt: plan.expiresAt, validUntilLedger: plan.validUntilLedger });

/** The exact calls of the set-up, in order: [{ what, account, contractId, fn, argsXdr, ruleIds }]. */
export function setupCalls(session, plan) {
  const call = (what, ruleId, c) => ({ what, ruleId, account: session.account, contractId: c.contractId, fn: c.fn, argsXdr: c.args.map((x) => x.toXDR('base64')), ruleIds: [session.state.adminRuleId] });
  return [call('stop', plan.emergencyRuleId, session.planEmergency()), ...plan.agents.map((a) => call(a.name, a.ruleId, session.planAgent(a.name, agentLimits(plan, a), fixedOf(plan, a))))];
}

/** What the calls would do, decoded from their bytes. Throws on anything this page does not know how to show. */
export function describeSetup(calls) {
  const [stop, ...agents] = calls, no = (why) => { throw Object.assign(new Error(`This set-up cannot be shown, so it cannot be approved: ${why}`), { code: 'SETUP_NOT_SHOWABLE' }); };
  for (const c of calls) if (c.fn !== 'add_context_rule' || c.contractId !== c.account || c.account !== stop.account || c.argsXdr.length !== 5) no('not a rule of this account');
  const [scope, name, until, signers, policies] = stop.argsXdr.map(decode);
  if (scope[0] !== 'CallContract' || String(scope[1]) !== AGENT_TESTNET.agentBrake || signers.length !== 1 || Object.keys(policies ?? {}).length) no('the stop switch reaches something else than the stop contract');
  const out = { account: stop.account, stop: { ruleId: stop.ruleId, name, contract: String(scope[1]), signer: signer(signers[0]), validUntilLedger: until ?? null }, agents: agents.map((c) => {
    const [ctx, n, last, keys, pol] = c.argsXdr.map(decode), [policy, ...more] = Object.keys(pol), p = pol[policy], known = AGENT_POLICY_VERSIONS[policy], key = keys.length === 1 && parseBoundAgentKeyData(keys[0][2]);
    if (ctx[0] !== 'Default' || more.length || !known) no('an agent without exactly one known agent policy');
    if (!key || String(keys[0][1]) !== policy || key.account !== c.account || key.ruleId !== c.ruleId) no('an agent key that is not bound to this account and rule');
    if (String(p.oracle) !== SESSION_TESTNET.reflector) no('another price oracle');
    return { name: n, ruleId: c.ruleId, publicKey: hex(key.publicKey), policy, policyVersion: known.version, policyStatus: known.status, perPaymentUsd: dec(p.max_per_tx_usd), dailyUsd: dec(p.daily_limit_usd), sharedUsd: dec(p.pool_limit_usd), oracle: String(p.oracle), maxPriceAgeSeconds: Number(p.max_price_age),
      assets: p.tokens.map((t) => ({ symbol: String(t.asset[1]), token: String(t.token), perPayment: dec(t.max_per_tx_units, t.decimals), daily: dec(t.daily_units, t.decimals), priceBandUsd: [dec(t.min_price_usd), dec(t.max_price_usd)] })), recipients: p.recipients.map(String), expiresAt: Number(p.expires_at), validUntilLedger: last };
  }) };
  if (new Set(out.agents.map((a) => `${a.policy} ${a.sharedUsd}`)).size !== 1) no('the agents do not share one budget');
  return out;
}

/**
 * Reads the finished set-up from the ledger and compares it with the calls the owner approved. Read-only.
 * Returns { ledger, at, checks: [{ what, ok, expected?, found? }], ok }.
 */
export async function verifySetup(session, calls) {
  const view = (c, fn, ...a) => session.client.view(c, fn, a), acct = addr(session.account), checks = [], terms = describeSetup(calls), policy = terms.agents[0].policy;
  const check = (what, found, expected) => { const f = plain(found), e = plain(expected), ok = f === e; checks.push(ok ? { what, ok } : { what, ok, expected: e, found: f }); };
  const [count, admin, version, brake, pool, ...rules] = await Promise.all([view(session.account, 'get_context_rules_count'), view(session.account, 'get_context_rule', u32(session.state.adminRuleId)), view(policy, 'version'), view(policy, 'get_brake'), view(policy, 'get_pool', acct), ...calls.map((c) => view(session.account, 'get_context_rule', u32(c.ruleId)))]);
  check('the account has the owner rule, the stop rule and the agents, and no other rule', Number(count), 1 + calls.length);
  const sort = (l) => l.map((s) => `${s.kind} ${s.verifier} ${s.key}`).sort();
  check('the owner rule needs exactly the two owner keys', [admin.context_type[0], sort(admin.signers.map(signer)), admin.policies.length, admin.valid_until ?? null], ['Default', sort(session.owner.map((s) => ({ kind: 'External', verifier: s.verifier, key: hex(s.keyData) }))), 0, null]);
  check('the policy contract reports the approved version', Number(version), terms.agents[0].policyVersion);
  check('the policy obeys the approved stop contract', String(brake), terms.stop.contract);
  check('the shared budget', dec(pool.limit), terms.agents[0].sharedUsd);
  check('agents that share it', Number(pool.agents), terms.agents.length);
  for (const [i, c] of calls.entries()) {
    const r = rules[i], [scope, name, until, signers, policies] = c.argsXdr.map(decode), t = c.what === 'stop' ? 'the stop switch' : `the ${c.what} agent`;
    check(`${t}: scope, name, key, policy and last ledger`, [r.context_type.map(String), String(r.name), r.signers.map(signer), r.policies.map(String), r.valid_until ?? null], [scope.map(String), name, signers.map(signer), Object.keys(policies ?? {}), until ?? null]);
    if (c.what === 'stop') continue;
    const [a, st] = await Promise.all([view(policy, 'get_agent', acct, u32(c.ruleId)), view(policy, 'status', acct, u32(c.ruleId))]);
    check(`${t}: limits, assets, recipients, oracle and expiry`, a.params, policies[policy]); check(`${t}: neither revoked nor expired`, [st.revoked, st.expired], [false, false]);
  }
  const { sequence } = await session.client.server.getLatestLedger();
  return { ledger: sequence, at: new Date().toISOString(), checks, ok: checks.every((c) => c.ok) };
}
