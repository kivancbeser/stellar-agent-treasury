#!/usr/bin/env node
// One run on Stellar TESTNET: does an agent payment with the EXPERIMENTAL agent-policy v8 fit the public x402 facilitator's fee ceiling?
//   node x402/v8-public-facilitator.mjs                          prints the plan and the limits. Sends nothing
//   E2E_TESTNET_WRITE=1 node x402/v8-public-facilitator.mjs run  one run. It never repeats: a second call is refused
// A new treasury, its agents' records paid in advance, then the first payment is priced by simulation. Only when that fee is within the
// ceiling is the signed payment sent to https://x402.org/facilitator, once. There is no fallback to our own facilitator.
// Keys are kept in ~/.hpq-measure/v8-facilitator.json (mode 600), outside the repository. v7 stays the default.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

export const PUBLIC_CEILING = 50_000; // stroops: the official package's default, which the public facilitator is assumed to use
export const LIMITS = { treasuries: 1, transactions: 20, feesXlm: 10, purchaseUsdc: 2, purchases: 1 };
/** The official facilitator refuses a fee ABOVE its ceiling. An unknown fee is not a reason to try. */
export const mayAsk = (fee) => Number.isSafeInteger(fee) && fee > 0 && fee <= PUBLIC_CEILING;

async function run() {
  const DIR = `${homedir()}/.hpq-measure`, KEYS = `${DIR}/v8-facilitator.json`, OUT = new URL('../docs/full-orbit/v8-public-facilitator.json', import.meta.url), FRIENDBOT = 2;
  if (process.env.E2E_TESTNET_WRITE !== '1') throw new Error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.');
  if (existsSync(KEYS)) throw new Error(`${KEYS} exists: the run was already made.`);
  const { rpc, TransactionBuilder, scValToNative } = await import('../sdk/node_modules/@stellar/stellar-sdk/lib/esm/index.js'), { HTTPFacilitatorClient } = await import('@x402/core/http');
  const { AGENT_TESTNET, TESTNET, addr } = await import('../sdk/src/index.js'), { feeEstimate, findTransfer, verifyReceipt } = await import('../sdk/src/x402.js'), { ITEMS } = await import('./merchant.mjs');
  const { guard } = await import('../scripts/run-mldsa65-testnet.mjs'), { STEPS, setUpTreasury } = await import('../web/agent/testnet-setup.js');
  const g = guard(rpc.Server.prototype, { transactions: LIMITS.transactions - FRIENDBOT - LIMITS.purchases, feesXlm: LIMITS.feesXlm }), git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim(), state = {};
  const out = { network: 'Stellar testnet', started: new Date().toISOString(), source: { commit: git('rev-parse', 'HEAD'), modified: git('status', '--porcelain', '--untracked-files=no') !== '' }, limits: LIMITS, ceilingStroops: PUBLIC_CEILING,
    policy: 'agent-policy v8, experimental', owner: 'throwaway software P-256 key + ML-DSA-65, both held by this script. Not a passkey, no person approved, no AI model', simulated: [], facilitator: null, outcome: 'started' };
  const save = () => {
    mkdirSync(DIR, { recursive: true, mode: 0o700 }); writeFileSync(KEYS, JSON.stringify(state), { mode: 0o600 }); chmodSync(KEYS, 0o600);
    Object.assign(out, { account: state.session?.account ?? null, setup: state.txs ?? [], friendbotTransactions: FRIENDBOT, sent: [...g.sent].map(([hash, x]) => ({ hash, ...x })), feesXlm: g.total() / 1e7 }); writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  };
  save();
  try {
    const { session: s, rules } = await setUpTreasury({ state, save, policyVersion: 8, onStep: (i, x) => x === 'done' && console.log('done:', STEPS[i]) }), server = s.client.server;
    if (s.policy !== AGENT_TESTNET.agentPolicyV8) throw new Error('The treasury does not use agent-policy v8.');
    // The price of a payment from a simulation with its real signature, and the entries it writes: which exist, and how long they live.
    const price = async (label, by, { asset, payTo, units }) => {
      const signed = await s.signedTransferXdr({ token: asset, to: payTo, units, by, ledgers: 10 }), fee = feeEstimate(signed).estimateStroops;
      const data = TransactionBuilder.fromXDR(signed.xdr, TESTNET.passphrase).toEnvelope().v1().tx().ext().sorobanData(), keys = data.resources().footprint().readWrite();
      const found = await server.getLedgerEntries(...keys), live = new Map(found.entries.map((e) => [e.key.toXDR('base64'), e.liveUntilLedgerSeq]));
      const writes = keys.map((k) => { const d = k.switch().name === 'contractData' ? k.contractData() : null, v = d ? scValToNative(d.key()) : null, until = live.get(k.toXDR('base64')); return { entry: Array.isArray(v) ? String(v[0]) : d ? 'nonce or instance' : k.switch().name, durability: d?.durability().name ?? null, exists: live.has(k.toXDR('base64')), daysLeft: until ? Number(((until - found.latestLedger) / 17280).toFixed(2)) : null }; });
      out.simulated.push({ label, estimateStroops: fee, withinCeiling: mayAsk(fee), signedAtLedger: signed.signedAtLedger, writes }); save(); console.log(label, fee); return { signed, fee };
    };
    const item = ITEMS['market-hour-usdc'], buy = { asset: item.asset, payTo: item.payTo, units: item.units }, ops = { asset: item.asset, payTo: ITEMS['network-report-usdc'].payTo, units: ITEMS['network-report-usdc'].units };
    if (buy.units !== String(LIMITS.purchaseUsdc * 1e7)) throw new Error('The price of the item is not the approved amount.');
    await price('first payment of the second agent, treasury has not paid yet', rules.operations, ops);
    const { signed, fee } = await price('first payment of the treasury', rules.research, buy);
    if (!mayAsk(fee)) out.outcome = 'above the ceiling: the signed payment never left this computer';
    else {
      const req = { scheme: 'exact', network: 'stellar:testnet', amount: buy.units, asset: buy.asset, payTo: buy.payTo, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } };
      const payload = { x402Version: 2, resource: { url: 'https://stellar-agent-treasury.vercel.app/api/x402?item=market-hour-usdc', description: item.description, mimeType: 'application/json' }, accepted: req, payload: { transaction: signed.xdr } };
      const f = new HTTPFacilitatorClient({ url: 'https://x402.org/facilitator' }), bal = async (who) => String(await s.client.view(buy.asset, 'balance', [addr(who)]));
      const why = (e) => ({ error: String(e?.invalidReason ?? e?.errorReason ?? e?.message ?? e).slice(0, 200), message: String(e?.invalidMessage ?? e?.errorMessage ?? '').slice(0, 200) || null }), before = { treasury: await bal(s.account), payee: await bal(buy.payTo) };
      const v = await f.verify(payload, req).catch(why); out.facilitator = { url: 'https://x402.org/facilitator', verify: { isValid: v.isValid === true, reason: v.invalidReason ?? v.error ?? null, message: v.invalidMessage ?? v.message ?? null } }; save();
      if (v.isValid !== true) out.outcome = `the public facilitator refused: ${out.facilitator.verify.reason}`;
      else {
        const r = await f.settle(payload, req).catch(why); out.facilitator.settle = { success: r.success === true, transaction: r.transaction || null, reason: r.errorReason ?? r.error ?? null }; save();
        const check = r.success === true ? await verifyReceipt(s, r.transaction, req) : null;
        if (!check?.ok) out.lookup = await findTransfer(s, { asset: buy.asset, payTo: buy.payTo, amount: buy.units, fromLedger: signed.signedAtLedger, expiresLedger: signed.expiresLedger }).catch(why); // read-only; a payment is never sent twice
        else { const t = await server.getTransaction(r.transaction); out.payment = { amountUsdc: '2', hash: r.transaction, ledger: t.ledger, feeChargedStroops: Number(t.resultXdr.feeCharged()), before, after: { treasury: await bal(s.account), payee: await bal(buy.payTo) } }; }
        out.outcome = check?.ok ? `settled by the public facilitator; ${check.why}` : 'the public facilitator did not confirm the payment; it was not sent again';
        if (check?.ok) { save(); await price('second payment of the same agent (not sent)', rules.research, buy); await price('first payment of the second agent (not sent)', rules.operations, ops); }
      }
    }
  } catch (e) { out.outcome = `${out.outcome === 'started' ? 'stopped' : `${out.outcome}; then stopped`}: ${String(e.message ?? e).slice(0, 300)}`; process.exitCode = 1; }
  out.finished = new Date().toISOString(); save(); console.log(JSON.stringify({ ...out, setup: out.setup.length, sent: out.sent.length }, null, 1));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv[2] === 'run') await run().catch((e) => { console.error(e.message); process.exitCode = 1; });
  else console.log(`Plan: one new treasury with agent-policy v8, its first payment priced by simulation, and one payment of 2 test USDC at the public facilitator only if the fee is at most ${PUBLIC_CEILING} stroops.\nLimits: ${JSON.stringify(LIMITS)}\nNothing was sent.`);
}
