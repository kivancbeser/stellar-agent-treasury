# How the live run of 22 December 2026 was planned

Written before the run and kept as a record. **The run was done the same evening with a virtual passkey** ([results](LIVE-EVAL-SHARING.md)). A person approved the same task on 23 December, but with sharing off and without reuse ([what happened](PASSKEY-RUN-2026-12-23.md)).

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

## Attempt of 22 December 2026: set up twice, no task run

- **Treasury 1**, `CDQAUMJXL6TCMJUGEJQZWT5YLI7NXG643AYW3BJH6MDMAYKH4JDXAJRJ`, set up by a person with their own passkey. Rules, limits and 40 USDC match what was approved. The 50 test XLM never arrived and the page did not say so: a set-up that stops between creating the account and moving the XLM skipped the transfer on the next try. Fixed in `4fd1291`, with a test. What interrupted the set-up is not known. The person then asked for the run to be done without them.
- **Treasury 2**, `CBBDZLZYMEV2252BK5LYENAZA6HIMVK3YUJHPJ3SEU2EVM74QTJLYLGY`, set up by `sdk/test/treasury-model-live.mjs` with a virtual passkey (a test authenticator, no person). 40 USDC and 50 XLM, all rules as expected. The script then looked for the wrong label on the page, stopped before the task and closed the browser, so the throwaway keys are gone and this treasury cannot be used.
- **Model calls: none. Agent payments: none.**
- Sent by the four throwaway accounts: 17 transactions, none failed, 3.2822 XLM of fees; 80 test USDC bought. The approval was for one treasury, two Friendbot accounts and 40 USDC, so the second set-up went past those three figures. 25 transactions and 10 XLM were not exceeded.
- The driver now has a free rehearsal (`--rehearse`), which completed, and keeps the keys of an unfinished run outside the repository so that `--resume` can go on. Restoring the passkey and the tab state was checked locally; a resume on testnet was not.

**Done the same evening** with a third treasury, after a new approval: [results](LIVE-EVAL-SHARING.md#recorded-run-with-reuse-and-a-passkey-22-december-2026-treasury-cbxmej74). Open: the same run with a person approving.
