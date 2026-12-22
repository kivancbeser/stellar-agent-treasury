// The owner's passkey in a real browser with a VIRTUAL authenticator (Chrome DevTools WebAuthn domain): creation, an assertion that
// passes the same checks as the on-chain WebAuthn verifier, the gate (no silent signature), cancellation and timeout.
// No network beyond the local site, no testnet, no real authenticator. A virtual authenticator is not a person: Touch ID is tested by hand.
// Needs the built site:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/passkey-owner.mjs [base url, on localhost]
import { createRequire } from 'node:module';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ownerPayment } from './owner-context.mjs';
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://localhost:5191';
const checks = [], ok = (name, pass, detail = '') => { checks.push(pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : detail); };

const b = await chromium.launch({ headless: true }), ctx = await b.newContext(), p = await ctx.newPage(), errors = [], outside = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => { if (!r.url().startsWith(BASE)) outside.push(r.url()); });
const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' });

const run = (fn, arg) => p.evaluate(fn, arg);
const created = await run(async () => { const m = await import('./agent/owner-passkey.js'); window.__pk = m; window.__stored = await m.createOwnerPasskey(); return window.__stored; });
ok('a passkey is created with user verification required; only public data comes back', /^[0-9a-f]+$/.test(created.credentialId) && /^04[0-9a-f]{128}$/.test(created.publicKey) && Object.keys(created).join() === 'credentialId,publicKey', JSON.stringify(created));

// One assertion over a 32-byte digest, checked here the way the OpenZeppelin WebAuthn verifier checks it on chain.
const digest = [...crypto.getRandomValues(new Uint8Array(32))];
const a = await run(async (d) => { const x = await window.__pk.assertOwner(window.__stored, new Uint8Array(d)); return { ad: [...x.authenticatorData], cd: new TextDecoder().decode(x.clientDataJSON), sig: [...x.signature] }; }, digest);
const cd = JSON.parse(a.cd), flags = a.ad[32], b64u = Buffer.from(digest).toString('base64url');
const msg = new Uint8Array([...a.ad, ...sha256(new TextEncoder().encode(a.cd))]);
const valid = p256.verify(new Uint8Array(a.sig), sha256(msg), Buffer.from(created.publicKey, 'hex'), { format: 'der', prehash: false, lowS: false });
ok('the assertion passes the verifier\'s checks: type, challenge = the digest, UP and UV flags, P-256 signature by the registered key', cd.type === 'webauthn.get' && cd.challenge === b64u && (flags & 1) && (flags & 4) && valid, JSON.stringify({ type: cd.type, flags, valid }));
ok('what the verifier does not check is still bound in the browser: origin and RP ID hash are this page\'s', cd.origin === new URL(BASE).origin && Buffer.from(a.ad.slice(0, 32)).equals(Buffer.from(sha256(new TextEncoder().encode(new URL(BASE).hostname)))));

// The gate: a signature only for the exact payment that is armed, once, then nothing. The browser bundle decodes the call itself.
const gated = await run(async ([ok6, bad60]) => {
  const sign = (s, x) => s.sign(new Uint8Array(x.digest), { ...x.context, authorization: new Uint8Array(x.context.authorization) });
  const g = window.__pk.createGate(), s = window.__pk.passkeyOwner(window.__stored, 'CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6', g), out = {};
  try { await sign(s, ok6); out.unarmed = 'signed'; } catch (e) { out.unarmed = e.code; }
  g.arm({ purpose: 'pay 6 USDC to Data shop for market-day-usdc, once', calls: [ok6.call] });
  try { await sign(s, bad60); out.other = 'signed'; } catch (e) { out.other = e.code; }
  out.armed = (await sign(s, ok6)).length > 0;
  try { await sign(s, ok6); out.second = 'signed'; } catch (e) { out.second = e.code; }
  return out;
}, [ownerPayment(60_000_000), ownerPayment(600_000_000)]);
ok('nothing signs silently: no signature without an approval, none for another amount, one per approval', gated.unarmed === 'not-armed' && gated.other === 'not-armed' && gated.armed === true && gated.second === 'not-armed', JSON.stringify(gated));

// The person does not verify: the authenticator refuses; the page reports a cancellation and uses no other key.
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
const noUv = await run(async (d) => { try { await window.__pk.assertOwner(window.__stored, new Uint8Array(d), { timeoutMs: 5_000 }); return 'signed'; } catch (e) { return e.code; } }, digest);
ok('user verification fails: cancelled, nothing signed', noUv === 'passkey-cancelled', noUv);
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });

// No authenticator answers (removed): the prompt times out; the page reports a cancellation, bounded by its timeout.
await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
const t0 = Date.now(), gone = await run(async (d) => { try { await window.__pk.assertOwner(window.__stored, new Uint8Array(d), { timeoutMs: 2_000 }); return 'signed'; } catch (e) { return e.code; } }, digest);
ok('no authenticator: the prompt times out as a cancellation, within its time limit', gone === 'passkey-cancelled' && Date.now() - t0 < 20_000, `${gone} after ${Date.now() - t0} ms`);

// The set-up offers the passkey only where WebAuthn can work, and labels the software key as not a passkey.
await p.click('[data-env=testnet]'); await p.waitForSelector('#tr-setup:not([hidden])');
const choice = await p.$$eval('#tr-setup [name=owner]', (l) => l.map((x) => [x.value, x.disabled, x.parentElement.innerText]));
ok('the set-up offers a passkey here (localhost) and says the default key is not a passkey', choice.length === 2 && choice[1][0] === 'passkey' && !choice[1][1] && /not a passkey/.test(choice[0][2]), JSON.stringify(choice));
await p.click('[data-env=simulation]');
ok('nothing was sent to a network', !outside.length, outside.join()); ok('no script errors', !errors.length, errors.join(' | '));

// The set-up of an account that exists but has no rules yet: the settings are shown first, and only Approve lets the passkey sign.
// The RPC is a stand-in: it knows the last ledger and refuses everything else, so nothing can be sent.
const { AgentSession } = await import('../src/index.js'), { Keypair, xdr } = await import('@stellar/stellar-sdk');
const LEDGER = {"id": "037951c756c9afa990ceeaa784719e1a07edfc42e71884df1f8cba2cde658da5", "protocolVersion": 30, "sequence": 6388003, "closeTime": "1797963672", "headerXdr": "AAAAHhpNNuZr8VOJ2m1AGi0R8Ynj89AUiWLA+7dCXQ610vROQkFgTpCkpgDCwcwx70utCr4DxsQkvsT09VupdzL+93QAAAAAayq/mAAAAAAAAAADAAABop78bLsAAAAAtV0Qsrt9KE7VwDpHpeG1kMkPV4NVRxzEUHu+ggTSPIsAAABACXqpYpmR1ebYnDS8Dn2m2mxz4MjOiCHnCs0hOAYGblluOAd6d7m2Vt7j2FxWR4B11z2zmbJhhK8GBwSmsuLtCCGsOOAwxROvJP1oKNcNdDpSHY8LWHsfHRjFSKT+tlbNN1g3NypsB5/mOP0cFFPbkss2N/sH+bSISyL1GQQDRt8AYXkjDeC2s6dkAAAAAHCjR6dWBAAAAAAAAAAAABWLoQAAAGQATEtAAAAAyFMSi7tJ3sP3iH2CeTskp3it7DhMRr/YuHynvbeNWsgqooFgU58qvtwce3ybVWP4ncd8y9lIoZuPKpi5JEGH/TnV16RWfairioApXfG8cq5E1GM1joGxnWYPq6rOxdy65NagLr30gwHyZqrZeJzjR4hxJnYj1fqpC48clitFun9VAAAAAA==", "metadataXdr": ""}; // a real answer of 22 December 2026
{ // the SDK also reads the ledger's metadata (380 KB in the real answer): the same header, with no transactions
  const header = xdr.LedgerHeader.fromXDR(LEDGER.headerXdr, 'base64'), none = Buffer.alloc(32);
  LEDGER.metadataXdr = xdr.LedgerCloseMeta.fromXDR(new xdr.LedgerCloseMeta(0, new xdr.LedgerCloseMetaV0({ ledgerHeader: new xdr.LedgerHeaderHistoryEntry({ hash: none, header, ext: new xdr.LedgerHeaderHistoryEntryExt(0) }), txSet: new xdr.TransactionSet({ previousLedgerHash: none, txes: [] }), txProcessing: [], upgradesProcessing: [], scpInfo: [] })).toXDR()).toXDR('base64');
}
const sc = await b.newContext({ viewport: process.env.SHOT_WIDTH ? { width: Number(process.env.SHOT_WIDTH), height: 900 } : undefined }), sp = await sc.newPage(), asked = []; sp.on('pageerror', (e) => errors.push(e.message));
const scdp = await sc.newCDPSession(sp); await scdp.send('WebAuthn.enable'); await scdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
await sp.route((u) => !u.href.startsWith(BASE), (r) => { const m = r.request().postDataJSON?.()?.method ?? 'GET'; asked.push(m); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...(m === 'getLatestLedger' ? { result: LEDGER } : { error: { code: -1, message: 'stand-in RPC' } }) }) }); });
await sp.addInitScript(() => { const g = navigator.credentials.get.bind(navigator.credentials); window.__prompts = 0; navigator.credentials.get = (o) => { window.__prompts++; return g(o); }; });
await sp.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' });
const session = new AgentSession({ state: { account: ownerPayment(1).call.account, ownerKind: 'passkey', passkey: await sp.evaluate(async () => (await import('./agent/owner-passkey.js')).createOwnerPasskey()), mldsaSeed: '11'.repeat(32), feePayer: Keypair.random().secret(), adminRuleId: 0 } }).toJSON();
await sp.evaluate((v) => sessionStorage.setItem('hpq-treasury-v1', v), JSON.stringify({ env: 'testnet', state: { session, funded: true, xlm: true, payer: Keypair.random().secret() } }));
await sp.reload({ waitUntil: 'networkidle' }); await sp.click('#tr-create'); await sp.waitForSelector('#tr-confirm:not([hidden])', { timeout: 8_000 }).catch(async (e) => { throw new Error(`no settings shown: ${await sp.innerText('#tr-setup')} | ${await sp.innerText('#tr-doing')} | ${asked}`, { cause: e }); });
const terms = (await sp.innerText('#tr-confirm')).replace(/\s+/g, ' '); if (process.env.SHOT) await sp.locator('#tr-confirm').screenshot({ path: process.env.SHOT });
ok('the set-up shows account, policy version, agent keys, limits, shared budget, recipients, end and stop switch before anything is signed', [/Treasury account C/, /v7, default/, /\$12 for both agents/, /Agent key/, /\$5 per payment, \$8 in any 24 hours/, /Data shop/, /USDC/, /XLM/, /UTC, or at ledger/, /Stop contract/, /names this site, not these settings/].every((x) => x.test(terms)), terms);
ok('no address in the terms is unknown to the page', !/Unknown address/.test(terms), terms); ok('nothing is signed while the settings are shown', await sp.evaluate(() => window.__prompts) === 0 && asked.every((m) => m === 'getLatestLedger'), asked.join());
const wide = await sp.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok('the settings fit the page width', wide <= 0, String(wide));
await sp.click('#tr-confirm-no'); await sp.waitForFunction(() => /did not approve/.test(document.getElementById('tr-doing').textContent));
ok('"Do not sign" stops the set-up: no prompt, no request to a network', await sp.evaluate(() => window.__prompts) === 0 && asked.every((m) => m === 'getLatestLedger') && await sp.isHidden('#tr-confirm'));
await sc.close();

const ip = await (await b.newContext()).newPage(); await ip.goto(`${BASE.replace('localhost', '127.0.0.1')}/#treasury`, { waitUntil: 'networkidle' }); await ip.click('[data-env=testnet]'); await ip.waitForSelector('#tr-setup:not([hidden])');
ok('at an IP address the passkey choice is off, with the reason', await ip.$eval('#tr-setup [value=passkey]', (x) => x.disabled) && await ip.isVisible('#tr-owner-why'));
await ip.click('[data-env=simulation]');
await b.close();
const failed = checks.filter((x) => !x).length; console.log(`${checks.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
