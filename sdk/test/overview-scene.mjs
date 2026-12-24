// The moving picture on the overview: it tells four situations with the same answers as the SDK's rules, can be paused, rests when it is
// not on screen, and stands still for people who asked for less motion. Nothing is sent.   node sdk/test/overview-scene.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(process.env.PW_FROM ?? `${process.env.PLAYWRIGHT_DIR ?? `${process.env.HOME}/hybrid-pq-signer-media`}/package.json`)('playwright');
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 5198, URL_ = `http://localhost:${PORT}/`;
const server = spawn('node', ['scripts/serve-local.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
let pass = 0, fail = 0; const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c || !d ? '' : `: ${d}`}`); };
const b = await chromium.launch({ headless: true });
const open = async (o) => { const c = await b.newContext(o), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000); await c.route((u) => u.origin !== URL_.slice(0, -1), (r) => r.abort()); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(URL_); await p.waitForSelector('#scene[data-step]'); return { c, p, errs }; };
const ENDS = [['paid', /^Paid\./, '$10 left'], ['refused', /^Refused\./, '$10 left'], ['owner', /^Approved once\./, '$10 left'], ['one', /^One paid, one refused\./, '$0 left']];
const running = (p) => p.evaluate(() => document.getElementById('scene').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);
try {
  for (let i = 0; i < 40; i++) { if (await fetch(URL_).then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  await Promise.all([['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]].map(async ([l, o]) => {
    const { c, p, errs } = await open(o); await p.locator('#scene').scrollIntoViewIfNeeded();
    ok(`${l}: says that it is an example`, /SIMULATION/.test(await p.innerText('#scene')));
    for (const [i, [out, words, left]] of ENDS.entries()) {
      await p.click(`#scene [data-scene="${i}"]`); await p.waitForFunction((x) => document.getElementById('scene').dataset.out === x, out);
      ok(`${l}: situation ${i + 1} ends "${out}"`, words.test(await p.innerText('#scene-res')) && (await p.textContent('#sc-left')) === left && await p.getAttribute(`#scene [data-scene="${i}"]`, 'aria-pressed') === 'true', `${await p.innerText('#scene-res')} ${await p.textContent('#sc-left')}`);
    }
    await p.click('#scene [data-scene="0"]'); await p.waitForTimeout(500); await p.click('#scene-play'); const s = await p.getAttribute('#scene', 'data-step'); await p.waitForTimeout(700);
    ok(`${l}: pause stops every movement`, await running(p) === 0 && await p.innerText('#scene-play') === 'Play' && await p.getAttribute('#scene', 'data-step') === s);
    await p.click('#scene-play'); ok(`${l}: play goes on`, await p.waitForFunction(() => document.getElementById('scene').dataset.out === 'paid').then(() => true, () => false));
    await p.waitForSelector('#last-dollar .tr-race'); await p.click('#watch-race'); await p.waitForFunction(() => document.getElementById('last-dollar').dataset.at === '1'); const hid = await p.innerText('#last-dollar'); await p.waitForFunction(() => document.getElementById('last-dollar').dataset.at === '3');
    ok(`${l}: the race does not tell its end before it happens`, !/Paid|refused|PoolLimit/i.test(hid) && /Not paid/.test(await p.innerText('#last-dollar')), hid);
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(500); ok(`${l}: rests when it is off the screen`, await running(p) === 0);
    ok(`${l}: no script errors`, !errs.length, errs.join()); await c.close();
  }));
  const { c, p, errs } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await p.waitForFunction(() => document.getElementById('scene').dataset.out === 'paid'); await p.waitForTimeout(400);
  ok('less motion: a still picture with its answer, nothing moves by itself', await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length) === 0 && !(await p.isVisible('#scene-play')));
  await p.click('#watch-race'); ok('less motion: the recorded race stands at its end', await p.getAttribute('#last-dollar', 'data-at') === '3'); await p.locator('#scene').scrollIntoViewIfNeeded();
  await p.click('#scene [data-scene="2"]'); ok('less motion: the situations can still be opened', await p.waitForFunction(() => document.getElementById('scene').dataset.out === 'owner').then(() => !errs.length, () => false)); await c.close();
} finally { await b.close(); server.kill(); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
