# What to capture in the Claude Desktop test

For the Full Orbit submission and the video. The steps are in [CLIENTS.md](../../integrations/mcp-budget/CLIENTS.md#check-a-new-conversation-can-read-old-purchases). **Everything in this test is simulated.** Two tests were done before ([both reports](MCP-DESKTOP-TEST.md)); the second one worked, at `ab2147c`. Repeat it to have a recording, or to test a newer version. Earlier folders stay as they are.

## Before
- [ ] Commit: `git rev-parse HEAD`, and `git status --short` prints nothing
- [ ] Who or what operates the app: a person, or an AI assistant
- [ ] Claude Desktop version, the model chosen in the chat, macOS version, date and time with time zone
- [ ] Screenshot: the server with its **eight** tools
- [ ] `offline.mjs status`: $8 of $8, $9 of $12 shared, 16 payments left, when the permission ends, and the new folder

## First chat
- [ ] The whole prompt and answer, with the tool calls opened: tool, arguments, result
- [ ] The `pay` result: 2 USDC, `"simulation": "OFFLINE SIMULATION…"`
- [ ] The request id, and that the assistant stops and waits
- [ ] Terminal: `pending`, `approve <id>` with your typed "yes", `status` ($6 of $8, $7 of $12, 15 payments left). If a script answers instead of you, write that down

## Second chat, a new one
- [ ] That it is a new conversation: the empty chat before the prompt
- [ ] Whether the server ran on, or was restarted in between: `connection` in `calls.jsonl`
- [ ] `payment_history`, then `get_purchased_data` for both purchases, opened
- [ ] The final report: both periods, 2 USDC from the agent's budget, 6 USDC by the owner, "simulated", prices from 20 December 2026
- [ ] Whether `pay` or `request_approval` was called. If so, keep it: also a result that is not wanted counts
- [ ] `status` again: the same numbers as before this chat

## After
- [ ] Copy the test folder: `cp -R "$HPQ_BUDGET_OFFLINE_HOME" "$HPQ_BUDGET_OFFLINE_HOME-evidence"`. It has `calls.jsonl`, `journal.json`, `approvals/` and `purchases/`
- [ ] Both conversations as text or full-length screenshots
- [ ] Check every percentage of the report against `computed_by_software` in the tool results
- [ ] Write down every attempt, not only the best one

## Video, about 35 seconds
- [ ] Clip 1: prompt and the `pay` call. Clip 2: request, then the terminal with `approve`. Clip 3: new chat, reading without paying
- [ ] The label **OFFLINE SIMULATION, prices saved on 20 December 2026** in every clip
- [ ] Nothing private in the picture: other chats, email address, account menu, home folder name, other MCP servers

## What this test may be used to say
| Yes | No |
|---|---|
| "In Claude Desktop, one test, simulated payments", with who or what operated the app | "Works in Claude Desktop" without that |
| "A new conversation read earlier purchases without paying" | "Saved money", or any percentage |
| "Not allowed by the simulated limits" | "Rejected on-chain" |
| "The owner approved in a separate terminal" | "Secure", "production-ready" |
