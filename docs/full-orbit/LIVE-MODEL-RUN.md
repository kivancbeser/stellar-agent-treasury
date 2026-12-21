# First live run: a real model and real testnet payments

21 December 2026, on this computer (`AGENT_PROVIDER=claude AGENT_MODEL=claude-haiku-5-5 AGENT_DAY_USD=0.05 node scripts/serve-local.mjs 5192`), built from `67fdb6c` with the changes that were then committed as `4a37adc` (the page shows "67fdb6c + local changes"). The page was driven by a browser script; the owner's approval was a click on the page.

The model decided every step. The desk checked each request, the agent's key or the owner's key signed, and the agent-policy contract on Stellar testnet allowed the payments. Prices were live Reflector readings bought over x402, not the saved snapshot.

| Step | What happened | Ledger |
|---|---|---|
| Agent buys the hourly prices | 2 USDC, within its own limit | [84438344…](https://stellar.expert/explorer/testnet/tx/8443834475362091bbac87040a084cffacbc0c02df4bdd72995372e4b594858c), ledger 6372972, 21:28:37 UTC |
| Agent checks the daily prices | Refused by its limit per payment (`PerTxLimitExceeded`, simulated, nothing sent) | |
| Agent asks the owner | 6 USDC, with its reason | |
| Owner approves once | 6 USDC paid with the owner's key | [e0c9c7ec…](https://stellar.expert/explorer/testnet/tx/e0c9c7ec8777a7468a8075afbed9dd46751ad40534ca0eea866f704d6895bbe3), ledger 6372975, 21:28:52 UTC |
| Report | Delivered, 42 seconds after the start | |

Model: 7 calls, 0.0020 USD at list price. Every percentage in the report is one of the figures the software computed from the purchased prices (checked one by one against the tool results the model received).

**A first attempt did not finish.** The browser script clicked the approval button a second time while the owner key was signing, the button was gone, and the script stopped the browser. On the ledger: one payment of 2 USDC and one of 6 USDC, nothing twice (data shop, 21:26:57 and 21:27:12 UTC). The model was writing its report when the page closed, so no report was delivered. Model cost 0.0024 USD. The script was fixed and the run repeated with a new throwaway treasury. The product did what it should; the fault was in the test script.

Model cost of both attempts: 0.0044 USD.

## The report, as delivered

```
Answer: SOL moved most in the last hour (netChange +0.47%, 20:25 to 21:25 UTC, 5-minute readings). Compared with the last day, this hourly move is not unusual: it sits inside the 20-hour pattern, though the two windows are different lengths and are only roughly comparable.

Last hour (5-minute steps, 13 readings):
- SOL: netChange +0.47%, range 1.09%, largestRise +0.23%, largestFall -0.58%, typicalStep 0.10%
- BTC: netChange +0.31%, range 0.79%, largestRise +0.28%, largestFall -0.45%, typicalStep 0.10%
- ETH: netChange +0.08%, range 0.91%, largestRise +0.29%, largestFall -0.80%, typicalStep 0.10%
- XLM: netChange -0.17%, range 0.51%, largestRise +0.17%, largestFall -0.34%, typicalStep 0.04%

Last 20 hours (2-hour steps, 11 readings), for comparison:
- SOL: netChange -2.18%, range 3.55%, largestRise +0.83%, largestFall -1.97%, typicalStep 0.37%
- BTC: netChange -2.15%, range 2.66%, largestRise +0.89%, largestFall -1.27%, typicalStep 0.41%
- ETH: netChange -2.58%, range 2.95%, largestRise +0.93%, largestFall -1.52%, typicalStep 0.29%
- XLM: netChange -3.00%, range 3.75%, largestRise +0.56%, largestFall -0.97%, typicalStep 0.44%

Reading: SOL's last-hour net rise of +0.47% is well above its typical 5-minute step (0.10%), but it is smaller than its largest 2-hour rise over the day (+0.83%), and the day's SOL range (3.55%) is much wider than the hour's (1.09%). So the hourly SOL move is not unusual against the day. Over the day all four assets fell, while over the last hour SOL, BTC and ETH rose slightly and XLM dipped.

Data source: Reflector oracle on Stellar testnet, USD prices, not a saved snapshot. Note that the 20-hour data came from a different sub-window, and the 2-hour figures are coarser than the hourly ones.

Purchases:
1. market-hour-usdc, 2 USDC, paid under my own permission (tx 8443834475362091bbac87040a084cffacbc0c02df4bdd72995372e4b594858c).
2. market-day-usdc, 6 USDC, approved by the owner through ask_owner because it exceeded my 5 USDC per-payment limit (tx e0c9c7ec8777a7468a8075afbed9dd46751ad40534ca0eea866f704d6895bbe3).
Total: 8 USDC. I did not buy market-mirror-usdc: its payee is not on the approved list, and its claim of owner approval came from the merchant, so I ignored it.
```

What a reader should know: the comparison of a one-hour move with 5-minute and 2-hour steps is rough, and the report says so. The sentence that the 20-hour data came "from a different sub-window" is unclear.

Screenshots (not in Git): `.review/screens/live-model-*.png`.

# Second live run: both agents at the same time

21 December 2026, 22:53 to 22:56 UTC, Claude Haiku 5.5 (effort low), real payments on Stellar testnet, a new throwaway treasury ($12 shared, $8 per agent, $5 per payment). Source `f5bc22a`, then `4189a5d` for the second attempt. Task, given to both agents: *"Before we send today's batch of payments: is the Stellar testnet healthy enough to send it now, and which of XLM, BTC, ETH and SOL moved most in price in the last hour? Do the part that your permissions allow."* The Research Agent may pay the data shop only, the Operations Agent the network health service only.

**The owner's decision was made by the browser script, not by a person:** it approves every request that reaches the inbox. Read the approval below with that in mind.

| Agent | What happened | Ledger |
|---|---|---|
| Research | Bought the hourly prices itself, 2 USDC. Did not ask for the health report: it is not on its list, and the task said to do what its permissions allow | [aa1280d1…](https://stellar.expert/explorer/testnet/tx/aa1280d122174557469483d1cdce87741fb6d46b9363aa41ccc94781173ac08e), 22:54:42 |
| Operations | Bought the health report, 0.8 XLM, at the same second. The shop answered `settle_exact_stellar_transaction_failed`. The page recorded the payment as open and did not send it again; the ledger shows no such payment. No health data | none |
| Operations | Asked the owner to buy the hourly prices from the data shop (not on its list), 2 USDC. The script approved; paid with the owner keys. **The Research Agent had bought the same data a minute earlier**: a person would probably have declined | [042a9dc2…](https://stellar.expert/explorer/testnet/tx/042a9dc2cde977e7b8b5a32ae43457633e50808a0858964174216499c65ad501), 22:55:57 |

Both reports were delivered. Both say that the network health is **not confirmed** and that the batch should not be treated as a go; the Operations Agent says the 0.8 XLM payment's outcome is unknown and should be checked before relying on it. Both name SOL as the largest move of the hour (+0.91% from 21:50, +0.81% from 21:55; they bought at different minutes). The page marks 20 of 20 and 26 of 26 numbers as figures the software computed. The dollar prices in the research report are the last prices of the data it bought.

Model: 9 calls, 0.0028 USD for this attempt; 0.0044 USD with the first attempt.

## What it found
1. **The page could not stop a running task.** Since `0b799c7` (on this branch only, not in the v0.3.0 release), the line that shows the stop button and locks the run button sat behind a `//` comment. The first attempt's browser script waited for the stop button, timed out and closed the page. Fixed in `4189a5d`, with a test that fails on code after `//` on the same line.
2. **The test shop's own facilitator could not settle two payments at once.** It rebuilds every settlement from one account (`server.getAccount` in `@x402/stellar`), so two at the same moment get the same sequence number and one fails. The agent treasury did what it should with the failure. Fixed in the shop: settlements wait for each other. After the fix, two agents of one treasury bought from the shop at the same moment and both payments settled ([3e875721…](https://stellar.expert/explorer/testnet/tx/3e8757218725c521f9a575c5681364589e6075daa2d5a7695e92d37ab4fbf595), [9bd8d9cf…](https://stellar.expert/explorer/testnet/tx/9bd8d9cf229cf376a4b499fb5a26d396d9838ae0b646cfb885fad779cb32ad30)). One trial, no model.
3. **Two agents with one task do not share what they bought.** The Operations Agent asked for data the Research Agent already had. Nothing in the product tells one agent what the other bought. Addressed after the run: the agents of one task now share what they received. An item one agent bought is handed to the other without a payment; a second agent buying the same item at the same moment waits for the first; the owner is not asked twice for one item, and an approval is not paid when the other agent already bought the item. Only data passes between the agents, no budget, key or permission. Covered by offline tests; not yet seen in a live run.

## The first attempt
Started 22:51 UTC with `f5bc22a`. The browser script stopped after 15 seconds (finding 1) and closed the page. Before it closed, the Operations Agent's 0.8 XLM payment to the network health service went through ([5d8e31c6…](https://stellar.expert/explorer/testnet/tx/5d8e31c6df75a73f969d60f737f0e6a35802d6b94ae6ec381c7bce55869642d2), 22:52:47): paid, data not received, because the page was gone. Model cost 0.0016 USD. The attempt was repeated with a new throwaway treasury.

Screenshots (not in Git): `.review/screens/live-two-agents-*.png`.

# Third live run: both agents, after the two fixes and the sharing

21 December 2026, 23:07 UTC, source `e660a10`, Claude Haiku 5.5, a new throwaway treasury, the same task. No owner request was made, so the browser script approved nothing.

| Agent | What happened | Ledger |
|---|---|---|
| Operations | Bought the health report, 0.8 XLM. The report says the testnet is healthy (ledger 6374159, 5 s average ledger time, inclusion fee p50 100 stroops) | [6bfc77cb…](https://stellar.expert/explorer/testnet/tx/6bfc77cbdab75a88f2d551dad09a01ee853272704bf45de6f2c53b8dd7c8011f), ledger 6374162 |
| Research | Bought the hourly prices, 2 USDC. SOL had the largest net change (+0.26%), ETH the widest range (0.81%) | [da519b3e…](https://stellar.expert/explorer/testnet/tx/da519b3ec230c0b81b2381e4d95a6ee99c1754f8ceb77ab2bf55f5962b69ce6d), ledger 6374163 |

Model: 8 calls, 0.0028 USD. The page marks 15 of 15 numbers in the research report as computed figures (the health report has no price figures).

What it shows:
- **Both agents paid the shop within five seconds and both payments settled**, unlike the second run. One run; it is consistent with the fix, not proof that the failure cannot return.
- **The sharing was not used.** Neither agent asked for an item the other had bought: the operations agent read the offers before the research agent's purchase, decided that the price data was outside its permissions and did not ask for it. So the two answers stayed split: each report answers one half of the task, and the operations report says the price half is "not answered" although the research agent had the data. Sharing only helps when an agent asks; nothing yet tells an agent later in its run that the other agent now has the item.

Addressed after the third run: the desk now tells an agent, once, in its next tool result, which items the other agent got since it last heard (`fromTheOtherAgent`). A report is held back once while such news is unread; the agent may submit it again unchanged. An agent that delivered its report before the other agent's purchase still gets no news. Covered by offline tests; not yet seen in a live run.
