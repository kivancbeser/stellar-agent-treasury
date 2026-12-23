// The state of the treasury's work at a glance: who is working or waiting, what was paid, reused or stopped, and why the last
// decision was made. Pure: it reads desk events and receipts only, so a live run, a simulation and a replay use the same code.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';
import { AGENTS } from './tools.js';

const PAID = ['confirmed', 'paid'], STOPPED = ['refused', 'failed-on-chain'], NEVER = ['not-sent', 'lapsed'];
const STATE = {
  'received the task': 'working', 'approval request is waiting': 'waiting for the owner', 'waits for the other agent\'s owner request': 'waiting for shared data',
  'waits before the report: the other agent is still getting data': 'waiting for shared data', 'waits before the report: its own approved payment is being made': 'waiting for the ledger', 'payment outcome is open': 'waiting for the ledger', 'waiting for the ledger': 'waiting for the ledger',
  'approval cancelled: nothing was signed': 'waiting for the owner', 'ended without a result': 'ended without a result', finished: 'finished', 'finished without all the data it asked for': 'finished, data missing',
};
const ENDED = ['finished', 'finished, data missing', 'ended without a result'];
const add = (o, symbol, amount) => { o[symbol] = formatAmount(parseAmount(o[symbol] ?? '0') + parseAmount(String(amount))); };

/** The last decision in plain words: { kind: 'allowed' | 'blocked' | 'reused' | 'owner' | 'approved', text } or null. `why(name)` explains a refusal. */
function decisionOf(e, why) {
  const a = AGENTS[e.agent]?.name ?? 'The agent', price = e.amount ? `${e.amount} ${e.symbol}` : 'this payment';
  if (e.event === 'reused a purchase of the other agent') return { kind: 'reused', text: `${a} received ${e.item} from ${AGENTS[e.from]?.name ?? 'the other agent'}. The seller allows reuse inside this task, so it was not paid for twice.` };
  if (e.event === 'payment allowed and settled') return { kind: 'allowed', text: `${a} paid ${price} for ${e.item} alone: approved recipient, and inside its own and the shared limits.` };
  if (e.event === 'owner payment settled') return { kind: 'approved', text: `The owner's keys paid ${price} for ${e.item}, once. The agents' budgets and limits did not change.` };
  if (e.event === 'payment refused') return { kind: 'blocked', text: `${a} was stopped at ${e.item}. ${why(e.name)}` };
  if (e.event === 'evaluated an offer' && e.outcome === 'needs-human') return { kind: 'owner', text: `${a} may not buy ${e.item} alone. ${why(e.name)}` };
  if (e.event === 'evaluated an offer' && e.outcome === 'allow') return { kind: 'allowed', text: `${a} may buy ${e.item} alone: it fits every limit.` };
  if (/^approval not needed/.test(e.event)) return { kind: 'reused', text: `The owner did not have to pay for ${e.item}: it was already bought.` };
  if (e.event === 'declined the request') return { kind: 'blocked', text: `The owner declined ${e.item}. Nothing was paid.` };
  if (/^(owner )?payment not (sent|made)/.test(e.event)) return { kind: 'blocked', text: `${e.item} was not paid. No money moved.` };
  return null;
}

/** `events`: desk events in order; `receipts`: contract and settlement results. Amounts stay per asset: assets are never added up. */
export function overviewOf({ events = [], receipts = [], why = (n) => n ?? '' }) {
  const agents = {}, waiting = new Set(); let reused = 0, last = null;
  for (const e of events) {
    const key = `${e.agent}:${e.item}`;
    if (!ENDED.includes(agents[e.agent])) agents[e.agent] = STATE[e.event] ?? (e.layer === 'owner' && agents[e.agent]) ?? 'working'; // a click by the owner does not change what the agent does
    if (e.event === 'approval request is waiting' || e.event === 'approval cancelled: nothing was signed') waiting.add(key);
    else if (['approved one exact payment', 'declined the request'].includes(e.event) || /^approval not needed/.test(e.event)) waiting.delete(key);
    if (e.event === 'reused a purchase of the other agent') reused++;
    last = decisionOf(e, why) ?? last;
  }
  const byAgents = {}, byOwner = {}, n = { paid: 0, stopped: 0, never: 0, open: 0 };
  for (const r of receipts) {
    if (PAID.includes(r.outcome)) { n.paid++; add(r.authorizedBy === 'owner' ? byOwner : byAgents, r.symbol, r.amount); }
    else if (STOPPED.includes(r.outcome)) n.stopped++; else if (NEVER.includes(r.outcome)) n.never++; else n.open++;
  }
  return { agents, waiting: waiting.size, reused, last, ...n, byAgents, byOwner };
}
