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
- **The passkey signs only what was approved.** Approve arms one exact call: account, token contract, `transfer`, payer, recipient,
  amount and rule. Before a prompt opens, the signer decodes the authorization it is asked to sign, recomputes the digest from it, and
  compares the call with what was armed. Another amount, recipient, function or a digest that does not belong to its description is
  refused (`not-armed`, or an error), and the authenticator is not asked. One approval gives one signature, within two minutes.
- Suspend, revoke and resume are armed the same way, each as its own exact call. The set-up arms its three `add_context_rule` calls on
  the new account; their arguments (the limits) are not compared, because the owner is shown no terms for them.
- Owner actions run one at a time: a second click waits for the first prompt.
- The system prompt itself shows the site, not the amount. The amount, asset and recipient are on the page, next to Approve, so a
  compromised page could show one thing and arm another. WebAuthn has no trusted display; this is a limit of passkeys, not only of this page.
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
| `sdk/test/passkey-binding.mjs` (8 tests) | the real payment code with a stand-in RPC, shop and authenticator: an approved payment carries both owner signatures; another amount, recipient or function gets no prompt; one approval, one signature; a wrong digest or an RPC that swaps the call gets nothing; a closed prompt sends nothing; suspend, revoke, resume and the set-up work | offline |
| `scripts/test-coordination.mjs` | a cancelled passkey approval returns the request to waiting and pays nothing | offline |

## Not done

- A real Touch ID prompt (manual test by the owner).
- A testnet payment approved with a passkey (needs a new treasury set-up with the passkey: testnet transactions, approval needed).
- Contract changes. None are needed for this; binding the origin or RP ID on chain would need a different verifier (a contract
  deployment, not authorized).

## Corrected on 22 December 2026

The first version (commit `6ab9cfc`) counted signatures and showed the terms, but the signer did not check that the digest belonged to
them; only the calling code did. It also never armed the stop switch, so suspend, revoke and resume could not be signed in a treasury
with a passkey. Both were found in a review after that commit and are covered by tests now.
