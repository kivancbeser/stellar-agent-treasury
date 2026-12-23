// Every visible text on every page must stand out from what is behind it (WCAG AA: 4.5, large text 3), and no page may scroll sideways.
// Starts its own local server and blocks every request that leaves it: nothing is sent, nothing is created.   node sdk/test/readable.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(process.env.PW_FROM ?? `${process.env.PLAYWRIGHT_DIR ?? `${process.env.HOME}/hybrid-pq-signer-media`}/package.json`)('playwright');
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 5197, URL_ = `http://localhost:${PORT}/`;
const server = spawn('node', ['scripts/serve-local.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
let pass = 0, fail = 0; const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? `: ${d}` : ''}`); };
const PAGES = ['', 'judge/1', 'judge/2', 'judge/3', 'judge/4', 'judge/5', 'judge/6', 'judge/7', 'treasury', 'treasury/replay', 'treasury/races', 'developers', 'playground', 'dashboard', 'demo', 'upgrade', 'console', 'about'];

const measure = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bad = []; let n = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || ![...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim())) continue;
    if (el.closest(':disabled, [aria-disabled=true], .skip, script, style, option, .busy')) continue; // switched-off controls are exempt in WCAG
    const cs = getComputedStyle(el), svg = el instanceof SVGElement, stack = []; let alpha = 1;
    for (let x = el; x; x = x.parentElement) { const s = getComputedStyle(x); alpha *= Number(s.opacity); stack.push(rgba(s.backgroundColor)); }
    let back = [255, 255, 255]; for (const c of stack.reverse()) back = over(c, back);
    const fg = rgba(svg ? cs.fill : cs.color); fg[3] *= alpha; const f = over(fg, back), a = lum(f), b = lum(back), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(cs.fontSize), need = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5; n++;
    if (r < need) bad.push(`"${el.textContent.trim().slice(0, 30)}" ${r.toFixed(2)}`);
  }
  return { n, bad: [...new Set(bad)], wide: document.documentElement.scrollWidth - innerWidth };
};
const b = await chromium.launch({ headless: true });
try {
  for (let i = 0; i < 40; i++) { if (await fetch(URL_).then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  await Promise.all([['desktop', 1280, 900], ['mobile', 390, 844]].map(async ([label, width, height]) => {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }); await ctx.route((u) => u.origin !== URL_.slice(0, -1), (r) => r.abort());
    const p = await ctx.newPage();
    for (const h of PAGES) {
      await p.goto('about:blank'); await p.goto(`${URL_}#${h}`); await p.waitForTimeout(1200);
      await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; })); await p.waitForTimeout(150);
      const r = await p.evaluate(measure); ok(`${label} #${h || 'home'}: ${r.n} texts readable`, r.n > 5 && !r.bad.length, r.bad.slice(0, 6).join(', ')); ok(`${label} #${h || 'home'}: no sideways scroll`, r.wide <= 0, r.wide > 0 ? `${r.wide}px` : '');
    }
    await ctx.close();
  }));
} finally { await b.close(); server.kill(); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
