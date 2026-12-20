// List prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing, read on 2026-12-20.
// A model that is not in this list has no price here: the cost is then reported as unknown, never guessed.
export const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01, longFrom: 100_000, long: 5 }, // five times the price when the prompt is longer than 100,000 tokens
  'claude-opus-5': { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  'claude-opus-4-8': { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
};
const factor = (p, tokens) => (p.longFrom && tokens > p.longFrom ? p.long : 1);
const one = (u, model) => { const p = PRICES[model]; return p ? factor(p, (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)) * ((u.input_tokens ?? 0) * p.input + (u.output_tokens ?? 0) * p.output + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite + (u.cache_read_input_tokens ?? 0) * p.cacheRead) / 1e6 : null; };
/** Cost of one API answer. With a fallback model the API lists every attempt in usage.iterations; each is priced by its own model. */
export function costOf(usage, model) {
  if (!usage) return null;
  const tries = usage.iterations?.length ? usage.iterations.map((i) => one(i, i.model ?? (i.type === 'fallback_message' || usage.iterations.length === 1 ? model : null))) : [one(usage, model)];
  return tries.some((c) => c === null) ? null : tries.reduce((a, b) => a + b, 0);
}
/** The most one call can cost, for the reservation made before it. Counts two characters as one token, which is more than real text needs. */
export const ceiling = (model, chars, maxTokens) => { const p = PRICES[model]; return p ? factor(p, Math.ceil(chars / 2)) * (Math.ceil(chars / 2) * p.cacheWrite + maxTokens * p.output) / 1e6 : null; };
