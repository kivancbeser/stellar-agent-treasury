# Two-agent recording: design (approved 22 December 2026)

## Intent
Visitors without a model on the server (the likely case for judges on a deployed site) see "Watch the recorded model run". Today that plays a single-agent v0.3 run from 19 December, which shows none of v0.4.0: two agents, authorized reuse, no duplicate payment, one owner approval, the combined report. Replace it with a recording of a two-agent run from this version.

## Goals
- A live run can be saved as a recording file after it ends.
- The replay shows the recording through the same code as a live run: timeline, receipts, both agents' reports with figure marks, combined report, cost summary.
- Labels stay truthful: recorded, not live; who approved (a test script's click, not a person, when so).

## Non-goals and anti-goals
- No new model or payment paths. No changes to contracts. The v0.3 recording file stays unchanged in `docs/v030/`.
- A recording must never hold a secret key, session state or anything not already public on the ledger or the page.

## Approaches
1. **Event-level recording, replayed through the live rendering (chosen).** One rendering path; the replay cannot drift from the live view.
2. Extend the v0.3 replayer to two agents: two rendering paths that drift apart.
3. Screenshots or video: no links to check, no figure provenance.

## Design
- Recording format (`format: 'agent-run/2'`): date, task, sharing, planner name, owner label, treasury limits, events (desk events with a relative time `t` in ms), per agent: state, report, provider kind, computed figures, economics; combined: text, complete, summary.
- Export: after a live (model) run of both agents on testnet, a "Save this run as a recording" button downloads the JSON.
- Replay: a `agent-run/2` file is replayed by feeding its events to `onEvent`, then rebuilding `runs` and `combined` with stubs and calling `drawResults`. The v0.3 format keeps its current replay code.
- Files: the new recording lives in `docs/full-orbit/`; `build-site.mjs` copies it to `dist/agent-run.json`.
- Tests: a replay of a small fixture recording; a scan that rejects any Stellar secret key (`S` + 55 base32) or session field in an export.

## Left to the builder
Exact field names, the replay speed, the button's place.
