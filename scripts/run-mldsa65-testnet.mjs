#!/usr/bin/env node
// One run on Stellar TESTNET: a new treasury whose owner key is ML-DSA-65, three refusals (simulated, never sent) and one owner-approved
// payment above the agents' limit. The owner is this script with a throwaway software key: not a passkey, and no person approves anything.
//   node scripts/run-mldsa65-testnet.mjs                          prints the plan and the limits. Sends nothing
//   E2E_TESTNET_WRITE=1 node scripts/run-mldsa65-testnet.mjs run  one run. It never repeats: a second call is refused
// Keys are kept in ~/.hpq-measure/mldsa65.json (mode 600), outside the repository.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export const LIMITS = { treasuries: 1, transactions: 20, feesXlm: 10 };
const FRIENDBOT = 2; // two accounts are funded by Friendbot; those transactions count as well
/** Counts what is sent and what it costs. A transaction over a limit is refused before it leaves this computer. Until the ledger shows the real fee, the highest possible one counts. */
export function guard(serverPrototype, { transactions = LIMITS.transactions - FRIENDBOT, feesXlm = LIMITS.feesXlm } = {}) {
  const sent = new Map(), send = serverPrototype.sendTransaction, get = serverPrototype.getTransaction, max = feesXlm * 1e7;
  const total = () => [...sent.values()].reduce((n, x) => n + x.fee, 0);
  serverPrototype.sendTransaction = async function (tx) {
    const fee = Number(tx.fee), hash = Buffer.from(tx.hash()).toString('hex');
    if (sent.size >= transactions) throw new Error(`Stopped: ${transactions} transactions is the limit of this run.`);
    if (total() + fee > max) throw new Error(`Stopped: this transaction could exceed ${feesXlm} XLM in fees.`);
    sent.set(hash, { fee, charged: false }); return send.call(this, tx);
  };
  serverPrototype.getTransaction = async function (hash) {
    const r = await get.call(this, hash), charged = Number(r.resultXdr?.feeCharged?.() ?? NaN);
    if (sent.has(hash) && Number.isFinite(charged)) sent.set(hash, { fee: charged, charged: true, status: r.status, ledger: r.ledger }); return r;
  };
  return { sent, total };
}

async function run() {
  const DIR = `${homedir()}/.hpq-measure`, KEYS = `${DIR}/mldsa65.json`, OUT = new URL('../docs/full-orbit/mldsa65-testnet.json', import.meta.url);
  if (process.env.E2E_TESTNET_WRITE !== '1') throw new Error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.');
  if (existsSync(KEYS)) throw new Error(`${KEYS} exists: the run was already made.`);
  const { rpc } = await import('../sdk/node_modules/@stellar/stellar-sdk/lib/esm/index.js');
  const { addr, corruptSigner, hex, mldsa44Signer, parseAmount, TxError, u32 } = await import('../sdk/src/index.js');
  const { LIVE, STEPS, setUpTreasury } = await import('../web/agent/testnet-setup.js'), { TESTNET_PAYEES } = await import('../web/agent/testnet-backend.js');
  const g = guard(rpc.Server.prototype), git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim(), state = {};
  const out = { network: 'Stellar testnet', started: new Date().toISOString(), source: { commit: git('rev-parse', 'HEAD'), modified: git('status', '--porcelain', '--untracked-files=no') !== '' }, limits: LIMITS,
    owner: 'throwaway software P-256 key + ML-DSA-65, both held by this script. Not a passkey, no person approved', refusals: [], payment: null, outcome: 'started' };
  const save = () => {
    mkdirSync(DIR, { recursive: true, mode: 0o700 }); writeFileSync(KEYS, JSON.stringify(state), { mode: 0o600 }); chmodSync(KEYS, 0o600);
    Object.assign(out, { account: state.session?.account ?? null, setup: state.txs ?? [], friendbotTransactions: FRIENDBOT, sent: [...g.sent].map(([hash, x]) => ({ hash, ...x })), feesXlm: g.total() / 1e7 }); writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  };
  save();
  try {
    const { session: s } = await setUpTreasury({ state, save, onStep: (i, x) => x === 'done' && console.log('done:', STEPS[i]) });
    const pq = s.pq, to = TESTNET_PAYEES.shop, amount = '6', token = s.contracts.tokens.USDC;
    if (pq.kind !== 'ml-dsa-65') throw new Error(`The owner key is ${pq.kind}`);
    const rule = await s.client.view(s.account, 'get_context_rule', [u32(0)]);
    out.ownerRule = { signers: rule.signers.length, policies: rule.policies.length, verifier: rule.signers.find((x) => x[1] === s.contracts.mldsaVerifier)?.[1] ?? null, keyHashMatches: rule.signers.some((x) => x[1] === s.contracts.mldsaVerifier && hex(x[2]) === hex(pq.keyData)), keyAndSignatureBytes: (await pq.sign(new Uint8Array(32))).length };
    const agent = await s.prepareAgentPay(s.state.agents[0].ruleId, { symbol: 'USDC', to, amount }); // an agent may not pay this amount
    out.agentAlone = agent.refused ? { outcome: agent.refused.outcome, name: agent.refused.name } : { outcome: 'allowed' }; save();
    const call = { feePayer: s.feePayer, account: s.account, contractId: token.token, fn: 'transfer', ruleIds: [0], args: s.transferArgs({ to, amount: parseAmount(amount, token.decimals) }) };
    for (const [what, signers] of [['one bit of the ML-DSA-65 signature changed', [s.firstFactor, corruptSigner(pq)]], ['first owner key alone', [s.firstFactor]], ['ML-DSA-44 key from the same seed', [s.firstFactor, mldsa44Signer(s.state.mldsaSeed, s.contracts.mldsaVerifier)]]]) {
      let r; try { await s.client.prepareAccountCall({ ...call, signers }); r = { refused: false }; } catch (e) { if (!(e instanceof TxError) || e.stage !== 'simulation' || !/HostError|Error\(/.test(e.message)) throw e; r = { refused: true, codes: e.codes, error: e.message.match(/Error\([^)]*\)/)?.[0] ?? null }; }
      out.refusals.push({ what, ...r, sent: false }); save(); if (!r.refused) throw new Error(`Accepted: ${what}. Nothing was paid.`);
    }
    const bal = async (who) => String(await s.client.view(token.token, 'balance', [addr(who)])), before = { treasury: await bal(s.account), payee: await bal(to) };
    const req = s.requestApproval({ ruleId: s.state.agents[0].ruleId, symbol: 'USDC', to, amount, reason: 'ML-DSA-65 test' });
    const r = await s.client.invokeAsAccount({ ...call, signers: s.owner }), after = { treasury: await bal(s.account), payee: await bal(to) };
    out.payment = { amount, symbol: 'USDC', to, hash: r.hash, ledger: r.ledger, feeChargedStroops: r.feeChargedStroops, simulatedResourceFee: r.minResourceFee, instructions: r.cpuInsns, envelopeBytes: r.envelopeBytes, before, after };
    out.outcome = BigInt(before.treasury) - BigInt(after.treasury) === BigInt(req.units) ? 'paid, treasury balance fell by exactly the amount' : 'paid, but the balance does not match';
  } catch (e) { out.outcome = `stopped: ${String(e.message ?? e).slice(0, 300)}`; process.exitCode = 1; }
  out.finished = new Date().toISOString(); save(); console.log(JSON.stringify({ ...out, setup: out.setup.length, sent: out.sent.length }, null, 1));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv[2] === 'run') await run().catch((e) => { console.error(e.message); process.exitCode = 1; });
  else console.log(`Plan: one new treasury with an ML-DSA-65 owner key, three simulated refusals, one owner payment of 6 test USDC.\nLimits: ${JSON.stringify(LIMITS)}\nNothing was sent.`);
}
