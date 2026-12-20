# Progress log

## 20 December 2026: first local milestone
**Baseline.** A clean copy of `87e4a94` was verified before any change: 52 pass, 0 fail, 6 skipped (3 need release Wasm builds, 3 are opt-in browser or testnet runs).

**Done, local only**
- v8 in SDK, types, scanner and console. An account keeps its policy. A second shared budget is refused.
- Script for the 24-hour measurement. Not run.
- Tools, desk, runner, cost summary, journal. Claude provider and a fixed script behind one interface. Hosted planner with limits.
- Agent treasury screen with three modes, the last-dollar scenario, approvals, results and receipts.
- Owner approvals in the testnet playground are now protected across tabs and reloads.
- Found in our own review and fixed the same day: an owner payment with a late confirmation was stored as failed, so a second tab could have approved it again. A test now covers it.
- Starter example and the documents in this folder.

**Not done, and not claimed**
- No model was called. No testnet transaction was sent. Nothing was pushed or deployed.
- The treasury screen does not use testnet yet. Its payments are simulated and labelled.
- The Claude provider was tested with a stand-in client, not with the real SDK.
- `testnet-backend.js` was tested with a stand-in session.

**Decisions**
| Decision | Why |
|---|---|
| v7 stays the default | v8 has two open measurements and no independent review |
| Live payments are simulated first | The model path can be tested for cost and behaviour before money paths are added |
| A simulation shows no contract code | A code such as #5216 is evidence only when a contract returned it |
| No silent fallback | A failed live run ends. The visitor chooses the recording or the script |
