# Judge guide: Stellar Agent Treasury

**One treasury. Multiple AI agents. One enforceable budget.** Version v0.4.0-alpha.4. Testnet only, not audited. <!-- release -->

## Two minutes
| Time | Open | You see |
|---|---|---|
| 0:00 | [First page](https://stellar-agent-treasury.vercel.app/) | What it does in one sentence. Press "Watch last-dollar race replay": two agents, one dollar, one winner. Below it: where the money of the recorded run went |
| 0:20 | [Judge tour](https://stellar-agent-treasury.vercel.app/#judge) | Seven steps: the last dollar, a shared task, buy once and reuse, an owner approval, the accounts, the transactions |
| 1:50 | [Step 7](https://stellar-agent-treasury.vercel.app/#judge/7) | Four transactions on a public explorer, and the way to all five races |

Every demonstration on the site carries one of three badges. **LIVE TESTNET**: real test transactions, made with throwaway keys in your browser or, on the passkey pages, your passkey. **RECORDED REPLAY**: it happened earlier, with its date. **SIMULATION**: only in the page.

Nothing in the tour is live. Every step says what it is: recorded, decided by a model or by a script, approved by whom.

## If you have longer
| Open | What it shows | Kind |
|---|---|---|
| [The recorded run](https://stellar-agent-treasury.vercel.app/#treasury/replay) | Two agents, a real AI model, 2 USDC paid by an agent, 6 USDC with the owner's keys, two reuses, one report | Recorded. A person approved, with a passkey; who that was cannot be proven. One agent's own report is incomplete, the combined one is complete |
| [The race for the last dollar](https://stellar-agent-treasury.vercel.app/#treasury/races) | Five races, ten transactions | Recorded. A script made the requests |
| [Agent treasury](https://stellar-agent-treasury.vercel.app/#treasury) | Give both agents a task; approve or decline | Simulation without AI. Switch to testnet for real test payments |
| [Testnet playground](https://stellar-agent-treasury.vercel.app/#playground) | A throwaway treasury, attacks and their refusals | Live testnet transactions, from v0.3 |
| [What sharing changes](https://stellar-agent-treasury.vercel.app/#treasury/sharing) | The same work with and without reuse, with prices you can change | Simulation, calculated in the page |
| [Your own limits](https://stellar-agent-treasury.vercel.app/#developers/policy) | Two agents, a shared budget, the answer to a payment, and code to copy | Simulation. The code is tested against the SDK |
| [Who can authorize what](https://stellar-agent-treasury.vercel.app/#about/coverage) | What the post-quantum key protects and what it does not | Overview |

**From a clone, one command, offline:** `npm ci --prefix sdk --ignore-scripts && node integrations/mcp-budget/offline.mjs`. An MCP client finds offers, pays inside its limits, is refused, asks the owner and reports. A script plays the client and the owner. To connect Claude Desktop or Claude Code: [CLIENTS.md](../integrations/mcp-budget/CLIENTS.md). What was seen in Claude Desktop, with simulated payments: [two tests](full-orbit/MCP-DESKTOP-TEST.md).

A live AI model runs only on your own computer with your own credential ([how](full-orbit/MODEL-OPERATIONS.md)). A public copy of the site has none.

## Check the claims
- [Evidence map](full-orbit/EVIDENCE-MAP.md): each claim, its kind and its source.
- [What is new for Full Orbit, and what was submitted to Build Your Bridge](full-orbit/PROVENANCE.md). No contract was written or deployed for Full Orbit.
- [Contract addresses and the main transactions](../README.md#deployed-testnet-contracts--proof-transactions), and [every offline command](../README.md#how-to-run-local--offline-verification).
- `node scripts/check-races.mjs` reads the ten race transactions from the ledger, until about 27 December. `npm ci --prefix scripts --ignore-scripts && node --test scripts/test-races.mjs` checks the saved ones. Only the install needs a network. `node scripts/verify.mjs --clean` tests the commit in a temporary copy.

## What it does not do
- The contract does not know that the same item was bought before. The app does ([guarantees](full-orbit/GUARANTEES.md)).
- Two copies of the budget MCP server running at once could pay twice for the same item. The limits still hold.
- One recorded run is not a success rate.
- No users, no customers, no independent audit.

The guide of the earlier version: [v0.3](v030/JUDGE_GUIDE_v0.3.0.md).
