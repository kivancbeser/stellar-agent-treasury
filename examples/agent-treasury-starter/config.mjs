// Reads config.json, or the example if you have none. It holds limits only: there is no field for a key.
import { existsSync, readFileSync } from 'node:fs';
import { PAYEES } from '../../web/agent/simulation.js';
const here = (f) => new URL(f, import.meta.url);
export function load(file = existsSync(here('./config.json')) ? './config.json' : './config.example.json') {
  const c = JSON.parse(readFileSync(here(file), 'utf8')), money = (v, where) => { if (!/^\d{1,9}(\.\d{1,7})?$/.test(v) || Number(v) <= 0) throw new Error(`${where}: write an amount above zero as text, for example "2.50"`); return v; };
  const agents = Object.fromEntries(['research', 'operations'].map((name) => {
    const a = c.agents?.[name]; if (!a) throw new Error(`agents.${name} is missing`);
    const payees = (a.maySpendAt ?? []).map((p) => PAYEES[p] ?? p); if (!payees.length) throw new Error(`agents.${name}.maySpendAt needs at least one payee`);
    return [name, { perPayment: money(a.perPaymentUsd, `${name}.perPaymentUsd`), daily: money(a.dailyUsd, `${name}.dailyUsd`), payees }];
  }));
  return { shared: money(c.sharedDailyUsd, 'sharedDailyUsd'), balances: { USDC: '20', XLM: '0' }, agents };
}
