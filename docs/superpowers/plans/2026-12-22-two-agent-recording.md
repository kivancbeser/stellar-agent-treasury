# Two-agent recording Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Save a finished two-agent run as a recording and replay it through the live view, replacing the v0.3 single-agent recording.

**Architecture:** A pure module `web/agent/recording.js` builds and checks `agent-run/2` files from desk events and run results. `web/treasury.js` feeds events to it during a model run, offers a download, and replays `agent-run/2` files by passing the events to `onEvent` and rebuilding `runs`/`combined` for `drawResults`. The v0.3 replay stays for `agent-run/1` (the old file, no `format` field).

**Tech Stack:** Browser ES modules, `node:test`, Playwright (from `~/hybrid-pq-signer-media`).

**Spec:** `docs/superpowers/specs/2026-12-22-two-agent-recording-design.md`

## Global Constraints
- No contract, model or payment path changes. `docs/v030/agent-desk-model-run.json` unchanged.
- A recording holds no Stellar secret key (`/\bS[A-Z2-7]{55}\b/`), no `session`, `keys`, `secret`, `seed` or `journal` field.
- Labels: "Recording of an earlier run"; payments "real testnet transactions" or "simulated"; owner label as stored, e.g. "the owner's click came from a test script, not a person".

## Review Focus
- A recording file missing a field or with an unknown `format` → the replay says "The recording could not be loaded", no script error. Test in Task 1 (`checkRecording`) and Task 2.
- A run with one agent, or stopped → no save button (only both agents, every run delivered or ended). Test in Task 2.
- Events with BigInt or functions (desk events may carry `networkFee.stroops` as a number, `data` objects) → serialised without throwing; `data`, `before`, `after` dropped like `store()` does. Test in Task 1.
- Replaying twice, or switching mode mid-replay → no duplicated lines (uses `replayRun`). Test in Task 2.
- Figure marks in reports must still work in the replay (computed figures stored). Test in Task 2.

---

### Task 1: Recording module

**Files:**
- Create: `web/agent/recording.js`
- Test: `scripts/test-recording.mjs`; add a `run(...)` line in `scripts/verify.mjs` next to test-treasury (offline, category `mock`).

**Interfaces:**
- Produces: `createRecorder({ now = Date.now }) -> { event(e), events() }` (stores `{ t, ...e }` without `data`, `before`, `after`; `t` = ms since the first event; BigInt → string).
- Produces: `buildRecording({ meta, events, runs, combined }) -> object` where `meta = { date, task, sharing, payments: 'testnet'|'simulated', planner, owner, limits }`, `runs = [{ agent, state, report, provider, computed, econ }]`, `combined = { text, complete, summary } | null`; result has `format: 'agent-run/2'`.
- Produces: `checkRecording(obj) -> obj` throws `Error('not a recording: <why>')` for a wrong format, missing `events`/`runs`/`meta`, or any secret-looking string or forbidden key anywhere in it.

- [ ] Step 1: tests `recorder keeps events with relative times and drops data`, `a recording round-trips through JSON and passes the check`, `the check rejects a secret key, a session field and a wrong format` (assert `throws(/not a recording/)`).
- [ ] Step 2: run `node --test scripts/test-recording.mjs` → FAIL (module missing).
- [ ] Step 3: implement the three functions.
- [ ] Step 4: run → PASS.
- [ ] Step 5: commit.

### Task 2: Save and replay in the treasury page

**Files:**
- Modify: `web/treasury.js` (in `start()`: wrap `onEvent` to also call `recorder.event`; after the combined report, keep `lastRecording`; `replay()` branches on `rec.format`), `web/index.html` (button `#tr-save` "Save this run as a recording", hidden by default, next to `#tr-stop`).
- Test: `sdk/test/treasury-screens.mjs` (stand-in live path: after both agents finish, `#tr-save` is visible; click it, read the download, `checkRecording` passes; then route `agent-run.json` to that file, open replay, `#tr-all`, and check: lines count equals the live count, `.tr-combined` present, `.tr-sum` text equals the live one, figure marks present, the note says recording; replay twice gives the same line count; a broken file shows "could not be loaded").

**Interfaces:**
- Consumes: Task 1 functions.
- `#tr-save` shown only when `runs.length === 2`, every `r.out` set, and the run was by a model (`status.provider.kind === 'model'`); hidden by `clearWork()`.
- Replay of `agent-run/2`: head shows date, planner, payments label, owner label, task, limits; events go through `onEvent(false)` with delays `min(1500, max(150, dt/10))` ms (`#tr-all` = no delay); then `runs = rec.runs.map(r => ({ agent, out: { report, state, provider }, desk: { computed: () => r.computed }, econ }))`, `combined = rec.combined`, `drawResults()`. Receipts come from the contract/settlement events through `onEvent` as in a live run, but `keep()` must not store them (mode is `replay`, already so).

- [ ] Step 1: extend the screen test as above; keep the old v0.3 assertions only for an `agent-run/1` file.
- [ ] Step 2: build and run the screen test → new checks FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: `node scripts/build-site.mjs`, restart serve-local 5191, run the screen test → all pass; `node --test scripts/test-treasury.mjs scripts/test-sharing.mjs` pass.
- [ ] Step 5: commit.

### Task 3: Make the new recording the one the site serves

**Files:**
- Modify: `scripts/build-site.mjs` (copy `docs/full-orbit/agent-run-v4.json` when it exists, else the v0.3 file).
- Create (after the paid run, separate approval): `docs/full-orbit/agent-run-v4.json` from a live S5 run on a new throwaway testnet treasury, owner click by the test driver.
- Docs: `LIVE-EVAL-SHARING.md` section for the recorded run; `model-runs.jsonl` entries; BACKLOG item 3.

- [ ] Step 1: build-site change; build; screen test still passes with the v0.3 file.
- [ ] Step 2: commit.
- [ ] Step 3 (needs approval, about 0.008 USD model and testnet transactions): record, check on Horizon, commit the file and docs; rebuild; screen test passes on the new file.
