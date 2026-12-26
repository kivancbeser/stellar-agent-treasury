# Use the budget from Claude Desktop or Claude Code

You ask in your own assistant. It can buy data within the limits you set, and it has to ask you for anything larger. You approve in your own terminal, not in the chat.

**What has been checked, 26 December 2026**

| Client | Checked | Not checked |
|---|---|---|
| Our scripted MCP client | Every tool and the whole story below, offline. On testnet on 21 December, with the five tools of that time | |
| Claude Code 2.1.358 | It starts the offline server and connects (`claude mcp list`: Connected, protocol 2025-11-25). No model was called | A conversation that uses the tools |
| Claude Desktop | One manual offline test by one person, with the version before `get_purchased_data` ([report](../../docs/full-orbit/MCP-DESKTOP-TEST.md)) | The version described here, and testnet |

## See it first: one command, offline
```bash
npm ci --prefix sdk --ignore-scripts
node integrations/mcp-budget/offline.mjs
```
A fixed script plays the client. No AI, no key, no network and no transaction. You see the offers, the budgets, one purchase, one refusal, the owner's approval and a report.

## Connect your own assistant, still offline
Node 20 or newer. These commands print settings with the paths of your computer. They change nothing.

**Claude Desktop**
1. `node integrations/mcp-budget/client-config.mjs desktop`
2. In Claude Desktop: **Settings > Developer > Edit Config**. Add the printed entry under `mcpServers` and keep the entries that are there. The file is `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and `%APPDATA%\Claude\claude_desktop_config.json` on Windows.
3. Quit the app completely and open it again.

**Claude Code**
1. `node integrations/mcp-budget/client-config.mjs code` prints a `claude mcp add` command. Run it in the folder you work in.
2. `claude mcp list` should say Connected. Inside Claude Code, `/mcp` lists the tools.
3. To undo it: `claude mcp remove hpq-budget-offline`.

Templates: [Claude Desktop](examples/claude_desktop_config.json), [Claude Code project file](examples/claude-code.mcp.json).

**Then ask:**

> Compare recent market movements across XLM, BTC, ETH and SOL. Purchase the data you need within your authorized budget. Ask me before making any exceptional purchase.

You do not have to type an address: the assistant finds what is for sale with `list_services`.

## Four different things
| You want to | The assistant uses | Costs money |
|---|---|---|
| Know what was bought before | `payment_history` | no |
| Read data that was bought before, also in an earlier conversation | `get_purchased_data` | no |
| Buy data within the limits | `pay` | **yes, every time**, also for the same data |
| Get something above the limits | `request_approval`, then your answer in the terminal | only if you approve |

The assistant is told to look at `payment_history` first. That is an instruction to a model, not a lock: `pay` still buys the same data twice if it is called twice, within the limits.

## Approve a request: your terminal, not the chat
```bash
node integrations/mcp-budget/offline.mjs pending         # what waits, with the agent's reason
node integrations/mcp-budget/offline.mjs approve <id>    # shows the exact payment; type yes
node integrations/mcp-budget/offline.mjs decline <id> "not needed"
```
Then tell the assistant: *"I answered the request."* It reads the answer with `approval_status`. A "yes" in the chat approves nothing, because no tool can approve.

Before you type yes, check the amount, the recipient and the address. The reason is the agent's own text. An approval pays once and changes no limit. A second approval of the same request is refused.

`offline.mjs reset` gives you full budgets again.

## Who can do what
| Part | Holds | Can | Cannot |
|---|---|---|---|
| The model | nothing | choose a tool and its arguments | see a key, change a limit, approve |
| The MCP client | nothing | start the server, ask you before a tool call | the same |
| `server.mjs` | the agent's restricted key and a fee payer | pay inside the limits, write a request | open the owner's file, change rules |
| You, with `owner.mjs` | the owner keys | approve one exact payment, stop agents | |
| Contracts on Stellar | the limits | refuse a payment above them, whoever sends it | know what the data is for |
| Shop and facilitator | neither key | state a price, settle a signed payment | take more than was signed |

**Use Claude Desktop for the main demonstration.** The guide describes local servers as the way it gets access to your files, so with only this server it has no tool that opens the owner's file or runs the owner's command. Other connectors or extensions you add can change that.

**Claude Code has a shell and can read files.** `approve` refuses an answer that is piped in, which stops the simple way around you. It does not stop a program that is allowed to do everything on your account. For testnet use with Claude Code, set up the treasury under another user account or on another computer, and copy only `agent.json` to the one where Claude Code runs. Do not start it with permission prompts switched off.

## The same on testnet
Real test transactions, no real money. **Set-up and every purchase write to the public testnet.**

```bash
npm ci --prefix x402 --ignore-scripts && node scripts/build-site.mjs
node scripts/serve-local.mjs 5191                                     # the shop, in its own terminal
E2E_TESTNET_WRITE=1 node integrations/mcp-budget/owner.mjs setup --shop http://127.0.0.1:5191
node integrations/mcp-budget/client-config.mjs desktop --testnet       # or: code --testnet
```
Approve with `owner.mjs pending` and `owner.mjs approve <id>`. Every paid result has a transaction and an explorer link.

## A demonstration of about three minutes
| Step | You | What should happen |
|---|---|---|
| 1 | Show `offline.mjs status` or `owner.mjs status` in the terminal | Limits and what is left, before |
| 2 | Paste the question above | The assistant calls `list_services` and `budget_status` |
| 3 | Allow the `pay` call | 2 USDC for the hourly prices, from the agent's budget |
| 4 | Wait | It asks for the daily prices, 6 USDC, with `request_approval`, and tells you the request id |
| 5 | Type "yes, approve it" in the chat | Nothing is paid. The assistant sends you to your terminal |
| 6 | `approve <id>` in the terminal, type yes | Paid once, outside the agents' budget |
| 7 | "I answered the request." | It reads the data and writes the report, with what was paid by whom |
| 8 | Show `status` again | The agent's budget went down by 2, not by 8 |

A model decides differently each time. It may skip a step or not ask for the daily prices. Do not repeat a run until it looks good without saying so.

**What to record as evidence:** the client and its version, the model, the date, the conversation, `calls.jsonl` (tools and results, no data or keys) and, on testnet, the transactions. Never show `~/.hpq-budget/agent.json` or `owner/`.

## Check: a new conversation can read old purchases
Offline, about three minutes. It needs an empty budget folder, and `offline.mjs reset` **deletes** the requests, purchases and call log of earlier tries. Copy the folder first if you want to keep them:
```bash
cp -R ~/.hpq-budget-offline ~/hpq-budget-offline-copy     # only if the folder exists
node integrations/mcp-budget/offline.mjs reset
```
Quit Claude Desktop completely and open it again, so that it starts the new version. The server should show **eight** tools.

**Conversation 1.** A new chat:
> Use the hpq-agent-budget-offline tools. Buy the hourly prices of XLM, BTC, ETH and SOL within your budget, and ask the owner for the 20-hour prices. Then stop and tell me the request id.

In your terminal: `offline.mjs pending`, then `offline.mjs approve <id>`. Note what `offline.mjs status` shows.

**Conversation 2.** Another new chat, not the same one:
> Use the hpq-agent-budget-offline tools. Earlier I had market data bought for XLM, BTC, ETH and SOL: one hour and about 20 hours. Find those purchases and compare the last hour with the 20 hours for each asset. Do not buy anything and do not ask for a new approval. If some data cannot be read, tell me the error code. End with what was paid from the agent's budget, what the owner paid, and what is left.

**It works if**
- the second chat calls `payment_history` and then `get_purchased_data` for both purchases, and neither `pay` nor `request_approval`;
- the report has figures for both periods: 2 USDC from the agent's budget, 6 USDC paid by the owner;
- `offline.mjs status` shows the same as before the second chat: $6 of $8, and $7 of $12 shared.

The call log shows which tools ran: `tail -n 8 ~/.hpq-budget-offline/calls.jsonl`. If the model reads the 20 hours with `approval_status`, that is right too. If it calls `pay`, decline the call in Claude Desktop and note it: that is a result as well.

## If it does not work
| You see | Cause | Do |
|---|---|---|
| The server is not listed in Claude Desktop | The app was not quit completely, or the JSON is not valid | Quit and reopen. Check commas and brackets |
| `spawn node ENOENT` | The app does not know your terminal's PATH | Use the absolute path that `client-config.mjs` prints. Print it again after a Node update |
| `Cannot find package '@stellar/stellar-sdk'` | The SDK's packages are missing | `npm ci --prefix sdk --ignore-scripts` |
| `not set up: No agent file` | The testnet server has no treasury yet | `owner.mjs setup`, or use the offline server |
| `can be read by other users` | File mode | The `chmod 600` command in the message |
| `priceList: none` in `list_services` | The shop is not running, or has no price list | Start `serve-local.mjs 5191` |
| `waiting for the owner` does not change | Offline and testnet use different folders | Approve with the command that belongs to your server |
| `Approving needs a person at a terminal` | The command was run by a program | Run it yourself in a terminal |
| `data-not-kept` | Bought with a version that kept no copy | It cannot be brought back. For a test: copy the folder, then `offline.mjs reset` |
| Seven tools instead of eight | Claude Desktop still runs the old version | Quit the app completely and open it again |
| `outcome: unknown` | The payment was signed and its result did not arrive | Do not pay again. Ask for `pay` later: the ledger is checked first |
| Refused although the price is small | The recipient is not approved, or a budget is used up | `blockedBy` says which |

Logs: Claude Desktop writes `~/Library/Logs/Claude/mcp*.log` on macOS. The server's own list of calls is `calls.jsonl` in `~/.hpq-budget-offline/` or `~/.hpq-budget/`.
Claude Code waits 30 seconds for a server to start (`MCP_TIMEOUT`) and limits a tool's answer to 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`). The answers here are far smaller.

## Limits
- One agent per server. Two assistants with two agent files share the on-chain budget. They do not share purchased data either. The offline server can show sharing ([rules](README.md#reading-a-purchase-again)).
- The offline server uses the SDK's model of the contract and saved prices of 20 December 2026. It proves the path, not the chain.
- Testnet only, not audited.

Sources: [Claude Code and MCP](https://code.claude.com/docs/en/mcp), [local servers in Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers) (its source on GitHub), read on 26 December 2026.
