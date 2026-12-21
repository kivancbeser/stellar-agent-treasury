// Which numbers in a model's report are figures this software computed (measure.js), and which the model wrote itself.
// Used by the page, to mark each percentage, and by the evaluation (agent/evaluate.mjs), to count the ones that do not match.
// A sentence is about the asset it names, or about the asset the previous sentence named; words such as "all" or "each"
// make it about every asset. A percentage matches when it equals a figure of that asset after rounding, with the same sign.
const ASSETS = ['XLM', 'BTC', 'ETH', 'SOL'];
const WHAT = { netChange: 'net change', range: 'range', largestRise: 'largest rise', largestFall: 'largest fall', lastStep: 'latest step', typicalStep: 'typical step' };
const PERCENT = /(?:(?<=^|[\s(])([+\-−]))?(\d+(?:\.(\d+))?)\s?%/g;
const RATIO = /\d+(?:\.\d+)?(?:\s?(?:to|-|–)\s?\d+(?:\.\d+)?)?\s?(?:times|x)\b/gi;

/** [{ asset, field, value, hours }] from measure() results. */
const figuresOf = (computed) => computed.filter(Boolean).flatMap((m) => Object.entries(m.assets).flatMap(([asset, a]) => Object.entries(a).map(([field, value]) => ({ asset, field, value, hours: m.hoursCovered }))));
const fits = (value, sign, n, d) => Math.abs(Math.abs(parseFloat(value)) - Number(n)) <= 0.5 * 10 ** -d.length + 1e-9 && (!sign || !/^[+-]/.test(value) || (value[0] === '+') === (sign !== '-' && sign !== '−'));
export const describe = (f) => `${f.asset} ${WHAT[f.field] ?? f.field}${f.hours ? ` over ${f.hours} h` : ''}: ${f.value}`;

/**
 * Splits `report` into text and marked numbers. Each mark is { text, kind: 'computed' | 'model' | 'ratio', match?, about }.
 * `computed`: measure() results of the data the agents received. With none, nothing is marked.
 */
export function markFigures(report, computed) {
  const all = figuresOf(computed ?? []), parts = [], marks = [];
  if (!all.length || typeof report !== 'string') return { parts: [report ?? ''], marks };
  let about = [];
  for (const piece of report.split(/(\n|(?<=[.;:])\s)/)) {
    if (/^\s*$/.test(piece)) { parts.push(piece); continue; }
    const names = ASSETS.filter((n) => new RegExp(`\\b${n}\\b`).test(piece));
    if (names.length) about = names; else if (/\b(?:all|each|every|both|assets|largest single)\b/i.test(piece)) about = [];
    const ok = all.filter((f) => about.length !== 1 || f.asset === about[0]);
    const hits = [...piece.matchAll(PERCENT)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0], kind: 'percent', m }))
      .concat([...piece.matchAll(RATIO)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0], kind: 'ratio' }))).sort((a, b) => a.at - b.at);
    let at = 0;
    for (const h of hits) {
      if (h.at < at) continue; // a ratio such as "2x" inside a percentage already marked
      if (h.at > at) parts.push(piece.slice(at, h.at));
      const match = h.kind === 'percent' ? ok.find((f) => fits(f.value, h.m[1], h.m[2], h.m[3] ?? '')) : null;
      const mark = { text: h.text, kind: h.kind === 'ratio' ? 'ratio' : match ? 'computed' : 'model', about: [...about], ...(match ? { match } : {}) };
      parts.push(mark); marks.push(mark); at = h.end;
    }
    if (at < piece.length) parts.push(piece.slice(at));
  }
  return { parts, marks };
}

/** The numbers that are not computed figures: "ratio …" first, then "<asset> <percentage>". */
export function wrongFiguresIn(report, computed) {
  const { marks } = markFigures(report, computed);
  return marks.filter((m) => m.kind === 'ratio').map((m) => `ratio ${m.text}`).concat(marks.filter((m) => m.kind === 'model').map((m) => `${m.about.join('/') || '?'} ${m.text}`));
}
