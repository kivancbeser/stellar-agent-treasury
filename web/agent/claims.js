// Money statements in an agent's own text, checked against the treasury software's verified accounts. Pure: no network.
//
// The model writes its report; the software knows who paid what. A sentence of the report that talks about money (budget, spent,
// paid, cost, left, fee) and names an amount is compared with the verified figures. A statement that contradicts them, or names an
// amount the records do not hold, is flagged next to the report: the page never shows it as a verified fact. The check is narrow on
// purpose (fixed patterns, no language model): it can miss a claim, so the page says "checked", not "correct".

const MONEY_WORDS = /\b(budget|spent|spend|paid|pay|cost|costs|charged|left|remaining|fee|fees)\b/i;
const AMOUNT = /(?:\$\s?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s?(USDC|XLM|USD|dollars?)\b)/gi;
const PART_OF = /(\d+(?:\.\d+)?)(?=\s+(?:out\s+)?of\s+\d+(?:\.\d+)?\s?(USDC|XLM|USD|dollars?)\b)/gi; // "6 of 8 USDC left": the first number has the second one's unit
const OWN = /\b(my|own|its own|our|the agent'?s)\s+(\w+\s+){0,2}budget\b|\bbudget\s+of\s+(the\s+)?(research|operations)\s+agent\b/i;
const SHARED = /\bshared\s+(\w+\s+)?budget\b|\bpool\b/i;
const SPENT = /\b(spent|spend|paid|used|charged|cost)\b/i, LEFT = /\b(left|remaining|remains)\b/i;
const OWNER = /\bowner\b/i;
const NOTHING = /\b(nothing|no\s+(money|payment|USDC))\s+(was|has been|were)\s+(spent|paid|used|charged)\b/i; // its amounts say what is left, not what was paid

/** Sentences that say the owner said no. Waiting, or no answer, is not a no: a report must not turn one into the other. */
const NO = [/\bowner\b[^.;,]{0,30}\b(declined|rejected|refused|denied|disapproved)\b/i, /\b(declined|rejected|refused|denied)\s+by\s+(the\s+|your\s+)?owner\b/i, /\bowner\b[^.;,]{0,20}\b(did not|didn['’]t|never)\s+approve/i];
// "has not declined" says the opposite: such a phrase is taken out before the sentence is read.
const NOT_NO = /\b(not|never|n['’]t)\s+(been\s+|yet\s+)?(decline|reject|refuse|deny|disapprove|denie)d?\b/gi, saysNo = (s) => { const t = s.replace(NOT_NO, ''); return NO.some((x) => x.test(t)); };
const ownerDid = ({ asked, approved = [] }) => { const open = asked.filter((x) => !approved.includes(x)); return [approved.length && `The owner approved ${approved.join(', ')}.`, open.length && `The owner did not answer the request for ${open.join(', ')}.`].filter(Boolean).join(' '); };
const unitOf = (u) => (u ?? 'USD').toUpperCase().replace(/^DOLLARS?$/, 'USD');
const num = (x) => Number.parseFloat(String(x));
const same = (a, b) => Math.abs(num(a) - num(b)) < 1e-6;
const sentences = (t) => String(t ?? '').split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const amounts = (s) => [...(LEFT.test(s) ? s.matchAll(PART_OF) : [])].map((m) => ({ value: num(m[1]), unit: unitOf(m[2]), text: m[1] })).concat([...s.matchAll(AMOUNT)].map((m) => ({ value: num(m[1] ?? m[2]), unit: unitOf(m[3]), text: m[0] })));
const sum = (o, unit) => num(o?.[unit] ?? 0);

/**
 * `facts` (from economics.js and the desk): { spentByAgent: {USDC: '2'}, spentByOwner: {USDC: '6'}, ownLeftUsd, ownBudgetUsd,
 * sharedLeftUsd, sharedBudgetUsd, perPaymentUsd, decisions: { asked: [items the owner saw a request for], approved: [items], declined: [items] }, prices: ['2', '6', …] (amounts of the offers), fees: ['0.0039267'] (XLM) }.
 * Returns { checked (sentences about money), flags: [{ sentence, problem }] }.
 */
export function checkClaims(text, facts) {
  const known = new Set([...Object.values(facts.spentByAgent ?? {}), ...Object.values(facts.spentByOwner ?? {}), facts.ownLeftUsd, facts.ownBudgetUsd, facts.sharedLeftUsd, facts.sharedBudgetUsd, facts.perPaymentUsd, ...(facts.prices ?? []), ...(facts.fees ?? [])].filter((x) => x !== null && x !== undefined).map((x) => num(x)));
  const flags = []; let checked = 0;
  for (const s of sentences(text)) {
    if (facts.decisions && !facts.decisions.declined.length && saysNo(s)) flags.push({ sentence: s.slice(0, 300), problem: facts.decisions.asked.length ? `It says the owner said no. Verified: the owner declined nothing for this agent. ${ownerDid(facts.decisions)}` : 'It says the owner said no. Verified: the owner declined nothing. No request of this agent was open for a decision: it never reached the owner.' });
    const list = amounts(s); if (!list.length || !MONEY_WORDS.test(s)) continue;
    checked++; const flag = (problem) => flags.push({ sentence: s.slice(0, 300), problem });
    const usd = list.filter((a) => a.unit !== 'XLM'), first = usd[0];
    if (OWN.test(s) && !OWNER.test(s.replace(OWN, '')) && first) {
      const ownSpent = sum(facts.spentByAgent, 'USDC'), ownerPaid = sum(facts.spentByOwner, 'USDC');
      if (SPENT.test(s) && (NOTHING.test(s) ? ownSpent > 0 : !usd.some((a) => same(a.value, ownSpent)))) { flag(`It says its own budget paid ${NOTHING.test(s) ? 'nothing' : first.text}. Verified: its own budget paid ${ownSpent} USDC${ownerPaid ? `; ${ownerPaid} USDC was paid on the owner's approval, which uses no agent budget` : ''}.`); continue; }
      if (LEFT.test(s) && facts.ownLeftUsd !== null && facts.ownLeftUsd !== undefined && !usd.some((a) => same(a.value, facts.ownLeftUsd))) { flag(`It says ${usd.map((a) => a.text).join(' / ')} of its own budget is left. Verified: $${num(facts.ownLeftUsd)} left of $${num(facts.ownBudgetUsd ?? facts.ownLeftUsd)}.`); continue; }
    }
    if (SHARED.test(s) && first && LEFT.test(s) && facts.sharedLeftUsd !== null && facts.sharedLeftUsd !== undefined && !usd.some((a) => same(a.value, facts.sharedLeftUsd))) { flag(`It says ${first.text} of the shared budget is left. Verified: $${num(facts.sharedLeftUsd)} left.`); continue; }
    const unknown = list.filter((a) => a.value !== 0 && ![...known].some((k) => same(k, a.value)));
    if (unknown.length) flag(`${unknown.map((a) => a.text).join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not among the verified amounts of this task (payments, prices, budgets, fees).`);
  }
  return { checked, flags };
}

/** The facts for checkClaims from what a run (live or recorded) holds: its economics, the budgets and the offers' prices. */
export function factsOf({ econ, budget = null, shared = null, prices = [], fees = [], decisions = null }) {
  return { spentByAgent: econ?.spentByAgent ?? {}, spentByOwner: econ?.spentByOwner ?? {}, ownLeftUsd: econ?.ownLeftUsd ?? budget?.leftUsd ?? null, ownBudgetUsd: budget?.dailyUsd ?? null, perPaymentUsd: budget?.perPaymentUsd ?? null,
    sharedLeftUsd: econ?.sharedLeftUsd ?? shared?.leftUsd ?? null, sharedBudgetUsd: shared?.limitUsd ?? null, prices, fees, decisions };
}
