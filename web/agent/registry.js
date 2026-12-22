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
  const entries = new Map(), flights = new Map(), failures = new Map(), asking = new Map(), answers = new Map();
  const view = (e) => { const { data, ...rest } = e; return { ...rest, reusedBy: e.reusedBy.map((x) => ({ ...x })) }; };

  /** Why `agent` may not reuse this entry, or null. */
  function refusal(e, agent) {
    if (!sharing) return 'sharing is switched off for this task';
    if (e.sharing.license !== REUSE_OK) return `the seller does not allow reuse (${e.sharing.license})`;
    if (!(readers[agent] ?? []).includes(e.category)) return `the owner did not allow ${NAMES[agent] ?? agent} to read ${e.category} data`;
    const at = Date.parse(e.freshness.observedAt), max = maxAgeMs[e.category] ?? 0;
    if (!Number.isFinite(at) || now() - at > max) return `the data is older than ${Math.round(max / 60_000)} minutes`;
    return null;
  }
  return {
    treasury, task, syncMs, sharing,
    /** Enters a purchase that settled and delivered data. Anything else is refused here. */
    record({ item, agent, authorizedBy, payTo, merchant, symbol, amount, transaction, data, license }) {
      if (!data || typeof data !== 'object' || entries.has(item)) return null;
      const at = now(), e = { item, category: categoryOf(item), merchant: { payTo, name: merchant ?? null }, agent, authorizedBy, asset: symbol, amount: String(amount), at: new Date(at).toISOString(), transaction: transaction ?? null,
        freshness: freshnessOf(data, at), sharing: { license: license?.reuse ?? 'none', licenseFrom: license?.source ?? 'none stated', scope: `treasury ${treasury}, task ${task}` }, reusedBy: [], data };
      entries.set(item, e); failures.delete(item); return view(e);
    },
    /** The entry `agent` may reuse, or why not. */
    check(item, agent) { const e = entries.get(item); if (!e || e.agent === agent) return { ok: false, why: null }; const why = refusal(e, agent); return why ? { ok: false, why, entry: view(e) } : { ok: true, entry: view(e), data: e.data }; },
    reused(item, agent, info) { const e = entries.get(item); if (e && !e.reusedBy.some((x) => x.agent === agent)) e.reusedBy.push({ agent, at: new Date(now()).toISOString(), ...info }); },
    /** Items `agent` may reuse now. */
    reusable: (agent) => [...entries.values()].filter((e) => e.agent !== agent && !refusal(e, agent)).map((e) => ({ item: e.item, from: e.agent })),
    entries: () => [...entries.values()].map(view),
    /** The purchased data, for the task's combined report in the owner's page. Not part of entries(). */
    dataOf: (item) => entries.get(item)?.data ?? null,
    fail(item, agent, outcome, name) { if (!entries.has(item)) failures.set(item, { agent, outcome, name: name ?? null }); },
    failure: (item, agent) => { const f = failures.get(item); return f && f.agent !== agent ? f : null; },
    /** Single flight: marks a purchase as in progress, synchronously. Returns the function that ends it. */
    start(item, agent) { let end; const p = new Promise((ok) => { end = ok; }); flights.set(item, { agent, p }); return () => { end(); if (flights.get(item)?.p === p) flights.delete(item); }; },
    inProgress: (item, agent) => { const f = flights.get(item); return f && f.agent !== agent ? f.p : null; },
    /** The other agents' purchases in progress, for the bounded wait before a report. */
    othersInFlight: (agent) => [...flights.values()].filter((f) => f.agent !== agent).map((f) => f.p),
    /** An owner request in progress, one per item for the whole task: the first agent to ask owns it. */
    ask(item, agent) { if (asking.has(item)) return; let end; const p = new Promise((ok) => { end = ok; }); asking.set(item, { agent, p, end }); answers.delete(item); },
    asked: (item, agent) => { const a = asking.get(item); return a && a.agent !== agent ? a.agent : null; },
    /** The other agent's owner request for this item, to wait for: { agent, p } (p resolves with the answer), or null. */
    askOf: (item, agent) => { const a = asking.get(item); return a && a.agent !== agent ? { agent: a.agent, p: a.p } : null; },
    /** Ends an owner request. `outcome`: declined, paid, not paid, not needed, closed (the run ended), cancelled. */
    answered(item, agent, outcome = 'answered') { const a = asking.get(item); if (a?.agent !== agent) return; asking.delete(item); answers.set(item, { agent, outcome }); a.end(outcome); },
    answerOf: (item) => answers.get(item) ?? null,
    /** What the other agents are still doing that may give `agent` data: purchases in flight and owner requests waiting. */
    othersPending: (agent) => [...[...flights.values()].filter((f) => f.agent !== agent).map((f) => f.p), ...[...asking.values()].filter((a) => a.agent !== agent).map((a) => a.p)],
    /**
     * The task as `agent` can see it, built from this registry only. Data is not in it. Who paid is stated per purchase:
     * the agent's own budget ('agent') or the owner's approval ('owner').
     */
    status(agent) {
      const name = (a) => NAMES[a] ?? a;
      return {
        purchased: [...entries.values()].map((e) => { const why = e.agent === agent ? null : refusal(e, agent); return { item: e.item, by: name(e.agent), paidWith: e.authorizedBy === 'owner' ? "the owner's approval" : `${name(e.agent)}'s own budget`, amount: `${e.amount} ${e.asset}`, transaction: e.transaction, observedAt: e.freshness.observedAt, ...(e.agent === agent ? { yours: true } : { reusableByYou: !why, ...(why ? { notReusableBecause: why } : {}) }) }; }),
        buyingNow: [...flights.entries()].map(([item, f]) => ({ item, by: name(f.agent) })),
        waitingForOwner: [...asking.entries()].map(([item, a]) => ({ item, askedBy: name(a.agent) })),
        notBought: [...failures.entries()].map(([item, f]) => ({ item, by: name(f.agent), outcome: f.outcome, reason: f.name, final: !['unknown', 'unverified-receipt', 'declined'].includes(f.outcome) })),
        ownerAnswers: [...answers.entries()].map(([item, a]) => ({ item, askedBy: name(a.agent), outcome: a.outcome })),
        sharing: sharing ? `on, for this treasury and task; reuse needs the seller's licence (${REUSE_OK}) and the owner's read permission` : 'off for this task',
      };
    },
  };
}
