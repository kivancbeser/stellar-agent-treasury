# Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.**

[![ci](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml/badge.svg)](https://github.com/kivancbeser/stellar-agent-treasury/actions/workflows/ci.yml)
[![network](https://img.shields.io/badge/network-Stellar%20testnet%20only-orange)](docs/full-orbit/EVIDENCE-MAP.md)
[![status](https://img.shields.io/badge/status-unaudited-red)](SECURITY.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Built for Stellar Hacks: Full Orbit. Powered by [Hybrid PQ Signer](https://github.com/kivancbeser/hybrid-pq-signer). Version v0.4.0-alpha.1 ([notes](docs/full-orbit/RELEASE_NOTES_v0.4.0-alpha.1.md)). <!-- release -->

> **Experimental, Stellar testnet only, not audited. Never use real funds.** There are no users yet.

![The first page: one treasury, two agents, and a preview that says whether a payment would go through](docs/img/v040-overview.jpg)

## The problem
A team lets several AI agents buy data and services. Give each agent its own limit, and together they can still spend more than the team meant to. Add up their spending inside the app, and the check is gone when the app is wrong, the model is fooled or a key is stolen. Two agents that pay at the same moment make it worse: each one sees money that is still there.

## What Stellar enforces
The agents pay from one OpenZeppelin smart account. A Soroban contract checks every payment before money moves:

- the amount, the recipient and the expiry of the permission,
- the agent's own budget over any 24 hours,
- **the budget all agents share.**

A payment above an agent's limit needs both owner keys, a passkey and a post-quantum ML-DSA key. It approves that one payment and changes no limit. One owner key stops every agent.

## What is different here
- **The shared budget is a rule on the ledger.** In five recorded races two agents asked for the last dollar at the same moment. Each time one was paid and the other was refused in the same ledger ([ten transactions](docs/full-orbit/REVIEW-PACKAGE.md#five-shared-budget-races)).
- **Agents reuse what the team already bought.** In the recorded run one agent paid 2 USDC for prices, and the other got the same data without a second payment.
- **Every screen says what it is:** recorded, simulated or live; decided by a model or a script; approved by a person or a test.

The app, not the contract, stops a second payment for the same item ([who guarantees what](docs/full-orbit/GUARANTEES.md)).

## See it in two minutes
**Not online yet.** Start it with the two commands under the table, then open these links. <!-- local -->

| | |
|---|---|
| **[Judge tour](http://localhost:5191/#judge)**, 90 seconds | Seven steps from recorded testnet payments. Nothing is sent |
| **[Agent treasury](http://localhost:5191/#treasury)** | Give two agents a task. Starts as a simulation |
| **[The recorded run](http://localhost:5191/#treasury/replay)** | Two agents driven by a real AI model, event by event |
| **[The race for the last dollar](http://localhost:5191/#treasury/limits)** | Five recorded contests |
| **[Evidence map](docs/full-orbit/EVIDENCE-MAP.md)** | Every claim and its source, with the transactions |

To run it on your computer (Node 22, no wallet, no key), then open http://localhost:5191:
```bash
npm ci --prefix sdk --ignore-scripts && npm ci --prefix x402 --ignore-scripts
node scripts/build-site.mjs && node scripts/serve-local.mjs 5191
```

**In the recorded run a test script clicked Approve, with a virtual passkey.** No person approved that payment and no physical device signed it.

## Build with it
```bash
node examples/agent-treasury-starter/team.mjs   # two agents, one purchase, one reuse, one owner request. Offline
```
```js
const agent = await session.addAgent('buyer', { symbols: ['USDC'], maxPerTxUnits: 2, maxPerTxUsd: '3',
  dailyLimitUsd: '5', poolLimitUsd: '12', recipients: [shop], lifetimeSeconds: 3600 });
const r = await session.agentPay(agent.ruleId, { to: shop, amount: '2', symbol: 'USDC' });   // 'confirmed' | 'refused' | 'failed-on-chain'
```
[Developer guide](docs/full-orbit/DEVELOPERS.md): the JavaScript SDK, an MCP server with a budget, and an app with several agents.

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
- Not audited. The tests are our own, and AI-assisted reviews are not an audit.
- One complete run is recorded. That is not a success rate; [all model runs](docs/full-orbit/model-runs.jsonl) are listed, failures included.
- No payment approved by a person with a real device has been recorded in the agent treasury yet.
- Payments inside an agent's limits use classical signatures and are **not** post-quantum protected.
- Prices come from the Reflector oracle. A missing or old price stops the payment.
- 16 payments per agent and 64 per account in 24 hours. Testnet fees [change a lot](docs/full-orbit/V8-ECONOMICS.md).
- Agent payments over x402 settle through our own facilitator. The public x402.org one refused them, because their network fee was above its ceiling. At today's lower fees it has not been tried again.
- The demo keeps the agent keys and the second owner key in the browser. A product needs real key custody.

## Check the code
```bash
node scripts/verify.mjs --clean   # Node 22 and Rust, no credentials. Skipped checks are listed, never counted as passed
```

## Where it comes from
This repository continues Hybrid PQ Signer v0.3.0-alpha.6, which was submitted to Build Your Bridge, with its full history. The contracts, most of the SDK and the first agent demo are from there. The treasury for several agents was built for Full Orbit. [What is new and what is older, with commits](docs/full-orbit/PROVENANCE.md).

It builds on **OpenZeppelin stellar-contracts** (account, WebAuthn verifier, policy framework), **Manatee Wallet** (ML-DSA verifier, MIT, unchanged), **Reflector** and **x402**. We are not partners of these projects and they have not endorsed us. [Prior art](docs/PRIOR_ART.md) · [All documents](docs/README.md)

Built with substantial help from an AI coding assistant (Anthropic's Claude) under the author's direction. MIT, see [LICENSE](LICENSE); third-party code in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
