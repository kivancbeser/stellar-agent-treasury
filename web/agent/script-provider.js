// NOT a model. A fixed script with the same interface as a model provider, for tests and for the walkthrough without AI.
// It ignores the wording of the task, always takes the same steps, and everything that shows it must say so.
import { appendResults, callsOf, startMessages } from './tools.js';

const ROLE = {
  research: { small: 'market-hour', large: 'market-day', why: 'fixed step: the hourly prices', whyLarge: 'fixed step: the daily prices, above the limit per payment' },
  operations: { small: 'network-report', large: null, why: 'fixed step: the network health report' },
};
const pct = (v) => ((Math.max(...v.map((x) => x.usd)) / Math.min(...v.map((x) => x.usd)) - 1) * 100).toFixed(2);
const prices = (d) => Object.entries(d.prices).map(([k, v]) => [k, pct(v)]).sort((a, b) => b[1] - a[1]);
function writeReport(agent, got) {
  if (agent === 'operations') { const h = got['network-report']; return h ? `Network status: ${h.status}. Average ledger time ${h.averageLedgerSeconds} s over ${h.ledgersSampled} ledgers (${h.time}). Figures come from the purchased ${h.savedSnapshot ? 'report, a saved snapshot' : 'report'}. Written by a fixed script, not by a model.` : 'The health report could not be bought, so there is no answer. Written by a fixed script, not by a model.'; }
  const h = got['market-hour'], d = got['market-day'];
  if (!h) return 'The hourly prices could not be bought, so there is no answer. Written by a fixed script, not by a model.';
  const a = prices(h);
  return `${a[0][0]} moved most in the hour: ${a.map(([k, v]) => `${k} ${v}%`).join(', ')} between its lowest and highest price. ${d ? `Over 20 hours: ${prices(d).map(([k, v]) => `${k} ${v}%`).join(', ')}.` : 'The daily prices were not bought, so there is no comparison with the day.'} Figures come from the purchased data${h.savedSnapshot ? ', a saved snapshot' : ''}. Written by a fixed script, not by a model.`;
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
    return use('submit_report', { text: writeReport(agent, { [base.small]: small.data, ...(base.large ? { [base.large]: status?.data } : {}) }) });
  },
};
/** A provider as a turn function inside the page, without a server. Used for the script only: a real model needs a server-side credential. */
export const localTurn = (provider) => async (req) => {
  const messages = req.messages ? appendResults(req.messages, req.results) : startMessages(req.task);
  const r = await provider.complete({ agent: req.agent, messages });
  return { token: 'local', messages: [...messages, { role: 'assistant', content: r.content }], stop: r.stop, usage: r.usage, provider: { kind: provider.kind, name: provider.name } };
};
