// Price changes, worked out from purchased data by this software. A model reads numbers well and calculates them badly:
// in the first evaluation three reports had wrong percentages (docs/full-orbit/MODEL-OPERATIONS.md). So it gets them ready.
// The data is a third party's. Only asset codes and finite positive numbers pass; anything else gives no figures at all.
const pct = (n) => { const s = n.toFixed(2); return `${n > 0 && Number(s) !== 0 ? '+' : ''}${Number(s) === 0 ? '0.00' : s}%`; };
const middle = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** { assets: { XLM: { netChange, range, largestRise, largestFall, typicalStep } }, ... } or null when the data has no usable price series. */
export function measure(data) {
  const list = data?.prices && typeof data.prices === 'object' && !Array.isArray(data.prices) ? Object.entries(data.prices) : [];
  if (!list.length || list.length > 20) return null;
  const assets = {}; let minutes = null, hours = null;
  for (const [name, points] of list) {
    if (!/^[A-Z0-9]{1,12}$/.test(name) || !Array.isArray(points) || points.length < 2 || points.length > 500) return null;
    const v = points.map((p) => p?.usd), t = points.map((p) => Date.parse(p?.time));
    if (!v.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0) || !t.every((x, i) => Number.isFinite(x) && (!i || x > t[i - 1]))) return null;
    const step = v.slice(1).map((x, i) => (x / v[i] - 1) * 100), gap = (t[1] - t[0]) / 60_000, span = (t.at(-1) - t[0]) / 3_600_000;
    if (t.some((x, i) => i && x - t[i - 1] !== t[1] - t[0]) || (minutes !== null && (gap !== minutes || span !== hours))) return null; minutes = gap; hours = span;
    assets[name] = { netChange: pct((v.at(-1) / v[0] - 1) * 100), range: pct((Math.max(...v) / Math.min(...v) - 1) * 100).slice(1), largestRise: pct(Math.max(...step, 0)), largestFall: pct(Math.min(...step, 0)), lastStep: pct(step.at(-1)), typicalStep: pct(middle(step.map(Math.abs))).replace('+', '') };
  }
  return {
    by: 'the treasury software, from the purchased prices', hoursCovered: Number(hours.toFixed(2)), minutesPerStep: minutes,
    meaning: 'netChange: last price against first. range: highest price against lowest. largestRise, largestFall, lastStep (the most recent), typicalStep (median size): between two neighbouring prices.', assets,
  };
}
