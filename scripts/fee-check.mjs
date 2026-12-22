// Read-only fee check before a live run: the network's current rent price, and what the first payment of each agent of a treasury
// would pay in rent for its records. Sends nothing, signs nothing, needs no key.
//   node scripts/fee-check.mjs <treasury C… address> <agent rule id> [<agent rule id> …] [--v8]
import { rpc, xdr } from '@stellar/stellar-sdk';
import { AGENT_TESTNET, SESSION_TESTNET, TESTNET, agentRecordKeys, estimateKeepAlive, planKeepAlive, readRuleIds } from '../sdk/src/index.js';

const args = process.argv.slice(2), policy = args.includes('--v8') ? AGENT_TESTNET.agentPolicyV8 : AGENT_TESTNET.agentPolicy, [account, ...rules] = args.filter((x) => x !== '--v8');
if (!/^C[A-Z2-7]{55}$/.test(account ?? '') || !rules.length) { console.error('usage: node scripts/fee-check.mjs <treasury C… address> <agent rule id> …'); process.exit(2); }
const server = new rpc.Server(TESTNET.rpcUrl), xlm = (s) => `${(s / 1e7).toFixed(4)} XLM`;
const SOURCE = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA'; // any existing account: a simulation is not signed or sent

// The rent price per KB rises with the network's live contract-state size (soroban-env-host compute_rent_write_fee_per_1kb).
const cfg = await server.getLedgerEntries(...['configSettingContractLedgerCostV0', 'configSettingLiveSorobanStateSizeWindow'].map((i) => xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId[i]() }))));
const cost = cfg.entries[0].val.configSetting().value(), win = cfg.entries[1].val.configSetting().value().map((x) => Number(x.toBigInt ? x.toBigInt() : x));
const n = (k) => { const v = cost[k](); return Number(v?.toBigInt ? v.toBigInt() : v); }, target = n('sorobanStateTargetSizeBytes'), low = n('rentFee1KbSorobanStateSizeLow'), high = n('rentFee1KbSorobanStateSizeHigh'), growth = n('sorobanStateRentFeeGrowthFactor');
const avg = win.reduce((a, b) => a + b, 0) / win.length;
const per1kb = (size) => { let f = Math.ceil(((high - low) * size) / target) + low; if (size > target) f += Math.ceil(((high - low) * (size - target) * growth) / target); return Math.max(f, 1000); };
console.log(`ledger ${cfg.latestLedger}: live contract state ${(avg / 1e9).toFixed(3)} GB on average (target ${(target / 1e9).toFixed(1)} GB, above it the price grows ${growth}x faster)`);
console.log(`  rent price per KB from the formula: ${per1kb(avg)} stroops (at the target it would be ${per1kb(target)})`);

for (const rule of rules) {
  const ids = await readRuleIds(server, account, rule);
  const plan = await planKeepAlive(server, agentRecordKeys({ account, policy, version: policy === AGENT_TESTNET.agentPolicyV8 ? 8 : 7, ruleId: Number(rule), tokens: [SESSION_TESTNET.tokens.USDC.token, SESSION_TESTNET.tokens.XLM.token], ...ids }));
  const est = await estimateKeepAlive(server, plan, { source: SOURCE, passphrase: TESTNET.passphrase });
  console.log(`rule ${rule}:`); for (const e of plan.entries) console.log(`  ${e.name.padEnd(32)} ${e.missing ? 'not on the ledger' : `${String(e.bytes).padStart(5)} B, ${e.daysLeft.toFixed(2)} days left${e.extend ? ', its first payment extends it to 30 days' : ''}`}`);
  console.log(`  rent the first payment would pay for these extensions now (simulated): ${xlm(est.feeStroops)} for ${est.entries} entries${est.entries ? '' : ' (none left to extend)'}`);
}
console.log('Not included: rent for the bytes each payment adds to its records, the nonce, and the instructions; the payment\'s own simulation gives the whole fee before anything is sent.');
