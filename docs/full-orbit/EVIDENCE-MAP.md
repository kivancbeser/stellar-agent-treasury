# Evidence map: Stellar Agent Treasury

**What it is.** Stellar Agent Treasury lets several AI agents spend from one stablecoin treasury. Each agent has its own limits, all of them share one budget, and Soroban contracts refuse what does not fit. Larger payments need the owner. For small teams whose agents buy data and services. There are no users yet.

**In 90 seconds:** open the judge tour (`#judge`). Every step is a recording; nothing is sent. This page gives the source of each claim. Testnet only, not audited.

How to read "Kind": **ledger** = transactions anybody can open, **test** = our own test, run by a command here, **read** = a free read of the deployed contracts, **code** = follows from the code, no separate proof.

## What is new and what is older
| Claim | Kind | Source |
|---|---|---|
| The contracts, most of the SDK and the first agent demo come from Hybrid PQ Signer v0.3.0-alpha.6 and were submitted to Build Your Bridge | code | [PROVENANCE.md](PROVENANCE.md), commit `87e4a94` |
| No contract was written, changed or deployed for Full Orbit. The policy contract in use is agent-policy v7 | code | `git diff --stat 87e4a94..HEAD -- contracts` shows tests only |
| New: two model-driven agents on one treasury, owner requests, reuse of purchases, combined report, recording and replay, a passkey bound to one exact call, an MCP server with a budget | code | the table in [PROVENANCE.md](PROVENANCE.md), with commits |
| Not decided by us: how the rules treat work that was already submitted elsewhere | | [PROVENANCE.md, Dates and the rules](PROVENANCE.md#dates-and-the-rules) |

## The recorded run, 22 December 2026
Two agents, one task, driven by `claude-haiku-5-5`. **A test script clicked Approve with a virtual WebAuthn authenticator. No person approved, and no physical device signed.**

| Claim | Kind | Source |
|---|---|---|
| An agent paid 2 USDC with its own key, ledger 6391040 | ledger | [c2386337…](https://stellar.expert/explorer/testnet/tx/c2386337fbf39213cef7851872bde8f7855a901d06a02fe7e28d906d12136b75) |
| 6 USDC were paid with both owner keys, once, ledger 6391043 | ledger | [df579826…](https://stellar.expert/explorer/testnet/tx/df57982680c3bd120ea4c9cd716a81a21d4d29ee9a0770bb705f2f5f1d9bb24a) |
| The other agent reused both purchases; no third payment left the treasury | ledger, code | [the treasury](https://stellar.expert/explorer/testnet/contract/CBXMEJ74IBMXLNRCPJ4N6CM6XF2YMHHIQGCDVIEFACUNWYULNRXOPT2F): 40 to 32 USDC; [check](LIVE-EVAL-SHARING.md) |
| Shared budget: $1.9995088 used of $12. The owner's payment used none of it | read | `scripts/read-treasury.mjs`, [table](LIVE-EVAL-SHARING.md) |
| Network fees 0.0586699 XLM, paid by the facilitators | ledger | the two transactions |
| Model: 10 calls, 0.004947 USD at list price | server log | [model-runs.jsonl](model-runs.jsonl), last two lines |
| The page replays exactly this file | test | [agent-run-v5.json](agent-run-v5.json), `sdk/test/judge-tour.mjs`, `scripts/test-recording.mjs` |
| **One run is not a success rate.** All model runs are listed, failures included | | [model-runs.jsonl](model-runs.jsonl), [LIVE-EVAL-SHARING.md](LIVE-EVAL-SHARING.md) |

## The last dollar, 20 December 2026
| Claim | Kind | Source |
|---|---|---|
| Five times, two agents asked for the last shared dollar at the same moment. Each time one was paid and the other was refused in the same ledger with `PoolLimitExceeded` | ledger | [ten transactions](REVIEW-PACKAGE.md#five-shared-budget-races), [records](races-testnet.json) |
| They were looked up again on 22 December | read | [races-check.json](races-check.json), `node scripts/check-races.mjs` |
| A script made these requests. No AI took part | code | `x402/treasury-testnet.mjs` |

## Money
| Claim | Kind | Source |
|---|---|---|
| Limits, shared budget, stop and revoke are enforced by the contract | test, ledger | [CORRECTNESS.md](CORRECTNESS.md), rules 1, 2 and 4 |
| A payment with an unknown outcome is not sent again; the owner cannot pay for it either | test | `scripts/test-coordination.mjs`; on testnet: [faults-testnet.json](faults-testnet.json) |
| **This is a rule of the app, not of the contract.** Another program with the same key could buy the same thing twice, inside the budget | code | [GUARANTEES.md](GUARANTEES.md#limits-of-the-browser-guard) |
| Purchases are reused only inside one treasury and one task, and only if the seller's terms allow it | test | [AGENT-SHARING.md](AGENT-SHARING.md), `scripts/test-sharing.mjs` |
| Fees on testnet changed by a factor of more than 900 within an hour. A shop can state a fee limit, and a payment above it is not sent | read, test | [V8-ECONOMICS.md](V8-ECONOMICS.md), [FEES.md](FEES.md) |

## The owner's passkey
| Claim | Kind | Source |
|---|---|---|
| A passkey signs only the call shown on the page; another amount, payee or function gets no prompt | test | `sdk/test/passkey-binding.mjs`, [PASSKEY.md](PASSKEY.md) |
| The deployed verifier checks signature, digest and the user-verified flag | read | `sdk/test/passkey-verifier-sim.mjs`, [record](passkey-verifier-sim.json) |
| A person approved three testnet payments with their own passkey, one of them in a run with data reuse ([record](PASSKEY-SHARING-RUN-2026-12-23.md)). Who touched the device, and how it checked them, is not provable | ledger | [PASSKEY-RUN-2026-12-23.md](PASSKEY-RUN-2026-12-23.md) |

## Reproduce it
```bash
npm ci --prefix sdk --ignore-scripts && npm ci --prefix x402 --ignore-scripts
node scripts/build-site.mjs && node scripts/serve-local.mjs 5191   # http://localhost:5191
node --test scripts/test-coordination.mjs scripts/test-sharing.mjs scripts/test-treasury.mjs scripts/test-examples.mjs
node scripts/check-races.mjs                                       # reads testnet, sends nothing
```
Everything offline from a clean clone: `node scripts/verify.mjs --clean`. For developers: [DEVELOPERS.md](DEVELOPERS.md).

## Limits
- Testnet only. No independent audit. The tests are our own.
- agent-policy v8 is experimental and not the default ([V8-READINESS.md](V8-READINESS.md)).
- Our own facilitator settles these payments. The public x402.org one refused them, because their network fee was above its ceiling ([record](LIVE-EVAL-SHARING.md)). At the lower fees since the evening of 22 December it has not been tried again.
- The MCP server has not been tested with Claude Desktop or Claude Code.
- No users, no customers, no pilot ([MARKET-VALIDATION.md](MARKET-VALIDATION.md)).
- The shared contracts are live until 21 January 2027 (nine confirmed extensions, [record](ttl-extensions.json), read again on 23 December 2026: `node scripts/contract-lifetimes.mjs`). After that, somebody has to extend or restore them.
- **When the network forgets.** The RPC keeps a transaction for about seven days: from about 27 December (races) and 29 December (the recorded run) it no longer answers for them, and `check-evidence-testnet.mjs` then says "unverifiable", not "passed". Horizon and the explorer keep them longer, until testnet is reset. For that day [ledger-records.json](ledger-records.json) keeps ledger number, time and result of every cited transaction, and the signed envelope, result, metadata and events of the twelve that matter most. `node --test scripts/test-races.mjs` checks these twelve without a network: each envelope hashes to its transaction. That proves what was signed; result, metadata and events are the RPC's answer of 23 December.
