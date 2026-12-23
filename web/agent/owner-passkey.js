// The owner's passkey for a test treasury: a real WebAuthn credential (Touch ID, Windows Hello, a security key) as the owner's first
// factor, next to the ML-DSA-44 key. It replaces the disposable software P-256 key; there is no fallback to it.
//
// What it does and does not establish (see docs/full-orbit/PASSKEY.md):
//   - every owner signature is one navigator.credentials.get with userVerification 'required'; the authenticator, not this page,
//     checks the person (fingerprint, face, PIN) and sets the UV flag
//   - the challenge is the account's auth digest of exactly one authorization (the transfer, the rule ids, a nonce, an expiry ledger)
//   - on chain, the OpenZeppelin WebAuthn verifier checks the P-256 signature, the challenge, type "webauthn.get" and the UP and UV
//     flags. It does not check the origin, the RP ID, a signature counter or an attestation, so the ledger proves "the registered
//     key signed this exact payment and its authenticator reported user verification", not who the person was.
//   - a signature is only requested for a call the page has armed (one click on Approve). The signer decodes the authorization it is
//     asked to sign, checks that the digest is that authorization, and compares contract, function, arguments and rule with what the
//     owner was shown. A mismatch is refused before a prompt opens: nothing signs silently, and nothing signs something else.
import { AGENT_TESTNET, SESSION_TESTNET, callOf, parseAmount, webauthnSigner, unhex, hex } from '../../sdk/src/index.js';

export const PASSKEY_TIMEOUT_MS = 60_000;
const FLAG_UP = 0x01, FLAG_UV = 0x04;
/** WebAuthn needs a domain as RP ID: localhost works, an IP address such as 127.0.0.1 does not. */
export const passkeyPossible = (w = globalThis) => !!w.PublicKeyCredential && !!w.navigator?.credentials && w.isSecureContext !== false && !/^\d+\.\d+\.\d+\.\d+$|^\[/.test(w.location?.hostname ?? '');

const cancelled = (e) => Object.assign(new Error(e?.name === 'NotAllowedError' ? 'The passkey prompt was closed or timed out. Nothing was signed.' : `The passkey did not sign: ${String(e?.message ?? e).slice(0, 120)}`), { code: 'passkey-cancelled', cause: e });

/** Creates the owner passkey for this treasury (one prompt). Returns { credentialId, publicKey } as hex: public data only. */
export async function createOwnerPasskey({ label = 'Agent treasury owner (testnet)', timeoutMs = PASSKEY_TIMEOUT_MS } = {}) {
  let cred; try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Stellar Agent Treasury (testnet)', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `treasury-owner-${Date.now()}`, displayName: label },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' }, attestation: 'none', timeout: timeoutMs,
    } });
  } catch (e) { throw cancelled(e); }
  const spki = new Uint8Array(cred.response.getPublicKey()), publicKey = spki.slice(spki.length - 65); // uncompressed 0x04||x||y
  if (publicKey[0] !== 4) throw new Error('unexpected passkey public key format');
  return { credentialId: hex(new Uint8Array(cred.rawId)), publicKey: hex(publicKey) };
}

const same = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'bigint' ? String(v) : v)) === JSON.stringify(b, (k, v) => (typeof v === 'bigint' ? String(v) : v));
/** Does `call` match what was armed? Account, contract, function, arguments and rule must all be given and all match. argsXdr = byte for byte. */
const fits = (want, call) => want.account === call.account && want.contractId === call.contractId
  && want.fn === call.fn && (want.args !== undefined || want.argsXdr !== undefined) && (want.args === undefined || same(want.args, call.args)) && (want.argsXdr === undefined || same(want.argsXdr, call.argsXdr)) && same(want.ruleIds, call.ruleIds);

/**
 * What the owner confirmed: arm({ purpose, calls: [{ account, contractId, fn, args | argsXdr, ruleIds, times }] }). Approve arms one exact
 * transfer, once; the set-up arms the three exact calls the owner was shown (setup-terms.js). take(call) uses up one matching call, or returns null: then nothing may be signed.
 */
export function createGate({ now = () => Date.now() } = {}) {
  let armed = null;
  return {
    arm({ purpose, calls }, { forMs = 120_000 } = {}) { armed = { purpose, calls: calls.map((c) => ({ times: 1, ...c })), until: now() + forMs }; },
    disarm() { armed = null; },
    take(call) {
      if (!armed || armed.until < now()) { armed = null; return null; }
      const c = armed.calls.find((x) => x.times > 0 && fits(x, call)); if (!c) return null;
      c.times--; return { purpose: armed.purpose };
    },
  };
}

/** The exact call behind an owner action of this page. `s` = the saved session; x = the payment { symbol, to, amount } or the agent's name. */
export function ownerCall(s, what, x) {
  const from = { account: s.account }, admin = [s.adminRuleId], stop = [s.emergencyRuleId];
  if (what === 'pay') return { ...from, contractId: SESSION_TESTNET.tokens[x.symbol].token, fn: 'transfer', args: [s.account, x.to, parseAmount(x.amount)], ruleIds: admin };
  if (what === 'suspend') return { ...from, contractId: AGENT_TESTNET.agentBrake, fn: 'suspend', args: [s.account], ruleIds: stop };
  if (what === 'revoke') return { ...from, contractId: AGENT_TESTNET.agentBrake, fn: 'revoke', args: [s.account, s.agents.find((a) => a.name === x).ruleId], ruleIds: stop };
  if (what === 'resume') return { ...from, contractId: s.agentPolicy, fn: 'resume', args: [s.account], ruleIds: admin };
  throw new Error(`unknown owner action ${what}`);
}

/** One assertion over `digest`, user verification required, with this passkey only. Throws `passkey-cancelled` on close or timeout. */
export async function assertOwner(stored, digest, { timeoutMs = PASSKEY_TIMEOUT_MS } = {}) {
  let a; try {
    a = await navigator.credentials.get({ publicKey: { challenge: digest, rpId: location.hostname, userVerification: 'required', timeout: timeoutMs, allowCredentials: [{ type: 'public-key', id: unhex(stored.credentialId) }] } });
  } catch (e) { throw cancelled(e); }
  const out = { authenticatorData: new Uint8Array(a.response.authenticatorData), clientDataJSON: new Uint8Array(a.response.clientDataJSON), signature: new Uint8Array(a.response.signature) };
  const flags = out.authenticatorData[32]; // the verifier would refuse it on chain; refuse it here, before anything is sent
  if (!(flags & FLAG_UP) || !(flags & FLAG_UV)) throw Object.assign(new Error('The authenticator did not report user verification. Nothing was sent.'), { code: 'passkey-cancelled' });
  return out;
}

/** The owner's first factor as an SDK signer: signs only a call the gate was armed for, one assertion per signature. */
export function passkeyOwner(stored, verifier, gate, { timeoutMs = PASSKEY_TIMEOUT_MS, onPrompt = () => {}, onSigned = () => {} } = {}) {
  return webauthnSigner({ verifier, publicKey: unhex(stored.publicKey), kind: 'passkey', async getAssertion(digest, context) {
    const intent = gate.take(callOf(digest, context));
    if (!intent) throw Object.assign(new Error('You did not approve this exact action, so your passkey was not asked. Nothing was signed.'), { code: 'not-armed' });
    onPrompt(intent); const a = await assertOwner(stored, digest, { timeoutMs }); onSigned(intent); return a;
  } });
}
