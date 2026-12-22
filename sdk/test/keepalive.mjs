// Paying an agent's records in advance: one transaction when the rent fits, parts when it does not. Offline, stand-in RPC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, Networks, SorobanDataBuilder, StrKey, xdr } from '@stellar/stellar-sdk';
import { MAX_TX_FEE, agentRecordKeys, planKeepAlive, sendKeepAlive } from '../src/ttl.js';

const DAY = 17_280, contract = (n) => StrKey.encodeContract(Buffer.alloc(32, n)), payer = Keypair.random();
const records = (version) => agentRecordKeys({ account: contract(1), policy: contract(2), ruleId: 2, tokens: [contract(3), contract(4)], signerIds: [5], policyIds: [0], version });

/** `rent` = stroops per record. Counts what is sent; `failAt` = the submission that fails. */
function network({ rent, failAt = null }) {
  const sent = []; let sequence = 7n;
  const keysOf = (tx) => tx.toEnvelope().v1().tx().ext().sorobanData().resources().footprint().readOnly();
  return { sent, passphrase: Networks.TESTNET,
    server: {
      getAccount: async () => ({ sequenceNumber: () => String(sequence) }),
      simulateTransaction: async (tx) => ({ id: '1', latestLedger: 1, events: [], _parsed: true, minResourceFee: String(rent * keysOf(tx).length), transactionData: new SorobanDataBuilder().setReadOnly(keysOf(tx)), result: { auth: [], retval: xdr.ScVal.scvVoid() } }),
    },
    submit: async (tx) => { if (sent.length === failAt) throw new Error('send failed'); assert.ok(Number(tx.fee) <= MAX_TX_FEE, 'the fee fits into the transaction'); sent.push({ keys: keysOf(tx).map((k) => k.toXDR('base64')), sequence: tx.sequence }); sequence += 1n; return { hash: `h${sent.length}` }; } };
}
const plan = (list = records(7)) => ({ keys: list.map((r) => r.key), extendTo: 30 * DAY });

test('the rent fits: one transaction with every record', async () => {
  const net = network({ rent: 1_000_000 }), r = await sendKeepAlive(net, payer, plan());
  assert.deepEqual([net.sent.length, r.hashes, r.entries, r.feeStroops], [1, ['h1'], 11, 11_000_000]);
});
test('the rent is more than one transaction can offer: parts, every record exactly once, each with a new sequence number', async () => {
  const p = plan(), net = network({ rent: 1_000_000_000 }), r = await sendKeepAlive(net, payer, p), all = net.sent.flatMap((s) => s.keys);
  assert.ok(net.sent.length > 2); assert.equal(new Set(all).size, all.length); assert.deepEqual([...all].sort(), p.keys.map((k) => k.toXDR('base64')).sort());
  assert.equal(new Set(net.sent.map((s) => s.sequence)).size, net.sent.length); assert.equal(r.feeStroops, 11_000_000_000); assert.equal(r.hash, r.hashes.at(-1)); assert.equal(r.hashes.length, net.sent.length);
});
test('one record alone costs more than a transaction can offer: an error, nothing sent for it', async () => {
  const net = network({ rent: 5_000_000_000 }); await assert.rejects(sendKeepAlive(net, payer, plan()), /more than a transaction can offer/); assert.equal(net.sent.length, 0);
});
test('a part that fails is an error, not a success', async () => { await assert.rejects(sendKeepAlive(network({ rent: 1_000_000_000, failAt: 1 }), payer, plan()), /send failed/); });
test('nothing to extend: nothing sent', async () => { const net = network({ rent: 1 }); assert.equal((await sendKeepAlive(net, payer, plan([]))).hash, null); assert.equal(net.sent.length, 0); });
test('the plan covers the days the agents will pay, and leaves alone what no payment extends', async () => {
  const list = records(8), entry = (key) => ({ key, liveUntilLedgerSeq: 1000 + 30 * DAY, val: { toXDR: () => Buffer.alloc(80) } }), server = { getLedgerEntries: async (...keys) => ({ latestLedger: 1000, entries: keys.map(entry) }) };
  assert.equal((await planKeepAlive(server, list)).keys.length, 0, '30 days left, one day of use: nothing');
  const ten = await planKeepAlive(server, list, { lifeDays: 10 }); assert.equal(ten.extendTo, 40 * DAY);
  assert.deepEqual(ten.entries.filter((e) => !e.extend).map((e) => e.name), ['account instance', 'policy Agent(2)', 'policy Pool'], 'v8 tops up its own records only on the last day');
});
