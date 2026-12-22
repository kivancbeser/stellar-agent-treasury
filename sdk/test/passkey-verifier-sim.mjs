// The deployed OpenZeppelin WebAuthn verifier (testnet) judges owner signatures, in read-only SIMULATIONS: nothing is signed for an
// account, nothing is sent, no fee. Shows what the ledger can and cannot establish about an owner approval.
//   1. a passkey assertion (VIRTUAL authenticator, user verification) over a digest      -> accepted
//   2. the same assertion presented for another digest (another payment)                 -> refused
//   3. a SOFTWARE P-256 key that sets the UP and UV flags itself                          -> accepted: the flags are the signer's claim
//   4. a software key without the UV flag                                                 -> refused: the verifier requires UV
// Needs the built site on localhost:  node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
// Usage: node sdk/test/passkey-verifier-sim.mjs [base url on localhost]
import { createRequire } from 'node:module';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { rpc, xdr, TransactionBuilder, Operation, Account, Networks, scValToNative } from '@stellar/stellar-sdk';
import { struct } from '../src/core.js';
import { ownerPayment } from './owner-context.mjs';
const { chromium } = createRequire(`${process.env.HOME}/hybrid-pq-signer-media/package.json`)('playwright');
const BASE = process.argv[2] ?? 'http://localhost:5191', VERIFIER = 'CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6';
const server = new rpc.Server('https://soroban-testnet.stellar.org'), checks = [], ok = (n, pass, d = '') => { checks.push(pass); console.log(pass ? 'ok  ' : 'FAIL', n, pass ? '' : d); };
const bytes = (u8) => xdr.ScVal.scvBytes(Buffer.from(u8));
async function verify(digest, publicKey, sigXdr) {
  const tx = new TransactionBuilder(new Account('GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA', '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeContractFunction({ contract: VERIFIER, function: 'verify', args: [bytes(digest), bytes(publicKey), bytes(sigXdr)] })).setTimeout(60).build();
  const r = await server.simulateTransaction(tx); return rpc.Api.isSimulationError(r) ? { error: String(r.error).match(/Error\(Contract, #\d+\)/)?.[0] ?? String(r.error).split('\n')[0].slice(0, 80) } : { value: scValToNative(r.result.retval) };
}
const b = await chromium.launch(), ctx = await b.newContext(), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
await p.goto(`${BASE}/#treasury`, { waitUntil: 'networkidle' });
const payment = ownerPayment(60_000_000, String(BigInt.asIntN(63, BigInt(Date.now())))), digest = new Uint8Array(payment.digest); // the digest of a 6 USDC transfer, never sent
const pk = await p.evaluate(async (x) => { const m = await import('./agent/owner-passkey.js'), stored = await m.createOwnerPasskey(), g = m.createGate(), s = m.passkeyOwner(stored, 'CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6', g); g.arm({ purpose: 'test', calls: [x.call] }); return { pub: stored.publicKey, sig: [...await s.sign(new Uint8Array(x.digest), { ...x.context, authorization: new Uint8Array(x.context.authorization) })] }; }, payment);
await b.close();
const pub = Buffer.from(pk.pub, 'hex'), sig = new Uint8Array(pk.sig), other = digest.slice(); other[0] ^= 1;
const r1 = await verify(digest, pub, sig), r2 = await verify(other, pub, sig);
ok('1. the passkey assertion over this digest is accepted by the deployed verifier', r1.value === true, JSON.stringify(r1));
ok('2. the same assertion for another digest is refused', !!r2.error, JSON.stringify(r2));
// A software key builds the same shape (as the disposable owner key of a test treasury does), with flags of its choosing.
const sk = p256.utils.randomSecretKey(), soft = (flags) => { const ad = new Uint8Array([...sha256(new TextEncoder().encode('example.invalid')), flags, 0, 0, 0, 0]); const cd = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(digest).toString('base64url'), origin: 'https://example.invalid' }));
  const der = p256.sign(sha256(new Uint8Array([...ad, ...sha256(cd)])), sk, { lowS: true, format: 'compact', prehash: false });
  return new Uint8Array(struct({ authenticator_data: bytes(ad), client_data: bytes(cd), signature: bytes(der) }).toXDR()); };
const r3 = await verify(digest, p256.getPublicKey(sk, false), soft(0x05)), r4 = await verify(digest, p256.getPublicKey(sk, false), soft(0x01));
ok('3. a software key that sets UP and UV itself is accepted too: the ledger cannot tell a passkey from a software key', r3.value === true, JSON.stringify(r3));
ok('4. without the UV flag the verifier refuses', !!r4.error, JSON.stringify(r4));
console.log(JSON.stringify({ verifier: VERIFIER, results: { passkey: r1, otherDigest: r2, softwareWithUv: r3, softwareWithoutUv: r4 } }));
const failed = checks.filter((x) => !x).length; console.log(`${checks.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
