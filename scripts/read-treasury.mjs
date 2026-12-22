#!/usr/bin/env node
// What the ledger says about one treasury: owner keys, stop rule, agents, limits, recipients, budgets, balances. READ-ONLY, needs no key.
//   node scripts/read-treasury.mjs <treasury C…>
import { AGENT_TESTNET, SESSION_TESTNET, addr, createClient, policyVersion, u32 } from '../sdk/src/index.js';
const acct = process.argv[2]; if (!/^C[A-Z2-7]{55}$/.test(acct ?? '')) { console.error('usage: node scripts/read-treasury.mjs <treasury C…>'); process.exit(2); }
const c = createClient({ readSource: 'GC3QXBHDHFUM4NSEPRFBXVHAPONA3YWY6VYWH5KW5LNWWSWBUNVSMDYA' }), view = (k, fn, ...a) => c.view(k, fn, a), plain = (v) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x?.type === 'Buffer' ? Buffer.from(x.data).toString('hex') : x instanceof Uint8Array ? Buffer.from(x).toString('hex') : x)));
const names = { [SESSION_TESTNET.p256Verifier]: 'WebAuthn verifier', [SESSION_TESTNET.mldsaVerifier]: 'ML-DSA verifier', [AGENT_TESTNET.agentVerifier]: 'agent key verifier', [AGENT_TESTNET.agentBrake]: 'agent-brake' };
const count = Number(await view(acct, 'get_context_rules_count')), out = { account: acct, ledger: (await c.server.getLatestLedger()).sequence, rules: [], balances: {} }; let policy;
for (let id = 0; id < count; id++) {
  const r = plain(await view(acct, 'get_context_rule', u32(id))), rule = { id, name: r.name, scope: r.context_type, validUntilLedger: r.valid_until ?? 'never', signers: r.signers.map((s) => `${s[0]} ${names[s[1]] ?? s[1]} (${String(s[2] ?? '').length / 2} bytes of key data)`), policies: r.policies };
  const p = r.policies.find((x) => policyVersion(x)); if (p) { policy = p; Object.assign(rule, { policyVersion: policyVersion(p), agent: plain(await view(p, 'get_agent', addr(acct), u32(id))), status: plain(await view(p, 'status', addr(acct), u32(id))) }); }
  out.rules.push(rule);
}
if (policy) out.pool = plain(await view(policy, 'get_pool', addr(acct)));
for (const [s, t] of Object.entries(SESSION_TESTNET.tokens)) out.balances[s] = (Number(await view(t.token, 'balance', addr(acct))) / 10 ** t.decimals).toFixed(7);
console.log(JSON.stringify(out, null, 1));
