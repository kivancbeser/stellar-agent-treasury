# Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.**

[![ci](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml/badge.svg)](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml)
[![network](https://img.shields.io/badge/network-Stellar%20testnet%20only-orange)](docs/full-orbit/EVIDENCE-MAP.md)
[![status](https://img.shields.io/badge/status-unaudited-red)](SECURITY.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Multiple AI agents spend from one Stellar smart account. On-chain limits enforce every dollar they spend, even when two of them ask for the last dollar at the same moment.

Built for Stellar Hacks: Full Orbit. Powered by [Hybrid PQ Signer](https://github.com/kivancbeser/hybrid-pq-signer). Version v0.4.0-alpha.4 ([notes](docs/full-orbit/RELEASE_NOTES_v0.4.0-alpha.4.md)). <!-- release -->

> **Experimental. Stellar testnet only, not audited. Never use real funds.**

![The first page: one treasury, two agents, and the button that replays a recorded race for the last dollar](docs/img/v040-overview.jpg)

| Open | What you see | Kind |
|---|---|---|
| **[90-second tour](https://stellar-agent-treasury.vercel.app/#judge)** | Seven steps through real testnet payments | Recorded replay |
| **[The race for the last dollar](https://stellar-agent-treasury.vercel.app/#treasury/races)** | Five races, ten transactions | Recorded replay |
| **[Two AI agents, one task](https://stellar-agent-treasury.vercel.app/#treasury/replay)** | An agent pays 2 USDC, a person approves 6, both agents reuse the data | Recorded replay |
| **[Try to break the limits](https://stellar-agent-treasury.vercel.app/#treasury)** | Wrong recipient, too large, over budget | Simulation, or live testnet if you switch |

## How to Run (Local & Offline Verification)
Node 22. No wallet, no API key, no testnet transaction. The installs and `npm audit` need the npm registry.

**Start the demo with one command.** Then open http://localhost:5191:
```bash
npm ci --prefix sdk --ignore-scripts && npm ci --prefix x402 --ignore-scripts && node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
```
**Two agents, one budget, in the terminal**, after the same install:
```bash
node examples/agent-treasury-starter/team.mjs
```
**Everything CI checks**, the same commands as [`ci.yml`](.github/workflows/ci.yml). The last loop needs Rust:
<!-- same as ci.yml -->
```bash
for d in scripts sdk x402 agent; do (cd $d && npm ci --ignore-scripts); done
node scripts/version.mjs
node --test x402/test.mjs integrations/fystack-cloud/test.mjs
node scripts/test-scanner.mjs
node scripts/test-planner.mjs
node scripts/test-discovery.mjs
node scripts/test-security-regressions.mjs
node scripts/test-xss-hotfix.mjs
node scripts/test-agent.mjs
node scripts/test-approval-index.mjs
node scripts/test-mcp.mjs
node --test scripts/test-treasury.mjs scripts/test-sharing.mjs scripts/test-completion.mjs scripts/test-coordination.mjs scripts/test-recording.mjs scripts/test-run-config.mjs scripts/test-lifecycle.mjs scripts/test-compare-runs.mjs scripts/test-guide.mjs scripts/test-races.mjs scripts/test-overview.mjs scripts/test-ui.mjs scripts/test-sharing-lab.mjs scripts/test-policy-code.mjs scripts/test-examples.mjs scripts/test-activity.mjs scripts/test-policy-versions.mjs scripts/test-mldsa-level.mjs sdk/test/keepalive.mjs sdk/test/passkey-binding.mjs agent/test.mjs integrations/mcp-budget/test.mjs
node scripts/build-site.mjs
(cd sdk && npm run typecheck)
./scripts/vendor-web.sh && git diff --exit-code web/vendor
(cd sdk && npm audit --omit=dev)
for c in ml-dsa-verifier usd-tier-policy dual-limit-policy agent-policy agent-brake agent-policy-v8 agent-policy-compare; do (cd contracts/$c && cargo test --locked); done
```

## Deployed Testnet Contracts & Proof Transactions
| Contract | Address on Stellar testnet |
|---|---|
| **agent-policy v7, the default** | [`CD775F3BRGMWAILJBRPFEDF4ZFXKJZOAHQ5EFZS7VFFO3KEQXYZTOPML`](https://stellar.expert/explorer/testnet/contract/CD775F3BRGMWAILJBRPFEDF4ZFXKJZOAHQ5EFZS7VFFO3KEQXYZTOPML) |
| agent-brake, stops every agent with one owner key | [`CC772AEVOPQUJYL7KWT5RFF24BRTMCLIR47DKRXMUERP6MUMDBHOCM4Y`](https://stellar.expert/explorer/testnet/contract/CC772AEVOPQUJYL7KWT5RFF24BRTMCLIR47DKRXMUERP6MUMDBHOCM4Y) |
| ML-DSA verifier (Manatee's source, unchanged) | [`CBHSPKS2ILUUEDKWUQS3ZB2IGNIL774TY374SX7IMI7C2SUMZFJH6ZZF`](https://stellar.expert/explorer/testnet/contract/CBHSPKS2ILUUEDKWUQS3ZB2IGNIL774TY374SX7IMI7C2SUMZFJH6ZZF) |
| WebAuthn verifier (OpenZeppelin) | [`CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6`](https://stellar.expert/explorer/testnet/contract/CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6) |
| The treasury of the recorded run, a smart account | [`CD5RWBPJU2QTHIMS6VR5NYNJZCOIB2XHTQGXPOYYHNLD3ZKDSIFWF2O4`](https://stellar.expert/explorer/testnet/contract/CD5RWBPJU2QTHIMS6VR5NYNJZCOIB2XHTQGXPOYYHNLD3ZKDSIFWF2O4) |
| _agent-policy v8: **experimental, never the default**_ | [`CDZ4AGRYPHIW2TQ766I5JRYM75CP7HXCSY57ZX2OEXMHCIYMQD6DFBBN`](https://stellar.expert/explorer/testnet/contract/CDZ4AGRYPHIW2TQ766I5JRYM75CP7HXCSY57ZX2OEXMHCIYMQD6DFBBN) |

| What it proves (all with v7) | Transaction | Who made the request |
|---|---|---|
| **Normal spend.** An agent pays 2 USDC inside its limits | [`3eeca8ce…`](https://stellar.expert/explorer/testnet/tx/3eeca8ceed4e8729c3019b3852efb650b3d1699e80f7ed28d685c811b13682ea), ledger 6399544 | An AI model |
| **Owner exception.** 6 USDC, above the agent's $5 limit, with both owner keys | [`651b7f1c…`](https://stellar.expert/explorer/testnet/tx/651b7f1c2729310c17cdc19d9c7b5742cd978391a512bb1c14d0b22cf7d01ed9), ledger 6399571 | An AI model asked, a person approved with a passkey |
| **Last dollar, paid.** 1 USDC with $1.05 of the shared budget left | [`6eba9fd6…`](https://stellar.expert/explorer/testnet/tx/6eba9fd65303cc51fec129ca84132fb4b966a44ea745a4efbc5e842d2a313bf8), ledger 6353541 | A script |
| **Last dollar, blocked by the limit.** `PoolLimitExceeded` #5216 in the same ledger | [`4715e839…`](https://stellar.expert/explorer/testnet/tx/4715e839452685d720dacf0daeff26118d5500a90bcc163d145e4fb6677e16a6), ledger 6353541 | A script |
| **The same race four more times**, each with a new treasury | [all ten transactions](docs/full-orbit/REVIEW-PACKAGE.md#five-shared-budget-races) | A script |

The site and the documents keep [three kinds of evidence](docs/full-orbit/EVIDENCE-MAP.md#three-kinds-of-evidence) apart: testnet transactions, the recorded run with a real AI model, and Claude Desktop with simulated payments.

A payment that is already over a limit is normally refused before it is sent, so it has no transaction. The races are different: both requests looked fine when they were sent, and the ledger decided. If the explorer is slow, `npm ci --prefix scripts --ignore-scripts && node --test scripts/test-races.mjs` checks the saved signed transactions. Only the install needs a network. Every other claim: [evidence map](docs/full-orbit/EVIDENCE-MAP.md).

## Prior Work Boundary
**The repository's recorded development history begins on 17 December 2026.** Its technical foundation, Hybrid PQ Signer, was also submitted to Build Your Bridge, on 19 December. It includes all of the contracts. Development of the multi-agent treasury began on 20 December.

| | Hybrid PQ Signer (also in Build Your Bridge) | Stellar Agent Treasury (only in Full Orbit) |
|---|---|---|
| Commits | up to `87e4a94`, 17 to 19 December | from 20 December on |
| Contracts | **All of them**, including per-agent limits, the shared budget and the stop switch | Used unchanged. New tests and measurements only |
| Shared budget | The rule in agent-policy v7 | Five simultaneous races on testnet, and the check of every result against the ledger |
| Agents | One playground with two agents and one recorded model run | A model for each agent, reuse of purchases, one combined report, no second payment after an unknown outcome |
| Owner approval | Passkey and ML-DSA signatures | Requests from agents, a passkey bound to the one payment shown |
| Tools | Most of the SDK, x402 shop, read-only MCP server | Treasury app, recording and replay, budget MCP server, starter example |

The rules we read do not say how work that was also entered elsewhere is scored. That is for the organisers to decide. [Every part, with commits](docs/full-orbit/PROVENANCE.md).

## What is different here
**The limit covers the team, not only each agent.** Two agents can each stay within their own limit and still overspend together. Our contract checks one shared budget on every agent payment. We recorded five races for the last dollar on the ledger: each time one was paid and one was refused.

Several Full Orbit projects work on agent spending, each with its own strengths. This table covers only the versions we reviewed. We read their contract source and README and did not run them; they may have changed since.

| | **Stellar Agent Treasury** | [Stipend](https://github.com/Abhishek-B-R/hack-stellar-full-orbit) `a5d0e4b`, 25 Dec 2026 | [Quasar](https://github.com/gifarz/quasar) `6330f0b`, 26 Dec 2026 | [AgentVault](https://github.com/forfito10/stellar-agent-vault) `37d3b53`, 20 Dec 2026 |
|---|---|---|---|---|
| Where the money is | Smart account | Smart account | Smart account | Vault contract |
| Budget for each agent | USD, any 24 hours | USD, 30-day period | USD and token limits | Token limits, UTC day |
| One budget for all agents | **Yes, per account, in USD** | Not identified in the reviewed version | Not identified in the reviewed version | Yes, per task |
| Two agents ask for the last dollar | **Five races recorded on the ledger** | Not compared | Not compared | Checked by its contract |
| Payment above the limit | **Owner approves one payment: passkey and ML-DSA** | Team lead approves one payment: passkey | Not compared | Not identified in the reviewed version |
| Same invoice twice | Stopped by our app, not by the contract | Not compared | Not compared | Refused by its contract |
| One-command run on testnet | Not offered; the live demo is in the browser | Yes | Not compared | Yes |

The post-quantum key protects the owner's exceptions and rule changes, **not the whole system**. Agent payments use classical keys. The account must be an OpenZeppelin 0.8 smart account; the demo makes one.

More projects, and what they do better: [prior art](docs/PRIOR_ART.md).

## First Customer & Use Case
A hypothesis. There are no users or customers yet.

- **Who buys first.** Crypto-native teams with two or more agents for support, operations or research that pay small amounts for APIs and data in USDC, and do not want to give each agent a hot wallet.
- **What they do with it.** Put a day's budget in one account, give each agent its own limit and list of payees, and approve only the exceptions.
- **Why now.** Agents are moving from reading to paying. Separate wallets split the money; one shared key has no limits; and limits per agent still add up to more than the team meant to spend.
- **What would prove us wrong.** Teams that run a single agent, or are content with one small wallet each. [Hypotheses and questions](docs/full-orbit/MARKET-VALIDATION.md).

## Build with it
```js
const agent = await session.addAgent('buyer', { symbols: ['USDC'], maxPerTxUnits: 2, maxPerTxUsd: '3',
  dailyLimitUsd: '5', poolLimitUsd: '12', recipients: [shop], lifetimeSeconds: 3600 });
const r = await session.agentPay(agent.ruleId, { to: shop, amount: '2', symbol: 'USDC' });   // 'confirmed' | 'refused' | 'failed-on-chain'
```
| | |
|---|---|
| [JavaScript SDK](docs/full-orbit/DEVELOPERS.md) | Create agents, set limits, pay, ask the owner, revoke. From a clone, not on npm |
| [x402 payments](x402/README.md) | Agents pay for data over HTTP inside their limits |
| [Read-only policy MCP server](docs/v030/MCP.md) | AI tools inspect permissions and evaluate a proposed payment. No signing key |
| [Budget MCP server](integrations/mcp-budget/README.md), experimental | An AI tool pays with a restricted agent key. The owner keys stay in a separate file that the server never opens |

## How it works
```mermaid
flowchart LR
  A1["Research agent<br/>own key"] --> POL
  A2["Operations agent<br/>own key"] --> POL["agent-policy v7<br/>own limits + shared budget"]
  OW["Owner<br/>passkey + ML-DSA"] --> ADM["Owner rule<br/>exceptions, all changes"]
  POL & ADM --> ACC[("One smart account<br/>USDC, XLM")]
  ACC -- "x402" --> SH["Data shop"]
```
The model picks an item and gives a reason. It never sees a key and cannot set an amount, a recipient or a limit. An owner approval covers one payment, changes no limit and does not use the agents' shared budget. [Architecture and trust boundaries](docs/full-orbit/ARCHITECTURE.md) · [who guarantees what](docs/full-orbit/GUARANTEES.md).

A public site has no AI model key: there the agents run as a recording, a simulation or a fixed script. To run them with a live model, use [your own credential](docs/full-orbit/MODEL-OPERATIONS.md) on your own computer.

## Scope & Verification Status
### Known limits
| Topic | Status |
|---|---|
| Network | Stellar testnet only |
| Audit | None. The tests are our own, and AI-assisted reviews are not an audit |
| Policy version | v7 is the default. v8 is experimental and has no independent review |
| Post-quantum | Owner approvals and rule changes only. **The system as a whole is not quantum-safe.** New treasuries get ML-DSA-65. It approved two testnet payments: one with software keys (23 December) and [one with a passkey](https://stellar.expert/explorer/testnet/tx/32c48cfef34f0bf8e36360a819fd53f706bba0f39537930eed452c2e113b915f) (24 December). **All other testnet evidence was made with ML-DSA-44** ([details](docs/v030/AUTHORIZATION_MATRIX.md#which-ml-dsa-size)) |
| Last-dollar races | Real testnet transactions. A script made the requests, no AI |
| Demonstration 1: AI agents, 23 December 2026 | Two model-driven agents, data reuse, and a person who approved with a passkey and an ML-DSA-44 key. This is the run the site replays. One complete run, commit `085d53e`. Not a success rate; [all model runs](docs/full-orbit/model-runs.jsonl) are listed, failures included. One agent sent its own report too early, without the 20-hour data. Fixed since |
| Demonstration 2: passkey and ML-DSA-65, 24 December 2026 | **A separate execution, with another treasury and no AI model.** The author set it up on the public site and approved one payment with their own passkey and an ML-DSA-65 key ([record](docs/full-orbit/PASSKEY.md#not-done)) |
| Tested offline only | Coordination, the fix for that report and the window that locks the page during a payment or an approval |
| Passkey approval | Proves that a registered key signed exactly that payment. It does not prove a fingerprint or who the person was ([what was checked](docs/full-orbit/PASSKEY-SHARING-RUN-2026-12-23.md)) |
| MCP servers | Claude Code 2.1.358 connects to the offline budget server. In an AI-assisted test (OpenAI Codex operated Claude Desktop on the project owner's Mac), one conversation bought and asked, and a second one read both purchases without paying again: **simulated payments**, commit `ab2147c`, no outside user ([report](docs/full-orbit/MCP-DESKTOP-TEST.md)). Two servers running at once could still buy the same thing twice, inside the limits |
| x402 | v7 payments settle through our own facilitator; the public x402.org one refused their network fee. One v8 payment [settled there](https://stellar.expert/explorer/testnet/tx/2d480cc8337a15ebc7da255c8648c2b9fa94119f6b2a1785e617dd1132b18573) ([record](docs/full-orbit/v8-public-facilitator.json)) |
| Limits of the design | 16 payments per agent and 64 per account in 24 hours. A missing or old Reflector price stops the payment. Testnet fees [change a lot](docs/full-orbit/V8-ECONOMICS.md) |
| Key custody | The demo keeps agent keys and the second owner key in the browser. A product needs real key custody |
| Demand | Not validated. No users, no customers |

## Credits
It builds on **OpenZeppelin stellar-contracts** (account, WebAuthn verifier, policy framework), **Manatee Wallet** (ML-DSA verifier, MIT, unchanged), **Reflector** and **x402**. We are not partners of these projects and they have not endorsed us. [All documents](docs/README.md)

Built with substantial help from an AI coding assistant (Anthropic's Claude) under the author's direction. MIT, see [LICENSE](LICENSE); third-party code in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
