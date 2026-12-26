# Comparing runs with sharing on and off

There are two comparisons, and they must not be mixed:

| | What it is | Result |
|---|---|---|
| [Controlled simulation](#the-controlled-simulation) | The same fixed work done twice by software, with one switch changed | On the site, calculated when you open it |
| [Recorded runs](#comparing-recorded-runs) | Real runs of a model on testnet | **No comparable pair exists**, so there is no result |

## The controlled simulation
On the site: [Agent treasury, "What does sharing change?"](https://stellar-agent-treasury.vercel.app/#treasury/sharing). Code: `web/agent/sharing-lab.js`. Tests: `node --test scripts/test-sharing-lab.mjs`.

**Equal in both runs:** two agents, their limits ($5 per payment, $8 each, $12 together), two data sets, prices, seller, order of work, and an owner who approves every request. **Different:** the registry's `sharing` switch.

**How it runs.** Each agent looks at each data set, buys it if its limits allow that, and asks the owner if only the owner can. The steps go through the same desk, registry and contract model as the rest of the treasury page. No model decides, nothing is sent, and the page holds no result: every figure is added up from the simulated payments.

**With the settings the page opens with** (2 USDC and 6 USDC, one task):

| | Sharing on | Sharing off |
|---|---|---|
| Purchases | 2 | 4 |
| Repeated purchases | 0 | 2 |
| Spent | 8 USDC | 16 USDC |
| Paid by the owner | 6 USDC | 12 USDC |
| Owner approvals | 1 | 2 |
| Shared budget left (the owner's payments do not use it) | $10 of $12 | $8 of $12 |
| Agents with all their data | 2 of 2 | 2 of 2 |

**What it shows.** What repeated purchases would cost if two agents need the same data and neither checks what the other bought. That is an assumption, and it decides the result: the difference is exactly the price of the repeated purchases, so it follows from the set-up and is no discovery. Our recorded run with sharing on had two reuses; how often this happens in real work is not known. agents that need different data save nothing. The seller must allow reuse and the data must be newer than 15 minutes. The "Condition" menu switches either off, and the difference is then zero.

**What it does not show.** How often real agents need the same data, what a model would decide, or a saving in any recorded run. We publish no percentage.

## Comparing recorded runs
The tool is ready and tested offline.

```bash
node scripts/compare-runs.mjs <run a.json> <run b.json>
```

It reads two recordings and prints products, purchases, duplicates, spending by agents and by the owner, owner approvals, reuses, network fees, model cost, completeness and duration. A figure that was not recorded is "not recorded", never zero. It prints no percentage and names no cause.

## When two runs are comparable
Sharing differs, and all of these are recorded and equal: task, payments (testnet or simulated), prices, limits and recipients, budgets and balance at the start, exact source version, model. If one differs or is not known, the output says **NOT comparable** and why. Who approved, the treasury, the date and what the models asked for are always listed.

## Why the runs so far are not
The run with sharing off (23 December 2026, 09:05 UTC) had a coordination fault. The run with sharing on of the same day ([10:22 UTC](PASSKEY-SHARING-RUN-2026-12-23.md)) used corrected software and another treasury. The published run with sharing on (22 December 2026) was approved by a test script. The first and the published run did not record their source version or starting budgets. They stay in the record as separate observations.

## An experiment that could be reported
1. One committed version, without local changes. Same task, model, limits and prices.
2. A new treasury for every run, so that each starts with the same budgets and balance.
3. The order of on and off fixed in advance, and the number of runs too. At least three of each: the model decides differently from run to run.
4. Every run counts, also a failed or incomplete one. No run is repeated because of its result.
5. Reported: every run in a table, the range, the method and the limits. A cheaper run that misses data is not a saving.

What it could show is the cost of this task, at these prices, in this shop. It could not show what sharing saves in general. Each run needs its own approval for transactions and model cost.
