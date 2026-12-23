// Recordings of a finished two-agent run (format agent-run/2), for replay on a page without a model.
// A recording is public: it is built from an allowlist of fields and checked against it again when it is read, so a key,
// a session, a signed authorization or a server setting cannot get in by accident, and a file from elsewhere is untrusted
// data. Nothing here pays, signs or calls a model; the replay only draws what this file says happened.
import { STATUSES } from './status.js';
export const FORMAT = 'agent-run/2';
export const LIMITS = { bytes: 1_000_000, events: 600, text: 20_000, short: 400, spanMs: 3_600_000 };
/** Every event the desk and the runner emit. Anything else is not a recording of this software. */
export const EVENTS = [
  'received the task', 'asked for offers', 'read its permissions', 'evaluated an offer', 'asks to buy', 'asks the owner', 'finished', 'ended without a result',
  'request is valid, passed to the agent key', 'reused a purchase of the other agent', 'did not forward the request', 'held the report back once: news from the other agent', 'rejected a request', 'sharing is off: another treasury',
  'payment allowed and settled', 'payment refused', 'payment outcome is open',
  'approval request is waiting', 'approved one exact payment', 'declined the request', 'approval not needed: the other agent bought it', 'approval not needed: the agent already bought it',
  'owner payment settled', 'owner payment did not settle', 'not sent', 'report delivered',
  // since the coordination and fee changes (22 December 2026)
  'waits for the other agent\'s owner request', 'read the task status', 'waits before the report: the other agent is still getting data', 'waits before the report: its own approved payment is being made', 'held the report back once: its own purchase arrived', 'held the report back once: data still on its way',
  'payment not sent: fee above the shop\'s limit', 'payment not made: confirmed on the ledger', 'payment not made', 'waiting for the ledger', 'owner payment not sent: fee above the shop\'s limit', 'approval cancelled: nothing was signed',
  // since the sharing fix (23 December 2026)
  'this purchase would repeat an earlier one', 'finished without all the data it asked for',
];
/** How the owner's approval was signed. software-key: a disposable key in the page; passkey: WebAuthn with user verification required. */
export const METHODS = ['software-key', 'passkey'];
const AGENT = ['research', 'operations'], LAYERS = ['model', 'desk', 'contract', 'settlement', 'owner', 'deliverable'];
const SECRET = /\bS[A-Z2-7]{55}\b|\bsk-[a-z]{2,8}-[A-Za-z0-9_-]{8,}|\bBearer\s+[A-Za-z0-9._-]{12,}/; // a Stellar secret seed, an API key of the sk-…-… shape, a bearer token

const no = (why) => { throw new Error(`not a recording: ${why}`); };
const obj = (v, where) => (v && typeof v === 'object' && !Array.isArray(v) ? v : no(`${where} is not an object`));
const only = (v, keys, where) => { obj(v, where); for (const k of Object.keys(v)) if (!keys.includes(k)) no(`${where}.${k} is not a public field`); return v; };
const str = (max = LIMITS.short, re = null) => (v, w) => (typeof v === 'string' && v.length <= max && (!re || re.test(v)) && !SECRET.test(v) ? v : no(`${w} is not an allowed text`));
const oneOf = (list) => (v, w) => (list.includes(v) ? v : no(`${w} is not one of ${list.join(', ')}`));
const int = (min = 0, max = Number.MAX_SAFE_INTEGER) => (v, w) => (Number.isInteger(v) && v >= min && v <= max ? v : no(`${w} is not a whole number in range`));
const numb = (v, w) => (typeof v === 'number' && Number.isFinite(v) ? v : no(`${w} is not a number`));
const bool = (v, w) => (typeof v === 'boolean' ? v : no(`${w} is not true or false`));
const opt = (f) => (v, w) => (v === null || v === undefined ? null : f(v, w));
const list = (f, max) => (v, w) => (Array.isArray(v) && v.length <= max ? v.map((x, i) => f(x, `${w}[${i}]`)) : no(`${w} is not a list of at most ${max}`));
const shape = (spec) => (v, w) => { only(v, Object.keys(spec), w); const o = {}; for (const [k, f] of Object.entries(spec)) { const x = f(v[k], `${w}.${k}`); if (x !== null && x !== undefined) o[k] = x; } return o; };
const map = (kf, vf, max = 20) => (v, w) => { obj(v, w); const e = Object.entries(v); if (e.length > max) no(`${w} has too many entries`); return Object.fromEntries(e.map(([k, x]) => [kf(k, `${w} key`), vf(x, `${w}.${k}`)])); };

const AMOUNT = str(24, /^\d{1,15}(\.\d{1,7})?$/), SYMBOL = str(12, /^[A-Z0-9]{1,12}$/), ITEM = str(60, /^[a-z0-9-]{1,60}$/), ADDRESS = str(56, /^[GC][A-Z2-7]{55}$/);
const HASH = str(64, /^[0-9a-f]{64}$/), NAME = str(60, /^[A-Za-z][A-Za-z0-9]{0,59}$/), USD = (v, w) => (typeof v === 'number' ? numb(v, w) : str(24, /^-?\d{1,12}(\.\d{1,12})?$/)(v, w));
const MONEY = map(SYMBOL, AMOUNT), TEXT = str(LIMITS.text), LINE = str(2000);
const EVENT = shape({
  at: int(1_500_000_000_000, 4_102_444_800_000), agent: oneOf(AGENT), layer: oneOf(LAYERS), event: oneOf(EVENTS),
  task: opt(str(4000)), item: opt(ITEM), from: opt(oneOf(AGENT)), reason: opt(LINE), why: opt(LINE), outcome: opt(str(40, /^[a-z -]{1,40}$/)), name: opt(NAME), code: opt((v, w) => (typeof v === 'number' ? int(0, 99_999)(v, w) : str(8, /^\d{1,5}$/)(v, w))),
  amount: opt(AMOUNT), symbol: opt(SYMBOL), to: opt(ADDRESS), hash: opt(HASH), authorizedBy: opt(oneOf(['agent', 'owner'])), simulated: opt(bool), fundsMoved: opt(bool), tool: opt(str(40)),
  networkFee: opt(shape({ stroops: int(0, 1e12), paidBy: opt(str(80)) })),
  feeEstimate: opt(shape({ estimateStroops: int(0, 1e12), limitStroops: opt(int(0, 1e12)), basis: opt(str(120)) })), method: opt(oneOf(METHODS)), repeat: opt(bool),
});
const FIGURES = shape({ by: str(120), hoursCovered: numb, minutesPerStep: numb, meaning: str(600), assets: map(SYMBOL, shape(Object.fromEntries(['netChange', 'range', 'largestRise', 'largestFall', 'lastStep', 'typicalStep'].map((k) => [k, str(12, /^[+-]?\d{1,6}\.\d\d%$/)])))) });
const ECON = shape({
  purchases: int(0, 100), spentByAgent: MONEY, spentByOwner: MONEY, openPayments: int(0, 100),
  networkFees: shape({ text: str(200), basis: oneOf(['none', 'measured', 'incomplete']) }),
  model: shape({ text: opt(str(80)), basis: str(120), costUsd: opt(numb), turns: opt(int(0, 1000)), inputTokens: opt(int()), outputTokens: opt(int()) }),
  approvals: shape({ asked: int(0, 100), approved: int(0, 100), declined: int(0, 100) }), fromOtherAgent: list(ITEM, 20), refused: list(shape({ item: ITEM, name: opt(NAME) }), 20), notPaid: opt(list(shape({ item: ITEM, outcome: str(40, /^[a-z -]{1,40}$/), name: opt(NAME) }), 20)),
  sharedLeftUsd: opt(USD), ownLeftUsd: opt(USD), delivered: bool,
});
const RUN = shape({ agent: oneOf(AGENT), state: str(40, /^[a-z -]{1,40}$/), report: opt(TEXT), detail: opt(LINE), provider: shape({ kind: oneOf(['model', 'script']), name: str(120) }), computed: list(FIGURES, 10), econ: ECON,
  items: opt(list(shape({ item: ITEM, status: oneOf(STATUSES), ownerDecision: opt(str(80)), why: opt(str(LIMITS.short)) }), 40)) });
const SUMMARY = shape({
  productsPurchased: int(0, 100), payments: int(0, 100), duplicatePayments: int(0, 100), reuses: int(0, 100), avoided: MONEY, ownerRequestsAvoided: int(0, 100),
  paidBy: map(oneOf(AGENT), MONEY, 2), ownerAuthorized: MONEY, networkFees: list(shape({ agent: oneOf(AGENT), text: opt(str(200)) }), 2), modelCalled: bool, modelUsd: opt(numb), sharedLeftUsd: opt(USD), sharing: bool,
});
const NEED = oneOf(['market-hour', 'market-day', 'market', 'network']);
const COMBINED = shape({ text: TEXT, complete: bool, needs: list(NEED, 4), missing: list(NEED, 4), summary: SUMMARY });
const BUDGETS = shape({ shared: shape({ limitUsd: USD, leftUsd: USD }), agents: map(oneOf(AGENT), shape({ perPaymentUsd: USD, dailyUsd: USD, leftUsd: USD, payees: list(ADDRESS, 10) }), 2) });
/** The settings the run started with (run-config.js). Budgets here are those before the run; meta.budgets holds those after it. */
const CONFIG = shape({
  agents: map(oneOf(AGENT), shape({ perPaymentUsd: opt(USD), dailyUsd: opt(USD), leftUsd: opt(USD), payees: opt(list(ADDRESS, 10)) }), 2), shared: shape({ limitUsd: opt(USD), leftUsd: opt(USD) }), balances: opt(shape({ USDC: opt(AMOUNT), XLM: opt(AMOUNT) })),
  sharing: bool, payments: oneOf(['testnet', 'simulated']), ownerMethod: opt(oneOf(METHODS)), planner: opt(shape({ kind: oneOf(['model', 'script']), name: str(120) })),
  fees: shape({ shopFeeLimitStroops: opt(int(0, 1e12)), modelRunUsd: opt(numb), modelMaxTurns: opt(int(0, 1000)) }), policyVersion: opt(int(1, 99)), software: opt(shape({ version: opt(str(40)), commit: opt(str(40, /^[0-9a-f]{7,40}$/)), modified: opt(bool) })),
});
const META = shape({
  date: str(30, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/), task: str(4000), sharing: bool, payments: oneOf(['testnet', 'simulated']),
  planner: shape({ kind: oneOf(['model', 'script']), name: str(120) }), owner: shape({ by: oneOf(['person', 'test-script']), method: opt(oneOf(METHODS)), note: str(400) }),
  treasury: shape({ network: opt(oneOf(['testnet'])), account: opt(ADDRESS) }), budgets: BUDGETS, recordedBy: str(120), config: opt(CONFIG),
});
const RECORDING = shape({ format: oneOf([FORMAT]), meta: META, events: list(EVENT, LIMITS.events), runs: list(RUN, 2), combined: opt(COMBINED) });

/** Checks a recording against the allowlist and returns a copy that holds only the fields it read. Throws `not a recording: …`. */
export function checkRecording(x) {
  if (typeof x === 'string') { if (x.length > LIMITS.bytes) no('the file is too large'); try { x = JSON.parse(x); } catch { no('the file is not JSON'); } }
  obj(x, 'recording'); if (JSON.stringify(x).length > LIMITS.bytes) no('the file is too large');
  const r = RECORDING(x, 'recording');
  if (r.meta.config && (r.meta.config.sharing !== r.meta.sharing || r.meta.config.payments !== r.meta.payments)) no('its settings disagree about sharing or payments');
  if (!r.events.length) no('it has no events'); if (r.runs.length !== 2 || r.runs[0].agent === r.runs[1].agent) no('it does not hold one run of each agent');
  for (let i = 1; i < r.events.length; i++) if (r.events[i].at < r.events[i - 1].at) no('its events are not in time order');
  if (r.events.at(-1).at - r.events[0].at > LIMITS.spanMs) no('its events span more than an hour');
  return r;
}

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? Number(x) : x)));
const pickEvent = (e) => { const o = {}; for (const k of ['at', 'agent', 'layer', 'event', 'task', 'item', 'from', 'reason', 'why', 'outcome', 'name', 'code', 'amount', 'symbol', 'to', 'hash', 'authorizedBy', 'simulated', 'fundsMoved', 'tool', 'feeEstimate', 'method', 'repeat']) if (e[k] !== undefined && e[k] !== null) o[k] = e[k]; if (e.networkFee) o.networkFee = { stroops: Number(e.networkFee.stroops), ...(e.networkFee.paidBy ? { paidBy: String(e.networkFee.paidBy) } : {}) }; return plain(o); };

/** Collects desk events as they happen, keeping only the public fields. */
export function createRecorder() {
  const list = [];
  return { event: (e) => { if (list.length < LIMITS.events) list.push(pickEvent(e)); }, events: () => list.slice() };
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
/** A recording from what the page holds at the end of a run. Every value is copied field by field; nothing is passed through whole. */
export function buildRecording({ meta, events, runs, combined, now = () => new Date() }) {
  const b = meta.budgets;
  const r = {
    format: FORMAT,
    meta: { date: now().toISOString(), task: String(meta.task), sharing: !!meta.sharing, payments: meta.payments, planner: pick(meta.planner, ['kind', 'name']), owner: pick(meta.owner, ['by', 'method', 'note']), treasury: pick(meta.treasury, ['network', 'account']),
      budgets: { shared: pick(b.shared, ['limitUsd', 'leftUsd']), agents: Object.fromEntries(Object.entries(b.agents).filter(([a]) => AGENT.includes(a)).map(([a, x]) => [a, pick(x, ['perPaymentUsd', 'dailyUsd', 'leftUsd', 'payees'])])) }, recordedBy: 'treasury page, v0.4.0', ...(meta.config ? { config: meta.config } : {}) },
    events: events.map(pickEvent),
    runs: runs.map((x) => ({ agent: x.agent, state: x.out.state, report: x.out.report ?? null, detail: x.out.detail?.message ?? null, provider: pick(x.out.provider, ['kind', 'name']), computed: x.desk.computed(), items: x.desk.items().map((y) => ({ item: y.item, status: y.status, ...(y.ownerDecision ? { ownerDecision: y.ownerDecision } : {}), ...(y.why ? { why: String(y.why).slice(0, LIMITS.short) } : {}) })),
      econ: { ...pick(x.econ, ['purchases', 'spentByAgent', 'spentByOwner', 'openPayments', 'fromOtherAgent', 'sharedLeftUsd', 'ownLeftUsd', 'delivered']), networkFees: pick(x.econ.networkFees, ['text', 'basis']), model: pick(x.econ.model, ['text', 'basis', 'costUsd', 'turns', 'inputTokens', 'outputTokens']), approvals: pick(x.econ.approvals, ['asked', 'approved', 'declined']), refused: x.econ.refused.map((y) => pick(y, ['item', 'name'])), notPaid: (x.econ.notPaid ?? []).map((y) => pick(y, ['item', 'outcome', 'name'])) } })),
    combined: combined ? { text: combined.text, complete: combined.complete, needs: combined.needs ?? [], missing: combined.missing ?? [], summary: pick(combined.summary, ['productsPurchased', 'payments', 'duplicatePayments', 'reuses', 'avoided', 'ownerRequestsAvoided', 'paidBy', 'ownerAuthorized', 'networkFees', 'modelCalled', 'modelUsd', 'sharedLeftUsd', 'sharing']) } : null,
  };
  return checkRecording(plain(r));
}

/** Who approved in a recorded run, in words, from its owner field. The page can only tell an automated browser from any other; it cannot prove who clicked. */
export function ownerWords({ by, method }) {
  const key = method === 'passkey' ? 'a passkey' : 'a software key';
  return by === 'person' ? { short: `Approval by a person, with ${key}`, signer: 'Owner keys, clicked by a person', lead: 'A person approved this payment.', notice: `It was signed with ${key}, in a browser that no test tool controlled. The page cannot prove who clicked.` }
    : { short: `Approval by a test script, ${method === 'passkey' ? 'virtual passkey' : 'software key'}`, signer: 'Owner keys, test script', lead: 'No person approved this payment.', notice: `A test script clicked Approve, with ${method === 'passkey' ? 'a virtual passkey. No physical device signed' : 'a software key'}.` };
}
/** What a visitor should know about the reports of a recorded run, although the payments went well. */
export function runNotes(r) {
  const early = [...new Set(r.events.filter((e) => e.event === 'finished without all the data it asked for').map((e) => e.agent))];
  return early.map((a) => `The ${a === 'research' ? 'Research' : 'Operations'} Agent sent its own report before all the data it asked for had arrived. That report is incomplete. The combined report is ${r.combined?.complete ? 'complete' : 'incomplete too'}.`);
}
/** Which software made the recording. Recordings before 23 December 2026 do not say it. */
export function sourceNote(r) {
  const s = r.meta.config?.software;
  return s?.commit ? `Recorded with v${s.version}, source ${s.commit.slice(0, 7)}${s.modified ? ' with local changes' : ''}. Later changes to the software were tested offline, not in a live run.` : '';
}
