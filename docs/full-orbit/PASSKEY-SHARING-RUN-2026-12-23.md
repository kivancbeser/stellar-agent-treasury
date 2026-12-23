# Two agents, shared data and a person at the passkey, 23 December 2026

Status: checked against the ledger by the team that wrote the software; no independent review. Stellar testnet, test money, throwaway accounts, unaudited software. **One run is not a success rate.** The site plays this run, from the unchanged file [agent-run-v6.json](agent-run-v6.json).

23 December 2026, 10:22 to 10:25 UTC. Two agents decided by a live model (Claude Haiku 5.5), data sharing on, agent-policy v7, source `085d53e` without changes. Treasury `CD5RWBPJU2QTHIMS6VR5NYNJZCOIB2XHTQGXPOYYHNLD3ZKDSIFWF2O4`.

Task: "Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours."

## Payments
| Amount | For | Authorized by | Transaction |
|---|---|---|---|
| 2 USDC | hourly prices | Research Agent, inside its own limits | [`3eeca8ce…`](https://stellar.expert/explorer/testnet/tx/3eeca8ceed4e8729c3019b3852efb650b3d1699e80f7ed28d685c811b13682ea) |
| 6 USDC | prices of 20 hours | the owner, asked by the Operations Agent | [`651b7f1c…`](https://stellar.expert/explorer/testnet/tx/651b7f1c2729310c17cdc19d9c7b5742cd978391a512bb1c14d0b22cf7d01ed9) |

No dataset was bought twice. Each agent received the other's purchase without a payment: two reuses, allowed by the seller's licence.

| Read from the ledger | Before | After |
|---|---|---|
| Balance | 40 USDC | 32 USDC |
| Shared budget left, 24 hours | $12 | $10.0004792 |
| Research Agent, own budget left | $8 | $6.0004792 |
| Operations Agent, own budget left | $8 | $8 |

Network fees of the two payments: 0.0194234 test XLM, paid by the shop. Model: 19 calls, 0.006179 USD at list price. Duration: 172 seconds, 98 of them waiting for the person.

## What was checked
- Both transfers, their amounts, sender and recipient, on Horizon.
- The owner's signature on the 6 USDC payment, outside the page: made by the passkey registered in the account, valid, over the digest of exactly this transfer, with the "user verified" flag. The owner rule also needs a second key (ML-DSA).
- The price figures: net change, range, largest rise and fall, last and typical step of four assets in both windows were computed again from the oracle's own history. All match.

By the operator's account one person created the passkey, approved the set-up, started the task and approved the payment by hand. The ledger does not show who touched the device or how it verified them. More limits: [the earlier run](PASSKEY-RUN-2026-12-23.md#what-they-do-not-establish).

## Which software this shows
The run was made with commit `085d53e`, version 0.4.0-alpha.1 with changes that were not released then. Release v0.4.0-alpha.2 contains that commit and later changes: a report waits for a payment the owner has just approved, a guide with four steps, and one window for the set-up, the start and each decision. **These later changes were tested offline and in a browser with simulated payments, not in a live run and not with a physical device.**

## What went wrong
- **The Operations Agent reported too early.** It sent its report 0.7 seconds after the person approved the 6 USDC payment, while that payment was being made. Its own report therefore says that the 20-hour data is missing. The Research Agent's report and the combined report are complete. Fixed afterwards: a report now waits for a payment that the owner has just approved. Tested offline, not in a live run.
- The Research Agent wrote that its own request to the owner was unanswered. In fact it was waiting for the other agent's request; the owner had one request to decide.
- Our check of the reports wrongly marked two true sentences of the Operations Agent. Fixed.

## The run before it
At 10:13 UTC the same task was started by mistake with simulated payments and sharing off. It sent no transaction and cost 0.005341 USD of model use. It is kept and counted. The page now asks once before a run and names both settings.

## Beside the run with sharing off
| | [09:05, sharing off](PASSKEY-RUN-2026-12-23.md) | 10:22, sharing on |
|---|---|---|
| Purchases | 3, 10 USDC | 2, 8 USDC |
| Bought twice | 1 | 0 |
| Owner approvals | 2 | 1 |
| Reuses | 0 | 2 |
| Model | 0.004632 USD | 0.006179 USD |
| Duration | 103 s | 172 s |

**These two runs are not a measurement of sharing.** The first one ran on software with a coordination fault, its exact version and starting budgets were not recorded, each run has its own treasury, and a model decides differently every time. One run of each says nothing about savings in general. See [SHARING-COMPARISON.md](SHARING-COMPARISON.md).
