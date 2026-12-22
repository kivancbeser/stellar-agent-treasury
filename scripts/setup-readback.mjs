#!/usr/bin/env node
// Does the read-back of a set-up (web/agent/setup-terms.js, verifySetup) work on real ledger answers? READ-ONLY, sends nothing.
//   node scripts/setup-readback.mjs
// Uses the throwaway accounts of scripts/measure-v8-day.mjs (keys in ~/.hpq-measure, never printed). For each account the calls are built
// from its saved limits and keys; only the two expiries come from the ledger, because those accounts did not save them. Then one limit is
// changed in the expected calls, and the read-back must notice.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { rpc } from '@stellar/stellar-sdk';
import { AgentSession, addr, createClient, u32 } from '../sdk/src/index.js';
import { setupCalls, verifySetup } from '../web/agent/setup-terms.js';
rpc.Server.prototype.sendTransaction = () => { throw new Error('this script never sends'); };
const saved = JSON.parse(readFileSync(`${process.env.HPQ_MEASURE_DIR ?? `${homedir()}/.hpq-measure`}/v8-day.json`, 'utf8')); let bad = 0;
for (const a of saved.accounts) {
  const s = new AgentSession({ client: createClient({ readSource: 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA' }), state: structuredClone(a.session) }), agents = [];
  for (const x of s.state.agents) { const id = [u32(x.ruleId)], r = await s.client.view(s.account, 'get_context_rule', id), g = await s.client.view(s.policy, 'get_agent', [addr(s.account), ...id]); agents.push({ name: String(r.name), recipients: a.limits.recipients, ruleId: x.ruleId, secret: x.secret, expiresAt: Number(g.params.expires_at), validUntilLedger: r.valid_until }); }
  const calls = (limits) => agents.flatMap((g, i) => setupCalls(s, { emergencyRuleId: s.state.emergencyRuleId, limits, expiresAt: g.expiresAt, validUntilLedger: g.validUntilLedger, agents: [g] }).slice(i ? 1 : 0));
  const good = await verifySetup(s, calls(a.limits)), other = await verifySetup(s, calls({ ...a.limits, maxPerTxUsd: String(Number(a.limits.maxPerTxUsd) + 0.01) }));
  const noticed = other.checks.filter((c) => !c.ok).length === agents.length; if (!good.ok || !noticed) bad++;
  console.log(`${good.ok && noticed ? 'ok  ' : 'FAIL'} ${a.version} ${s.account.slice(0, 8)}… ledger ${good.ledger}: ${good.checks.filter((c) => c.ok).length} of ${good.checks.length} checks match${good.ok ? '' : ` NOT: ${JSON.stringify(good.checks.filter((c) => !c.ok)).slice(0, 700)}`}; a changed limit is ${noticed ? 'noticed' : 'NOT noticed'}`);
}
process.exit(bad ? 1 : 0);
