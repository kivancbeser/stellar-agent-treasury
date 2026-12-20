// "Who gets the last dollar?", the same steps for both treasuries. The agents spend with ordinary payments until only one more payment
// fits the shared budget, while each still has room in its own. Then both ask at the same moment. Who is paid is not known here.
import { formatAmount, parseAmount } from '../../sdk/src/index.js';

const min = (...v) => v.reduce((a, b) => (a < b ? a : b)), usd = (v) => parseAmount(String(v));
/** Fixed amounts for testnet: 0.05 of room, because the oracle price of a USDC is close to one dollar, not exactly one. */
export const PLAN = { simulation: { last: '1', reserve: '1', cap: '5' }, testnet: { last: '1', reserve: '1.05', cap: '4.5' } };
const cents = (v) => v - (v % 100_000n); // whole cents
export async function challenge(bank, { onPayment = () => {}, pause = 0 } = {}) {
  const plan = PLAN[bank.kind], reserve = usd(plan.reserve), to = { research: bank.payees.shop, operations: bank.payees.ops }, filled = [];
  for (let i = 0, idle = 0; idle < 2 && i < 40; i++) {
    const agent = i % 2 ? 'operations' : 'research', s = await bank.snapshot(), a = s.agents[agent];
    const n = cents(min(usd(plan.cap), usd(a.perPaymentUsd), usd(s.shared.leftUsd) - reserve, usd(a.leftUsd) - reserve));
    if (n <= 0n) { idle++; continue; } idle = 0;
    const r = { ...await bank.pay(agent, { to: to[agent], amount: formatAmount(n), symbol: 'USDC' }), agent, authorizedBy: 'agent' }; filled.push(r); onPayment(r);
    if (r.outcome !== 'confirmed') throw Object.assign(new Error(`The shared budget could not be prepared: ${r.name ?? r.why ?? r.outcome}.`), { filled });
    if (pause) await new Promise((ok) => setTimeout(ok, pause));
  }
  const s = await bank.snapshot();
  if (usd(s.shared.leftUsd) < usd(plan.last) || Object.values(s.agents).some((a) => usd(a.leftUsd) < usd(plan.last))) throw Object.assign(new Error('This treasury has already spent its shared budget. It becomes free again 24 hours after each payment, or you can create a new test treasury.'), { filled, spent: true });
  const x = await bank.race(['research', 'operations'].map((agent) => ({ agent, to: to[agent], amount: plan.last, symbol: 'USDC' })));
  return { ...x, filled, results: x.results.map((r) => ({ ...r, authorizedBy: 'agent' })) };
}
