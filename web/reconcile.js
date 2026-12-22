// What became of a payment whose outcome is not established yet. Read-only: nothing here signs or sends a payment again.
//
// Two open states that must stay apart:
//   unknown             this page submitted the transaction itself, so its hash is ours: the ledger status of that hash decides.
//   unverified-receipt  the SHOP settles an x402 payment and names a transaction. That name is a claim. A successful transaction
//                       proves nothing by itself: the SDK's verifyReceipt() must find exactly the agreed transfer in it.
// `declined` is open too: the shop said no, but only after it had received a signed payment.
import { findTransfer, payX402, verifyReceipt } from '../sdk/src/index.js';

const isHash = (h) => /^[0-9a-f]{64}$/.test(h ?? '');
export const OPEN = ['unknown', 'unverified-receipt', 'declined'];
export const isOpen = (d) => OPEN.includes(d?.outcome);
export const canCheck = (d) => isOpen(d) && (d.outcome === 'unknown' ? isHash(d.hash) : !!d.x402 && (isHash(d.hash) || d.x402.expiresLedger > 0));
const REUSED = 'This transaction already belongs to another entry in this list.';
const NOT_SENT_AGAIN = 'Check it before you pay again, or you could pay twice.';

/** An SDK payment result whose confirmation did not arrive in time is not a failure: the transaction may still go through. */
export function settleUnknown(r) {
  if (r.outcome !== 'failed-on-chain' || !/^timeout waiting/.test(r.message ?? '')) return r;
  return { ...r, outcome: 'unknown', why: `It was sent, but Stellar has not confirmed it yet. ${NOT_SENT_AGAIN}` };
}
/**
 * One approval request, at most one payment, for every tab that shares the journal. A confirmation that is only late counts as open,
 * so no tab may approve it again. `pending()` = hash of a transaction that was sent and not answered yet.
 */
export function approveOnce(journal, request, fn, pending = () => null) {
  return journal.once(`owner:${request.id}`, async () => {
    try { return settleUnknown(await fn()); } catch (e) {
      if (e?.hash) { if (settleUnknown({ outcome: 'failed-on-chain', message: e.message }).outcome === 'unknown') e.maybeSent = true; } else if (pending()) e.maybeSent = true;
      throw e;
    }
  }, request.id);
}
/** True only when the ledger proves it: the RPC still holds every ledger since the payment, and the transaction's 120 s have passed. */
export function hasLapsed(tx, loggedAt) {
  const from = Number(tx?.oldestLedgerCloseTime) * 1000, to = Number(tx?.latestLedgerCloseTime) * 1000;
  return tx?.status === 'NOT_FOUND' && loggedAt > 0 && from > 0 && from < loggedAt - 300_000 && to > loggedAt + 180_000;
}

/** Remembers the hash of a transaction this page hands to the network until the ledger answers, so a lost connection cannot turn "sent" into "not done". */
export function watchSubmissions(server, onSend = () => {}, w = { hash: null }) {
  const send = server.sendTransaction.bind(server), get = server.getTransaction.bind(server);
  server.sendTransaction = async (tx) => { w.hash = tx.hash().toString('hex'); onSend(w.hash); const r = await send(tx); if (r.status === 'ERROR') w.hash = null; return r; };
  server.getTransaction = async (h) => { const r = await get(h); if (h === w.hash && ['SUCCESS', 'FAILED'].includes(r.status)) w.hash = null; return r; };
  return w;
}

/**
 * One x402 purchase through the SDK. Adds two things the page needs: the agreed terms (public: token, payee, amount) for a later
 * check, and an honest result when the connection fails after the shop already has the signed payment.
 * `known` = hashes that already belong to other payments. Throws only when nothing was handed over.
 */
export async function purchase(session, url, { onStep = () => {}, known = [], ...o }) {
  let offer = null, signed = false, named = null, trace = null, p;
  const step = (k, t, f) => { if (k === '402') offer = f; else if (k === 'signed') { signed = true; trace = f; } else if (k === 'settled') named = t; onStep(k, t, f); };
  try { p = await payX402(session, url, { ...o, onStep: step }); } catch (e) {
    if (!signed) throw e;
    p = { outcome: 'unverified-receipt', hash: named, offer, data: null, ruleId: o.by === 'owner' ? session.state.adminRuleId : o.by, check: { ok: false, why: 'the connection failed after the shop received the signed payment' } };
  }
  if (p.outcome === 'paid' && known.includes(p.hash)) p = { ...p, outcome: 'unverified-receipt', check: { ok: false, why: REUSED } };
  if (!isOpen(p)) return p;
  const { asset, payTo, amount } = p.offer.requirement, why = p.outcome === 'declined' ? `The shop declined${p.message ? ` ("${String(p.message).slice(0, 120)}")` : ''}, but it had already received a signed payment. ${NOT_SENT_AGAIN}`
    : `The payment is not verified: ${p.check.why}. ${NOT_SENT_AGAIN}`;
  return { ...p, hash: isHash(p.hash) ? p.hash : null, x402: { asset, payTo, amount: String(amount), ...(trace?.expiresLedger > 0 ? { fromLedger: trace.fromLedger, expiresLedger: trace.expiresLedger } : {}) }, why };
}

/**
 * A shop declined after it had received the signed payment (for example its facilitator's fee limit). Read-only: waits, bounded,
 * until the signature has expired, then asks the ledger whether the transfer happened. It never sends or signs anything again.
 *   lapsed      the signature expired and the ledger shows no such transfer: nothing was paid, and nothing can be any more
 *   confirmed   the transfer is on the ledger although the shop declined (no data was delivered)
 *   declined    still open: the ledger could not answer in time. The payment is not sent again.
 */
export async function resolveDeclined(session, p, { known = [], maxWaitMs = 90_000, everyMs = 5_000, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), now = () => Date.now(), onWait = () => {} } = {}) {
  if (p.outcome !== 'declined' || !(p.x402?.expiresLedger > 0)) return p;
  const until = now() + maxWaitMs; let told = false, f;
  for (;;) {
    try { f = await findTransfer(session, p.x402, { known }); } catch (e) { f = { state: 'open', why: `the ledger could not be read (${String(e.message).slice(0, 80)})` }; }
    if (f.state !== 'open' || now() + everyMs > until) break;
    if (!told) { told = true; onWait(`Waiting for the signature to expire at ledger ${p.x402.expiresLedger}, then checking the ledger. Nothing is sent again.`); }
    await sleep(everyMs);
  }
  const shop = `The shop declined${p.message ? ` ("${String(p.message).slice(0, 120)}")` : ''}.`;
  if (f.state === 'not-paid') return { ...p, outcome: 'lapsed', hash: null, why: `${shop} Its signature expired at ledger ${p.x402.expiresLedger} and the ledger shows no such transfer: nothing was paid. This is final.` };
  if (f.state === 'paid') return { ...p, outcome: 'confirmed', hash: f.hash, why: `${shop} But the ledger shows exactly this transfer (${f.hash.slice(0, 8)}…): it was paid. No data was delivered.` };
  return { ...p, why: `${p.why} Checked the ledger until ${new Date(until).toISOString().slice(11, 19)} UTC: ${f.why}.` };
}

/**
 * Looks at the ledger once more for one open entry. Returns { outcome, why }; the outcome stays as it was unless the evidence is there.
 * Throws when the ledger cannot be read (the entry stays open).
 */
export async function checkOutcome(session, d, { known = [] } = {}) {
  const same = (why) => ({ outcome: d.outcome, why, open: true });
  if (!canCheck(d)) return same('There is no transaction to check. Look at the treasury\'s payments in the explorer.');
  if (d.outcome !== 'unknown') {
    const reused = known.includes(d.hash), c = reused || !isHash(d.hash) ? { ok: false, why: reused ? REUSED : 'the shop named no transaction' } : await verifyReceipt(session, d.hash, d.x402);
    if (c.ok) return { outcome: 'confirmed', hash: d.hash, why: 'Checked again: the ledger shows exactly this transfer. Delivery of the data was not confirmed here.' };
    // Do not depend on what the shop says: search the ledger for the transfer itself.
    const f = d.x402.expiresLedger > 0 ? await findTransfer(session, d.x402, { known }) : { state: 'open', why: c.why };
    if (f.state === 'paid') return { outcome: 'confirmed', hash: f.hash, why: 'Found on the ledger: exactly this transfer, although the shop did not confirm it. Delivery of the data was not confirmed here.' };
    if (f.state === 'not-paid') return { outcome: 'lapsed', hash: null, why: 'The ledger shows no such transfer, and the signature has expired. It can no longer go through.' };
    return same(`Still not verified: ${c.why}. ${f.why === c.why ? '' : `On the ledger: ${f.why}. `}${NOT_SENT_AGAIN}`);
  }
  const t = await session.client.server.getTransaction(d.hash);
  if (t.status === 'SUCCESS') return { outcome: 'confirmed', why: 'Confirmed later, when the outcome was checked again.' };
  if (t.status === 'FAILED') return { outcome: 'failed-on-chain', why: 'The network refused it. No payment was made.' };
  if (hasLapsed(t, d.at)) return { outcome: 'lapsed', why: 'Stellar has no record of it and its time limit has passed, so it can no longer go through.' };
  return same(`Not on the ledger yet. ${NOT_SENT_AGAIN}`);
}

/** The receipt of an open journal entry: by its transaction, or by who paid for which item when no transaction is known yet. */
export const receiptOfEntry = (receipts, e) => receipts.find((r) => (r.hash && r.hash === e.hash) || (e.item && !r.hash && r.item === e.item && r.agent === e.agent && isOpen(r) && r.authorizedBy === (e.key.startsWith('owner') ? 'owner' : 'agent'))) ?? null;
