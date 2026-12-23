# Comparing runs with sharing on and off

Status: the tool is ready and tested offline. **No comparable pair of runs exists**, so there is no result, and nothing about it is shown on the site.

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
