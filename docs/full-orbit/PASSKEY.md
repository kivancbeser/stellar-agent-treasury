# The owner's passkey: what it does and what the ledger proves

Status: implemented and tested with a **virtual** authenticator (Chrome DevTools WebAuthn) on 22 December 2026. Not yet tested with
a real Touch ID prompt and not yet used for a testnet payment.

## How it works

- At set-up the owner chooses the first owner key: a disposable software P-256 key in the tab (the earlier behaviour, labelled
  "not a passkey"), or a passkey. The second owner key is always the ML-DSA-44 key in the tab (hybrid authorization, rule 0).
- A passkey is created with `userVerification: 'required'`, ES256, no attestation. Only its credential id and public key are kept.
- Every owner signature is one `navigator.credentials.get` with `userVerification: 'required'`, this credential only, and the
  account's auth digest as the challenge. The digest binds the exact authorization: the transfer (token, amount, recipient), the
  rule ids, a nonce and an expiry ledger.
- **Nothing signs silently.** The signer asks the page's gate first. Approve arms one use for one exact payment
  ("pay 6 USDC to Data shop for market-day-usdc, once"); the set-up arms its own steps. Without an armed purpose the signer refuses
  before any prompt opens.
- Closing the prompt, a timeout or a failed user verification is `passkey-cancelled`: nothing is signed, the request returns to
  "waiting", the timeline says "Approval cancelled: nothing was signed". There is no fallback to a software key.
- A recording states the method: `owner.method` is `passkey` or `software-key`; approval events carry the method.
- WebAuthn needs a domain: `localhost` works, `127.0.0.1` does not, and the page disables the passkey choice there with the reason.

## What the cryptographic evidence proves

The OpenZeppelin WebAuthn verifier (`CCEZKI36…VSP6`, stellar-accounts 0.8) checks:
the P-256 signature over `authenticatorData ‖ sha256(clientDataJSON)`, `type = "webauthn.get"`, the challenge equals the auth
digest, and the user-present (UP) and user-verified (UV) flags. It does **not** check the origin, the RP ID hash, a signature
counter, extensions or an attestation.

So a successful owner payment on the ledger proves: **the holder of the registered P-256 key signed this exact authorization, and
the signature data says the user was verified.** It does not prove who the person was, that a fingerprint was used, or that the key
lives in a hardware authenticator. A software P-256 key can set the UV flag itself; the ledger cannot tell the two apart
(`sdk/test/passkey-verifier-sim.mjs`, case 3). What makes a passkey different is where the key lives and that the authenticator, not
the page, checks the person; that is established by the device, not by the ledger.

## Tests

| Test | What it shows | Network |
|---|---|---|
| `sdk/test/passkey-owner.mjs` (10 checks) | creation; an assertion that passes the verifier's checks (type, challenge, UP, UV, signature); origin and RP ID bound in the browser; the gate (no prompt unarmed, one use); failed user verification and a timeout both end as `passkey-cancelled`; the set-up choice and its labels; the choice disabled at an IP address | local site only |
| `sdk/test/passkey-verifier-sim.mjs` (4 checks) | the deployed verifier accepts the passkey assertion, refuses it for another digest (#3114), accepts a software key that sets UV, refuses one without UV (#3117) | testnet RPC simulation, nothing sent |
| `scripts/test-coordination.mjs` | a cancelled passkey approval returns the request to waiting and pays nothing | offline |

## Not done

- A real Touch ID prompt (manual test by the owner).
- A testnet payment approved with a passkey (needs a new treasury set-up with the passkey: testnet transactions, approval needed).
- Contract changes. None are needed for this; binding the origin or RP ID on chain would need a different verifier (a contract
  deployment, not authorized).
