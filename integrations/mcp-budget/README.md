# A budget for any MCP agent (EXPERIMENTAL, testnet)

An MCP server that lets an AI agent in Claude Desktop, Claude Code or any other MCP client buy from x402 sellers **without holding a key to the treasury**. The agent gets a budget: a limit per payment, its own 24 h limit and a 24 h limit it shares with other agents. The agent-policy contract on Stellar checks every payment. Anything the limits do not allow goes to the owner, who approves one exact payment from the command line.

Stellar testnet only, throwaway software keys, not audited. Never use real funds.

## Tools the agent gets
| Tool | What it does |
|---|---|
| `budget_status` | Limits, what is left, who it may pay, whether the owner stopped it |
| `check_price` | The seller's price, and a forecast of whether the contract would allow it. Nothing is signed |
| `pay` | Pays if the price is at most `max_amount` and the contract allows it. Returns the data and the transaction |
| `request_approval` | Asks the owner for one exact payment, with the agent's reason |
| `approval_status` | The owner's answer, and the data if the owner paid |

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

Add the server to Claude Code (you run this yourself; nothing here changes your configuration):
```bash
claude mcp add hpq-budget -- node /ABSOLUTE/PATH/stellar-agent-treasury/integrations/mcp-budget/server.mjs
```
Or in Claude Desktop's `claude_desktop_config.json`, under `mcpServers`:
```json
{ "hpq-budget": { "command": "node", "args": ["/ABSOLUTE/PATH/stellar-agent-treasury/integrations/mcp-budget/server.mjs"] } }
```
Then ask the agent, for example: *"Which of XLM, BTC, ETH and SOL moved most in the last hour? Prices are sold at http://127.0.0.1:5191/api/x402?item=market-hour-usdc, and the last day at ...?item=market-day-usdc."*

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

Not tested yet: a model as the client, Claude Desktop or Claude Code as the client, a shop on the internet.

## Payments with an unknown outcome
When a payment was signed but its result is not known (the shop did not answer, the network failed), it stays open in `journal.json`. The next `pay` for the same URL asks the ledger first (`findTransfer`): if the transfer happened it reports `already-paid` and pays nothing; while the signature can still be used it reports `unknown` and pays nothing; once the signature has expired unused, the URL can be bought again. An owner approval with an unknown outcome is checked with `owner.mjs check <id>`.

## Tests
```bash
node --test integrations/mcp-budget/test.mjs    # offline: agent file, URLs, price guard, journal, approvals, MCP protocol
```
Design: [docs/full-orbit/MCP-BUDGET-DESIGN.md](../../docs/full-orbit/MCP-BUDGET-DESIGN.md). The read-only MCP server of v0.3.0 (`sdk/mcp/server.mjs`, no keys) is unchanged.
