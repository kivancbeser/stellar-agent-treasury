// Payment faults on the agent treasury page, with REAL testnet payments and a network that is cut on purpose: late confirmation,
// reload in the middle, two tabs, repeated approval, lost connection, a shop that does not answer. After every fault the number of
// transfers on the ledger is counted: never more than one per payment. Sends about 25 testnet transactions. No model.
//   E2E_TESTNET_WRITE=1 node sdk/test/treasury-faults.mjs [base url] [file for the results]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://127.0.0.1:5191', RPC = 'https://soroban-testnet.stellar.org', checks = [], ok = (name, pass, detail = '') => { checks.push({ name, pass: !!pass }); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };
const b = await chromium.launch({ headless: true }), ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
// ---- the network between the page and Stellar
const net = { hide: false, dropSend: false, shop: null };
await ctx.route(`${RPC}/**`, async (r) => {
  let body = {}; try { body = r.request().postDataJSON() ?? {}; } catch { /* not JSON */ }
  if (net.hide && body.method === 'getTransaction') { const x = await (await r.fetch()).json(); return r.fulfill({ json: { ...x, result: { ...x.result, status: 'NOT_FOUND' } } }); }
  if (net.dropSend && body.method === 'sendTransaction') { await r.fetch(); return r.abort(); } // it arrives, the answer does not
  return r.continue();
});
await ctx.route('**/api/x402*', async (r) => { if (!net.shop || !r.request().headers()['payment-signature']) return r.continue(); if (net.shop === 'lost') await r.fetch(); return r.abort(); });
// ---- what the ledger says, read outside the page
const rpc = async (method, params) => (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
const usdc = async (page = p) => Number((await page.innerText('#tr-balance')).match(/([\d.]+) USDC/)[1]);
const idle = (page = p, timeout = 120_000) => page.waitForFunction(() => document.getElementById('tr-doing').hidden && !document.querySelector('#tab-treasury .busy'), null, { timeout });
const ready = (page = p) => page.waitForFunction(() => /left of \$12/.test(document.getElementById('tr-shared').innerText), null, { timeout: 180_000 });
const reload = async (page = p) => { await page.reload({ waitUntil: 'networkidle' }); await ready(page); };
const force = async (amount, page = p, agent = 'operations', to = 'ops') => { await page.evaluate(() => { document.getElementById('tr-own').open = true; }); await page.selectOption('#tr-force [name=agent]', agent); await page.selectOption('#tr-force [name=to]', to); await page.fill('#tr-force [name=amount]', amount); await page.click('#tr-force [type=submit]'); };
const check = async (page = p) => { await page.click('#tr-open-list [data-settle]'); await page.waitForFunction(() => !/Checking/.test(document.getElementById('tr-open').innerText), null, { timeout: 60_000 }); await page.waitForTimeout(3500); };
const paidRows = (amount, page = p) => page.$$eval('#tr-receipts tbody tr', (r, a) => r.filter((x) => x.children[1].innerText === `${a} USDC` && x.children[3].innerText === 'Paid').length, amount);

await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await p.click('[data-env=testnet]'); await p.click('#tr-create'); await ready();
let before = await usdc();

net.hide = true; await force('0.11'); await p.waitForFunction(() => /outcome not known/.test(document.getElementById('tr-force-out').innerText), null, { timeout: 180_000 }); await idle();
ok('late confirmation: the page says that the outcome is not known', await p.isVisible('#tr-open')); await force('0.11'); await p.waitForFunction(() => /not known|already/.test(document.getElementById('tr-doing').innerText)); ok('late confirmation: the same payment is not sent again', /not sent again/.test(await p.innerText('#tr-doing')), await p.innerText('#tr-doing'));
net.hide = false; await check(); ok('late confirmation: the ledger then settles it as paid, once', !(await p.isVisible('#tr-open')) && await paidRows('0.11') === 1 && Math.abs(before - await usdc() - 0.11) < 1e-6, `${before} ${await usdc()}`); before = await usdc();

net.hide = true; const sent = p.waitForRequest((r) => r.url().startsWith(RPC) && /sendTransaction/.test(r.postData() ?? ''), { timeout: 60_000 }); await force('0.12'); await sent; await p.waitForTimeout(1500); net.hide = false; await reload();
ok('reload in the middle: the payment is listed as open', await p.isVisible('#tr-open')); await force('0.12'); await p.waitForFunction(() => /not sent again/.test(document.getElementById('tr-doing').innerText)); await p.waitForTimeout(6000); await check();
ok('reload in the middle: found on the ledger, paid once', await paidRows('0.12') === 1 && Math.abs(before - await usdc() - 0.12) < 1e-6, `${before} ${await usdc()}`); before = await usdc();

const session = await p.evaluate(() => JSON.stringify({ ...sessionStorage })), q = await ctx.newPage(); await q.addInitScript((s) => { if (!sessionStorage.length) for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v); }, session);
await q.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' }); await ready(q); await Promise.all([force('0.13', p), force('0.13', q)]); await p.waitForTimeout(25_000);
const told = [await p.innerText('#tr-doing'), await q.innerText('#tr-doing')]; await reload(p); ok('two tabs, the same payment at the same moment: one is sent, the other tab is told why not', told.filter((x) => /another tab|already started/.test(x)).length === 1 && Math.abs(before - await usdc() - 0.13) < 1e-6, `${JSON.stringify(told)} ${before} ${await usdc()}`); before = await usdc(); await q.close();

net.dropSend = true; await force('0.14'); await p.waitForFunction(() => /outcome not known/.test(document.getElementById('tr-force-out').innerText), null, { timeout: 120_000 }); net.dropSend = false; await idle(); await p.waitForTimeout(6000); await check();
ok('connection lost while sending: open first, then found as paid, once', await paidRows('0.14') === 1 && Math.abs(before - await usdc() - 0.14) < 1e-6, `${before} ${await usdc()}`); before = await usdc();

await force('6', p, 'research', 'shop'); await p.waitForSelector('#tr-force-out [data-offer]', { timeout: 60_000 }); await idle(); await p.click('#tr-force-out [data-offer]'); await p.waitForSelector('#tr-inbox [data-ok]'); net.hide = true; await p.dblclick('#tr-inbox [data-ok]'); await p.waitForFunction(() => /outcome is not known yet/.test(document.getElementById('tr-line').innerText), null, { timeout: 180_000 });
await p.waitForTimeout(4000); ok('owner approval with a late confirmation: open, not failed', await p.isVisible('#tr-open')); net.hide = false;
await force('6', p, 'research', 'shop'); await p.waitForFunction(() => document.querySelector('#tr-force-out [data-offer]:not([disabled])'), null, { timeout: 60_000 }); await idle(); await p.click('#tr-force-out [data-offer]'); await p.click('#tr-inbox [data-ok]'); await p.waitForFunction(() => /Not sent: This payment was already started/.test(document.getElementById('tr-line').innerText), null, { timeout: 60_000 }); ok('owner approval repeated for the same payment while it is open: not signed', true);
await check(); ok('owner approval: settled from the ledger, paid once', await paidRows('6') === 1 && Math.abs(before - await usdc() - 6) < 1e-6, `${before} ${await usdc()}`); before = await usdc();

const task = async () => { await p.click('[data-mode=live]'); await p.waitForSelector('#tr-off [data-tr=script]'); await p.click('#tr-off [data-tr=script]'); await p.waitForFunction(() => /Report delivered|Ended without/.test(document.getElementById('tr-line').innerText), null, { timeout: 240_000 }); await p.waitForTimeout(3000); };
net.shop = 'lost'; await task(); ok('shop does not answer after it was paid: open, the agent does not buy again', await p.isVisible('#tr-open') && /Outcome not known/.test(await p.innerText('#tr-line')), await p.innerText('#tr-line')); net.shop = null; await p.waitForTimeout(6000); await check();
ok('shop does not answer: the transfer is found on the ledger without the shop\'s help', !(await p.isVisible('#tr-open')) && await paidRows('2') === 1 && Math.abs(before - await usdc() - 2) < 1e-6, `${before} ${await usdc()}`); before = await usdc();
net.shop = 'never'; await task(); net.shop = null; ok('signed payment never reaches the shop: open', await p.isVisible('#tr-open')); await check(); const early = await p.isVisible('#tr-open'); await p.waitForTimeout(75_000); if (early) await check();
ok('signed payment never reaches the shop: after the signature expired the ledger proves that nothing was paid', !(await p.isVisible('#tr-open')) && Math.abs(before - await usdc()) < 1e-6, `${early} ${before} ${await usdc()} ${await p.innerText('#tr-open')}`);

const acct = await p.evaluate(() => JSON.parse(sessionStorage.getItem('hpq-treasury-v1')).state.session.account); await b.close(); const bad = checks.filter((x) => !x.pass).length;
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ date: new Date().toISOString(), network: 'Stellar testnet', latestLedger: (await rpc('getLatestLedger')).sequence, account: acct, model: 'none', checks }, null, 2) + '\n');
console.log(`${checks.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
