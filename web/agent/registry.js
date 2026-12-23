// The purchases the agents of one task may reuse. It lives in the page for one task and is then dropped.
//
// Three permissions are kept apart:
//   to pay a merchant      the agent's rule on Stellar (agent-policy). Nothing here changes it.
//   to read a resource     the owner's read list for the task (`readers`), by kind of data.
//   to share a resource    the seller's licence, read from the seller's offer, and the owner's switch (`sharing`).
// Only purchases that settled and delivered data are entered. Pending, failed, refused or open purchases never are.
// Only data passes between agents: no key, budget, permission, approval or owner data.

export const categoryOf = (item) => (/^market-/.test(item) ? 'market' : /^network-/.test(item) ? 'network' : 'other');
export const MAX_AGE_MS = { market: 15 * 60_000, network: 10 * 60_000, other: 0 };
export const DEFAULT_READERS = Object.freeze({ research: ['market', 'network'], operations: ['market', 'network'] });
/** The licence value that allows reuse. Anything else, or no licence, means no reuse. */
export const REUSE_OK = 'same-treasury-task';
const NAMES = { research: 'Research Agent', operations: 'Operations Agent' };

/** When the data was observed: the newest reading. Saved snapshots (the walkthrough) count from their purchase. */
export function freshnessOf(data, boughtAt) {
  if (data?.savedSnapshot) return { basis: 'saved snapshot; age counted from the purchase', observedAt: new Date(boughtAt).toISOString() };
  const times = [];
  if (typeof data?.time === 'string') times.push(Date.parse(data.time));
  if (data?.prices && typeof data.prices === 'object') for (const pts of Object.values(data.prices)) if (Array.isArray(pts) && pts.length) times.push(Date.parse(pts.at(-1)?.time));
  const t = times.filter(Number.isFinite); return t.length ? { basis: 'newest reading in the data', observedAt: new Date(Math.max(...t)).toISOString() } : { basis: 'no time in the data', observedAt: null };
}

export function createRegistry({ treasury, task, sharing = true, readers = DEFAULT_READERS, maxAgeMs = MAX_AGE_MS, syncMs = 20_000, now = () => Date.now() }) {
  if (!treasury || !task) throw new Error('a registry belongs to one treasury and one task');
  const entries = new Map(), flights = new Map(), failures = new Map(), asking = new Map(), answers = new Map(), repeats = [];
  // Everything but the entries is kept per agent AND item: without sharing both agents may pay or ask for the same item at once,
  // and one must not take the other's place (seen live, 23 December 2026).
  const key = (item, agent) => `${agent} ${item}`, others = (map, item, agent) => [...map.values()].filter((x) => x.item === item && x.agent !== agent);
  const view = (e) => { const { data, ...rest } = e; return { ...rest, reusedBy: e.reusedBy.map((x) => ({ ...x })) }; };

  /**
   * Why `agent` could never receive this item from another agent of the task, whatever happens to the purchase, or null.
   * One rule for waiting and for handing over: an agent waits for another one's purchase or owner request only when this is null.
   */
  function never(item, agent, license) {
    const category = categoryOf(item);
    if (!sharing) return 'sharing is switched off for this task';
    if (license !== REUSE_OK) return `the seller does not allow reuse (${license ?? 'no licence stated'})`;
    if (!(readers[agent] ?? []).includes(category)) return `the owner did not allow ${NAMES[agent] ?? agent} to read ${category} data`;
    if (!(maxAgeMs[category] > 0)) return `${category} data is never reused`;
    return null;
  }
  const tooOld = (e) => { const at = Date.parse(e.freshness.observedAt), max = maxAgeMs[e.category] ?? 0; return !Number.isFinite(at) || now() - at > max ? `the data is older than ${Math.round(max / 60_000)} minutes` : null; };
  /** What makes a new purchase of this item something else than a duplicate, or null. */
  const differs = (e, payTo, license) => (e.merchant.payTo !== payTo ? 'from another merchant' : e.sharing.license !== (license ?? 'none') ? `under another licence (${e.sharing.license})` : tooOld(e));
  /** Why `agent` may not reuse this entry now, or null. */
  const refusal = (e, agent) => never(e.item, agent, e.sharing.license) ?? tooOld(e);
  return {
    treasury, task, syncMs, sharing,
    /** Enters a purchase that settled and delivered data. Anything else is refused here. */
    record({ item, agent, authorizedBy, payTo, merchant, symbol, amount, transaction, data, license }) {
      if (!data || typeof data !== 'object') return null;
      const at = now(), e = { item, category: categoryOf(item), merchant: { payTo, name: merchant ?? null }, agent, authorizedBy, asset: symbol, amount: String(amount), at: new Date(at).toISOString(), transaction: transaction ?? null,
        freshness: freshnessOf(data, at), sharing: { license: license?.reuse ?? 'none', licenseFrom: license?.source ?? 'none stated', scope: `treasury ${treasury}, task ${task}` }, reusedBy: [], data };
      // Bought again: the first purchase stays the one that is shared; the second is kept beside it, with what sets it apart, if anything.
      const was = entries.get(item); if (was) repeats.push({ ...e, different: differs(was, e.merchant.payTo, e.sharing.license) }); else entries.set(item, e); failures.delete(key(item, agent)); return view(e);
    },
    /** The entry `agent` may reuse, or why not. */
    check(item, agent) { const e = entries.get(item); if (!e || e.agent === agent) return { ok: false, why: null }; const why = refusal(e, agent); return why ? { ok: false, why, entry: view(e) } : { ok: true, entry: view(e), data: e.data }; },
    reused(item, agent, info) { const e = entries.get(item); if (e && !e.reusedBy.some((x) => x.agent === agent)) e.reusedBy.push({ agent, at: new Date(now()).toISOString(), ...info }); },
    /** Items `agent` may reuse now. */
    reusable: (agent) => [...entries.values()].filter((e) => e.agent !== agent && !refusal(e, agent)).map((e) => ({ item: e.item, from: e.agent })),
    entries: () => [...entries.values()].map(view),
    /** Every purchase that delivered data, a second one of the same item included: `different` says why that one is no duplicate. */
    purchases: () => [...entries.values(), ...repeats].map(view),
    /** For the owner, before a payment: the other agents' purchases, payments and requests for this item. No data. */
    earlier: (item, agent, { payTo, license }) => ({
      bought: [...entries.values(), ...repeats].filter((e) => e.item === item && e.agent !== agent).map((e) => ({ item, agent: e.agent, amount: e.amount, asset: e.asset, at: e.at, authorizedBy: e.authorizedBy, transaction: e.transaction, reusable: !refusal(e, agent), reason: refusal(e, agent), different: differs(e, payTo, license) })),
      buying: others(flights, item, agent).map((f) => f.agent), asked: others(asking, item, agent).map((a) => a.agent), open: others(failures, item, agent).filter((f) => ['unknown', 'unverified-receipt', 'declined'].includes(f.outcome)).map((f) => f.agent),
    }),
    /** Something is on its way for another agent that `agent` could receive too. */
    onItsWay: (item, agent) => [...others(flights, item, agent), ...others(asking, item, agent)].some((x) => !never(item, agent, x.license)),
    /** The purchased data, for the task's combined report in the owner's page. Not part of entries(). */
    dataOf: (item) => entries.get(item)?.data ?? null,
    neverReusable: never,
    fail(item, agent, outcome, name) { failures.set(key(item, agent), { item, agent, outcome, name: name ?? null }); },
    /** The other agent's failed or open purchase of this item. An open one first: it decides whether anything may be sent. */
    failure: (item, agent) => { const f = others(failures, item, agent); return f.find((x) => ['unknown', 'unverified-receipt', 'declined'].includes(x.outcome)) ?? f[0] ?? null; },
    /** Single flight: marks a purchase as in progress, synchronously. Returns the function that ends it. */
    start(item, agent, license) { let end; const p = new Promise((ok) => { end = ok; }), k = key(item, agent); flights.set(k, { item, agent, p, license }); return () => { end(); if (flights.get(k)?.p === p) flights.delete(k); }; },
    inProgress: (item, agent) => others(flights, item, agent)[0]?.p ?? null,
    /** An owner request in progress. Where the data could be shared, the desk lets only the first agent ask. */
    ask(item, agent, license) { const k = key(item, agent); if (asking.has(k)) return; let end; const p = new Promise((ok) => { end = ok; }); asking.set(k, { item, agent, p, end, license }); answers.delete(k); },
    asked: (item, agent) => others(asking, item, agent)[0]?.agent ?? null,
    /** The other agent's owner request for this item, to wait for: { agent, p } (p resolves with the answer), or null. */
    askOf: (item, agent) => { const a = others(asking, item, agent)[0]; return a ? { agent: a.agent, p: a.p } : null; },
    /** Ends an owner request. `outcome`: declined, paid, not paid, not needed, closed (the run ended), cancelled. */
    answered(item, agent, outcome = 'answered') { const k = key(item, agent), a = asking.get(k); if (!a) return; asking.delete(k); answers.set(k, { item, agent, outcome }); a.end(outcome); },
    answerOf: (item, agent) => answers.get(key(item, agent)) ?? null,
    /** What the other agents are still doing that may give `agent` data: purchases and owner requests whose data it could receive. */
    othersPending: (agent) => [...flights.values(), ...asking.values()].filter((x) => x.agent !== agent && !never(x.item, agent, x.license)).map((x) => x.p),
    /**
     * The task as `agent` can see it, built from this registry only. Data is not in it. Who paid is stated per purchase:
     * the agent's own budget ('agent') or the owner's approval ('owner').
     */
    status(agent) {
      const name = (a) => NAMES[a] ?? a;
      return {
        purchased: [...entries.values()].map((e) => { const why = e.agent === agent ? null : refusal(e, agent); return { item: e.item, by: name(e.agent), paidWith: e.authorizedBy === 'owner' ? "the owner's approval" : `${name(e.agent)}'s own budget`, amount: `${e.amount} ${e.asset}`, transaction: e.transaction, observedAt: e.freshness.observedAt, ...(e.agent === agent ? { yours: true } : { reusableByYou: !why, ...(why ? { notReusableBecause: why } : {}) }) }; }),
        buyingNow: [...flights.values()].map((f) => ({ item: f.item, by: name(f.agent) })),
        waitingForOwner: [...asking.values()].map((a) => ({ item: a.item, askedBy: name(a.agent) })),
        notBought: [...failures.values()].map((f) => ({ item: f.item, by: name(f.agent), outcome: f.outcome, reason: f.name, final: !['unknown', 'unverified-receipt', 'declined'].includes(f.outcome) })),
        ownerAnswers: [...answers.values()].map((a) => ({ item: a.item, askedBy: name(a.agent), outcome: a.outcome })),
        sharing: sharing ? `on, for this treasury and task; reuse needs the seller's licence (${REUSE_OK}) and the owner's read permission` : 'off for this task',
      };
    },
  };
}
