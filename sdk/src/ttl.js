// EXPERIMENTAL (TESTNET). Keeps an agent's ledger records alive before its first payment, so that payment does not carry the rent.
//
// Why (measured 22 December 2026, docs/full-orbit/FEES.md): agent-policy v7 extends every persistent entry it reads to 30 days when
// fewer than 29 days are left. Its agent records and the account's rule data are created with the network's minimum TTL (7 days), so
// the FIRST payment of each agent extends six entries by about 23 days and pays that rent inside the x402 payment, where a
// facilitator's fee ceiling applies. Extended here at set-up, by the owner's fee account, the same rent is paid once, outside a
// payment; the contract then finds more than 29 days left and does not extend again. Nothing in the contracts changes.
import { xdr, Address, Operation, SorobanDataBuilder, TransactionBuilder, Account, rpc, scValToNative } from '@stellar/stellar-sdk';

export const DAY_LEDGERS = 17_280;
/** agent-policy v7: TTL_EXTEND = 30 days, extended when fewer than TTL_THRESHOLD = 29 days are left. */
export const POLICY_TTL = { extendTo: 30 * DAY_LEDGERS, threshold: 29 * DAY_LEDGERS };

const sym = (t) => xdr.ScVal.scvSymbol(t), u32 = (n) => xdr.ScVal.scvU32(Number(n)), addr = (a) => new Address(a).toScVal();
const dataKey = (contract, parts) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(contract).toScAddress(), key: xdr.ScVal.scvVec(parts), durability: xdr.ContractDataDurability.persistent() }));

/** The rule's signer and policy ids, read from the account's ContextRuleData entry (OpenZeppelin stellar-accounts 0.8). */
export async function readRuleIds(server, account, ruleId) {
  const k = dataKey(account, [sym('ContextRuleData'), u32(ruleId)]), r = await server.getLedgerEntries(k);
  if (!r.entries.length) throw new Error(`rule ${ruleId} has no data in ${account}`);
  const v = scValToNative(r.entries[0].val.contractData().val());
  return { signerIds: (v.signer_ids ?? []).map(Number), policyIds: (v.policy_ids ?? []).map(Number) };
}

/** The entries one agent payment reads and agent-policy v7 extends: named, so a person can check the list. */
export function agentRecordKeys({ account, policy, ruleId, tokens, signerIds, policyIds }) {
  return [
    { name: `account ContextRuleData(${ruleId})`, key: dataKey(account, [sym('ContextRuleData'), u32(ruleId)]) },
    ...signerIds.map((id) => ({ name: `account SignerData(${id})`, key: dataKey(account, [sym('SignerData'), u32(id)]) })),
    ...policyIds.map((id) => ({ name: `account PolicyData(${id})`, key: dataKey(account, [sym('PolicyData'), u32(id)]) })),
    { name: `policy Agent(${ruleId})`, key: dataKey(policy, [sym('Agent'), addr(account), u32(ruleId)]) },
    { name: `policy AgentUsd(${ruleId})`, key: dataKey(policy, [sym('AgentUsd'), addr(account), u32(ruleId)]) },
    ...tokens.map((t) => ({ name: `policy AgentUnits(${ruleId}, ${t.slice(0, 6)}…)`, key: dataKey(policy, [sym('AgentUnits'), addr(account), u32(ruleId), addr(t)]) })),
  ];
}

/** Reads the entries: size, days left, and which ones the first payment would extend. Read-only. */
export async function planKeepAlive(server, named) {
  const r = await server.getLedgerEntries(...named.map((x) => x.key)), byKey = new Map(r.entries.map((e) => [e.key.toXDR('base64'), e]));
  const entries = named.map((x) => { const e = byKey.get(x.key.toXDR('base64')); return e ? { ...x, bytes: e.val.toXDR().length, daysLeft: (e.liveUntilLedgerSeq - r.latestLedger) / DAY_LEDGERS, extend: e.liveUntilLedgerSeq - r.latestLedger < POLICY_TTL.threshold } : { ...x, missing: true, extend: false }; });
  return { latestLedger: r.latestLedger, entries, keys: entries.filter((e) => e.extend).map((e) => e.key) };
}

const extendTx = (source, sequence, keys, passphrase) => new TransactionBuilder(new Account(source, sequence), { fee: '100', networkPassphrase: passphrase })
  .setSorobanData(new SorobanDataBuilder().setReadOnly(keys).build()).addOperation(Operation.extendFootprintTtl({ extendTo: POLICY_TTL.extendTo })).setTimeout(120).build();

/** Prices the extension at the network's current rent with a simulation. Sends nothing; `source` is any existing account. */
export async function estimateKeepAlive(server, plan, { source, passphrase }) {
  if (!plan.keys.length) return { feeStroops: 0, entries: 0 };
  const sim = await server.simulateTransaction(extendTx(source, '0', plan.keys, passphrase));
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  return { feeStroops: Number(sim.minResourceFee), entries: plan.keys.length };
}

/** Sends the extension, paid by `feePayer`. Called once per agent at set-up, after the agent's rule exists. */
export async function sendKeepAlive(client, feePayer, plan) {
  if (!plan.keys.length) return { hash: null, entries: 0 };
  const acct = await client.server.getAccount(feePayer.publicKey()), tx = extendTx(feePayer.publicKey(), acct.sequenceNumber(), plan.keys, client.passphrase);
  const sim = await client.server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  const r = await client.submit(rpc.assembleTransaction(tx, sim).build(), feePayer);
  return { hash: r.hash, entries: plan.keys.length, feeStroops: Number(sim.minResourceFee) };
}
