# agent-policy v8: is it ready?

**Not yet. v7 stays the default.** v8 makes later payments much cheaper (726,206 to 22,037 stroops, [measured on testnet](../v030/BENCHMARKS.md)), and everything in this version works without it.

| Gate | State | Evidence |
|---|---|---|
| Same answers as v7 | Pass, local | Random sequences in `contracts/agent-policy-compare` |
| Shared budget, replacement, stop, revoke, owner rights | Pass, local and testnet | `contracts/agent-policy-v8`, 30 checks on testnet on 19 December |
| Lost records never mean "nothing spent" | Pass, local | Payments stop with `HistoryUnavailable` |
| Payments in the same ledger | Local tests only | Two agents at the same moment not tried on testnet |
| Scanner and console know v8 | **Pass, new** | `scripts/test-policy-versions.mjs`, and a read of one live v8 account |
| An account never changes policy by itself | **Pass, new** | The address is fixed when the account is created |
| No silent second budget | **Pass, new, in the SDK only** | `addAgent` refuses while another known policy has agents or spending of the last 24 hours. A caller who does not use the SDK is not stopped |
| Window and records over a real day | **Open** | `scripts/measure-v8-day.mjs` is ready, not run |
| Public x402.org facilitator | **Open** | A later v8 payment is below its 50,000 stroop limit, a first payment is not. Not tried |
| Independent review | **Open** | One AI review, no second person |

## Decision rule
Offer v8 for **new** accounts only when the two open measurements pass. Never move a v7 account. If they are not done by 26 December, v0.4.0 ships with v7.

## The measurement
Four throwaway accounts, two per version. `node scripts/measure-v8-day.mjs plan` prints every step and sends nothing.

| Command | When | Sends |
|---|---|---|
| `start` | Any time | 9 transactions per account |
| `mid` | 8 to 23 hours later | 1 per account |
| `finish` | 24 h 5 min after the last payment of `start` | 4 per account |

About 56 transactions and 8.4 test XLM in fees (estimate). Friendbot pays. The throwaway keys stay in `~/.hpq-measure/v8-day.json`, readable by the user only, outside the repository.
