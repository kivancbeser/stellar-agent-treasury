// "Was this already sent?", answered across tabs, reloads and repeated clicks. Holds no key and no signature: only a name,
// a state and, when known, a transaction hash. An entry is written BEFORE the payment starts. If the page dies in between,
// the entry stays `started`, and the same payment is not sent again until someone has looked at the ledger.
// This is a browser guard: another browser or a cleared storage does not know it. The contract's limits hold either way.
const KEY = 'hpq-payments-v1', MAX = 200, SETTLED = ['confirmed', 'paid', 'refused', 'rejected', 'failed-on-chain', 'lapsed', 'not-sent'];
export class AlreadySent extends Error { constructor(entry) { super(entry.state === 'started' ? 'This payment was already started, in another tab or before a reload. Its outcome is not known, so it is not sent again.' : 'This payment was already made.'); this.code = 'ALREADY_SENT'; this.entry = entry; } }

export function createJournal({ scope, storage = localStorage, locks = globalThis.navigator?.locks, now = () => Date.now() }) {
  const read = () => { try { return JSON.parse(storage.getItem(KEY)) ?? {}; } catch { return {}; } };
  const full = (k) => `${scope}|${k}`;
  function put(k, entry) {
    const all = { ...read(), [full(k)]: { ...entry, at: now() } }, keys = Object.keys(all).sort((a, b) => all[a].at - all[b].at);
    for (const x of keys) { if (Object.keys(all).length <= MAX) break; if (SETTLED.includes(all[x].state)) delete all[x]; } // an open entry is never dropped
    storage.setItem(KEY, JSON.stringify(all));
  }
  const entry = (k) => read()[full(k)] ?? null;
  const locked = (k, fn) => (locks ? locks.request(`hpq-pay|${full(k)}`, { ifAvailable: true }, (l) => { if (!l) throw new AlreadySent({ state: 'started' }); return fn(); }) : fn());
  return {
    entry, put,
    open: () => Object.entries(read()).filter(([k, v]) => k.startsWith(`${scope}|`) && !SETTLED.includes(v.state)).map(([k, v]) => ({ key: k.slice(scope.length + 1), ...v })),
    /**
     * Runs fn at most once at a time per name. While an outcome is open the name stays blocked for everyone; after it paid it stays
     * blocked for the same `run` (one task, or one approval request). A refused payment may be tried again.
     */
    once: (k, fn, run = null) => locked(k, async () => {
      const old = entry(k); if (old && (!SETTLED.includes(old.state) || (['confirmed', 'paid'].includes(old.state) && old.run === run))) throw new AlreadySent(old);
      const set = (key, e) => put(key, { ...e, run });
      set(k, { state: 'started', hash: null });
      let r; try { r = await fn(); } catch (e) { if (!e.maybeSent) set(k, { state: 'not-sent', hash: null }); throw e; }
      set(k, { state: r?.outcome ?? 'started', hash: r?.hash ?? null }); return r;
    }),
  };
}
