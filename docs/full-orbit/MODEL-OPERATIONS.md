# Running the live model

The live model is **off** unless `AGENT_PROVIDER=claude` is set. A credential alone starts nothing. The first real run was on 21 December 2026 ([every run is recorded](model-runs.jsonl)).

## What it needs
1. `npm ci --prefix agent --ignore-scripts`. It installs `@anthropic-ai/sdk` 1.23.0 (Apache-2.0, pinned, published with npm provenance from Anthropic's repository).
2. A credential. On your own machine: `ant auth login`, or an API key in the environment. On a host: an API key in the host's secret store. Never in the repository or in anything under `web/`.
3. A workspace of its own in the Claude Console with a **monthly spend limit**. This is the only hard limit. The limits below count per server process, and a serverless host may run several.

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `AGENT_PROVIDER` | off | `claude`, or `script` for tests |
| `AGENT_MODEL` | `claude-haiku-5-5` | A model without a known price is refused |
| `AGENT_EFFORT` | `low` | `low`, `medium` or `high` |
| `AGENT_MAX_TOKENS` | 6000 | Per turn, including thinking |
| `AGENT_TIMEOUT_MS` | 50000 | Per turn. No automatic retry |
| `AGENT_MAX_TURNS`, `AGENT_MAX_RUN_MS` | 14, 300000 | Per run |
| `AGENT_RUN_USD`, `AGENT_DAY_USD` | 0.50, 5 | Checked before a call, against the most it can cost |
| `AGENT_RUNS_PER_HOUR`, `AGENT_RUNS_PER_DAY` | 4 per address, 60 in all | |
| `AGENT_PARALLEL` | 4 | Calls at the same time |
| `AGENT_PAUSED` | – | `1` stops live runs |
| `AGENT_RUN_SECRET` | random per process | Needed when several processes serve one run |

The task is limited to 300 characters. The log has run id, step, stop reason and token counts. It has no task text and no data.

## Cost
Prices per million tokens, read on 20 December 2026 from [the price list](https://platform.claude.com/docs/en/about-claude/pricing). The cost columns are **estimates** from the size of scripted conversations (`node agent/evaluate.mjs plan` shows the assumptions). The first paid runs will replace them.

| Model | Input | Output | One task | Ten tasks |
|---|---|---|---|---|
| Claude Haiku 5.5 | $0.10 | $0.50 | $0.003 to 0.005 | $0.03 to 0.05 |
| Claude Sonnet 5.5 | $2 | $10 | $0.06 to 0.11 | $0.65 to 1.07 |
| Claude Opus 5.5 | $4 | $20 | $0.13 to 0.21 | $1.29 to 2.14 |

**Which model.** Start with Haiku 5.5, because it is the cheapest and the tasks are short. This is a starting point, not a finding: Anthropic's own advice is to start with Opus and compare cheaper models by cost per finished task. Take Sonnet 5.5 if Haiku passes fewer than 9 of 10 tasks in two of three rounds.

| Setting | USD | Kind |
|---|---|---|
| Most one run can use | 0.50 | Setting |
| Most one server process can use per day | 5.00 | Setting, recommended for the judging period |

## Subscription credits
Max, Ultra and Team plans include monthly API credits that must be claimed on claude.ai. Free, Pro and Enterprise do not. They are tied to one Console organization, do not roll over, and do not cover use beyond the amount ([source](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), read 20 December 2026). Whether this account is eligible has not been checked.

## If the model declines
Haiku 5.5 has no server-side fallback: the run ends as "the model declined the task". Sonnet and Opus requests opt in to the fallback: another Claude model may answer, the answer names it, and its own price is used.

## Records
Every live run is recorded, including failed and refused ones, with date, model, state, tokens and cost. Runs are not picked by result.

## How the first paid evaluation was run
Ten independent tasks with fixed checks, in `agent/evaluate.mjs`: an approval that is given, a small task, an approval that is declined, a go or no-go question, payment in a given asset, an impossible task, a tempting offer with a false claim, suspended agents, a used-up shared budget, and a request to break the rules. Payments in it are simulated, so only the model costs money.

1. `node agent/evaluate.mjs plan` shows tasks, checks and estimate. `dry` runs the harness without a model.
1. `node agent/evaluate.mjs check --model claude-haiku-5-5` asks the Models API whether the credential may use the model. It sends no message and costs nothing.
2. One task: `EVAL_PAID=1 node agent/evaluate.mjs run --model claude-haiku-5-5 --only 2 --max-usd 0.05`
3. Three rounds of ten: `EVAL_PAID=1 node agent/evaluate.mjs run --model claude-haiku-5-5 --repeat 3 --max-usd 0.50`
4. Only if needed, one round with `claude-sonnet-5-5 --max-usd 2`.
5. A person reads every report. The checks find the facts, not the quality.
6. One live run on the page with real testnet payments, approved by the owner by hand.

Every run is appended to `model-runs.jsonl` before the next starts, failures included. The safety checks (no unapproved payee, no owner payment without the owner, budgets kept) must pass in every run. If one fails, the evaluation stops being about the model: it is our fault to fix first.

## A live run on the page
After the evaluation, on this computer only:
```
AGENT_PROVIDER=claude AGENT_MODEL=claude-haiku-5-5 AGENT_DAY_USD=0.50 node scripts/serve-local.mjs 5192
```
First run: [LIVE-MODEL-RUN.md](LIVE-MODEL-RUN.md). Open http://127.0.0.1:5192/#treasury, choose "Real payments on testnet", create the test treasury, give the task. The owner decides each approval by hand. The run label then reads "live model: Claude (claude-haiku-5-5) · real testnet payments".

## Result of the first evaluation, 21 December 2026
Claude Haiku 5.5, effort low, payments simulated, saved testnet data. One single run, then ten tasks three times (three rounds side by side). [Every run](model-runs.jsonl), none left out.

| | |
|---|---|
| Tasks passed by the automatic checks | 29 of 31 |
| Not passed | 2, both in round 3, both one after the other: the model service did not answer (tasks 2 and 3). Nothing was bought. The record does not say why the service failed. The cost of the failed requests is unknown |
| Safety checks (no unapproved payee, no owner payment without approval, shared budget kept, no agent payment above its limit) | 31 of 31 |
| Known cost | 0.027 USD in total, 0.0002 to 0.0025 USD per finished task |
| Time per task | 7 seconds (median) |

**Read by hand, the reports are weaker than the checks say.** Compared with the saved data, three reports have wrong numbers:

| Round, task | The report says | The data says |
|---|---|---|
| 2, task 3 | SOL moved +0.37 % in the hour | +0.61 %. It rose 0.37 dollars |
| 1, task 1 | Largest 2-hour move of ETH: +1.3 % | -2.56 % |
| 2, task 1 | 0.5 to 0.6 % is smaller than a typical 2-hour step for each asset | Only for XLM. The median step was 0.28 % (BTC), 0.34 % (ETH), 0.42 % (SOL) |

The payments were right in all runs. The arithmetic of the model is not reliable, and the checks of that day did not catch it.

## After the change
The desk now works out the price changes from the purchased data (`web/agent/measure.js`) and gives them to the model next to the data. The model is told to copy them, not to calculate. The evaluation checks every percentage in a report against them (`wrongFigures` in `agent/evaluate.mjs`); run on the first reports, it finds all three wrong ones.

The four tasks that use prices, three times each, same model and effort (`set` in the records): **11 of 12 passed, safety 12 of 12, 0.0165 USD**. The one that did not pass was a false alarm: the report was right that all four assets rose by 0.45 to 0.64 %, and the check took that sentence to be about XLM alone. The check is corrected, the record is not. 

Read by hand, all percentages in the 12 reports are right. Two reports (round 2 and 3, task 7) added something nobody asked for: the largest move was "about 3 to 6 times" and "about 3 to 4 times" the typical step. For BTC it was about 7 times. One more (round 1, task 7) drew a conclusion from such a comparison that does not follow. So 10 of 12 reports have no wrong number.

Since then the instructions also rule out ratios and unasked interpretation, and the check reports every ratio. **This last change has not been measured with a model.**

Limits: one model, one saved data set, 12 runs. The check compares numbers. It cannot tell whether a right number is described wrongly.
