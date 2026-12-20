# Running the live model

The live model is **off** unless `AGENT_PROVIDER=claude` is set. A credential alone starts nothing. No model has been called from this code yet.

## What it needs
1. `@anthropic-ai/sdk` installed for `agent/` with an exact version. It is not installed yet. npm showed 1.23.0 on 20 December 2026 (Apache-2.0).
2. A credential. On your own machine: `ant auth login`, or an API key in the environment. On a host: an API key in the host's secret store. Never in the repository or in anything under `web/`.
3. A workspace of its own in the Claude Console with a **monthly spend limit**. This is the only hard limit. The limits below count per server process, and a serverless host may run several.

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `AGENT_PROVIDER` | off | `claude`, or `script` for tests |
| `AGENT_MODEL` | `claude-opus-5-5` | A model without a known price is refused |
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
Prices for Claude Opus 5.5, read on 20 December 2026 from [the price list](https://platform.claude.com/docs/en/about-claude/pricing): $4 per million input tokens, $20 output, $0.20 cache read, $5 cache write.

| | USD | Kind |
|---|---|---|
| One run, about 8 to 10 turns | 0.10 to 0.25 | **Estimate.** Not measured. The first runs will replace it |
| Most one run can use | 0.50 | Setting |
| Most one server process can use per day | 5.00 | Setting, recommended for the judging period |

## Subscription credits
Max, Ultra and Team plans include monthly API credits that must be claimed on claude.ai. Free, Pro and Enterprise do not. They are tied to one Console organization, do not roll over, and do not cover use beyond the amount ([source](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), read 20 December 2026). Whether this account is eligible has not been checked.

## If the model declines
Requests opt in to Anthropic's server-side fallback: if a safety classifier declines, another Claude model may answer. The answer names the model that wrote it, and its own price is used.

## Records
Every live run is recorded, including failed and refused ones, with date, model, state, tokens and cost. Runs are not picked by result.
