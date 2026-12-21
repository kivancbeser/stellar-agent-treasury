// NOT a model. A fixed script with the same interface as a model provider, for tests and for the walkthrough without AI.
// It ignores the wording of the task, always takes the same steps, and everything that shows it must say so.
import { appendResults, callsOf, startMessages } from './tools.js';

const ROLE = {
  research: { small: 'market-hour', large: 'market-day', why: 'fixed step: the hourly prices', whyLarge: 'fixed step: the daily prices, above the limit per payment' },
  operations: { small: 'network-report', large: null, why: 'fixed step: the network health report' },
};
const pct = (v) => ((Math.max(...v.map((x) => x.usd)) / Math.min(...v.map((x) => x.usd)) - 1) * 100).toFixed(2);
const prices = (d) => Object.entries(d.prices).map(([k, v]) => [k, pct(v)]).sort((a, b) => b[1] - a[1]);
const SIGN = 'Written by a fixed script, not by a model.';
const health = (h) => `Network status: ${h.status}. Average ledger time ${h.averageLedgerSeconds} s over ${h.ledgersSampled} ledgers (${h.time}).`;
const hour = (h) => { const a = prices(h); return `${a[0][0]} moved most in the hour: ${a.map(([k, v]) => `${k} ${v}%`).join(', ')} between its lowest and highest price.`; };
function writeReport(agent, got, reused = {}) {
  const extra = agent === 'operations' ? (reused['market-hour'] ? ` Reused from the Research Agent, no charge: ${hour(reused['market-hour'])}` : '') : (reused['network-report'] ? ` Reused from the Operations Agent, no charge: ${health(reused['network-report'])}` : '');
  if (agent === 'operations') { const h = got['network-report']; return h ? `${health(h)} Figures come from the purchased ${h.savedSnapshot ? 'report, a saved snapshot' : 'report'}.${extra} ${SIGN}` : `The health report could not be bought, so there is no answer.${extra} ${SIGN}`; }
  const h = got['market-hour'], d = got['market-day'];
  if (!h) return `The hourly prices could not be bought, so there is no answer.${extra} ${SIGN}`;
  return `${hour(h)} ${d ? `Over 20 hours: ${prices(d).map(([k, v]) => `${k} ${v}%`).join(', ')}.` : 'The daily prices were not bought, so there is no comparison with the day.'} Figures come from the purchased data${h.savedSnapshot ? ', a saved snapshot' : ''}.${extra} ${SIGN}`;
}
export const scriptProvider = {
  kind: 'script', name: 'Fixed script (no AI)',
  async complete({ agent, messages }) {
    const base = ROLE[agent], calls = messages.filter((m) => m.role === 'assistant').flatMap((m) => callsOf(m.content)), n = calls.length;
    const result = (tool, item) => { const c = calls.filter((x) => x.name === tool && (!item || x.input.item === item)).at(-1); if (!c) return null; const r = messages.flatMap((m) => (m.role === 'user' && Array.isArray(m.content) ? m.content : [])).find((x) => x.tool_use_id === c.id); return r ? JSON.parse(r.content) : null; };
    const use = (name, input = {}) => ({ content: [{ type: 'tool_use', id: `script_${n + 1}`, name, input }], stop: 'tool_use', usage: null, model: null });
    if (n === 0) return use('list_offers'); if (n === 1) return use('get_permissions');
    const sale = result('list_offers')?.data?.offers?.map((o) => o.item) ?? [], named = (k) => k && (sale.find((x) => x === k) ?? sale.find((x) => x.startsWith(k)) ?? k), role = { ...base, small: named(base.small), large: named(base.large) };
    if (!result('evaluate_offer', role.small)) return use('evaluate_offer', { item: role.small });
    const small = result('buy', role.small); if (!small) return use('buy', { item: role.small, reason: role.why });
    const ask = role.large && result('ask_owner', role.large), status = result('approval_status'), checks = calls.filter((c) => c.name === 'approval_status').length;
    if (role.large && !ask) return use('ask_owner', { item: role.large, reason: role.whyLarge });
    if (ask?.id && (!status || (['waiting', 'signing'].includes(status.state) && checks < 3))) return use('approval_status', { id: ask.id });
    // One fixed reaction to the desk's news: reuse each item the other agent bought, once. No reasoning about the task.
    const said = messages.flatMap((m) => (m.role === 'user' && Array.isArray(m.content) ? m.content : [])).map((x) => String(x.content ?? '')).join(' ');
    const news = [...new Set([...said.matchAll(/ purchased ([a-z0-9-]{1,40})\./g)].map((x) => x[1]))].filter((i) => i !== role.small && i !== role.large);
    const next = news.find((i) => !calls.some((c) => c.name === 'buy' && c.input.item === i)); if (next) return use('buy', { item: next, reason: 'fixed step: reuse what the other agent bought' });
    const reused = Object.fromEntries(news.map((i) => [i, result('buy', i)]).filter(([, r]) => r?.outcome === 'reused').map(([i, r]) => [i, r.data]));
    return use('submit_report', { text: writeReport(agent, { [base.small]: small.data, ...(base.large ? { [base.large]: status?.data } : {}) }, reused) });
  },
};
/** A provider as a turn function inside the page, without a server. Used for the script only: a real model needs a server-side credential. */
export const localTurn = (provider) => async (req) => {
  const messages = req.messages ? appendResults(req.messages, req.results) : startMessages(req.task);
  const r = await provider.complete({ agent: req.agent, messages });
  return { token: 'local', messages: [...messages, { role: 'assistant', content: r.content }], stop: r.stop, usage: r.usage, provider: { kind: provider.kind, name: provider.name } };
};
