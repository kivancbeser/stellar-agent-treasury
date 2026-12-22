// The network's current Soroban prices, read from its configuration entries. Read-only.
import { xdr } from '@stellar/stellar-sdk';
const num = (v) => Number(typeof v === 'object' && v !== null && v.toBigInt ? v.toBigInt() : v);
/** Rent price per KB and rent period for a given live state size (soroban-env-host compute_rent_write_fee_per_1kb). */
export function rentPer1kb(c, size) {
  const span = c.high - c.low; let f = Math.ceil((span * size) / c.target) + c.low;
  if (size > c.target) f += Math.ceil((span * (size - c.target) * c.growth) / c.target);
  return Math.max(f, 1000);
}
export async function readPrices(server) {
  const ids = ['configSettingContractComputeV0', 'configSettingContractLedgerCostV0', 'configSettingContractLedgerCostExtV0', 'configSettingContractHistoricalDataV0', 'configSettingContractEventsV0', 'configSettingContractBandwidthV0', 'configSettingStateArchival', 'configSettingLiveSorobanStateSizeWindow'];
  const r = await server.getLedgerEntries(...ids.map((i) => xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId[i]() }))));
  const by = new Map(r.entries.map((e) => [e.val.configSetting().switch().name, e.val.configSetting().value()])), g = (i, k) => num(by.get(i)[k]());
  const L = ids[1], A = ids[6], win = by.get(ids[7]).map(num), liveBytes = win.reduce((a, b) => a + b, 0) / win.length;
  const curve = { target: g(L, 'sorobanStateTargetSizeBytes'), low: g(L, 'rentFee1KbSorobanStateSizeLow'), high: g(L, 'rentFee1KbSorobanStateSizeHigh'), growth: g(L, 'sorobanStateRentFeeGrowthFactor') };
  return { ledger: r.latestLedger, at: new Date().toISOString(), liveBytes, curve, rent1kb: rentPer1kb(curve, liveBytes), rent1kbAtTarget: rentPer1kb(curve, curve.target),
    fees: { instruction: g(ids[0], 'feeRatePerInstructionsIncrement'), readEntry: g(L, 'feeDiskReadLedgerEntry'), writeEntry: g(L, 'feeWriteLedgerEntry'), read1kb: g(L, 'feeDiskRead1Kb'), write1kb: g(ids[2], 'feeWrite1Kb'), historical1kb: g(ids[3], 'feeHistorical1Kb'), event1kb: g(ids[4], 'feeContractEvents1Kb'), txSize1kb: g(ids[5], 'feeTxSize1Kb') },
    archival: { persistentDenominator: g(A, 'persistentRentRateDenominator'), temporaryDenominator: g(A, 'tempRentRateDenominator'), minPersistentTtl: g(A, 'minPersistentTtl'), minTemporaryTtl: g(A, 'minTemporaryTtl'), maxTtl: g(A, 'maxEntryTtl') } };
}
