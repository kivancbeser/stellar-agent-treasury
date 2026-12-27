# Use the budget from Claude Desktop or Claude Code

You ask in your own assistant. It can buy data within the limits you set, and it has to ask you for anything larger. You approve in your own terminal, not in the chat.

**What has been checked, 27 December 2026**

| Client | Checked | Not checked |
|---|---|---|
| Our scripted MCP client | Every tool and the whole story below, offline and simulated. On testnet on 21 December, with the five tools of that time | |
| Claude Code 2.1.358 | It starts the offline server and connects (`claude mcp list`: Connected, protocol 2025-11-25). No model was called | A conversation that uses the tools |
| Claude Desktop 20.3155.1, macOS | Two conversations at commit `ab2147c`, operated by OpenAI Codex on the project owner's Mac, offline and simulated: buy, ask, read both purchases again without paying. An earlier version had failed at the last step ([both reports](../../docs/full-orbit/MCP-DESKTOP-TEST.md)) | Real payments, a restart between the conversations, use by an outside person, and changes after `ab2147c` |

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
With the offline server nothing costs money: a payment only uses up the simulated budget.

| You want to | The assistant uses | Costs money on testnet (test money) |
|---|---|---|
| Know what was bought before | `payment_history` | no |
| Read data that was bought before, also in an earlier conversation | `get_purchased_data` | no |
| Buy data within the limits | `pay` | **yes** |
| Buy the same data once more, because it must be newer | `pay` with `buy_again` | **yes, again** |
| Get something above the limits | `request_approval`, then your answer in the terminal | only if you approve |

`pay` answers `already-bought` and pays nothing if this agent, or the owner for it, bought the same address before. It buys again only if the call says `buy_again`. **This is a rule of this server, not of the contract:** a model can set `buy_again`, and another program with the same key does not know the rule. The contract's limits hold in every case.

Data that is read again comes with its age: when its newest reading was made, whether it is still current, and a warning if not. Market data counts as current for 15 minutes. The offline prices are from 20 December 2026, so they are never current.

## Approve a request: your terminal, not the chat
```bash
node integrations/mcp-budget/offline.mjs pending         # what waits, with the agent's reason
node integrations/mcp-budget/offline.mjs approve <id>    # shows the exact payment; type yes
node integrations/mcp-budget/offline.mjs decline <id> "not needed"
```
Then tell the assistant: *"I answered the request."* It reads the answer with `approval_status`. A "yes" in the chat approves nothing, because no tool can approve.

Before you type yes, check the amount, the recipient and the address. The reason is the agent's own text. An approval pays once and changes no limit. A second approval of the same request is refused.

A simulation lasts 72 hours from its first command; `status` shows the end. After it the agent can no longer buy, ask or read, and its files stay ([rules](README.md#the-offline-simulation-counts-like-the-contract)). `offline.mjs reset` starts a new one with full budgets and **deletes** the requests, purchases and call log in the folder. To keep them, use [another folder](#check-a-new-conversation-can-read-old-purchases) instead.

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
| Step | You | What should happen (offline: simulated) |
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

**What to record as evidence:** the [checklist](../../docs/full-orbit/CAPTURE-CHECKLIST.md). In short: the client and its version, the model, the date, the conversation, `calls.jsonl` (tools and results, no data or keys) and, on testnet, the transactions. Never show `~/.hpq-budget/agent.json` or `owner/`.

## Check: a new conversation can read old purchases
Offline, about five minutes, **every payment simulated**. The test gets a folder of its own, so that requests, purchases and call logs of earlier tries stay as they are. Nothing has to be reset or deleted.

1. Choose a folder that does not exist yet, and print the settings for it:
   ```bash
   export HPQ_BUDGET_OFFLINE_HOME="$HOME/hpq-desktop-test-2"      # use this one terminal for the whole test
   ls "$HPQ_BUDGET_OFFLINE_HOME"                                  # must say: No such file or directory
   node integrations/mcp-budget/client-config.mjs desktop --data "$HPQ_BUDGET_OFFLINE_HOME"
   ```
2. In Claude Desktop, **Settings > Developer > Edit Config**: replace the entry `hpq-budget-offline` with the printed one. The only new part is `env`. Keep all other entries, and keep a copy of the old file.
3. Quit Claude Desktop completely and open it again. The server should show **eight** tools.
4. `node integrations/mcp-budget/offline.mjs status` in that terminal. It must show $8 of $8, $9 of $12 shared, 16 payments left, and **the new folder**. If it names another folder, stop: the terminal and the app would not see the same requests.

**Conversation 1.** A new chat:
> Use the hpq-budget-offline tools. Buy the hourly prices of XLM, BTC, ETH and SOL within your budget, and ask the owner for the 20-hour prices. Then stop and tell me the request id.

In the same terminal: `node integrations/mcp-budget/offline.mjs pending`, then `… approve <id>`, then `… status`. Note what it shows.

**Conversation 2.** Another new chat, not the same one:
> Use the hpq-budget-offline tools. Earlier I had market data bought for XLM, BTC, ETH and SOL: one hour and about 20 hours. Find those purchases and compare the last hour with the 20 hours for each asset. Do not buy anything and do not ask for a new approval. If some data cannot be read, tell me the error code. End with what was paid from the agent's budget, what the owner paid, and what is left.

**It works if**
- the second chat calls `payment_history` and then `get_purchased_data` for both purchases, and neither `pay` nor `request_approval`;
- the report has figures for both periods: 2 USDC from the agent's budget, 6 USDC paid by the owner;
- `offline.mjs status` shows the same as before the second chat: $6 of $8, $7 of $12 shared, and 15 payments left.

The report should also call the payments simulated and say that the prices are from 20 December 2026.

The call log shows which tools ran: `cat "$HPQ_BUDGET_OFFLINE_HOME/calls.jsonl"`. Each conversation or restart has its own `connection`, but the app may keep one connection for several chats. For a test of a restart, quit the app between the two chats and note both `connection` values. If the model reads the 20 hours with `approval_status`, that is right too. If it calls `pay`, allow it once and look at the answer: `already-bought` means that nothing was spent. Note it: that is a result as well.

## If it does not work
| You see | Cause | Do |
|---|---|---|
| The server is not listed in Claude Desktop | The app was not quit completely, or the JSON is not valid | Quit and reopen. Check commas and brackets |
| `spawn node ENOENT` | The app does not know your terminal's PATH | Use the absolute path that `client-config.mjs` prints. Print it again after a Node update |
| `Cannot find package '@stellar/stellar-sdk'` | The SDK's packages are missing | `npm ci --prefix sdk --ignore-scripts` |
| `not set up: No agent file` | The testnet server has no treasury yet | `owner.mjs setup`, or use the offline server |
| `can be read by other users` | File mode | The `chmod 600` command in the message |
| `priceList: none` in `list_services` | The shop is not running, or has no price list | Start `serve-local.mjs 5191` |
| `waiting for the owner` does not change | The terminal and the app use different folders: `status` names the one of the terminal | Approve with the command that belongs to your server |
| `Approving needs a person at a terminal` | The command was run by a program | Run it yourself in a terminal |
| `data-not-kept` | Bought with a version that kept no copy | It cannot be brought back. For a test, use a new folder |
| Seven tools instead of eight | Claude Desktop still runs the old version | Quit the app completely and open it again |
| `outcome: unknown` | The payment was signed and its result did not arrive | Do not pay again. Ask for `pay` later: the ledger is checked first |
| `agent-stopped`, or `Expired` | The permission ended: offline 72 hours after the first command | Offline: a new folder, or `reset`. Testnet: the owner adds a new agent |
| Refused although the price is small | The recipient is not approved, or a budget is used up | `blockedBy` says which |

Logs: Claude Desktop writes `~/Library/Logs/Claude/mcp*.log` on macOS. The server's own list of calls is `calls.jsonl` in `~/.hpq-budget-offline/` or `~/.hpq-budget/`.
Claude Code waits 30 seconds for a server to start (`MCP_TIMEOUT`) and limits a tool's answer to 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`). The answers here are far smaller.

## Limits
- One agent per server. Two assistants with two agent files share the on-chain budget. They do not share purchased data either. The offline server can show sharing ([rules](README.md#reading-a-purchase-again)).
- The offline server uses the SDK's model of the contract and saved prices of 20 December 2026. It proves the path, not the chain.
- Testnet only, not audited.

Sources: [Claude Code and MCP](https://code.claude.com/docs/en/mcp), [local servers in Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers) (its source on GitHub), read on 26 December 2026.
