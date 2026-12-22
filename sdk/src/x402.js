// EXPERIMENTAL x402 v2 client for agent sessions (scheme "exact" on Stellar testnet). The agent signs only a Soroban
// auth entry for the exact transfer; agent-policy decides on-chain whether that signature is enough. Nothing here
// trusts the merchant: its payment instructions are data, checked against the policy before and during signing.
import { Address, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';
import { formatAmount } from './agent-session.js';

const NETWORK = 'stellar:testnet';
const b64 = { enc: (s) => { const u = new TextEncoder().encode(s); let r = ''; for (const c of u) r += String.fromCharCode(c); return btoa(r); }, dec: (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))) };

/** Parses a 402 answer and returns one supported, well-formed requirement. Throws on anything else. */
export async function readPaymentRequired(res, { tokens }) {
  if (res.status !== 402) throw new Error(`expected HTTP 402, got ${res.status}`);
  const h = res.headers.get('PAYMENT-REQUIRED');
  if (!h) throw new Error('402 without a PAYMENT-REQUIRED header (x402 v2)');
  const pr = JSON.parse(b64.dec(h));
  if (pr.x402Version !== 2 || !Array.isArray(pr.accepts)) throw new Error('unsupported x402 version');
  const req = pr.accepts.find((a) => a.scheme === 'exact' && a.network === NETWORK && Object.values(tokens).some((t) => t.token === a.asset) && a.extra?.areFeesSponsored === true);
  if (!req) throw new Error('no supported payment option (exact, stellar:testnet, a known token)');
  if (!/^[1-9]\d{0,18}$/.test(String(req.amount)) || !/^[GC][A-Z2-7]{55}$/.test(req.payTo) || !(req.maxTimeoutSeconds > 0)) throw new Error('malformed payment requirement');
  const [symbol, t] = Object.entries(tokens).find(([, x]) => x.token === req.asset);
  // The shop's stated fee limit (not part of x402). Untrusted, so it is only ever used to NOT send a payment.
  const lim = pr.extensions?.feeLimit?.stroops, feeLimitStroops = Number.isSafeInteger(lim) && lim > 0 ? lim : null;
  return { resource: pr.resource, requirement: req, error: pr.error, symbol, amount: formatAmount(req.amount, t.decimals), feeLimitStroops };
}

/** Independent check of the receipt: the transaction on the ledger is exactly the transfer that was agreed. */
export async function verifyReceipt(session, hash, requirement) {
  if (!/^[0-9a-f]{64}$/.test(hash ?? '')) return { ok: false, why: 'no transaction hash' };
  let t;
  for (let i = 0; i < 15; i++) { t = await session.client.server.getTransaction(hash); if (t.status !== 'NOT_FOUND') break; await new Promise((r) => setTimeout(r, 1000)); }
  if (t.status !== 'SUCCESS') return { ok: false, why: `transaction ${t.status}` };
  let env = t.envelopeXdr;
  if (env.switch().name === 'envelopeTypeTxFeeBump') env = env.feeBump().tx().innerTx();
  const call = env.v1().tx().operations()[0].body().invokeHostFunctionOp().hostFunction().invokeContract();
  const [from, to, amount] = call.args().map(scValToNative);
  const ok = Address.fromScAddress(call.contractAddress()).toString() === requirement.asset && call.functionName().toString() === 'transfer'
    && from === session.account && to === requirement.payTo && String(amount) === String(requirement.amount);
  return { ok, ledger: t.ledger, why: ok ? 'the ledger shows exactly this transfer' : 'the ledger shows a different call' };
}

/**
 * Looks for a signed payment that nobody confirmed. The signature works until `expiresLedger`, once; a token transfer leaves an
 * event with payer, payee, asset and amount. So the ledger can answer even when the shop does not. Read-only.
 *   { state: 'paid', hash, ledger }   exactly one such transfer is on the ledger and its hash is not in `known`
 *   { state: 'not-paid' }             the signature has expired and no such transfer happened: it can never go through
 *   { state: 'open', why }            too early, several candidates, or the node no longer has these ledgers
 */
export async function findTransfer(session, { asset, payTo, amount, fromLedger, expiresLedger }, { known = [] } = {}) {
  if (!(fromLedger > 0) || !(expiresLedger >= fromLedger)) return { state: 'open', why: 'the ledgers of this payment were not recorded' };
  const topic = (v) => v.toXDR('base64'), topics = [[topic(nativeToScVal('transfer', { type: 'symbol' })), topic(new Address(session.account).toScVal()), topic(new Address(payTo).toScVal()), '*']];
  const r = await session.client.server.getEvents({ startLedger: fromLedger, endLedger: expiresLedger + 1, filters: [{ type: 'contract', contractIds: [asset], topics }], limit: 100 });
  const value = (e) => { const v = scValToNative(e.value); return String(v?.amount ?? v); };
  const hit = r.events.filter((e) => e.inSuccessfulContractCall !== false && value(e) === String(amount) && !known.includes(e.txHash));
  if (hit.length === 1) return { state: 'paid', hash: hit[0].txHash, ledger: hit[0].ledger };
  if (hit.length > 1) return { state: 'open', why: 'several equal payments were made at that time' };
  return r.latestLedger > expiresLedger + 1 ? { state: 'not-paid' } : { state: 'open', why: 'the signature can still be used' };
}

/** The inclusion fee the official facilitator bids on top of the simulated resource fee (its default, BASE_FEE). */
export const INCLUSION_FEE_STROOPS = 100;
/**
 * The network fee a facilitator would compute for this signed payment: the resource fee of the simulation with the signed
 * authorization (the contracts ran, so their storage writes and rent are in it) plus the inclusion fee. An estimate: the
 * facilitator simulates again, against a ledger a few seconds newer.
 */
export const feeEstimate = (signed) => ({ estimateStroops: Number(signed.minResourceFee) + INCLUSION_FEE_STROOPS, basis: 'simulation with the signed authorization, plus the inclusion fee' });
const xlm = (stroops) => `${(stroops / 1e7).toFixed(4)} XLM`;

/**
 * One x402 purchase. `by` = agent rule id, or 'owner' (human approval of an exact request).
 * Returns { outcome: 'paid'|'refused'|'declined'|'not-sent', ... }. A policy refusal happens before anything is sent to the merchant.
 * `not-sent` + FeeAboveShopLimit: the estimated fee is above the limit the shop states, so the signed payment never left this
 * process. That is final: nobody else holds the signature, and it expires after a few ledgers.
 */
export async function payX402(session, url, { by, approved = null, fetchImpl = globalThis.fetch.bind(globalThis), onStep = () => {}, maxFeeStroops = null }) {
  onStep('request', 'GET without payment');
  const first = await fetchImpl(url, { cache: 'no-store' });
  const offer = await readPaymentRequired(first, session.contracts);
  const { requirement: req } = offer;
  onStep('402', `${offer.amount} ${offer.symbol} to ${req.payTo}`, offer);
  if (by === 'owner') {
    // The human approved one exact payment; a merchant that changes its price or payee afterwards gets nothing.
    if (!approved || approved.to !== req.payTo || approved.units !== String(req.amount) || approved.token !== req.asset || approved.x402 !== String(url)) throw new Error('The merchant\'s terms differ from the payment you approved. Nothing was signed.');
  }
  let signed;
  try { signed = await session.signedTransferXdr({ token: req.asset, to: req.payTo, units: req.amount, by, ledgers: Math.max(4, Math.min(10, Math.floor(req.maxTimeoutSeconds / 6))) }); }
  catch (e) { const r = session.refusal(e, by); onStep('refused', r.name); return { ...r, offer }; }
  const fee = feeEstimate(signed), limit = [maxFeeStroops, offer.feeLimitStroops].filter((x) => x > 0).reduce((a, b) => Math.min(a, b), Infinity);
  if (fee.estimateStroops > limit) {
    const why = `The estimated network fee, ${xlm(fee.estimateStroops)}, is above the shop's limit of ${xlm(limit)}. The payment was not sent; nothing was paid.`;
    onStep('fee-too-high', why, { ...fee, limitStroops: limit });
    return { outcome: 'not-sent', name: 'FeeAboveShopLimit', why, fee: { ...fee, limitStroops: limit }, offer };
  }
  // Enough to find this payment on the ledger later, even if the shop never answers (findTransfer).
  const trace = { asset: req.asset, payTo: req.payTo, amount: String(req.amount), fromLedger: signed.signedAtLedger, expiresLedger: signed.expiresLedger };
  onStep('signed', 'auth entry signed; the contracts accepted it in simulation', trace);
  const header = b64.enc(JSON.stringify({ x402Version: 2, resource: offer.resource, accepted: req, payload: { transaction: signed.xdr } }));
  const res = await fetchImpl(url, { cache: 'no-store', headers: { 'PAYMENT-SIGNATURE': header } });
  const body = await res.json().catch(() => ({}));
  const limitStroops = Number.isFinite(limit) ? limit : null;
  if (res.status !== 200) { onStep('declined', body.error); return { outcome: 'declined', status: res.status, message: body.error, offer, trace, fee: { ...fee, limitStroops } }; }
  const receipt = JSON.parse(b64.dec(res.headers.get('PAYMENT-RESPONSE') ?? b64.enc('{}')));
  onStep('settled', receipt.transaction);
  const check = await verifyReceipt(session, receipt.transaction, req);
  onStep('receipt', check.why);
  return { outcome: check.ok ? 'paid' : 'unverified-receipt', hash: receipt.transaction, receipt, check, data: body, offer, trace, fee: { ...fee, limitStroops }, ruleId: by === 'owner' ? session.state.adminRuleId : by };
}
