# Evidence map: Stellar Agent Treasury

**What it is.** Stellar Agent Treasury lets several AI agents spend from one stablecoin treasury. Each agent has its own limits, all of them share one budget, and Soroban contracts refuse what does not fit. Larger payments need the owner. For small teams whose agents buy data and services. There are no users yet.

**In 90 seconds:** open the judge tour (`#judge`). Every step is a recording; nothing is sent. This page gives the source of each claim. Testnet only, not audited.

How to read "Kind": **ledger** = transactions anybody can open, **test** = our own test, run by a command here, **read** = a free read of the deployed contracts, **code** = follows from the code, no separate proof.

## Three kinds of evidence
Kept apart on purpose. One does not stand in for another.

| | What it is | Did a payment settle? | AI model? | Source |
|---|---|---|---|---|
| **A** | Stellar testnet transactions: five races for the last dollar, owner approvals | Yes, test money on the ledger | No, a script or a person | [The last dollar](#the-last-dollar-20-december-2026), [passkey](#the-owners-passkey) |
| **B** | One recorded run of two agents with a real model, on Stellar testnet | Yes, test money on the ledger | Yes | [The recorded run](#the-recorded-run-23-december-2026) |
| **C** | Claude Desktop using the budget server | **No. Every payment was simulated** | Yes | [Two tests by the project](MCP-DESKTOP-TEST.md), not user validation |

## What is new and what is older
| Claim | Kind | Source |
|---|---|---|
| The contracts, most of the SDK and the first agent demo come from Hybrid PQ Signer v0.3.0-alpha.6 and were submitted to Build Your Bridge | code | [PROVENANCE.md](PROVENANCE.md), commit `87e4a94` |
| No contract was written, changed or deployed for Full Orbit. The policy contract in use is agent-policy v7 | code | `git diff --stat 87e4a94..HEAD -- contracts` shows tests only |
| New: two model-driven agents on one treasury, owner requests, reuse of purchases, combined report, recording and replay, a passkey bound to one exact call, an MCP server with a budget | code | the table in [PROVENANCE.md](PROVENANCE.md), with commits |
| Not decided by us: how the rules treat work that was already submitted elsewhere | | [PROVENANCE.md, Dates and the rules](PROVENANCE.md#dates-and-the-rules) |

## Two separate demonstrations
They are different executions, with different treasuries. Neither one shows everything.

| | 23 December 2026 | 24 December 2026 |
|---|---|---|
| Shows | Two model-driven agents, data reuse, an owner approval | A treasury set up on the public site, agent limits, an owner approval |
| AI model | Yes, `claude-haiku-5-5` | **None** |
| Owner's keys | A person's passkey and ML-DSA-44 | The author's passkey and **ML-DSA-65** |
| Owner's payment | 6 USDC, [651b7f1c…](https://stellar.expert/explorer/testnet/tx/651b7f1c2729310c17cdc19d9c7b5742cd978391a512bb1c14d0b22cf7d01ed9) | 4.5 USDC, [32c48cfe…](https://stellar.expert/explorer/testnet/tx/32c48cfef34f0bf8e36360a819fd53f706bba0f39537930eed452c2e113b915f) |
| Treasury | [CD5RWBPJ…](https://stellar.expert/explorer/testnet/contract/CD5RWBPJU2QTHIMS6VR5NYNJZCOIB2XHTQGXPOYYHNLD3ZKDSIFWF2O4) | [CAPKBPUA…](https://stellar.expert/explorer/testnet/contract/CAPKBPUAF35C3SRUK36SN2XWTTKGPXQMDMN75AUJP4DGMGKNZNHOFDEY) |
| On the site | Yes, the recorded replay and the judge tour | No replay |
| Record | [the run](PASSKEY-SHARING-RUN-2026-12-23.md) | [PASSKEY.md](PASSKEY.md#not-done), [key size](../v030/AUTHORIZATION_MATRIX.md#which-ml-dsa-size) |

## Compared with similar projects
| Claim | Kind | Source |
|---|---|---|
| **A shared on-chain budget for several agents is not unique to us.** AgentVault, also in Full Orbit, has one per task | code, theirs | [its contract](https://github.com/forfito10/stellar-agent-vault), read at `37d3b53` (20 December 2026), not run by us |
| Ours keeps the money in the smart account, and checks the limits there on every agent payment | code | [ARCHITECTURE.md](ARCHITECTURE.md#smart-account-or-vault) |
| Ours shows the refusal of the last dollar on the ledger, five times | ledger | below |
| The owner can approve one payment above a limit, with a passkey and ML-DSA. This protects that approval, **not the whole system** | ledger | below |
| AgentVault refuses a repeated invoice in its contract, and has a one-command live demo. We have neither | code, theirs | the same repository |
| Stipend keeps the money in a smart account too, with a USD budget per agent and one-time approval by passkey. A budget for all agents together was not identified in the reviewed version | code, theirs | [its contract](https://github.com/Abhishek-B-R/hack-stellar-full-orbit), read at `a5d0e4b` (25 December 2026), not run by us |

## The recorded run, 23 December 2026
Two agents, one task, driven by `claude-haiku-5-5`. **A person clicked Approve and signed with a passkey, by the operator's account.** The page and the ledger cannot prove who that was. Everything about this run: [PASSKEY-SHARING-RUN-2026-12-23.md](PASSKEY-SHARING-RUN-2026-12-23.md). It was made with commit `085d53e`. **No AI run was made with the coordination and set-up changes that came after it.** The new set-up was used on 24 December, without a model.

| Claim | Kind | Source |
|---|---|---|
| An agent paid 2 USDC with its own key, ledger 6399544 | ledger | [3eeca8ce…](https://stellar.expert/explorer/testnet/tx/3eeca8ceed4e8729c3019b3852efb650b3d1699e80f7ed28d685c811b13682ea) |
| 6 USDC were paid with both owner keys, once, ledger 6399571 | ledger | [651b7f1c…](https://stellar.expert/explorer/testnet/tx/651b7f1c2729310c17cdc19d9c7b5742cd978391a512bb1c14d0b22cf7d01ed9) |
| Each agent reused the other's purchase; no third payment left the treasury | ledger, code | [the treasury](https://stellar.expert/explorer/testnet/contract/CD5RWBPJU2QTHIMS6VR5NYNJZCOIB2XHTQGXPOYYHNLD3ZKDSIFWF2O4): 40 to 32 USDC |
| Shared budget: $1.9995208 used of $12. The owner's payment used none of it | recording, read | `meta.budgets` in [agent-run-v6.json](agent-run-v6.json). `scripts/read-treasury.mjs` showed the same that day; the window is 24 hours, so it shows $0 used now |
| Network fees 0.0194234 XLM, paid by the shop's facilitator | ledger | the two transactions |
| Model: 19 calls, 0.006179 USD at list price | server log | [model-runs.jsonl](model-runs.jsonl), last two lines |
| **The Operations Agent's own report is incomplete:** it was sent before the 20-hour data arrived. The combined report is complete. Fixed after the run, tested offline only | recording, test | [the run](PASSKEY-SHARING-RUN-2026-12-23.md#what-went-wrong), `scripts/test-lifecycle.mjs` |
| The page replays exactly this file | test | [agent-run-v6.json](agent-run-v6.json), `sdk/test/judge-tour.mjs`, `scripts/test-overview.mjs` |
| **One run is not a success rate.** All model runs are listed, failures included | | [model-runs.jsonl](model-runs.jsonl), [LIVE-EVAL-SHARING.md](LIVE-EVAL-SHARING.md) |

The recording shown before, of 22 December, stays in the repository: [agent-run-v5.json](agent-run-v5.json). There a test script clicked Approve with a virtual WebAuthn authenticator; no person approved ([check](LIVE-EVAL-SHARING.md)).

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
| "What does sharing change?" on the site is a **simulation**: figures are added up from the simulated payments, and no saving is claimed for a recorded run | test | [SHARING-COMPARISON.md](SHARING-COMPARISON.md), `scripts/test-sharing-lab.mjs` |
| Fees on testnet changed by a factor of more than 900 within an hour. A shop can state a fee limit, and a payment above it is not sent | read, test | [V8-ECONOMICS.md](V8-ECONOMICS.md), [FEES.md](FEES.md) |

## The owner's passkey
| Claim | Kind | Source |
|---|---|---|
| A passkey signs only the call shown on the page; another amount, payee or function gets no prompt | test | `sdk/test/passkey-binding.mjs`, [PASSKEY.md](PASSKEY.md) |
| The deployed verifier checks signature, digest and the user-verified flag | read | `sdk/test/passkey-verifier-sim.mjs`, [record](passkey-verifier-sim.json) |
| On 23 December a person approved three testnet payments with their own passkey and ML-DSA-44, one of them in the run with data reuse ([record](PASSKEY-SHARING-RUN-2026-12-23.md)). On 24 December the author approved one more, with ML-DSA-65 and no AI model ([record](PASSKEY.md#not-done)). Who touched the device, and how it checked them, is not provable | ledger | [PASSKEY-RUN-2026-12-23.md](PASSKEY-RUN-2026-12-23.md) |

## Tools for developers
| Claim | Kind | Source |
|---|---|---|
| The code that the Developers page writes runs, and its limits pass the SDK's checks. It keeps the chosen recipient and works for every allowed agent name. The testnet example was run against a stand-in for the network, not on testnet | test | `scripts/test-policy-code.mjs` |
| An MCP client can find offers, pay inside its limits, ask the owner and list its payments, offline | test | `integrations/mcp-budget/test.mjs`, `node integrations/mcp-budget/offline.mjs` |
| An agent can read again what it or the owner bought, in a later conversation, without a payment. Another agent cannot, unless the owner, the licence, the task and the age allow it | test | `integrations/mcp-budget/test.mjs`, [rules](../../integrations/mcp-budget/README.md#reading-a-purchase-again) |
| The budget MCP server does not pay again for data that was bought before, unless the call says so. A rule of the server, not of the contract | test | `integrations/mcp-budget/test.mjs`, [rules](../../integrations/mcp-budget/README.md#reading-a-purchase-again) |
| In Claude Desktop, one conversation bought and asked, and a second one read both purchases without paying again. **Simulated payments**, version `ab2147c`, both conversations on one connection, the owner's answer scripted | report of an AI-assisted test: OpenAI Codex on the project owner's Mac | [the test](MCP-DESKTOP-TEST.md#second-test-a-new-conversation-reads-what-was-bought). The raw files are not in the repository |
| The offline simulation counts payments and ends the permission like the contract | test | `integrations/mcp-budget/test.mjs`, [rules](../../integrations/mcp-budget/README.md#the-offline-simulation-counts-like-the-contract) |
| No MCP tool approves, and the owner's command refuses an answer that is piped in | test | the same tests; limits in [CLIENTS.md](../../integrations/mcp-budget/CLIENTS.md#who-can-do-what) |

## Reproduce it
```bash
npm ci --prefix sdk --ignore-scripts && npm ci --prefix x402 --ignore-scripts && npm ci --prefix scripts --ignore-scripts
node scripts/build-site.mjs && node scripts/serve-local.mjs 5191   # http://localhost:5191
node --test scripts/test-coordination.mjs scripts/test-sharing.mjs scripts/test-treasury.mjs scripts/test-examples.mjs
node --test scripts/test-races.mjs                                  # the saved signed transactions, no network
node scripts/check-races.mjs                                       # reads testnet, sends nothing. Until about 27 December
```
Everything offline from a clean clone: `node scripts/verify.mjs --clean`. For developers: [DEVELOPERS.md](DEVELOPERS.md).

## Limits
- Testnet only. No independent audit. The tests are our own.
- agent-policy v8 is experimental and not the default ([V8-READINESS.md](V8-READINESS.md)).
- Our own facilitator settles these payments. The public x402.org one refused them, because their network fee was above its ceiling ([record](LIVE-EVAL-SHARING.md)). These are agent-policy v7 payments. One payment with the experimental v8 settled at the public one on 23 December ([record](v8-public-facilitator.json)).
- The MCP server was used in Claude Desktop twice, by the project itself, offline and simulated. That is no validation by users. We have reports, not the conversations ([both tests](MCP-DESKTOP-TEST.md)). The second one, 27 December, used `ab2147c`; later changes were not tried there. No real payment has been made through Claude Desktop. Claude Code 2.1.358 connected to the offline version; no model was called.
- Two budget servers that run at once on one folder can both pay for the same address. The limits still hold; one running server pays once ([rules](../../integrations/mcp-budget/README.md#reading-a-purchase-again)).
- No users, no customers, no pilot ([MARKET-VALIDATION.md](MARKET-VALIDATION.md)).
- The contracts the treasury uses are live until 21 January 2027 or later (nine confirmed extensions, [record](ttl-extensions.json), read again on 23 December 2026: `node scripts/contract-lifetimes.mjs`). After that, somebody has to extend or restore them.
- **When the network forgets.** The RPC keeps a transaction for about seven days: from about 27 December (races) and 30 December (the recorded run) it no longer answers for them, and `check-evidence-testnet.mjs` then says "unverifiable", not "passed". Horizon and the explorer keep them longer, until testnet is reset. For that day [ledger-records.json](ledger-records.json) keeps ledger number, time and result of every cited transaction, and the signed envelope, result, metadata and events of the fourteen that matter most. `node --test scripts/test-races.mjs` checks these fourteen without a network: each envelope hashes to its transaction. That proves what was signed; result, metadata and events are the RPC's answer of 23 December.
