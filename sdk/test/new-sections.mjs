// The comparison card, the limits to try, the example and the authorization overview in a real browser, at five widths.
// Every request that is not for the local site is blocked and counted, and none may be a POST.
// Needs the built site:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/new-sections.mjs [base url] [folder for screenshots]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? `${process.env.PLAYWRIGHT_DIR}/package.json` : `${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5191', OUT = process.argv[3]; if (OUT) mkdirSync(OUT, { recursive: true });
const checks = [], ok = (name, pass, detail = '') => { checks.push(!!pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };
const b = await chromium.launch({ headless: true });

async function visit(width) {
  const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, deviceScaleFactor: OUT ? 2 : 1, reducedMotion: 'reduce' }), outside = [], posts = [], errors = [], at = `${width}px`;
  await c.route('**/*', (r) => { const q = r.request(); if (q.method() !== 'GET') posts.push(q.url()); if (q.url().startsWith(BASE)) return r.continue(); outside.push(q.url()); return r.abort(); });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  const flat = () => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), shot = async (sel, n) => { if (OUT) await (await p.$(sel)).screenshot({ path: `${OUT}/${n}-${width}.png` }); };
  const near = (sel) => p.waitForFunction((s) => { const t = document.querySelector(s).getBoundingClientRect().top; return t > -20 && t < innerHeight / 2; }, sel, { timeout: 5000 }).then(() => true, () => false);
  // names for every control, and nothing smaller than a finger on a phone
  const controls = (sel) => p.$$eval(`${sel} :is(input,select,button,summary)`, (l) => l.filter((e) => e.offsetParent).map((e) => ({ name: (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.innerText || '').trim(), h: e.getBoundingClientRect().height, tag: e.outerHTML.slice(0, 60) })).filter((x) => !x.name || x.h < 24));

  await p.goto(`${BASE}/#treasury/sharing`); await p.waitForSelector('.sl-table'); ok(`${at}: the address opens the comparison`, await near('#tr-sharing'));
  const rows = () => p.$$eval('.sl-table tbody tr', (l) => Object.fromEntries(l.map((r) => [r.children[0].innerText, [r.children[1].innerText, r.children[2].innerText]])));
  const first = await rows(); ok(`${at}: 8 USDC with sharing, 16 without; one approval, two without`, first['Spent in total'].join() === '8 USDC,16 USDC' && first['Approvals you had to give'].join() === '1,2', JSON.stringify(first));
  ok(`${at}: it is labelled as a simulation and claims no percentage`, /^SIMULATION/.test(await p.innerText('#tr-sharing .mode')) && !/%/.test(await p.innerText('#tr-sharing')) && /not measured/.test(await p.innerText('#tr-sharing'))); await shot('#tr-sharing', 'comparison');
  await p.locator('#sl-form [name=dayPrice]').fill('4'); await p.waitForFunction(() => /12 USDC/.test(document.querySelector('.sl-sum').innerText)); const cheap = await rows(); ok(`${at}: another price gives another result: at 4 USDC the agents buy the daily prices themselves`, cheap['Spent in total'].join() === '6 USDC,12 USDC' && cheap['Paid by the owner'].join() === '0 USDC,0 USDC', JSON.stringify(cheap));
  await p.selectOption('#sl-form [name=block]', 'licence'); await p.waitForFunction(() => /No difference/.test(document.querySelector('.sl-sum').innerText)); ok(`${at}: a seller who forbids reuse: no difference`, (await rows())['Spent in total'].join() === '12 USDC,12 USDC');
  ok(`${at}: comparison: every control has a name and a usable height`, !(await controls('#tr-sharing')).length, JSON.stringify(await controls('#tr-sharing'))); ok(`${at}: comparison: no sideways scrolling`, await flat());

  await p.goto(`${BASE}/#developers/policy`); await p.waitForFunction(() => document.getElementById('pb-code').textContent.length > 100); ok(`${at}: the address opens the limits to try`, await near('#sec-policy'));
  const out = () => p.innerText('#pb-out'), set = (n, v) => p.locator(`#pb-form [name=${n}]`).fill(v);
  ok(`${at}: a payment inside the limits is paid without the owner`, /Would be paid without you/.test(await out())); await shot('#sec-policy', 'limits');
  await p.click('#pb-count'); await p.click('#pb-count'); ok(`${at}: counted payments use both budgets`, /research\s+\$0 of \$8/.test(await out()) && /Both together\s+\$2 of \$10/.test(await out()), await out());
  await p.selectOption('#pb-form [name=agent]', '1'); await set('amount', '2'); ok(`${at}: the second agent still has the rest of the shared budget`, /Would be paid without you/.test(await out())); await p.click('#pb-count'); ok(`${at}: then the shared budget stops it, although its own is not used up`, /Would be refused/.test(await out()) && /operations\s+\$4 of \$6/.test(await out()) && /\$0 of \$10/.test(await out()), await out());
  await set('name0', 'support-bot'); ok(`${at}: new settings start with full budgets and are in the code`, /\$8 of \$8/.test(await out()) && await p.click('[data-code=testnet]').then(async () => /addAgent\('support-bot'/.test(await p.innerText('#pb-code')))); ok(`${at}: the testnet example says that it sends transactions`, /real transactions on Stellar testnet/.test(await p.innerText('#pb-need')));
  await p.click('#pb-count').catch(() => {}); ok(`${at}: the testnet example says that a new treasury has not spent what was counted here`, /you counted here/.test(await p.innerText('#pb-need')), await p.innerText('#pb-need'));
  await p.selectOption('#pb-form [name=to]', 'other'); const elsewhere = await p.innerText('#pb-code'); ok(`${at}: another address is refused, and the testnet example pays that address`, /Would be refused/.test(await out()) && /allow-list/.test(await out()) && /to: 'G[A-Z2-7]{55}'/.test(elsewhere) && !/to: merchant/.test(elsewhere)); await shot('#sec-policy', 'other-address'); await p.selectOption('#pb-form [name=to]', 'merchant');
  ok(`${at}: no answer says that something was paid`, !/^Paid|^Refused/m.test(await out()));
  await set('shared', '1'); ok(`${at}: settings the contract would refuse are named, and there is no code to copy`, /cannot be used/.test(await out()) && !(await p.isVisible('#pb-code'))); await p.click('#pb-reset'); ok(`${at}: reset`, /Would be paid without you/.test(await out()) && await p.isVisible('#pb-code'));
  ok(`${at}: limits: every control has a name and a usable height`, !(await controls('#sec-policy')).length, JSON.stringify(await controls('#sec-policy'))); ok(`${at}: limits: no sideways scrolling`, await flat());

  await p.goto(`${BASE}/#about/coverage`); ok(`${at}: the address opens the authorization overview`, await near('#sec-coverage')); const cov = await p.innerText('#sec-coverage');
  ok(`${at}: it says what is not protected, and claims no certification`, /whole system is not quantum-safe/.test(cov) && /Not a certification/.test(cov) && /No contract checks it/.test(cov) && /Not supported/.test(cov)); await shot('#sec-coverage', 'coverage');
  await p.click('#tab-about a[href="#about/example"]'); ok(`${at}: the example opens and says that it is invented`, await near('#sec-example') && /invented/.test(await p.innerText('#sec-example')) && /no customers yet/.test(await p.innerText('#sec-example'))); await shot('#sec-example', 'example'); ok(`${at}: about: no sideways scrolling`, await flat());
  await p.goto(`${BASE}/#judge/7`); await p.waitForSelector('#jd-body a[href="#treasury/sharing"]'); await p.click('#jd-body a[href="#treasury/sharing"]'); ok(`${at}: the last step of the tour leads to the comparison`, await near('#tr-sharing')); await p.goBack(); await p.waitForSelector('#tab-judge.active');
  ok(`${at}: and back to the tour`, /Step 7 of 7/.test(await p.innerText('#jd-n')));
  ok(`${at}: nothing left the page`, !posts.length && !outside.length, [...posts, ...outside].slice(0, 3).join(' ')); ok(`${at}: no script errors`, !errors.length, errors.join(' | ')); await c.close();
}
await Promise.all([375, 390, 768, 1280, 1440].map(visit)); await b.close();
console.log(`${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1);
