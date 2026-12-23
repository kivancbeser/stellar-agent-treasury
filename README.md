# Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.**

[![ci](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml/badge.svg)](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml)
[![network](https://img.shields.io/badge/network-Stellar%20testnet%20only-orange)](docs/full-orbit/EVIDENCE-MAP.md)
[![status](https://img.shields.io/badge/status-unaudited-red)](SECURITY.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Built for Stellar Hacks: Full Orbit. Powered by [Hybrid PQ Signer](https://github.com/kivancbeser/hybrid-pq-signer). Version v0.4.0-alpha.3 ([notes](docs/full-orbit/RELEASE_NOTES_v0.4.0-alpha.3.md)). <!-- release -->

> **Experimental. Stellar testnet only, not audited. Never use real funds.**

![The first page: one treasury, two agents, and a simulation that says whether a payment would go through](docs/img/v040-overview.jpg)

**For teams whose AI agents pay for data and services.** Give AI agents permission to buy while Stellar enforces individual limits and a shared team budget.

**The problem.** Give each agent its own limit, and together they can still spend more than the team meant to. Two agents that pay at the same moment make it worse: each one sees money that is still there.

**Why Stellar.** The agents pay from one smart account, and a Soroban contract checks every payment before money moves: amount, recipient, expiry, the agent's own budget and **the budget all agents share**. A check inside the app is gone when the app is wrong, the model is fooled or a key is stolen. This one is not.

## Try it in two minutes

| | |
|---|---|
| **[90-second tour](https://stellar-agent-treasury.vercel.app/#judge)** | Seven steps from recorded testnet payments. Nothing is sent |
| **[Agent treasury](https://stellar-agent-treasury.vercel.app/#treasury)** | Try to break the limits. Starts as a simulation |
| **[The recorded run](https://stellar-agent-treasury.vercel.app/#treasury/replay)** | Two agents driven by a real AI model, event by event |
| **[The race for the last dollar](https://stellar-agent-treasury.vercel.app/#treasury/races)** | Five recorded races, ten transactions |
| **[Evidence map](docs/full-orbit/EVIDENCE-MAP.md)** | Every claim and its source, with the transactions |

To run it on your computer (Node 22, no wallet, no key), then open http://localhost:5191:
```bash
npm ci --prefix sdk --ignore-scripts && npm ci --prefix x402 --ignore-scripts
node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
```

**In the recorded run a person approved the 6 USDC payment with a passkey.** The page and the ledger cannot prove who that person was ([what is checked and what is not](docs/full-orbit/PASSKEY-SHARING-RUN-2026-12-23.md)). The run was made with commit `085d53e`. The changes to coordination and set-up since then were tested offline, not in a live run.

## What the recordings show
| | |
|---|---|
| **Two agents, one task** | One agent paid 2 USDC within its limit. The owner's keys paid 6 USDC. Both purchases were reused by the other agent, with no duplicate payment in this run, and the combined report was completed. One agent sent its own report too early, without the 20-hour data; that fault is fixed since. $10.00 of the $12 shared budget was left |
| **The last dollar** | $1.05 left, two agents ask for 1 USDC each at the same moment. One is paid, the other refused in the same ledger, $0.05 remains. Five races, each with a new treasury, the same result every time ([ten transactions](docs/full-orbit/REVIEW-PACKAGE.md#five-shared-budget-races)). A script made these requests, no AI |

A payment above an agent's limit needs both owner keys, a passkey and a post-quantum ML-DSA key. It approves that one payment and changes no limit. One owner key stops every agent. The app, not the contract, stops a second payment for the same item ([who guarantees what](docs/full-orbit/GUARANTEES.md)).

## Build with it
```bash
node examples/agent-treasury-starter/team.mjs   # two agents, one purchase, one reuse, one owner request. Offline
```
```js
const agent = await session.addAgent('buyer', { symbols: ['USDC'], maxPerTxUnits: 2, maxPerTxUsd: '3',
  dailyLimitUsd: '5', poolLimitUsd: '12', recipients: [shop], lifetimeSeconds: 3600 });
const r = await session.agentPay(agent.ruleId, { to: shop, amount: '2', symbol: 'USDC' });   // 'confirmed' | 'refused' | 'failed-on-chain'
```
| | |
|---|---|
| [JavaScript SDK](docs/full-orbit/DEVELOPERS.md) | Create agents, set limits, pay, ask the owner, revoke |
| [x402 payments](x402/README.md) | Agents pay for data over HTTP inside their limits |
| [Read-only policy MCP server](docs/v030/MCP.md) | AI tools inspect permissions and evaluate a proposed payment. No signing key |
| [Budget MCP server](integrations/mcp-budget/README.md), experimental | An AI tool pays with a restricted agent key. The owner keys stay in a separate file that the server never opens |

The MCP servers have not been tested with Claude Desktop or Claude Code.

## How it works
```mermaid
flowchart LR
  A1["Research agent<br/>own key"] --> POL
  A2["Operations agent<br/>own key"] --> POL["agent-policy v7<br/>own limits + shared budget"]
  OW["Owner<br/>passkey + ML-DSA"] --> ADM["Owner rule<br/>exceptions, all changes"]
  POL & ADM --> ACC[("One smart account<br/>USDC, XLM")]
  ACC -- "x402" --> SH["Data shop"]
```
The model picks an item and gives a reason. It never sees a key and cannot set an amount, a recipient or a limit. [Architecture and trust boundaries](docs/full-orbit/ARCHITECTURE.md).

## What runs where
| Part | On a public site | Needs your own computer |
|---|---|---|
| Judge tour, recorded run, races, simulation | yes | |
| Testnet payments with throwaway accounts | yes, no login. Your browser holds the keys | |
| Agents driven by a live AI model | no. The public site has no model key and the endpoint answers "not configured" | [your own credential](docs/full-orbit/MODEL-OPERATIONS.md) |
| SDK, MCP servers, examples | | yes, from a clone. Not on npm |

## Known limits
- No users or customers yet, and nothing about demand is validated ([market validation](docs/full-orbit/MARKET-VALIDATION.md)).
- Not audited. The tests are our own, and AI-assisted reviews are not an audit.
- One complete run is recorded. That is not a success rate; [all model runs](docs/full-orbit/model-runs.jsonl) are listed, failures included.
- The recorded passkey approval proves that a registered key signed exactly that payment. It does not prove a fingerprint or who the person was.
- The new set-up window and the fix for the early report have not been used with a real device or in a live run yet.
- **The system as a whole is not quantum-safe.** Only the owner rule needs a post-quantum signature. Payments inside an agent's limits, the stop switch and the account that pays network fees use classical signatures ([who can authorize what](docs/v030/AUTHORIZATION_MATRIX.md)).
- New treasuries get an ML-DSA-65 owner key, the size the Stellar developer skill recommends as a minimum. It has made one testnet payment, with software keys. **All other testnet evidence was made with ML-DSA-44** ([details](docs/v030/AUTHORIZATION_MATRIX.md#which-ml-dsa-size)).
- Prices come from the Reflector oracle. A missing or old price stops the payment.
- 16 payments per agent and 64 per account in 24 hours. Testnet fees [change a lot](docs/full-orbit/V8-ECONOMICS.md).
- With the default policy (v7), agent payments over x402 settle through our own facilitator, because the public x402.org one refused their network fee. An agent's first payment is still above its ceiling; later ones have not been tried again. With the experimental policy (v8) one agent payment [settled at the public facilitator](https://stellar.expert/explorer/testnet/tx/2d480cc8337a15ebc7da255c8648c2b9fa94119f6b2a1785e617dd1132b18573) ([record](docs/full-orbit/v8-public-facilitator.json)). v8 has no independent review and is not the default.
- The demo keeps the agent keys and the second owner key in the browser. A product needs real key custody.

## Check the code
```bash
node scripts/verify.mjs --clean   # Node 22 and Rust, no credentials. Skipped checks are listed, never counted as passed
```

## Where it comes from
This repository continues Hybrid PQ Signer v0.3.0-alpha.6, which was submitted to Build Your Bridge, with its full history. The contracts, most of the SDK and the first agent demo are from there. The treasury for several agents was built for Full Orbit. [What is new and what is older, with commits](docs/full-orbit/PROVENANCE.md).

It builds on **OpenZeppelin stellar-contracts** (account, WebAuthn verifier, policy framework), **Manatee Wallet** (ML-DSA verifier, MIT, unchanged), **Reflector** and **x402**. We are not partners of these projects and they have not endorsed us. [Prior art](docs/PRIOR_ART.md) · [All documents](docs/README.md)

Built with substantial help from an AI coding assistant (Anthropic's Claude) under the author's direction. MIT, see [LICENSE](LICENSE); third-party code in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
