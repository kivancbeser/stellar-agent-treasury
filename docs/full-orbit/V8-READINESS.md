# agent-policy v8: is it ready?

**Not yet. v7 stays the default.** v8 makes later payments much cheaper (726,206 to 22,037 stroops, [measured on testnet](../v030/BENCHMARKS.md) on 19 December; the price has risen since, see [V8-ECONOMICS.md](V8-ECONOMICS.md)), and everything in this version works without it.

| Gate | State | Evidence |
|---|---|---|
| Same answers as v7 | Pass, local | Random sequences in `contracts/agent-policy-compare` |
| Shared budget, replacement, stop, revoke, owner rights | Pass, local and testnet | `contracts/agent-policy-v8`, 30 checks on testnet on 19 December |
| Lost records never mean "nothing spent" | Pass, local | Payments stop with `HistoryUnavailable` |
| Payments in the same ledger | **Open**, local tests only | The five recorded contests ran on v7. Two v8 agents at the same moment were not tried on testnet |
| One shared budget has the same meaning | Pass, local | The same random sequences give the same decision and the same rest on v7 and v8. A removed agent's spending stays in the budget for 24 hours in both |
| Scanner and console know v8 | **Pass, new** | `scripts/test-policy-versions.mjs`, and a read of one live v8 account |
| An account never changes policy by itself | **Pass, new** | The address is fixed when the account is created |
| No silent second budget | **Pass, new, in the SDK only** | `addAgent` refuses while another known policy has agents or spending of the last 24 hours. A caller who does not use the SDK is not stopped |
| Window and records over a real day | **Partly** | `finish` ran on 21 December 2026, 19:42 to 19:43 UTC and passed on all four accounts ([record](measure-v8-day.json)): spending older than 24 hours left both budgets, a new payment counted, and replacing an agent did not reset the shared budget. `mid` and `observe` were **missed**, so nothing was measured between the start and 24 hours |
| Public x402.org facilitator | **Open, not possible at today's price** | Its limit is 50,000 stroops. The cheapest v8 payment is about 104,000 now. At the target price most later payments would fit |
| Affordable now | **Partly** | With records paid in advance every v8 payment stays under this shop's own 2 XLM limit; v7 does not. Set-up costs about 830 test XLM ([V8-ECONOMICS.md](V8-ECONOMICS.md)) |
| Contracts still live | **At risk** | v8 leaves the live state on 26 December, the account code and the ML-DSA verifier on 24 December |
| Independent review | **Open** | One AI review, no second person |

## What is still open, in order
1. Keep the shared contracts live, or nothing below can be tried. Needs approval and test XLM.
2. Two v8 agents for the last dollar in one ledger on testnet. Needs a new treasury.
3. A real window observation (`mid`, `observe`). Needs new payments and a day.
4. A second person reads the contract. An AI review does not count.
5. The public facilitator. Waits for a lower rent price.

An account with agents on v7 and v8 would have two budgets. The SDK refuses that; the contracts cannot see each other. This stays a limit of the design, not a gate that a test can close.

## Decision rule
Offer v8 for **new** accounts only when the two open measurements pass. Never move a v7 account. If they are not done by 26 December, v0.4.0 ships with v7.

## The measurement
Four throwaway accounts, two per version. `node scripts/measure-v8-day.mjs plan` prints every step and sends nothing.

| Command | When | Sends |
|---|---|---|
| `start` | Any time | 9 transactions per account |
| `mid` | 8 to 23 hours later | 1 per account |
| `finish` | 24 h 5 min after the last payment of `start` | 4 per account |

About 56 transactions. `start` sent 36 and cost 7.85 test XLM; the whole run should cost about 9.5. `finish` sent 16 and cost 3.14. On two accounts its first read failed with "Account not found" although both accounts exist; nothing had been sent, so the step ran again for those two, and the first error is kept in the record. Friendbot pays. The throwaway keys stay in `~/.hpq-measure/v8-day.json`, readable by the user only, outside the repository.

### Payments of different age
In the measurement above the payments of `start` are seconds apart, and the `mid` payment is made by the owner. So it shows the window and the separation of owner and agents, not two agent payments hours apart.

| Evidence | State |
|---|---|
| Contract test for v7 and v8: an agent pays at T0 and again at T0 + 3 h. At 24 h only the first leaves, own and shared rest are exact to the unit | Pass, local (`staggered_spends_expire_one_by_one_...`) |
| `measure-v8-day.mjs observe`: reads the four accounts while payments made seconds apart leave the window one by one. Sends nothing | **Missed** on 21 December. It can only be measured with new payments |
| `measure-stagger.mjs`: two more accounts, payments hours apart | `start` ran on 20 December ([record](measure-stagger.json)). `second` ran on 21 December, 19:47 to 19:50 UTC, after its planned window but while the T0 payments still counted. On both versions A was then refused with `AgentUnitLimitExceeded` and B with `PoolLimitExceeded`. `finish` ran at 20:37 UTC and **passed** on both: the T0 payment had left both budgets, the T1 payments still counted, A could pay exactly once more, then the same two refusals came back. 16 transactions, 4.01 test XLM. Limits of this result: one account per version, and the T1 payments were about 50 minutes old at the end, not hours |
