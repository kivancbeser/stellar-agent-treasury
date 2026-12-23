# Recorded two-agent run: how it works and how to record it

Status, 22 December 2026: implemented and tested locally. **Two two-agent recordings were made**; results in `LIVE-EVAL-SHARING.md`. The site plays the second, in the treasury's replay, the judge tour and the overview, `docs/full-orbit/agent-run-v5.json`: a **complete** run with an agent payment, a passkey approval and two reuses, in which a **test script with a virtual passkey** approved, not a person. The site serves it to the treasury's replay as `agent-run-2.json`; the playground keeps the v0.3 recording (`agent-run.json`, unchanged). The first, `docs/full-orbit/agent-run-v4.json`, stays in the repository: a person approved it with a software key, and it is **Incomplete** (the hourly prices were not bought, and no reuse happened).

## What a visitor sees
"Recorded replay" shows a recording in its own part of the page:
- When it was recorded (UTC), which model decided (`planner.name`, for example `Claude (claude-haiku-5-5)`), whether payments were real testnet transactions or simulated, who clicked Approve, the task and the budgets.
- The final result at once: the combined report, each agent's report with figure marks, and the costs. Nobody has to wait for the timeline.
- The timeline: Play, Pause, Restart, "Show every event now", speed 1×, 2× or 4×, and a progress bar ("12 of 40 events · 0:35 of 2:10 recorded time"). At 1× a recorded gap is shown at a quarter of its length, between 0.1 and 1.5 seconds.
- Purchases, reuses, owner approvals and settlements as timeline lines, with testnet transaction links, and a receipts table that fills as the timeline plays.
- Costs: products purchased, authorized reuses, payments made, duplicate payments, paid by each agent, paid on the owner's approval, network fees per agent (XLM), model cost per agent and in total (USD), own budget left per agent and shared budget left. USDC, XLM and model costs are not added together. "Payments avoided" appears only where a reuse replaced a payment the agent was itself allowed to make; a reuse by an agent that could not have paid is not counted as a saving.

## What the replay cannot do
It reads the site's recording (`agent-run-2.json`, or `agent-run.json` when there is none) and nothing else. It does not call the model service, a backend, the payment journal or the desk; it has no Approve, Decline, Settle or Offer button; it draws into `#tr-replay`, so a live run and its treasury stay as they were and are shown again when you switch back. Browser tests check this: no request to `/api/agent`, no POST and no other site while watching, playing, pausing, restarting and skipping.

## The file (`agent-run/2`)
Built field by field from an allowlist (`web/agent/recording.js`) and checked against the same allowlist when it is read: types, lengths, enumerations, at most 600 events within one hour and in time order, at most 1 MB. Unknown fields, unknown event types, Stellar secret seeds, API keys of the `sk-…-…` shape and bearer tokens are refused anywhere in the file. Keys, sessions, wallet state, the payment journal, signed authorizations and server settings are not in the allowlist. Text from the model or a merchant is shown as text.

Since 23 December 2026 a recording also holds the settings at the start (`meta.config`, with the source version and the budgets before the run) and the status of each item per agent. Older recordings do not have them and still play.

The owner field says who clicked Approve as far as the page can tell: `test-script` when the browser was automated (`navigator.webdriver` true), `person` otherwise, with a note that the page cannot prove who clicked and that the owner keys are software keys in that tab, not a passkey. `method` says how the approval was signed (`software-key` or `passkey`); for an automated browser the note adds that the passkey was a virtual test authenticator.

## Recording it: what is needed (needs approval)
1. Serve the site with a model: `AGENT_PROVIDER=claude AGENT_MODEL=claude-haiku-5-5 AGENT_DAY_USD=0.015 AGENT_RUNS_PER_HOUR=20 AGENT_MAX_TOKENS=3000 node scripts/serve-local.mjs 5192` (the server's own Claude credential, never the page).
2. Open the treasury, choose real testnet payments, create a new throwaway treasury.
3. Live AI, both agents, sharing on, task of scenario 5: "Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours."
4. Approve the one owner request (6 USDC, daily prices). Then "Save this run as a recording".
5. Check every transaction on Horizon, put the file in `docs/full-orbit/` under a new version number, change `scripts/build-site.mjs` to copy it, rebuild, run the browser tests, record the model runs in `model-runs.jsonl`.

**Expected model cost:** about 0.005 USD (scenario 5 on treasury E cost 0.0049 USD for both agents); server cap 0.015 USD.
**Testnet transactions:** the treasury set-up (Friendbot funding, then five steps: smart account with two owner keys, stop switch, 40 USDC from the testnet exchange, the two agents and their limits; the page lists each transaction), then the run's payments; on treasury E these were two: 2 USDC by the research agent and 6 USDC on the owner's approval. Test money only.
If the live run turns out differently (a refusal, an open outcome, a different purchase), the recording shows what happened; nothing is added or repaired.

## Scripted approval or a person approving
| | Test script clicks Approve | A person clicks Approve |
|---|---|---|
| What the replay says | "Clicked by a test script, not a person" | "Clicked by a person", with "the page cannot prove who clicked" |
| Repeatable | Yes: the same driver as the evaluation passes | Needs the owner at the screen for about five minutes |
| Proof | `navigator.webdriver` was true | Only the absence of automation; no passkey |
| What it shows a judge | The rules and the reuse | The same, plus the product as an owner would use it |

**Recommendation:** a person approving. The run is short, the approval is the step judges look for, and the label is then the true one for the product's intended use. Do it in an ordinary browser window, not one driven by a test tool, so the page records `person`. Use the scripted run only if no one can be at the screen; the replay will then say so plainly. The owner can choose a passkey or software keys at set-up. **Used now:** the scripted run (v5), because it is the complete one; a run approved by a person with a real passkey would replace it.
