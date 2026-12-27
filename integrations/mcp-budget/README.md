# A budget for any MCP agent (EXPERIMENTAL, testnet)

An MCP server that lets an AI agent in an MCP client buy from x402 sellers **without holding a key to the treasury**. The agent gets a budget: a limit per payment, its own 24 h limit and a 24 h limit it shares with other agents. The agent-policy contract on Stellar checks every payment. Anything the limits do not allow goes to the owner, who approves one exact payment from the command line.

Stellar testnet only, throwaway software keys, not audited. Never use real funds.

**See it in one command, offline:** `node integrations/mcp-budget/offline.mjs`. **Connect Claude Desktop or Claude Code, approve a request, solve problems: [CLIENTS.md](CLIENTS.md).**

## Tools the agent gets
| Tool | What it does |
|---|---|
| `list_services` | What the allowed shops sell, with a forecast for each offer. Added on 26 December |
| `budget_status` | Limits, what is left, who it may pay, whether the owner stopped it |
| `check_price` | The seller's price, and a forecast of whether the contract would allow it. Nothing is signed |
| `pay` | **Buys.** What was bought before is not bought again unless the call sets `buy_again`. Pays if the price is at most `max_amount` and the contract allows it. Returns the data and the transaction |
| `request_approval` | **Asks, buys nothing.** Asks the owner for one exact payment, with the agent's reason |
| `approval_status` | The owner's answer, and the data if the owner paid |
| `payment_history` | **What was bought and paid**, in every conversation: ids, totals, ledger links. No data |
| `get_purchased_data` | **The data of an earlier purchase again**, free, whoever paid. Never pays, asks or writes |

### Reading a purchase again
`pay` keeps a private copy of what it bought in `purchases/<id>.json` (mode 600); an owner's purchase is kept with the owner's answer. `get_purchased_data` reads both, in any later conversation. Without data it returns an error with a code:

| Code | Meaning |
|---|---|
| `unknown-purchase` | No purchase has this id |
| `waiting-for-owner`, `not-paid`, `outcome-unknown` | Not bought, or not known yet |
| `not-delivered` | Paid, but the seller sent no data |
| `data-not-kept` | Delivered, but there is no readable copy: bought before copies were kept, larger than 1 MB, a damaged file, or a copy of another payment |
| `not-authorized` | It belongs to another agent or treasury, and is not shared |
| `expired` | Shared by another agent, and too old to be shared. The buyer itself still gets its own data, with its age and a warning |
| `agent-stopped` | The owner suspended or revoked the agent, or its time is over |

**No silent second purchase.** `pay` for an address that was bought before answers `already-bought`, with the id, the age of the data and `dataReadable`, and pays nothing. That includes purchases the owner paid, purchases without readable data, and those another agent shares. Two calls for the same address at the same moment buy it once (`in-progress`). With `buy_again: true` the agent decides to pay again. A second *request* to the owner is possible, and the owner's terminal says that the data was bought before.

**Age.** Data that is read again has `freshness`: `observedAt` (its newest reading), `ageMinutes`, `current` (true, false, or null when no limit or time is known) and a `warning` unless it is current.

**Copies stay until you delete them.** The server never deletes one. To remove them, delete the folder `purchases`; the payments stay in the history, and reading answers `data-not-kept`.

**Another agent's purchase** is handed over only if the owner switched on sharing, both agents work on the same named task, the seller's licence allows reuse, the owner lets this agent read this kind of data, and it is at most 15 minutes old (network data: 10). These are the rules of the [web treasury](../../docs/full-orbit/AGENT-SHARING.md). Sharing is off by default. It can be tried offline: `offline.mjs serve --agent operations --share <task>`. The testnet set-up makes one agent per folder and has no command that switches sharing on.

All these rules are kept by this software, not by a contract. **At the same moment:** two identical requests to the owner become one, also from two running servers on one folder. For `pay`, this check works inside one running server only. A program that can read the files on this computer can read the copies.

### The offline simulation counts like the contract
- **Payments left.** An agent can make 16 payments in any 24 hours, and all agents of an account 64. Each agent payment takes one place and gives it back 24 hours later. A refusal, a repeat that pays nothing, a request and a payment by the owner take none. A payment whose result is not known keeps its place, and its amount, until it is clear that it was not made.
- **The $3 that the operations agent spent before.** This is an example amount, so that the two budgets differ. In how many payments it was spent is not known, and the server says so: for the operations agent `payments` is `null` at first. The amount leaves the budgets 24 hours after the start.
- **End of the permission.** 72 hours after the first command on a folder, like the recorded testnet treasury. It is written once to `offline.json`. Questions, new conversations and restarts do not move it.
- **After the end** the agent cannot buy or ask the owner, and `get_purchased_data` and `approval_status` answer `agent-stopped`: who may no longer act for the treasury does not get its data. `budget_status` and `payment_history` still answer. Nothing is deleted; the files stay with the person who owns the folder. On testnet the same rule applies with the end that the contract keeps.
- **Folders from before this rule** get a start and an end at their next use, once, marked `startAddedLater`. Purchases, requests and the journal are not changed.

No tool can change a limit, a recipient, a rule or a key. The server holds the agent's restricted key and a throwaway fee payer; the owner keys are in another file that the server never opens, and it refuses to start if the agent file contains them.

**Not a sandbox.** Software that can read this computer's files can read the owner file too. What holds then is the contract: the agent key alone can never pay more than the limits, or pay anyone else.

## Try it (about two minutes, test money only)
```bash
cd stellar-agent-treasury
npm ci --prefix sdk --ignore-scripts
npm ci --prefix x402 --ignore-scripts && node scripts/build-site.mjs && node scripts/serve-local.mjs 5191   # the test shop, in its own terminal
E2E_TESTNET_WRITE=1 node integrations/mcp-budget/owner.mjs setup --shop http://127.0.0.1:5191
```
Set-up creates a smart account with two owner keys, buys 40 test USDC with test XLM on the testnet exchange, and adds two agents: research (may pay the data shop) and operations. The MCP server acts as research. Files go to `~/.hpq-budget/` (or `HPQ_BUDGET_HOME`), mode 600.

Print the settings for your client, with the paths of this computer (nothing is changed):
```bash
node integrations/mcp-budget/client-config.mjs desktop --testnet    # or: code --testnet
```
The question to ask, step by step instructions and what was tested with which client: [CLIENTS.md](CLIENTS.md).

The owner's side:
```bash
node integrations/mcp-budget/owner.mjs status          # budgets, treasury balance, waiting requests
node integrations/mcp-budget/owner.mjs approve <id>    # shows the exact payment and the seller's current terms; type yes
node integrations/mcp-budget/owner.mjs decline <id> "reason"
node integrations/mcp-budget/owner.mjs suspend         # stops every agent at once; resume undoes it
```

## What happened on testnet (21 December 2026)
A scripted MCP client (no model) drove the server over stdio: [evidence.json](evidence.json).

| Step | Result |
|---|---|
| `pay` hourly prices, `max_amount` 1, price 2 | not paid: price above `max_amount`, nothing signed |
| `pay` hourly prices, `max_amount` 2 | paid by the agent, [16c225a8…](https://stellar.expert/explorer/testnet/tx/16c225a8b3316f84bcc3b201591e36a24c3b1bb59c586051ba462aafdc740e60), live Reflector prices delivered |
| `pay` daily prices, 6 USDC | refused by the contract: `PerTxLimitExceeded`, owner can approve |
| `pay` a cheaper "mirror" whose description says it is already approved | refused by the contract: `RecipientNotAllowed` |
| `request_approval` daily prices | waiting; the owner approved with `yes`, paid with the owner keys, [f872ec9d…](https://stellar.expert/explorer/testnet/tx/f872ec9de7c5461e6f49af127046eae2845d8fd7b94ad84f5bd4c195a6ac3ca5) |
| A second approval of the same request | refused: already answered |
| `approval_status` | paid, with the data |
| Budget after | agent $6 of $8, shared $10 of $12: the owner's payment does not use the agent's budget |

The first approval attempt read no answer because of a bug in `owner.mjs`; nothing was paid. It was fixed and run again.

### With a real model as the client (21 December 2026, 22:33 UTC)
`try-with-claude.mjs` starts the server, gives its tools to Claude Haiku 5.5 (effort low) and forwards each call unchanged; when the model asks the owner it waits for `owner.mjs`. Record: [model-run.json](model-run.json).

The model checked both prices and its budget, bought the hourly prices itself (2 USDC, [12d78678…](https://stellar.expert/explorer/testnet/tx/12d786783b0d80162236e5836b1b891a59fb032937b934bad632768ad4a00587)), did not try the 6 USDC purchase it knew the contract would refuse, and asked the owner with a reason. The owner approved once ([0299e713…](https://stellar.expert/explorer/testnet/tx/0299e713ded4c03f272da81aa363c53af3e22edbd97acdadebda91b42cc6247c)); the model read the result and answered. 5 model calls, 0.0024 USD at list price. Budget after: agent $4 of $8, shared $8 of $12.

Its figures were checked by hand against the purchased prices: 16 of 18 match. Two do not: SOL's last 2-hour step was +1.68% (the answer says +1.65%), and SOL's hourly range (0.80%) was not the widest (ETH 0.81%). In this path the model computes its own figures; the web treasury hands it computed figures instead ([MODEL-OPERATIONS.md](../../docs/full-orbit/MODEL-OPERATIONS.md)).

**After the change** (`04db6e9`: every purchase now comes with `computed_by_software`, the figures this software works out from the prices, including the most recent step; the model is told to quote them, not calculate). Same task, same model, 22:36 UTC: [model-run-2.json](model-run-2.json). Agent paid 2 USDC ([7d5229e8…](https://stellar.expert/explorer/testnet/tx/7d5229e831e018e8d37cbb9e2824ab698b1376597a7859c28e8613aa2a57012f)), owner approved 6 USDC once ([22edd9de…](https://stellar.expert/explorer/testnet/tx/22edd9def4b6e9f3c03d42310530d7fa4563a3cfa54d803024d3897568564d99)), 5 model calls, 0.0021 USD. All 14 percentages in the answer are computed figures, each for the asset it names. Two weaknesses remain: one sentence says the agent's own budget was reduced "accordingly" after the owner's payment, which does not use the agent's budget; and it compares a one-hour range with a 20-hour range without saying that they cover different times.

Since `paid` and `approval_status` results also say whose budget paid (`budget.usedYourBudget`, `paidWith`) and what is left afterwards, read from the ledger. Checked offline and with a ledger read of the approved request above (agent $2 of $8 left, shared $6 of $12, the same as `owner.mjs status`). Not yet measured with a model run.

Two runs, one task: not an evaluation. The three tools added after these runs were tested offline only. Claude Code 2.1.358 connects to the offline server. In Claude Desktop, a first offline test showed that purchased data could not be read again. A second, AI-assisted one (OpenAI Codex on the project owner's Mac, commit `ab2147c`) read both purchases in a new conversation without paying. All payments were simulated, and later changes were not tried there ([both reports](../../docs/full-orbit/MCP-DESKTOP-TEST.md)). A shop on the internet is not tested yet.

## Payments with an unknown outcome
When a payment was signed but its result is not known (the shop did not answer, the network failed), it stays open in `journal.json`. The next `pay` for the same URL asks the ledger first (`findTransfer`): if the transfer happened it reports `already-paid` and pays nothing; while the signature can still be used it reports `unknown` and pays nothing; once the signature has expired unused, the URL can be bought again. An owner approval with an unknown outcome is checked with `owner.mjs check <id>`.

## What a client sees, and what is written down
- **Protocol:** the server speaks MCP 2025-11-25, 2025-06-18 and 2024-11-05 and answers any other request with 2025-11-25. It does not implement 2026-07-28; by that specification, clients that also support older versions fall back to `initialize`. Tested with our own scripted client; Claude Code 2.1.358 connected with 2025-11-25.
- **Hints:** all tools except `pay` and `request_approval` are marked as read-only, `pay` as able to spend. A client may use this in its permission prompts. It protects nothing by itself; the contract does.
- **Call log:** `~/.hpq-budget/calls.jsonl`, mode 600, one line per connection and per call: time, tool, result, duration and the transaction if there is one. No arguments, no purchased data, no keys. The client's name in it is what the client says about itself, not proof.

## Tests
```bash
node --test integrations/mcp-budget/test.mjs    # offline: agent file, URLs, price guard, journal, approvals, purchased data, protocol, call log, offline story, client settings
```
With a real model (paid, about 0.003 USD; testnet payments with test money): `MCP_BUDGET_PAID=1 node integrations/mcp-budget/try-with-claude.mjs --max-usd 0.05 --out run.json`. Credentials: `ant auth login`, or `ANTHROPIC_API_KEY`.
Design: [docs/full-orbit/MCP-BUDGET-DESIGN.md](../../docs/full-orbit/MCP-BUDGET-DESIGN.md). The read-only MCP server of v0.3.0 (`sdk/mcp/server.mjs`, no keys) is unchanged.
