// EXPERIMENTAL (TESTNET). Keeps an agent's ledger records alive before its first payment, so that payment does not carry the rent.
//
// Why (measured 22 December 2026, docs/full-orbit/FEES.md): agent-policy v7 extends every persistent entry it reads to 30 days when
// fewer than 29 days are left. Its agent records and the account's rule data are created with the network's minimum TTL (7 days), so
// the FIRST payment of each agent extends six entries by about 23 days and pays that rent inside the x402 payment, where a
// facilitator's fee ceiling applies. Extended here at set-up, by the owner's fee account, the same rent is paid once, outside a
// payment; the contract then finds more than 29 days left and does not extend again. Nothing in the contracts changes.
// The account code (rule, signer and policy data) and the token contract (the treasury's balance) follow the same 29/30-day rule, so
// agent-policy v8 needs this too, for fewer entries. `lifeDays` = how long the agents will pay: with 30 days alone, the entries fall
// below 29 days after one day, and the next payment pays for that day again.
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

/**
 * The entries one agent payment needs: named, so a person can check the list. `topUpBelow` = the days left under which the contracts
 * extend the entry inside a payment: 29 for the account, the token and agent-policy v7; v8 waits for the last day; nothing ever
 * extends the account's own instance, which must simply stay live.
 */
export function agentRecordKeys({ account, policy, ruleId, tokens, signerIds, policyIds, version = 7 }) {
  const own = version === 8 ? 1 : 29, who = [addr(account), u32(ruleId)];
  return [
    { name: 'account instance', topUpBelow: 1, key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(account).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent() })) },
    { name: `account ContextRuleData(${ruleId})`, topUpBelow: 29, key: dataKey(account, [sym('ContextRuleData'), u32(ruleId)]) },
    ...signerIds.map((id) => ({ name: `account SignerData(${id})`, topUpBelow: 29, key: dataKey(account, [sym('SignerData'), u32(id)]) })),
    ...policyIds.map((id) => ({ name: `account PolicyData(${id})`, topUpBelow: 29, key: dataKey(account, [sym('PolicyData'), u32(id)]) })),
    { name: `policy Agent(${ruleId})`, topUpBelow: own, key: dataKey(policy, [sym('Agent'), ...who]) },
    { name: 'policy Pool', topUpBelow: own, key: dataKey(policy, [sym('Pool'), addr(account)]) },
    ...(version === 8 ? [] : [{ name: `policy AgentUsd(${ruleId})`, topUpBelow: own, key: dataKey(policy, [sym('AgentUsd'), ...who]) },
      ...tokens.map((t) => ({ name: `policy AgentUnits(${ruleId}, ${t.slice(0, 6)}…)`, topUpBelow: own, key: dataKey(policy, [sym('AgentUnits'), ...who, addr(t)]) }))]),
    ...tokens.map((t) => ({ name: `token balance (${t.slice(0, 6)}…)`, topUpBelow: 29, key: dataKey(t, [sym('Balance'), addr(account)]) })),
  ];
}

/** Reads the entries: size, days left, and which ones a payment within `lifeDays` would extend. Read-only. */
export async function planKeepAlive(server, named, { lifeDays = 0 } = {}) {
  const r = await server.getLedgerEntries(...named.map((x) => x.key)), byKey = new Map(r.entries.map((e) => [e.key.toXDR('base64'), e]));
  const entries = named.map((x) => { const e = byKey.get(x.key.toXDR('base64')); if (!e) return { ...x, missing: true, extend: false }; const daysLeft = (e.liveUntilLedgerSeq - r.latestLedger) / DAY_LEDGERS; return { ...x, bytes: e.val.toXDR().length, daysLeft, extend: daysLeft < (x.topUpBelow ?? 29) + lifeDays }; });
  return { latestLedger: r.latestLedger, extendTo: (29 + lifeDays + 1) * DAY_LEDGERS, entries, keys: entries.filter((e) => e.extend).map((e) => e.key) };
}

const extendTx = (source, sequence, { keys, extendTo }, passphrase) => new TransactionBuilder(new Account(source, sequence), { fee: '100', networkPassphrase: passphrase })
  .setSorobanData(new SorobanDataBuilder().setReadOnly(keys).build()).addOperation(Operation.extendFootprintTtl({ extendTo })).setTimeout(120).build();

/** Prices the extension at the network's current rent with a simulation. Sends nothing; `source` is any existing account. */
export async function estimateKeepAlive(server, plan, { source, passphrase }) {
  if (!plan.keys.length) return { feeStroops: 0, entries: 0 };
  const sim = await server.simulateTransaction(extendTx(source, '0', plan, passphrase));
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  return { feeStroops: Number(sim.minResourceFee), entries: plan.keys.length };
}

/** The most one Stellar transaction can offer as its fee: a 32-bit number of stroops, about 429 XLM. */
export const MAX_TX_FEE = 0xffffffff;

/**
 * Sends the extension, paid by `feePayer`. Called once per agent at set-up, after the agent's rule exists. When the rent of all entries
 * together is more than one transaction can offer, it is sent in parts: { hash: the last one, hashes, entries, feeStroops }.
 */
export async function sendKeepAlive(client, feePayer, plan) {
  if (!plan.keys.length) return { hash: null, hashes: [], entries: 0, feeStroops: 0 };
  const acct = await client.server.getAccount(feePayer.publicKey()), tx = extendTx(feePayer.publicKey(), acct.sequenceNumber(), plan, client.passphrase);
  const sim = await client.server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  if (Number(sim.minResourceFee) + 10_000 > MAX_TX_FEE) {
    if (plan.keys.length === 1) throw new Error('The rent of this one record is more than a transaction can offer as its fee. Nothing was sent.');
    const half = Math.ceil(plan.keys.length / 2), parts = [];
    for (const keys of [plan.keys.slice(0, half), plan.keys.slice(half)]) parts.push(await sendKeepAlive(client, feePayer, { ...plan, keys }));
    return { hash: parts[1].hash, hashes: parts.flatMap((p) => p.hashes), entries: plan.keys.length, feeStroops: parts[0].feeStroops + parts[1].feeStroops };
  }
  const r = await client.submit(rpc.assembleTransaction(tx, sim).build(), feePayer);
  return { hash: r.hash, hashes: [r.hash], entries: plan.keys.length, feeStroops: Number(sim.minResourceFee) };
}
