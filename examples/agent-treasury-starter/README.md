# Agent treasury starter

Two agents, one shared budget, one payment for the owner to decide. Node 20 or newer. No wallet, no API key, no network after the install.

```bash
npm ci --prefix ../../sdk --ignore-scripts
node index.mjs
```

Expected output:
```
1. Limits
   both agents together: $3 in 24 hours
   research: $1 per payment, $2 in 24 hours, approved payees: 1
   operations: $1 per payment, $2 in 24 hours, approved payees: 1
2. Allowed and blocked purchases
   research buys from its shop: paid. Shared budget left: $2
   research pays somebody else: refused, RecipientNotAllowed. Shared budget left: $2
   operations pays its provider: paid. Shared budget left: $1
3. Both ask for 1 USDC at the same time
   research: paid. Shared budget left: $0
   operations: refused, PoolLimitExceeded. Shared budget left: $0
4. The owner reviews the refused payment
   operations asks for 1 USDC to GAAE63…
   refused because: The payment would exceed the budget all agents share.
   can the owner approve it: yes
   the owner approves this one: paid. Shared budget left: $0
5. Financial summary
   paid by agents: 3 USDC, by the owner: 1 USDC, refused requests: 2
   balance: 20 USDC before, 16 now. Shared budget used: $3 of $3
   each payment counted once, the owner's outside the shared budget: yes
```
The decisions come from `simulateAgentPayment()`, the SDK's model of the contract. Nothing is sent and no transaction exists.

**Time from a clean copy:** 2.0 seconds of commands: copy 0.5 s, install 1.4 s with an empty npm cache, run 0.1 s. Measured once on 22 December 2026 on a Mac with Node 22.16 and a fast connection. It is machine time. No other person has tried the guide yet.

## Several agents that share purchases
```bash
node team.mjs
```
One agent buys, the other receives the same data without a payment, and a larger payment waits for the owner. No AI is called: the requests are written out where your model would make them. More: [DEVELOPERS.md](../../docs/full-orbit/DEVELOPERS.md).

## Your own limits
Copy `config.example.json` to `config.json` and change it. Amounts are text in USD. `sharedDailyUsd` is the budget of both agents together. There is no field for a key, and none belongs there.

## Where each step is
| Step | In `index.mjs` | With real contracts |
|---|---|---|
| Two agents and their limits | `config.json` | `session.addAgent(name, limits)` |
| A purchase, allowed or blocked | `treasury.pay(agent, …)` | `session.agentPay(ruleId, …)` |
| Why, and may the owner approve it | `agentRefusalAdvice(name)` | the same function |
| The owner's decision for one payment | `treasury.ownerPay(request)` | `session.requestApproval(…)`, then `session.approve(request)` |
| What is left | `treasury.snapshot()` | `readAgentState(…)` |

## On testnet
```bash
E2E_TESTNET_WRITE=1 node testnet.mjs
```
Makes a throwaway account with test XLM, adds two agents and sends requests to the real contracts. Keys live in memory only. It ran on 20 December 2026 ([links](../../docs/full-orbit/PROGRESS.md)). The testnet's storage price changes a lot: at a high price the same run can cost hundreds of test XLM instead of about one. `node scripts/contract-lifetimes.mjs` shows the current price ([details](../../docs/full-orbit/V8-ECONOMICS.md)).

## Who can do what
| Part | Can | Cannot |
|---|---|---|
| Your model | Name an item and give a reason | See a key, choose an amount or payee, change a limit |
| The agent's key | Pay approved recipients inside its limits | Pay more, pay others, change its own rule |
| The contract | Refuse any agent payment, whatever your code did | Judge whether a purchase makes sense |
| The emergency rule | Stop or revoke agents with one owner key | Pay, or start agents again |
| The owner, with both keys | Approve one exact payment, change rules, resume agents | |

An owner payment does not use the agents' budget and does not raise it. Testnet only, not audited.
