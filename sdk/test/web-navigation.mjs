// The way a visitor moves through the app: real mouse, touch and keyboard input on visible controls only (no DOM click(), no hash
// shortcuts). Playwright refuses to click a control that is hidden, covered or outside the page, so a broken menu fails here.
// Starts its own local server. No testnet transaction, nothing is created.   node sdk/test/web-navigation.mjs   (after scripts/build-site.mjs)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(process.env.PW_FROM ?? `${process.env.PLAYWRIGHT_DIR ?? `${process.env.HOME}/hybrid-pq-signer-media`}/package.json`)('playwright');
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 5196, URL_ = process.env.DEMO_URL ?? `http://localhost:${PORT}/`;
const server = process.env.DEMO_URL ? null : spawn('node', ['scripts/serve-local.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
let pass = 0, fail = 0; const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? `: ${d}` : ''}`); };
const b = await chromium.launch({ headless: true });
const shown = (p, id) => p.waitForFunction((x) => document.querySelector('.tab.active')?.id === `tab-${x}` && document.querySelectorAll('.tab.active').length === 1, id, { timeout: 4000 }).then(() => p.locator(`#tab-${id} h1`).first().isVisible()).catch(() => false);
try {
  for (let i = 0; i < 40; i++) { if (await fetch(URL_).then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  { // a slow connection: every module takes two seconds, the page itself is there at once
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await p.route((u) => u.pathname.endsWith('.js') && !u.pathname.endsWith('/early.js'), async (r) => { await new Promise((k) => setTimeout(k, 2000)); r.continue().catch(() => {}); });
    await p.goto(`${URL_}#judge/3`, { waitUntil: 'commit' }); ok('slow: a direct link shows its view before the modules arrive', await p.waitForSelector('#tab-judge.active', { timeout: 1500 }).then(() => p.locator('#tab-home').isVisible()).then((x) => !x, () => false));
    ok('slow: and opens at the right step', await p.waitForFunction(() => /Step 3/.test(document.querySelector('#jd-n')?.innerText), null, { timeout: 25_000 }).then(() => true, () => false));
    await p.goto('about:blank'); await p.goto(URL_, { waitUntil: 'commit' }); await p.locator('.pitch').getByRole('button', { name: /90-second tour/ }).click({ timeout: 1500, noWaitAfter: true });
    ok('slow: a button pressed early is kept', await p.waitForFunction(() => /Step 1/.test(document.querySelector('#jd-n')?.innerText) && document.querySelector('#jd-body')?.innerText.length > 40, null, { timeout: 25_000 }).then(() => true, () => false) && await shown(p, 'judge'));
    await p.goBack(); ok('slow: Back returns to the overview', await shown(p, 'home') && !errs.length, errs.join('; ')); await p.context().close();
  }
  for (const [label, o] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
    const p = await (await b.newContext(o)).newPage(), errs = [], mobile = label === 'mobile'; p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(String(e)));
    let sent = 0; p.on('request', (r) => { if (/sendTransaction/.test(r.postData() ?? '')) sent++; });
    const press = (l) => (mobile ? l.tap() : l.click()), item = (name) => p.locator('#nav').getByRole('button', { name, exact: true });
    const to = async (name, more) => { if (mobile) await press(p.locator('#menu-btn')); else if (more) await press(p.locator('#more-btn')); await press(item(name)); };
    await p.goto(URL_, { waitUntil: 'load' });
    ok(`${label}: overview first`, await shown(p, 'home'));
    if (mobile) { ok('mobile: items are hidden while the menu is closed', !(await item('Developers').isVisible()) && await item('Developers').click({ timeout: 700 }).then(() => false, () => true)); await press(p.locator('#menu-btn')); ok('mobile: menu opens', await item('Developers').isVisible() && await p.locator('#menu-btn').getAttribute('aria-expanded') === 'true'); await press(p.locator('#menu-btn')); ok('mobile: menu closes', !(await item('Developers').isVisible())); }
    else ok('desktop: passkey account is inside the closed More menu', !(await item('Passkey account').isVisible()));
    for (const [name, id, more] of [['Agent treasury', 'treasury'], ['Testnet playground', 'playground', true], ['Passkey account', 'dashboard', true], ['Passkey scenarios', 'demo', true], ['Security console', 'console', true], ['Upgrade an account', 'upgrade', true], ['Developers', 'developers'], ['About and limits', 'about', true], ['Overview', 'home']]) {
      let err = ''; await to(name, more).catch((e) => { err = e.message.split('\n')[0]; }); ok(`${label}: ${name}`, !err && await shown(p, id) && !(mobile && await item('Developers').isVisible()), err); }
    await press(p.locator('.pitch').getByRole('button', { name: /90-second tour/ })); ok(`${label}: judge tour from the first screen`, await shown(p, 'judge'));
    await press(p.locator('#jd-next')); await press(p.locator('#jd-next')); ok(`${label}: tour step 3`, /Step 3/.test(await p.locator('#jd-n').innerText())); await press(p.locator('#jd-exit')); ok(`${label}: leaving the tour returns to the overview`, await shown(p, 'home'));
    await to('Judge tour'); ok(`${label}: judge tour from the menu`, await shown(p, 'judge')); await p.goBack(); ok(`${label}: browser Back`, await shown(p, 'home'));
    await press(p.locator('.brand')); await p.waitForLoadState(); ok(`${label}: logo goes to the overview`, await shown(p, 'home'));
    await press(p.locator('#gate .go')); ok(`${label}: simulator leads to the playground, nothing starts`, await shown(p, 'playground') && await p.locator('#tour-mode').innerText() === 'not started');
    if (!mobile) { await p.locator('#more-btn').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); ok('desktop: More menu by keyboard', await shown(p, 'playground')); await p.locator('#more-btn').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); ok('desktop: Escape closes the menu', !(await item('Security console').isVisible())); }
    ok(`${label}: no page error, no transaction`, !errs.length && sent === 0, errs.join(' | '));
  }
} finally { await b.close(); server?.kill(); }
console.log(`\n${pass}/${pass + fail} navigation checks passed`); process.exit(fail ? 1 : 0);
