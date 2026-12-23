// What became of each item an agent looked at or asked for, in fixed words. From the desk's own records, never from model text.
// Only "declined by the owner" means that the owner said no. Every other end has another name, so that a report cannot blame the
// owner for a request that was never shown, never answered or lost on the way.
export const STATUSES = ['not requested', 'being bought', 'waiting for the other agent', 'waiting for the owner', 'being paid by the owner', 'declined by the owner', 'cancelled', 'no answer in time',
  'not available from the other agent', 'refused by the rules', 'payment failed', 'outcome not known', 'paid, data not delivered', 'delivered', 'reused'];
const HAVE = ['delivered', 'reused'];
/** What an agent asked for and does not have. An item it only looked at was never wanted. */
export const missingOf = (items) => items.filter((x) => x.status !== 'not requested' && !HAVE.includes(x.status));
/** `market-day (no answer in time), …` */
export const missingText = (list) => list.map((x) => `${x.item} (${x.status})`).join(', ');
/** The owner's decisions as this agent's records hold them, for the check of its report (claims.js). */
export const decisionsOf = (items) => ({ asked: items.filter((x) => x.askedOwner).map((x) => x.item), approved: items.filter((x) => x.ownerDecision === 'approved').map((x) => x.item), declined: items.filter((x) => x.status === 'declined by the owner').map((x) => x.item) });
/** The same from recorded events, for a recording: what the owner was asked for this agent, and what was declined for it or for the agent it waited for. */
export function decisionsFromEvents(events, agent) {
  const of = (event, who) => events.filter((e) => e.event === event && who(e)).map((e) => e.item), waited = of('waits for the other agent\'s owner request', (e) => e.agent === agent);
  return { asked: of('approval request is waiting', (e) => e.agent === agent), approved: of('approved one exact payment', (e) => e.agent === agent), declined: [...of('declined the request', (e) => e.agent === agent), ...of('declined the request', (e) => e.agent !== agent && waited.includes(e.item))] };
}
