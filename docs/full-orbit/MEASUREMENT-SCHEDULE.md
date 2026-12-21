# Schedule of the two testnet measurements

**What happened on 21 December:** `mid`, `observe` and the staggered `second` were not run in their windows. The primary `finish` ran at 19:42 UTC and passed. The staggered `second` ran late, at 19:47 UTC (v8) and 19:50 UTC (v7), so its payments are about 23 h 20 min younger than those of T0. The script limit for `second` was moved to 7 minutes before the first T0 payment turns 24 hours old. The v7 account first failed on a read, had sent nothing, and was run again. The staggered `finish` ran at 20:37 UTC and passed on both versions. XLM fell from 0.1179 to 0.1107 USD between T0 and the end (6.1 %), so later payments used slightly less of the USD budget; every refusal was still the expected one. The table below is the original plan.

Both run on throwaway testnet accounts with Friendbot funds. Their keys are in separate files under `~/.hpq-measure/` (mode 600), outside the repository. Nothing runs by itself: each step is started by hand. Times are 21 December 2026 unless noted; Malta is UTC+1.

| Step | Earliest | Latest | Recommended | Sends | Takes |
|---|---|---|---|---|---|
| Primary `mid` | 03:14:11 Malta, 02:14:11 UTC | 18:14:11 Malta, 17:14:11 UTC | 16:00 Malta, 15:00 UTC | 4 transactions | 1 to 2 min |
| Staggered `second` | 20 Dec 23:27:41 Malta, 22:27:41 UTC | 17:27:41 Malta, 16:27:41 UTC | 16:00 Malta, 15:00 UTC | 4 transactions, 4 refusals simulated only | about 2 min |
| Primary `observe` | start 19:01:26 Malta, 18:01:26 UTC | start by 19:11:26 Malta, 18:11:26 UTC | 19:05 Malta | nothing, reads only | until 19:14:41 Malta |
| Primary `finish` | 19:19:11 Malta, 18:19:11 UTC | no limit in the script; the agents expire on 23 December | 19:20 Malta | 16 transactions | 3 to 4 min |
| Staggered `finish` | 21:32:41 Malta, 20:32:41 UTC | T1 + 23 h 50 min (22 Dec 15:50 Malta if `second` ran at 16:00) | 21:35 Malta | 2 transactions, 4 refusals simulated only | 1 to 2 min |

```
16:00  cd ~/stellar-agent-treasury && E2E_TESTNET_WRITE=1 node scripts/measure-v8-day.mjs mid && E2E_TESTNET_WRITE=1 node scripts/measure-stagger.mjs second
19:05  cd ~/stellar-agent-treasury && node scripts/measure-v8-day.mjs observe && sleep 300 && E2E_TESTNET_WRITE=1 node scripts/measure-v8-day.mjs finish
21:35  cd ~/stellar-agent-treasury && E2E_TESTNET_WRITE=1 node scripts/measure-stagger.mjs finish
```
`node scripts/measure-v8-day.mjs status` and `node scripts/measure-stagger.mjs plan` read only and say what is due.

## Staggered measurement
T0 = 20 December 2026, 20:27:41 UTC (the later of the two accounts). Agent A pays 1 XLM at T0 and again at T1, agent B once at T1. Then A's own budget (2 payments, counted in units) and the shared budget (3.5 payments in USD at the T0 price) are full. At finish only the T0 payment has left the window: A may pay exactly once more, B is still refused by the shared budget. Budgets and the Reflector price are read from the chain before and after every step and stored in [measure-stagger.json](measure-stagger.json).

**Price.** The shared limit is fixed in USD at T0 (0.1179 USD per XLM). Each payment counts at the price of its moment. If XLM moves more than about 12% down or 16% up between T0 and a later step, the shared budget can give a different answer. The record then shows that answer with the prices that caused it.
