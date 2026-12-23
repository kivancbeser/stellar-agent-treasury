# Judge guide: Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.** Version v0.4.0-alpha.1. Testnet only, not audited. <!-- release -->

## Two minutes
| Time | Open | You see |
|---|---|---|
| 0:00 | [First page](https://stellar-agent-treasury.vercel.app/) | What it does in one sentence, and a simulation: change the amount or the recipient and see which rule answers |
| 0:20 | [Judge tour](https://stellar-agent-treasury.vercel.app/#judge) | Seven steps: the last dollar, a shared task, buy once and reuse, an owner approval, the accounts, the transactions |
| 1:50 | [Step 7](https://stellar-agent-treasury.vercel.app/#judge/7) | Four transactions on a public explorer, and the way to all five races |

Nothing in the tour is live. Every step says what it is: recorded, decided by a model or by a script, approved by whom.

## If you have longer
| Open | What it shows | Kind |
|---|---|---|
| [The recorded run](https://stellar-agent-treasury.vercel.app/#treasury/replay) | Two agents, a real AI model, 2 USDC paid by an agent, 6 USDC with the owner's keys, two reuses, one report | Recorded. A person approved, with a passkey; who that was cannot be proven. One agent's own report is incomplete, the combined one is complete |
| [The race for the last dollar](https://stellar-agent-treasury.vercel.app/#treasury/races) | Five races, ten transactions | Recorded. A script made the requests |
| [Agent treasury](https://stellar-agent-treasury.vercel.app/#treasury) | Give both agents a task; approve or decline | Simulation without AI. Switch to testnet for real test payments |
| [Testnet playground](https://stellar-agent-treasury.vercel.app/#playground) | A throwaway treasury, attacks and their refusals | Live testnet transactions, from v0.3 |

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
