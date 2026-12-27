# Who can authorize what

Stellar Agent Treasury v0.4.0-alpha.4, updated 27 December 2026. Testnet, unaudited.

**The system as a whole is not quantum-safe.** Only the owner rule needs a post-quantum signature. Agent payments, the stop switch and the account that pays network fees use classical signatures.

"First key" is the owner's passkey, or a software P-256 key in the demo. "Both" is the first key **and** the ML-DSA key.

| Action | Who signs | ML-DSA needed? | Limits | Enforced by | Evidence on testnet |
|---|---|---|---|---|---|
| Agent payment inside its limits | the agent's Ed25519 key | **No** | per payment, 24 h, recipients, assets, expiry | `agent-policy` | [treasury run](../full-orbit/treasury-testnet.json) |
| Agent payment from the shared budget | the agent's key | **No** | total of all agents in 24 h | `agent-policy` | [five races](../full-orbit/races-testnet.json) |
| Agent payment over x402 | the agent's key | **No** | as above | budget: contract. Offer and receipt checks: SDK | [treasury run](../full-orbit/treasury-testnet.json), through our own facilitator |
| Agent payment through the MCP budget server | the agent's key | **No** | as above, and `max_amount` | budget: contract. `max_amount`: the server | [record](../../integrations/mcp-budget/evidence.json). In Claude Desktop with simulated payments only, [two reported tests](../full-orbit/MCP-DESKTOP-TEST.md) |
| Agent payment with a split key (Fystack `mpcium`) | 2 of 3 nodes make one Ed25519 signature | **No** | as above | `agent-policy`; the contract sees an ordinary agent key | [PRIOR_ART.md](PRIOR_ART.md) |
| Payment an agent was refused, approved by the owner | both, over that exact payment | Yes | that payment only | owner rule | [run with a passkey](../full-orbit/PASSKEY-SHARING-RUN-2026-12-23.md) |
| Everyday payment inside a passkey allowance (Hybrid PQ Signer accounts) | passkey | **No** | USD and token allowance | `usd-tier-policy`, `dual-limit-policy` | [EVIDENCE.md](../EVIDENCE.md) |
| Stop all agents, revoke one agent | first key alone | **No** | can only reduce rights | emergency rule, which reaches only `agent-brake` | [agent tests](e2e-agent-testnet-2026-12-19T114218.json) |
| Resume agents | both | Yes | | owner rule | [agent tests](e2e-agent-testnet-2026-12-19T114218.json) |
| Add or remove an agent | both | Yes | 4 agents, 30 days | owner rule | [agent tests](e2e-agent-testnet-2026-12-19T114218.json) |
| Change an agent's budget or recipients | both, twice: remove, then add | Yes | the shared budget keeps its history | owner rule | [measured, 3 per version](bench-v8-testnet.json) |
| Change signers, rotate the ML-DSA key | both | Yes | | owner rule | [EVIDENCE.md](../EVIDENCE.md), section 4. Not in the treasury page |
| Upgrade the account's code | both | Yes | | owner rule | The first key alone is refused ([EVIDENCE.md](../EVIDENCE.md)). A successful upgrade with both keys has not been recorded |
| Recover a lost owner key | not possible | | | | Not built. If either owner key is lost, the account can no longer be administered ([design](KEY_MANAGEMENT.md)) |
| Token approval (`approve`) given earlier | the spender's own key | **No** | the approved amount | **no rule of the account** | [review, F1](../SECURITY_REVIEW_v0.1.2.md) |

## What this means
- **Post-quantum protection covers the owner rule**: exceptions and every change. Someone who could forge an agent's classical signature could still spend what is left of its budget, to its approved recipients.
- **The first key alone can stop agents.** Someone who could forge it could stop or revoke them. That moves no money and loosens nothing.
- **Agent budgets are for agents only.** A payment the owner approves does not use them.
- **A refusal in the simulation is free.** Such a call is not submitted. A payment that loses a race on the ledger fails there and pays a small network fee.
- **Amount and count are separate limits.** An agent can record 16 payments in any 24 hours, all agents together 64.
- An approval that the account gave a third party earlier bypasses every rule. The scanner searches for these, but sees only recent history.

## Which accounts and keys
| | Signature | Meaning |
|---|---|---|
| The treasury, a contract account (`C…`) | by rule, see above | As protected as its weakest active rule. OpenZeppelin `stellar-accounts` 0.8.0 is tested; an existing one keeps its address ([upgrade steps](../INTEGRATION.md)). Other contract accounts with the same interface: scan only, untested |
| Classic accounts (`G…`) | Ed25519 | Not supported. They cannot run contract policies |
| Fee payer, a classic account | Ed25519 | Pays network fees from its own XLM. It has no right to spend from the treasury |
| Delegated agent | Ed25519 | Limited by the contract, not post-quantum |

**With software keys, both owner keys are in the same browser tab.** Those are two algorithms, not two independent protections. With a passkey, the first key is held by the authenticator; the ML-DSA key is still in the browser.

## Which ML-DSA size
| | ML-DSA-44 | ML-DSA-65 | ML-DSA-87 |
|---|---|---|---|
| Public key + signature, sent with each authorization | 3,732 bytes | 5,261 bytes | 7,219 bytes |
| NIST security category | 2 | 3 | 5 |

Sizes and categories: [CAP-87](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md).

**New treasuries use ML-DSA-65.** The [Stellar developer skill](https://github.com/stellar/stellar-dev-skill/tree/4a64dd70f4275d1824bc64f06e103c052a210533/skills/stellar-post-quantum) says SDF engineers recommend at least this size, and [Stellar's documentation](https://developers.stellar.org/docs/build/quantum-readiness/choosing-a-setup) calls it a common default. The verifier contract is the same one: it reads the size from the length of the data.

- An account keeps the size it was created with. Sessions saved before the size was stored use ML-DSA-44. An unknown size is refused, never replaced.
- The separate passkey account page still makes ML-DSA-44 keys.
- **Tested on testnet once, 2026-12-23** ([record](../full-orbit/mldsa65-testnet.json)): a new treasury with an ML-DSA-65 owner key paid 6 USDC, above its agents' limit ([transaction](https://stellar.expert/explorer/testnet/tx/d9b4751d9e35f61263a5c5764c2707efa48c9eef6ba1d1cc5bb54451c2f80088)). In simulation, never sent, the account refused a signature with one changed bit, the first key alone, and an ML-DSA-44 key from the same seed. Both owner keys were software keys held by a script: no passkey, and no person approved.
- **Fee of that payment:** 25,985 stroops (0.0026 XLM), envelope 7,332 bytes. With ML-DSA-44, 15 payments of 0.1 XLM on 2026-12-19 had a median of 22,218 stroops and 5,756 bytes. Different assets and days, and one payment against 15, so this is an indication, not a benchmark.
- **Used with a real passkey once, 2026-12-24**: the owner payment of 4.5 USDC in the [24 December set-up](../full-orbit/PASSKEY.md#not-done) ([transaction](https://stellar.expert/explorer/testnet/tx/32c48cfef34f0bf8e36360a819fd53f706bba0f39537930eed452c2e113b915f)). The size is read from the transaction: its ML-DSA key and signature are 5,261 bytes together, as with ML-DSA-65. With ML-DSA-44 they are 3,732.
- **All other testnet evidence** in this repository, including the passkey runs of 23 December, was made with ML-DSA-44.
- Signing in the browser took 2.1 ms with ML-DSA-65 and 1.4 ms with ML-DSA-44 (median of 200, one run, headless Chromium 160 on an Apple M4 Pro, 2026-12-23).
