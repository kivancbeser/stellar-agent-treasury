# Judge guide: Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.** Version v0.4.0-alpha.1. Testnet only, not audited. <!-- release -->

**Not online yet.** Start it as the [README](../README.md#try-it-in-two-minutes) shows, then open these links. <!-- local -->

## Two minutes
| Time | Open | You see |
|---|---|---|
| 0:00 | [First page](http://localhost:5191/) | What it does in one sentence, and a simulation: change the amount or the recipient and see which rule answers |
| 0:20 | [Judge tour](http://localhost:5191/#judge) | Seven steps: the last dollar, a shared task, buy once and reuse, an owner approval, the accounts, the transactions |
| 1:50 | [Step 7](http://localhost:5191/#judge/7) | Four transactions on a public explorer, and the way to all five races |

Nothing in the tour is live. Every step says what it is: recorded, decided by a model or by a script, approved by whom.

## If you have longer
| Open | What it shows | Kind |
|---|---|---|
| [The recorded run](http://localhost:5191/#treasury/replay) | Two agents, a real AI model, 2 USDC paid by an agent, 6 USDC with the owner's keys, two reuses, one report | Recorded. **A test script approved, with a virtual passkey. No person did** |
| [The race for the last dollar](http://localhost:5191/#treasury/races) | Five races, ten transactions | Recorded. A script made the requests |
| [Agent treasury](http://localhost:5191/#treasury) | Give both agents a task; approve or decline | Simulation without AI. Switch to testnet for real test payments |
| [Testnet playground](http://localhost:5191/#playground) | A throwaway treasury, attacks and their refusals | Live testnet transactions, from v0.3 |

A live AI model runs only on your own computer with your own credential ([how](full-orbit/MODEL-OPERATIONS.md)). A public copy of the site has none.

## Check the claims
- [Evidence map](full-orbit/EVIDENCE-MAP.md): each claim, its kind and its source.
- [What is new for Full Orbit, and what was submitted to Build Your Bridge](full-orbit/PROVENANCE.md). No contract was written or deployed for Full Orbit.
- `node scripts/check-races.mjs` reads the ten race transactions from the ledger. `node scripts/verify.mjs --clean` tests the commit in a temporary copy.

## What it does not do
- The contract does not know that the same item was bought before. The app does ([guarantees](full-orbit/GUARANTEES.md)).
- One recorded run is not a success rate.
- No users, no customers, no independent audit.

The guide of the earlier version: [v0.3](v030/JUDGE_GUIDE_v0.3.0.md).
