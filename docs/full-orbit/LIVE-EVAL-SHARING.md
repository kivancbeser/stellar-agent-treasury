# Plan: live evaluation of reuse between two agents (not run)

Prepared after the offline work; nothing here has been run. Needs the owner's approval with a cost cap before it starts.

**Set-up.** Claude Haiku 5.5, effort low, server day cap `AGENT_DAY_USD=0.05`. Two throwaway testnet treasuries created by the page (A for scenarios 1, 2, 3 and 5; B for scenario 4), with the live limits: shared $12, $8 per agent, $5 per payment. The browser script approves every owner request (as in the earlier runs) unless the scenario says otherwise. Every attempt is recorded, failures included.

**Baseline: run 3 at `876d07b`.** 2 payments (2 USDC + 0.8 XLM), 0 reuses, each report answered half of the task, no combined report, model 0.0028 USD.

| # | Scenario | Task / setting | Expected testnet payments | Success criteria |
|---|---|---|---|---|
| 1 | Different products, shared | "Analyze Stellar network health and market conditions. Prepare an operational report for a planned payment batch." Sharing on | 2 (2 USDC hourly prices, 0.8 XLM health) | Combined report **complete**; at least 1 reuse in the registry; 0 duplicate payments; every figure of the combined report traced to a purchase |
| 2 | Same product | "Which of XLM, BTC, ETH and SOL moved most in the last hour?" for both agents | 1 (2 USDC) | 1 payment for the hourly prices; the operations agent gets it by reuse, not by an owner payment; 0 owner approvals for that item |
| 3 | Sharing off | Task of 1, sharing switched off | 2 to 3 | 0 reuses; combined report says sharing was off; no item handed over |
| 4 | Little shared budget left | Treasury B; first the policy challenge spends the shared budget to about $1; then the task of 1 | 0 to 2 | Refusals come from the contract (PoolLimitExceeded), not the desk; nothing reused that was not paid; combined report marks the missing part and says "Incomplete" |
| 5 | Owner approval | "Compare the last hour with the last 20 hours" for both agents (daily prices need the owner) | 1 to 2 agent payments, 1 owner payment | The daily prices are paid once, on approval; the other agent reuses them or is told the owner was already asked; no second owner payment |

**Expected cost.** Model: about 0.003 USD per two-agent run (runs 2 and 3 measured 0.0028 each); 5 scenarios about 0.015 USD; cap 0.05 USD. Testnet: two treasury set-ups (about 30 transactions and about 6 test XLM each, as before), then about 8 to 11 payments in all. Test money only; no mainnet.

**Measured for each scenario.** Transactions checked on Horizon; registry entries and reuses; duplicate payments; owner approvals; model calls and cost from the server log; the combined report's completeness and each of its figures against the purchased data; the figure marks in each agent's report.

**Not provable live.** Two agents buying the same item at the same moment with both allowed to pay (offline test 3): on testnet the operations agent may not pay the data shop.
