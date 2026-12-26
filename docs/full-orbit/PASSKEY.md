# The owner's passkey: what it does and what the ledger proves

Status: implemented and tested with a **virtual** authenticator (Chrome DevTools WebAuthn) on 22 December 2026. The same
evening a payment of 6 USDC on testnet was approved with that virtual authenticator ([results](LIVE-EVAL-SHARING.md)), and one treasury was set up by a person
with their own passkey. On 23 December 2026 a person approved two testnet payments with their own passkey ([evidence and limits](PASSKEY-RUN-2026-12-23.md)).

## How it works

- At set-up the owner chooses the first owner key: a disposable software P-256 key in the tab (the earlier behaviour, labelled
  "not a passkey"), or a passkey. The second owner key is always an ML-DSA key in the tab: ML-DSA-65 for new treasuries, ML-DSA-44 in the runs recorded below (hybrid authorization, rule 0).
- A passkey is created with `userVerification: 'required'`, ES256, no attestation. Only its credential id and public key are kept.
- Every owner signature is one `navigator.credentials.get` with `userVerification: 'required'`, this credential only, and the
  account's auth digest as the challenge. The digest binds the exact authorization: the transfer (token, amount, recipient), the
  rule ids, a nonce and an expiry ledger.
- **The passkey signs only what was approved.** Approve arms one exact call: account, token contract, `transfer`, payer, recipient,
  amount and rule. Before a prompt opens, the signer decodes the authorization it is asked to sign, recomputes the digest from it, and
  compares the call with what was armed. Another amount, recipient, function or a digest that does not belong to its description is
  refused (`not-armed`, or an error), and the authenticator is not asked. One approval gives one signature, within two minutes.
- Suspend, revoke and resume are armed the same way, each as its own exact call.
- **The set-up is confirmed first**, see below. Its three calls are armed with every argument.
- Owner actions run one at a time: a second click waits for the first prompt.
- The system prompt itself shows the site, not the amount. The amount, asset and recipient are on the page, next to Approve, so a
  compromised page could show one thing and arm another. WebAuthn has no trusted display; this is a limit of passkeys, not only of this page.
- Closing the prompt, a timeout or a failed user verification is `passkey-cancelled`: nothing is signed, the request returns to
  "waiting", the timeline says "Approval cancelled: nothing was signed". There is no fallback to a software key.
- A recording states the method: `owner.method` is `passkey` or `software-key`; approval events carry the method.
- WebAuthn needs a domain: `localhost` works, `127.0.0.1` does not, and the page disables the passkey choice there with the reason.

## The set-up: approved terms, signed terms, terms on the ledger

| Step | What happens |
|---|---|
| 1. Show | The page builds the three calls that will be signed: the emergency rule and one rule per agent. The confirmation shows the values **read back from those calls**, not from the form: treasury account, policy contract and version, each agent's name, key, limits, assets, recipients and expiry, the shared limit, the emergency contract and which keys may stop, start and change agents. A call the page cannot read stops the set-up |
| 2. Approve | Only then are these calls armed, byte by byte. Decline: nothing is signed |
| 3. Sign | The signer compares account, contract, function, rule and every argument. A changed limit, recipient or policy gets no prompt |
| 4. Check | After the last transaction the page reads the rules from the ledger and compares them with the approved terms. A difference is `SETUP_MISMATCH`: the treasury is not offered for use |

| Guarantee | Given by |
|---|---|
| The owner key signs only the approved calls | This page's code. A changed page could show one thing and arm another |
| Both owner keys signed exactly these arguments | The contracts, through the signature |
| Agents stay inside the limits on the ledger | The contracts, whatever the page does |
| The rules on the ledger are the approved ones | The page's read-back. Anyone can repeat it: `node scripts/setup-readback.mjs` |

This does not make the passkey prompt a trusted display. It shows the site, not the limits, and it does not prove who the person is.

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
| `sdk/test/passkey-owner.mjs` (15 checks) | creation; an assertion that passes the verifier's checks (type, challenge, UP, UV, signature); origin and RP ID bound in the browser; the gate (no prompt unarmed, one use); failed user verification and a timeout both end as `passkey-cancelled`; the set-up choice and its labels; the choice disabled at an IP address; the set-up confirmation, decline and approve | local site only |
| `sdk/test/owner-wait.mjs` (22 checks) | while a testnet payment, an approval or the stop switch is under way, a locked window covers the page; a closed passkey prompt keeps the request and pays nothing. The testnet backend is a stand-in | local site only |
| `sdk/test/passkey-verifier-sim.mjs` (4 checks) | the deployed verifier accepts the passkey assertion, refuses it for another digest (#3114), accepts a software key that sets UV, refuses one without UV (#3117) | testnet RPC simulation, nothing sent |
| `sdk/test/passkey-binding.mjs` (13 tests) | the real payment code with a stand-in RPC, shop and authenticator: an approved payment carries both owner signatures; another amount, recipient or function gets no prompt; one approval, one signature; a wrong digest or an RPC that swaps the call gets nothing; a closed prompt sends nothing; suspend, revoke, resume and the set-up work; a set-up call with another limit, recipient, policy or key gets no prompt; a ledger that differs from the approved terms is reported | offline |
| `scripts/setup-readback.mjs` | the read-back finds the approved rules on four real accounts (v7 and v8) and notices a changed limit on each | testnet, read-only |
| `scripts/test-coordination.mjs` | a cancelled passkey approval returns the request to waiting and pays nothing | offline |

## Not done

- Done on 24 December 2026, on the public site at `06db8f9`, by the project's author with their own passkey: a new treasury ([`CAPKBPUA…`](https://stellar.expert/explorer/testnet/contract/CAPKBPUAF35C3SRUK36SN2XWTTKGPXQMDMN75AUJP4DGMGKNZNHOFDEY)) whose rules on the ledger match the approved settings; two agent payments ([2 USDC](https://stellar.expert/explorer/testnet/tx/5da2053e389992759999b2542f5196d4e346a3afb41124528f4cff5efef8306d), [4.5 USDC](https://stellar.expert/explorer/testnet/tx/9dc392c7ee84c5ef410e0b1632b42910432697b6346fb3d041e1a37235bd3f21)); two requests refused before sending (#5213, #5214, seen on the page, so without a transaction); one [owner payment of 4.5 USDC](https://stellar.expert/explorer/testnet/tx/32c48cfef34f0bf8e36360a819fd53f706bba0f39537930eed452c2e113b915f), with an ML-DSA-65 key as the second owner key, after which the shared budget was unchanged. No model took part. This is a separate execution from the recorded run of 23 December. The page could still be clicked while the passkey was being prepared; the locked window came after this run and was tested offline only.
- Done on 23 December 2026: three testnet payments approved by a person in an ordinary browser, in two runs ([first](PASSKEY-RUN-2026-12-23.md), [second, with data reuse](PASSKEY-SHARING-RUN-2026-12-23.md)). The site plays the second one.
- Contract changes. None are needed for this; binding the origin or RP ID on chain would need a different verifier (a contract
  deployment, not authorized).

## Corrected on 22 December 2026

The first version (commit `6ab9cfc`) counted signatures and showed the terms, but the signer did not check that the digest belonged to
them; only the calling code did. It also never armed the stop switch, so suspend, revoke and resume could not be signed in a treasury
with a passkey. Both were found in a review after that commit and are covered by tests now.
