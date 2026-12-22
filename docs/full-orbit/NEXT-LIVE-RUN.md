# The next live run: two agents, one passkey, one complete report

Prepared on 22 December 2026. **Not started.** It needs approval for testnet transactions and for model cost.

## Recommendation: v7, on a new treasury
| | v7 | v8 |
|---|---|---|
| Highest single payment at the current price | 0.43 XLM, limit 2 XLM | 0.12 XLM |
| Real model runs with two agents | five passes on 21 and 22 December | none |
| Contests for the last dollar on testnet | five, each checked twice | none |
| Real purchases through this shop's facilitator | yes | none by a treasury |

v8 is cheaper per payment, but v7 is well below the limit and has all the evidence. v8 would add a risk and show nothing more.

## The task
"Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours."

This task gave the wanted result once with v7 (treasury E, 22 December): the research agent bought the hourly prices for 2 USDC, the owner approved the daily prices for 6 USDC, and the operations agent was given both without paying. The report is complete only when both price windows were bought. The later recorded run stayed incomplete because the first agent payment was above the 2 XLM limit; that cause is gone at the current price.

## Order
| Step | What | Stop when |
|---|---|---|
| 1 | `node scripts/contract-lifetimes.mjs 30`, read-only | the rent price is above 50,000 stroops per KB |
| 2 | New v7 treasury in a normal browser window on `localhost`, owner chooses the passkey, checks the settings, approves with Touch ID three times | the ledger differs from the approved terms, or a prompt fails |
| 3 | `node scripts/fee-check.mjs <account>`, read-only | a first payment would cost more than 1 XLM |
| 4 | Live AI, both agents, sharing on, the task above | the research agent's payment is not confirmed: do not decline or approve anything else |
| 5 | The owner approves the daily prices (6 USDC) with Touch ID, after the hourly purchase is confirmed | |
| 6 | Save the recording. Compare every transaction, balance and figure with the ledger | |

The set-up comes first and alone, because three parts of it have never run on testnet: the passkey as owner key, the check of the ledger against the approved terms, and paying records in advance. If the set-up fails, no model cost was spent.

## What counts as success
- Two confirmed payments, 2 USDC by the research agent and 6 USDC by the owner. No third payment, no open outcome.
- Two authorized reuses by the operations agent.
- Combined report complete. Its figures equal those computed from the purchased data.
- Shared budget 12 to 10 USD. The owner's 6 USDC does not change it. Balance 40 to 32 USDC.
- The recording says `passkey` and "Clicked by a person".

The model decides, so the run can turn out differently. Whatever happens is recorded as it is. A second attempt is a new run, listed next to the first.

## Limits to approve
| | Expected | Proposed cap |
|---|---|---|
| Testnet transactions | about 12 for the set-up, 2 for the run | 25 |
| New treasuries | 1 | 1 |
| Friendbot accounts | 1 or 2 | 2 |
| Network fees | about 2 test XLM for the set-up, below 1 for the run | 10 test XLM |
| Model (Claude Haiku 5.5) | 0.003 to 0.008 USD | 0.015 USD, set on the server |

40 test USDC are bought on the testnet exchange with free test XLM, on top of the fees.

## When
Before 25 December, see the price forecast in [V8-ECONOMICS.md](V8-ECONOMICS.md).
