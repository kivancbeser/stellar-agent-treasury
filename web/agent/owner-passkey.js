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
//   - a signature is only requested while the page has armed one exact purpose (one click on Approve): nothing signs silently.
import { webauthnSigner, unhex, hex } from '../../sdk/src/index.js';

export const PASSKEY_TIMEOUT_MS = 60_000;
const FLAG_UP = 0x01, FLAG_UV = 0x04;
/** WebAuthn needs a domain as RP ID: localhost works, an IP address such as 127.0.0.1 does not. */
export const passkeyPossible = (w = globalThis) => !!w.PublicKeyCredential && !!w.navigator?.credentials && w.isSecureContext !== false && !/^\d+\.\d+\.\d+\.\d+$|^\[/.test(w.location?.hostname ?? '');

const cancelled = (e) => Object.assign(new Error(e?.name === 'NotAllowedError' ? 'The passkey prompt was closed or timed out. Nothing was signed.' : `The passkey did not sign: ${String(e?.message ?? e).slice(0, 120)}`), { code: 'passkey-cancelled', cause: e });

/** Creates the owner passkey for this treasury (one prompt). Returns { credentialId, publicKey } as hex: public data only. */
export async function createOwnerPasskey({ label = 'Agent treasury owner (testnet)', timeoutMs = PASSKEY_TIMEOUT_MS } = {}) {
  let cred; try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Agent treasury (Stellar testnet)', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `treasury-owner-${Date.now()}`, displayName: label },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' }, attestation: 'none', timeout: timeoutMs,
    } });
  } catch (e) { throw cancelled(e); }
  const spki = new Uint8Array(cred.response.getPublicKey()), publicKey = spki.slice(spki.length - 65); // uncompressed 0x04||x||y
  if (publicKey[0] !== 4) throw new Error('unexpected passkey public key format');
  return { credentialId: hex(new Uint8Array(cred.rawId)), publicKey: hex(publicKey) };
}

/**
 * The page arms one purpose before a signature may be requested: { purpose, uses, until }. Approve arms one use for one exact
 * payment; the set-up arms its own steps. Anything else that asks for an owner signature is refused before a prompt opens.
 */
export function createGate({ now = () => Date.now() } = {}) {
  let armed = null;
  return {
    arm(intent, { uses = 1, forMs = 120_000 } = {}) { armed = { ...intent, uses, until: now() + forMs }; },
    disarm() { armed = null; },
    take() { if (!armed || armed.until < now() || armed.uses < 1) { armed = null; return null; } armed.uses--; const x = { ...armed }; if (armed.uses < 1) armed = null; return x; },
    get armed() { return !!armed && armed.until >= now() && armed.uses > 0; },
  };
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

/** The owner's first factor as an SDK signer: signs only while the gate is armed, one assertion per signature. */
export function passkeyOwner(stored, verifier, gate, { timeoutMs = PASSKEY_TIMEOUT_MS, onPrompt = () => {} } = {}) {
  return webauthnSigner({ verifier, publicKey: unhex(stored.publicKey), kind: 'passkey', async getAssertion(digest) {
    const intent = gate.take();
    if (!intent) throw Object.assign(new Error('No owner action is armed: a passkey signature needs a click on Approve for this exact payment.'), { code: 'not-armed' });
    onPrompt(intent); return assertOwner(stored, digest, { timeoutMs });
  } });
}
