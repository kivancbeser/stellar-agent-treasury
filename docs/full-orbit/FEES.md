# Why an agent payment's network fee rose from about 1 XLM to above 2 XLM

Status: investigated read-only on 22 December 2026 (Stellar testnet). No transaction was sent for this document.
Reproduce: `node scripts/fee-check.mjs <smart account C…>` (read-only: one `getLedgerEntries` and one simulation per rule).

> **Newer figures:** this page explains the causes and the refusal before sending. Its XLM amounts are from the morning of 22 December. The
> rent price was four times higher that evening. [V8-ECONOMICS.md](V8-ECONOMICS.md) has the comparison of v7 and v8 at that price, with set-up.

## Short answer

The fee is almost entirely **Soroban rent**, not instructions or the inclusion fee, and it came from two things together:

1. **The first payment of each agent extends its records.** Agent-policy v7 extends every entry it reads to 30 days when fewer than
   29 days are left (`TTL_EXTEND`, `TTL_THRESHOLD = TTL_EXTEND - DAY`). The agent's records are created with the 7-day minimum TTL,
   so the first payment pays rent for about 23 more days on 6–7 entries: on the account, `ContextRuleData(rule)`, `SignerData(id)`,
   `PolicyData(0)`; on the policy, `Agent`, `AgentUsd` and one `AgentUnits` per token.
2. **The testnet rent price rose by about 100×.** The rent price grows slowly up to the network's target size of live Soroban state
   and 5000× faster above it. At ledger 6383208 the average live state was 7.053 GB against a 7.0 GB target; the formula price
   was about 1,037,078 stroops per KB, against 10,000 at the target.

## Measured, from the ledger (transactions of the recorded runs)

| Transaction | What | Rent | Fee |
|---|---|---|---|
| `8e706d60…` 08:24 | E, the first agent payment | 0.8934 XLM | 1.0298 XLM |
| `072a84a3…` | E, a recurring payment (80 B growth on Pool, AgentUsd, AgentUnits) | 0.0991 XLM | — |
| owner nonce, 64 B, 08:24 | same entry type and size | 1,478 stroops | — |
| owner nonce, 64 B, 11:12 (`ec0f745d…`) | same entry type and size | 18,142 stroops (12.3×) | — |

## Simulated now (read-only, `scripts/fee-check.mjs`)

| Treasury | Extension a first payment would pay now |
|---|---|
| CBEO3QQQ…, rule 2 (7 entries, two tokens) | 106.76 XLM |
| CBEO3QQQ…, rule 3 (7 entries) | 106.91 XLM |
| E, rule 2 (only XLM `AgentUnits` left) | 11.04 XLM |

The formula estimate (about 91 XLM for rule 2) is within about 17% of the simulation.

**Not measured:** the rent a *recurring* v7 payment pays for the bytes it adds. Applying today's price to the 0.0991 XLM measured at
E's rate gives on the order of 10 XLM per payment. That is an estimate from the formula, not an observation, and extending records
early does not remove it.

## v7 against v8

v8 (deployed, experimental, opt-in) pays for its long-lived entries at install time, tops them up only when under one day is left,
and keeps spend records in one temporary entry with a 2-day TTL. Its measured medians in `docs/v030/bench-v8-testnet.json` are
0.07–0.57 XLM, measured before the price rise. How v7 and v8 compare now is in [V8-ECONOMICS.md](V8-ECONOMICS.md).
Switching the treasury default to v8 is the owner's decision and is not made here.

## What changed in this repository

| Change | Effect | Measured? |
|---|---|---|
| The shop states its fee limit in the 402 offer (`extensions.feeLimit`) | the buyer knows the limit before signing | offline test |
| The SDK compares the fee estimated from the signed simulation with the limit (`payX402 … maxFeeStroops`) | a payment above the limit is **not sent**: outcome `not-sent`, `FeeAboveShopLimit`, final, nothing left the page | offline test with a stand-in shop |
| A declined payment is resolved read-only once its signature has expired (`resolveDeclined`) | `lapsed` (no transfer on the ledger, final) or `confirmed`; never resent automatically | offline test |
| Set-up extends each agent's records to 30 days (`keepAgentRecordsAlive`) | the first payment no longer carries the extension | offline test, also for rent that needs several transactions (`sdk/test/keepalive.mjs`); **not run on testnet** |
| `scripts/fee-check.mjs` | prices the extension and shows the rent price before a live run | read-only, run |

The keep-alive step **moves** the extension cost from the first payment to the set-up; it does not reduce it. On the evening of 22 December
it cost 707 test XLM for two v7 agents and 227 for two v8 agents (local measurement at that price). It keeps the agents' first payments under the shop's limit; it does
not make v7 recurring payments cheap.

The fee ceiling was not raised. `FEE_CEILING_STROOPS` stays at 20,000,000 (2 XLM).

## Pre-submission refusal against an unknown outcome

- `not-sent` (fee above the limit, found before sending): final. Nothing was sent; nothing to check.
- `declined` (the shop or the facilitator said no after receiving a signed payment): open until the signature's expiry ledger has
  passed; then the ledger decides: `lapsed` (not paid, final) or `confirmed`.
- `unknown` (no answer): open. It is never sent again automatically; the page offers a ledger check.

## Before the next live run

1. Run `node scripts/fee-check.mjs <account>`. If the rent price is still above the target, a v7 agent payment will likely exceed
   the 2 XLM limit and be refused before sending. Run `node scripts/contract-lifetimes.mjs` too: from 24 December shared contracts are archived.
2. Either switch the treasury to v8 (owner decision, a new testnet set-up) or run the keep-alive step at set-up (a testnet
   transaction; needs approval) and accept that recurring payments
   exceed the limit: about 43 XLM each on the evening of 22 December.
