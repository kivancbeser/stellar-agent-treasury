# What is new here, and what is older

**Stellar Agent Treasury** is the product built for Full Orbit. It continues an existing project, **Hybrid PQ Signer**, which stays its technical foundation. All of the history is kept, and the older names of packages, contracts and records are unchanged.

**In one line:** the contracts, most of the SDK and the first agent demo come from Hybrid PQ Signer and were submitted to Build Your Bridge. The treasury for two AI agents on top of them, from commit `e0b57c8` on, was built for Full Orbit.

| | |
|---|---|
| Original project | Hybrid PQ Signer, https://github.com/kivancbeser/hybrid-pq-signer |
| Line between old and new | `v0.3.0-alpha.6`, commit `87e4a9497e6cb1827e7bebb4e99bd8739f63519c`, 19 December 2026, 23:44 (UTC+1) |
| Before the line | 35 commits, 17 to 19 December, unchanged |
| After the line | From 20 December, on the branch `full-orbit/v0.4.0`, which became `main` here. `git log 87e4a94..HEAD` |
| Contracts | **No contract was written, changed or deployed for Full Orbit.** After the line, `contracts/` only gained tests and measurements |

## Development map
| Part | Submitted to Build Your Bridge | Reused as it was | New for Full Orbit | Evidence |
|---|---|---|---|---|
| Passkey and ML-DSA signatures | `6efae51`, 17 Dec | yes | | [EVIDENCE.md](../EVIDENCE.md) |
| Limits per agent, shared budget, emergency stop (contracts) | `9f599d6`, 19 Dec; v7 in `1ae1829` | yes | | [v030](../v030/) |
| x402 shop, agent playground | `1ae1829`, 19 Dec | mostly | One payment at a time `bd5a559`, fee limit told to the buyer `127a247` | [FEES.md](FEES.md) |
| Two agents with limits in the playground, one recorded model run | `4729dfe`, 19 Dec | the run is still shown in the playground, as history | | [v030](../v030/) |
| Read-only MCP server | `9f599d6`, 19 Dec | yes | A second server that pays inside a budget `409d44d` | [MCP-BUDGET-DESIGN.md](MCP-BUDGET-DESIGN.md) |
| Visual design | `87e4a94`, 19 Dec | yes | | |
| Judge tour | `87e4a94`, 19 Dec | the frame | New content: the last dollar and the two-agent run, 23 Dec | [EVIDENCE-MAP.md](EVIDENCE-MAP.md) |
| **Treasury screen: a model for each agent, owner requests, simulation and testnet** | | | `f234750`, `1f0d2e5`, 20 Dec | [ARCHITECTURE.md](ARCHITECTURE.md) |
| **Both agents run by a real model** | | | `48185f4`, `876d07b`, 21 Dec | [LIVE-MODEL-RUN.md](LIVE-MODEL-RUN.md) |
| **Two agents, last dollar, same ledger, on testnet** | contract tests only | | `46c1739`, 20 Dec | [races-testnet.json](races-testnet.json) |
| **No second payment after an unknown outcome** | in part, one tab | | across tabs, decided by the ledger: `50668f1`, 20 Dec | [faults-testnet.json](faults-testnet.json) |
| **Bought data reused inside one task** | | | `15b4588`, 22 Dec | [AGENT-SHARING.md](AGENT-SHARING.md), [LIVE-EVAL-SHARING.md](LIVE-EVAL-SHARING.md) |
| **Recording and replay of a two-agent run** | | | `6051138`, `6c9db84`, 22 Dec | [RECORDING.md](RECORDING.md) |
| **Passkey signs only the approved call and set-up** | passkey in the playground | | `6ab9cfc`, `dba0432`, and the commits after it, 22 Dec | [PASSKEY.md](PASSKEY.md) |
| **Correctness report, costs of v7 and v8, starter example** | | | 20 to 22 Dec | [CORRECTNESS.md](CORRECTNESS.md), [V8-ECONOMICS.md](V8-ECONOMICS.md) |

## Dates and the rules
The [rules on DoraHacks](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) say that submissions open on 14 December 2026 and that only work done during the submission period is scored. The first commit of this project is from 17 December, 15:28, so all of it was written inside that period, **including the part submitted to Build Your Bridge**. The rules we read do not say whether work that was already entered elsewhere is scored. This is for the organisers to decide. We present only the last column as Full Orbit work.

## Not finished, or experimental
- **agent-policy v8** (`4729dfe`, before the line) is experimental and not the default ([open points](V8-READINESS.md)).
- Testnet payments approved by a person with a passkey: done on 23 December ([the run](PASSKEY-SHARING-RUN-2026-12-23.md)), by the operator's account. The new set-up was used on testnet on 24 December, with a passkey and no AI model ([record](PASSKEY.md#not-done)). The coordination changes and the window that locks the page: tested offline only.
- Records paid in advance at set-up: tested offline, not on testnet.
- An agent payment with the default agent-policy v7 through the public x402.org facilitator: refused because of its fee ceiling. One payment with the experimental v8 settled there ([record](v8-public-facilitator.json)).
- No independent security review. Testnet only.

## Other people's work
OpenZeppelin stellar-accounts and its WebAuthn verifier, the ML-DSA verifier of Manatee (MIT), the noble libraries, Stellar SDK and x402 packages: see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md). AI coding tools (Claude Code) were used for the work. Commits say so.
