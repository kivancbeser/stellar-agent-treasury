# Live evaluation of reuse between two agents

The plan comes first, as it was written before anything had run. The results of 22 December 2026 follow, pass by pass, failures included.

# The plan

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

# Results, 22 December 2026 (partial)

Source `15b4588`, Claude Haiku 5.5, two throwaway testnet treasuries (A and B), set up by the page. The browser script approved owner requests; it is not a person. Model: 8 + 12 calls, **0.0072 USD** in all (cap 0.05).

| # | Scenario | Result | Ledger |
|---|---|---|---|
| 1 | Different products, sharing on (A) | **Both agents reused each other's purchase.** The research agent bought the hourly prices (2 USDC), the operations agent the health report (0.8 XLM). Each then asked the owner for the other item; the desk handed it over instead, so no owner request was raised. Combined report **complete**; summary: 2 products purchased, 2 authorized reuses, 0 duplicate payments, 2 owner requests avoided. Both reports cover both halves of the task; the page marks 23 of 23 and 18 of 18 numbers as computed figures. Model 0.0043 USD | [e25de66b…](https://stellar.expert/explorer/testnet/tx/e25de66b1fbbb910aea3fe73a1de64e2d0efd1ffe6c6b5aa1aa8809f02c12c43), [7beca9f0…](https://stellar.expert/explorer/testnet/tx/7beca9f0b2648d7517ade3ea77daeea0577399766c5b261029121d31970df5e2) |
| 3 | Sharing off (B) | The same pattern without sharing: both agents asked the owner for the other item. The script approved the first request (the health report, 0.8 XLM, paid with the owner keys); the second request (hourly prices) stayed unanswered until the run closed it, because the script waits for one request to settle before the next (a limit of the script). The operations agent checked the approval three times, then reported that market conditions "could not be assessed". Summary: 2 products, 0 reuses, **1 duplicate payment** (the health report, paid by the operations agent and on the owner's approval). Combined report complete; it states that sharing was off. Model 0.0028 USD | [f74a5fd9…](https://stellar.expert/explorer/testnet/tx/f74a5fd9db9d6f51075f31b02e24f698668ba34e8d20592fcec1896bb923d211), [cfece4e8…](https://stellar.expert/explorer/testnet/tx/cfece4e85c424cd5ae348077861a11c06c3731eb41a1fe111fc79d3f8afff63d), [e28f72f2…](https://stellar.expert/explorer/testnet/tx/e28f72f28a56e104364dea946f15bef41f510db54e26232b0d73f7d61fc4c7f1) |
| – | Policy challenge on B (set-up for 4) | Shared budget spent to $1.05; then both agents asked for 1 USDC at once: research paid, operations refused by the contract (PoolLimitExceeded #5216, failed on the ledger). $0.05 left | 4 transactions, links in the screenshot |
| 2, 5, 4 | Same product; owner approval; little budget | **Not run.** The local server refused each with HTTP 429: it allows 4 model runs per address per hour (`AGENT_RUNS_PER_HOUR`), and scenarios 1 and 3 used them. No model call and no payment was made. A rerun on the same treasuries was not possible: the page keeps the treasury keys in memory only, so a new browser session finds no treasury | none |

All five transactions were checked on Horizon (successful, ledgers 6374812 to 6374818).

**Against the baseline (`876d07b`, run 3):** there, 2 payments, 0 reuses, and each report answered half of the task. In scenario 1, the same 2 payments, 2 reuses, and both reports and the combined report cover the whole task. With sharing off (scenario 3), the same task paid one item twice and the operations report still missed the market half.

**Observed weaknesses.** The research agent wrote that the shared budget was "not affected by my own spend", which is wrong (agent payments draw on it; the summary shows $9.91 left). The browser script approves owner requests one at a time and waits; with two open requests it left the second unanswered.

**Not yet observed live:** two agents asking for the same product (2), a reuse of an owner-approved purchase (5), reuse with little budget left (4).

# Results, 22 December 2026, second pass (treasury C)

Scenarios 2, 5 and 4 on a third throwaway testnet treasury (C), in one browser session, approved by the owner of this project after the first pass. Same source (`15b4588`); the local server allowed 20 runs per hour and the rest of the 0.05 USD cap. The browser script now approves every open owner request as it appears. Model: 36 calls, **0.0117 USD**; both passes together **0.0189 USD** of 0.05.

| # | Scenario | Result | Ledger |
|---|---|---|---|
| 2 | Same product for both | **No purchase.** The research agent was allowed to buy the hourly prices; both facilitators refused the payment because its network fee was over their ceiling (`invalid_exact_stellar_payload_fee_exceeds_maximum`; the self-hosted ceiling is 1 XLM, and fees of 0.79 to 0.85 XLM were paid a few hours earlier). The desk recorded the outcome as not known and sent nothing again. The operations agent's owner request was then stopped by that open outcome; it called the approval status with no request id twice ("Unknown request id"). Both reports say no data was obtained; the combined report says **Incomplete** and why. Horizon shows no payment from treasury C in this scenario. Two agents asking for the same product at once is therefore **still not observed live** | none |
| 5 | Owner approval | The research agent's own purchase of the hourly prices was not sent: the journal still held scenario 2's open outcome for that item. Three owner requests reached the inbox: hourly prices (operations) and daily prices **from both agents**, a defect (below). The owner paid the hourly prices once (2 USDC); the research agent **reused the owner-approved purchase** ("1 authorized reuse, 0 duplicate payments"). The daily-prices payment failed at the public facilitator (`Facilitator settle failed (504)`, an HTML error page); the second daily request was not sent because of that open outcome. Horizon shows no 6 USDC payment. Combined report **Incomplete** (daily prices missing) | [1c6f128d…](https://stellar.expert/explorer/testnet/tx/1c6f128d9531bca5a4dd9a5f06e427f1b6b1813effc8f2e2f594d54e9a8a042a) |
| – | Policy challenge on C (set-up for 4) | Four payments (4.5, 4.5, 1.95, 1 USDC) and one contract refusal; $0.05 of the shared budget left | 4 successful payments, links in the screenshot |
| 4 | Little shared budget left | Neither agent could buy alone: the contract check gave the research agent AgentDailyLimitExceeded (hourly prices; its own budget was spent in the challenge) and the operations agent PoolLimitExceeded (health report), and RecipientNotAllowed for the other product. Both asked the owner. The owner paid each product once (2 USDC, 0.8 XLM); each agent reused the other's purchase, one after a report hold. A second owner request for the hourly prices reached the inbox (the same defect); its approval was **not paid** ("the other agent already bought it"). Summary: 2 products, 2 authorized reuses, 0 duplicate payments, 1 owner request avoided. Combined report **complete**. Model 0.0053 USD | [01518772…](https://stellar.expert/explorer/testnet/tx/01518772359e62e88919f5edca75b6d641ec146f7eff38e1b5294b85790c035f), [35199573…](https://stellar.expert/explorer/testnet/tx/35199573941d3a9baf793aad5ca53004d01437a35ad296c4f953b3ff7e227dca) |

Every payment from treasury C to both payees was listed on Horizon: the seven above, all successful; nothing for the two outcomes marked not known.

**Defect found and fixed (`fc2583f`).** Two agents asking the owner for the same item at the same moment raised two requests: the desk checked for the other agent's request, then awaited the contract evaluation, then claimed the item, so both passed the check. Seen twice (scenarios 5 and 4); the approval-time check kept the second approval from paying. The item is now claimed before the await; a regression test reproduces the race. Not yet re-run live.

**Observed limits, not changed.**
- A payment refused at verification is recorded as an open outcome, so it blocks the item for the rest of the page session, also in later tasks. This is deliberate (no automatic resend), but it cost scenario 2 its data and stopped the other agent's owner request.
- With an open outcome, the owner request returns no id, and the model asked for its status with no id.
- The facilitator fee ceiling (1 XLM) can be exceeded on testnet; the public facilitator returned a 504 once.

**Live observations across both passes.** Reuse in both directions (scenarios 1 and 4); reuse of an owner-approved purchase (5); no duplicate payment while sharing was on; one duplicate payment with sharing off (3); combined reports complete when both products were bought and marked Incomplete otherwise. Not observed: two agents both allowed to buy the same product at once.

# Results, 22 December 2026, third pass (treasury D)

Source `9a9d25c` (with the owner-request fix), a fourth throwaway testnet treasury, server cap 0.01 USD for this pass. Model: 20 calls, **0.0047 USD**; all passes together **0.0236 USD**.

| # | Scenario | Result | Ledger |
|---|---|---|---|
| 2 | Same product for both | **The same failure as on treasury C.** The research agent's first payment (hourly prices, 2 USDC) was refused by both facilitators for the fee ceiling (`invalid_exact_stellar_payload_fee_exceeds_maximum`); outcome recorded as not known, nothing sent again; the operations agent's owner request was stopped by it. No payment on Horizon. On treasuries A and B (about 00:00 UTC) the same first payment settled with fees of 0.79 to 0.85 XLM; on C and D (about 06:20 to 06:35 UTC) it was refused twice. The cause is not established: a higher testnet fee is likely but was not measured | none |
| 5 | Owner approval | The research agent asked the owner for the daily prices; the owner paid once (6 USDC). Its own purchase of the hourly prices was not sent (scenario 2's open outcome). The operations agent's run **ended after 2 model calls**: the server's day cap for this pass refused its next call (HTTP 429, "Today's budget for live runs is used up"); the server holds back a margin per call, so it refused before the cap was spent. Combined report **Incomplete** (hourly prices missing) | [5eb3990d…](https://stellar.expert/explorer/testnet/tx/5eb3990de88c45d695c2e9ccd0ea85e03efc99becab2e0c5859df24eba1e5031) |

Every payment from treasury D to the data shop was listed on Horizon: only 5eb3990d (6 USDC, successful).

**What this pass did not show.** The owner-request fix was not exercised live: the operations agent stopped before it asked the owner, so only one request existed. Two agents both allowed to buy the same product at once is still not observed. Both remain covered by offline tests only.

**What it adds.** The fee-ceiling refusal of the first agent payment repeats, so scenario 2 cannot be run live until the fee is measured and the ceiling or the payment is changed.

# Why scenario 2 was refused: fee measurement, 22 December 2026

Measured from the ledger, without sending anything. The facilitator (official `@x402/stellar` 2.34.0) simulates the payment and refuses it when `minResourceFee + 100` stroops is over its ceiling; the self-hosted ceiling is 1 XLM (`FEE_CEILING_STROOPS`).

| Payment | Time (UTC) | Fee charged | Fee limit of the transaction |
|---|---|---|---|
| First agent payment of a new treasury, x402 (A, `e25de66b`) | 00:01 | 0.8461 XLM | 0.9732 XLM |
| First agent payment of a new treasury, x402 (B, `f74a5fd9`) | 00:02 | 0.8461 XLM | 0.9732 XLM |
| First agent payment of a new treasury, direct (C, `ede57dc3`) | 06:19 | 0.8848 XLM | 2.0177 XLM (the page's own margin) |
| Later agent payment, direct (B, `b7bc7d45` / C, `983d9012`) | 00:04 / 06:20 | 0.0955 / 0.0997 XLM | |

- The first payment of an agent costs about nine times a later one: it creates the treasury's budget entries on the ledger.
- At midnight the first x402 payment's limit was 0.973 XLM, **2.7 % under the 1 XLM ceiling**.
- By 06:20 the same kind of payment cost about 4.6 % more (0.8461 to 0.8848 XLM; later payments 4.5 % more), so the first x402 payment would need about **1.02 XLM**: over the ceiling. This matches the two refusals; scenario 2 was the first payment on treasuries C and D, and on A and B the first payment came at midnight.
- This is an estimate from comparable transactions, not a simulation of the refused payment itself (that would need a new treasury). Testnet resource fees change over the day; the cause of the 4.6 % rise was not looked at.

**Conclusion.** The ceiling left too little room for an agent's first payment. Possible changes: raise the self-hosted ceiling (testnet only), or have the treasury make each agent's first, entry-creating payment outside x402.

**Changed.** The self-hosted ceiling is now 2 XLM (`x402/facilitator.mjs`), about twice the first payment's measured limit. The public x402.org facilitator still refuses agent payments for its own ceiling; the shop then uses the self-hosted one, as before. Not yet re-run live.

# Results, 22 December 2026, fourth pass (treasury E)

Source `8bc08da` (self-hosted facilitator ceiling 2 XLM; owner-request fix), server cap 0.015 USD, run about 08:23 to 08:25 UTC. Model: 17 calls, **0.0076 USD** (server log; the page showed 0.0028 + 0.0049); all passes together **0.0313 USD**.

A first attempt on another new treasury reached no model: the server had been started without `AGENT_PROVIDER=claude`, so the page reported no model and the driver ran nothing. That treasury was funded on testnet and made no payment; no model cost.

| # | Scenario | Result | Ledger |
|---|---|---|---|
| 2 | Same product for both | **Passed.** The research agent bought the hourly prices (2 USDC). The operations agent was not allowed to pay that payee alone (RecipientNotAllowed), asked the owner, and was given the research agent's purchase instead: 1 purchase, 1 authorized reuse, 0 duplicate payments, 1 owner request avoided. The payment's fee limit was **1.0298 XLM**, over the earlier 1 XLM ceiling and under the new 2 XLM; charged 0.8953 XLM. Combined report Incomplete (network health not bought; the task did not ask for it) | [8e706d60…](https://stellar.expert/explorer/testnet/tx/8e706d6067e44f8fc1b8db156ef3e019cb7d39a6a7223952aa88c9ef17747cef) |
| 5 | Owner approval | **Passed.** The research agent bought the hourly prices (2 USDC) and asked the owner for the daily prices (6 USDC, over its 5 USDC per-payment limit). The operations agent then asked the owner for the same item; the desk turned that away because the other agent's request was open. The owner approved once; the operations agent was given both products without paying: 2 purchases, 2 authorized reuses, 0 duplicate payments | [072a84a3…](https://stellar.expert/explorer/testnet/tx/072a84a3f87a1cf5bccd3177722372d88cd5edd0e2ab288e1da58d6b35f785b0), [6d3b4d1c…](https://stellar.expert/explorer/testnet/tx/6d3b4d1c339e3cd87d60c596ed971c8ea5b6320d678af21d91756dbdbd7c921e) |

Every payment from treasury E's contract (CBCEG2O6…) to the data shop since 08:00 UTC was listed on Horizon: exactly these three, all successful (2, 2 and 6 USDC).

**What this pass shows.** The raised ceiling let the first agent payment settle; its fee limit (1.0298 XLM) confirms the estimate that it was over 1 XLM. Reuse across agents worked live for both scenarios with no duplicate payment, and the second owner request was stopped before it reached the owner.

**What it does not show.** The second owner request came after the first was open, so it was turned away by the check that existed before `fc2583f`; two requests at the very same moment (the race the fix closes) did not occur. Two agents both allowed to buy the same product at once is still not observed.

**Model error in an agent's own report.** In scenario 2 the operations agent wrote that the owner approved the hourly prices; the owner approved nothing in that scenario. The combined report and the cost figures come from the treasury software and are correct; the agents' prose is shown as written.

# Completion rule changed after these passes (22 December 2026)

Every pass above used the old rule: a combined report was complete only with market data **and** network health, whatever the task asked. So scenario 2 on treasury E (a market-only question, answered with purchased prices) was labelled Incomplete for lacking network health. The results above are left as they were recorded.

Since `e89b9c8` the needs are read from the task text by fixed rules (`web/agent/requirements.js`): a market question needs prices, a network question needs the network report, an operational assessment needs both, a comparison of the last hour with the last 20 hours needs both price windows (told apart by the hours the purchased data covers). A task the rules cannot read still needs both datasets, and a model's report never counts as evidence. Under the new rule scenario 2 on treasury E would be complete, scenario 5 on treasury E (hourly and daily prices bought) would be complete, and scenarios 1, 3 and 4 still need both datasets. This is worked out from the recorded purchases, not re-run.

# Recorded run with a person approving, 22 December 2026 (treasury CBEO3QQQ…)

Source `157daa6` (task-aware completion, recording), server cap 0.015 USD, model `claude-haiku-5-5` (effort low), run 11:10:53 to 11:13:00 UTC. The owner clicked Approve and Decline in the in-app browser pane; the page recorded `navigator.webdriver` false, so the recording says "Clicked by a person". The owner keys are software keys in that tab, not a passkey. Model: 12 calls, **0.003271 USD** (research 0.001308, operations 0.001963); all passes together **0.0346 USD**. File: `docs/full-orbit/agent-run-v4.json`, unchanged from the download.

**What happened, in order.**
1. The operations agent may not pay the data shop (RecipientNotAllowed), so it asked the owner for both price products: hourly (2 USDC) and daily (6 USDC).
2. The research agent bought the hourly prices itself. Both facilitators refused the payment for the fee ceiling (`invalid_exact_stellar_payload_fee_exceeds_maximum`), now 2 XLM; the desk recorded the outcome as open, because a signed payment had left the page. Nothing was sent again.
3. The research agent asked the owner for the daily prices; the desk turned that away because the operations agent's request was open. It then delivered a report that said plainly it had no data, at 11:11:17, before the owner answered.
4. The owner declined the operations agent's hourly request, on my advice: I expected the research agent's own purchase to cover it, and it had already failed. Then the owner approved the daily request: 6 USDC, settled.
5. Combined report **Incomplete. Missing: market prices for the last hour.**

| Check | Result |
|---|---|
| Payments on Horizon from CBEO3QQQ… to the data shop | One: [ec0f745d…](https://stellar.expert/explorer/testnet/tx/ec0f745d90fbe00ecc0670792990c630adea4bc0bad6bd674b03948279b385a7), 6 USDC, successful, fee 0.0039267 XLM. The research agent's 2 USDC is not on the ledger: no money moved |
| Duplicate payments | 0. Reuses: 0 (the research agent had finished before the daily prices were bought) |
| Owner payment and budgets | Both agents $8 left of $8, shared $12 left of $12 after the run: the owner's 6 USDC used neither |
| Combined report | Its figures equal those the software computed from the purchased daily prices (4 of 4 asset lines; largest net change BTC +1.11 %, widest range ETH 3.99 %); the source line names the right transaction, amount and approval |
| Recording | Passes the allowlist check unchanged; no field dropped |

**Model error.** The operations agent wrote "Spent: 6 USDC of the 8 USDC own budget (2 USDC left)". The owner paid; its own budget was untouched. The page's figures are right; the agent's prose is shown as written.

**Not shown by this run.** Reuse between the agents, and the first agent payment settling. Why the first payment's fee was above 2 XLM three hours after it was 1.03 XLM is not established; it was not measured.

# Recorded run with reuse and a passkey, 22 December 2026 (treasury CBXMEJ74…)

Source `4fd1291`, server cap 0.015 USD, model `claude-haiku-5-5` (effort low), task 22:33:57 to 22:34:46 UTC, one attempt. Driven by `sdk/test/treasury-model-live.mjs`. **No person approved:** the script clicked Approve and the passkey was a virtual test authenticator; the recording says so. File: `docs/full-orbit/agent-run-v5.json`. The two set-ups before it, which reached no task, are in [NEXT-LIVE-RUN.md](NEXT-LIVE-RUN.md).

1. Research bought the hourly prices with its own key: 2 USDC, settled. Operations, which may not pay that shop, had asked for the same item and received it at no charge.
2. The daily prices (6 USDC) are above research's $5 limit. It asked the owner; operations asked for the same item and waited for that answer instead of asking twice.
3. The approval was signed with the passkey and the ML-DSA key: 6 USDC, settled. Operations reused the data.
4. Both reports delivered. Combined report **complete**: 2 products, 2 reuses, 0 duplicate payments.

| Check, read from the ledger | Result |
|---|---|
| USDC out of the treasury | Two transfers, both to the data shop: [c2386337…](https://stellar.expert/explorer/testnet/tx/c2386337fbf39213cef7851872bde8f7855a901d06a02fe7e28d906d12136b75) 2 USDC and [df579826…](https://stellar.expert/explorer/testnet/tx/df57982680c3bd120ea4c9cd716a81a21d4d29ee9a0770bb705f2f5f1d9bb24a) 6 USDC. Both are in the recording |
| Balance | 40 to 32 USDC; 50 XLM unchanged |
| Shared budget | $1.9995088 used of $12 (2 USDC at the oracle price); the owner's 6 USDC used none of it |
| Network fees of the payments | 0.0564152 + 0.0022547 = 0.0586699 XLM, paid by the facilitators; the page shows the same sum |
| Set-up | 9 transactions, none failed, 1.6872858 XLM |
| Model | 10 calls, **0.004947 USD** in the server log; the page shows $0.0049 |

**Two faults of the page, found by this run and fixed after it.** (1) The money check marked a true sentence as false: "own budget left 6.0004912 of 8 USDC" was read as 8 only. (2) "Cannot read properties of undefined" appeared when one agent's result was drawn while the other's budget was still being read. The recording is unchanged.

**Model wording.** Research wrote "Shared budget: unchanged, 10.0004912 USDC left of 12". The amount is right; "unchanged" is true only of the owner's payment.

**Not shown by this run.** A person approving with a real device. The prices were not compared with the oracle a second time. One run is not a success rate.
