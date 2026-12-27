# Progress log

## 27 December 2026: release candidate v0.4.0-alpha.4
Local only. Nothing was pushed, deployed, paid or sent to the network, and no model was called by us.
- An AI-assisted integration test, independent of the implementation workflow: OpenAI Codex used the budget server in Claude Desktop on the project owner's Mac, with simulated payments. A second conversation read both purchases without paying again ([report](MCP-DESKTOP-TEST.md)). The failed first test stays in the same report.
- Two faults of the offline simulation, each shown by a failing test first: the number of payments left never went down, and the end of the agent's permission moved with every question.
- A request to the owner is refused at once when the agent is stopped or expired.
- Documents: three kinds of evidence kept apart; the known limit of two servers at once written down.

## 23 December 2026: published
- Public repository [kivancbeser/stellar-agent-treasury](https://github.com/kivancbeser/stellar-agent-treasury) and site [stellar-agent-treasury.vercel.app](https://stellar-agent-treasury.vercel.app). The site has no model credential, no environment variable and no signing key.
- Found on the live site, not on a local copy: with a slow connection the replay buttons were shown before the recording had arrived and did nothing. They now appear when they work. A tour step no longer stands above the content of the step before while it loads.
- README and judge guide link to the site. The commands for a local copy stay.

## 23 December 2026: a simpler first page
No contract, limit, signature or accounting changed. No testnet transaction and no model call.
- First page: the simulator, the recorded two-agent run, one race for the last dollar, how it works, ways to connect, foundations, documents. Two main actions instead of six.
- The payments and tools of v0.3 are folded away under "Technical foundations" and in the More menu. Nothing was removed.
- The two MCP servers are described separately: one only reads, one pays with a restricted agent key and is experimental.
- The last step of the tour links to all five races. README in the same order as the page.

## 23 December 2026: release candidate under the name Stellar Agent Treasury
Local only. Nothing was pushed, deployed, paid or sent to the network, and no model was called.
- New name on the site, in the link preview and in the documents. Package, contract and record names stay.
- First page, README and judge guide rewritten for a reader with two minutes. The v0.3 guide is kept in `docs/v030/`.
- Left out of the current tree, still in the history: the two videos of v0.3 (30 MB), submission and publishing notes, unused pictures.
- Corrected: AGENT-SHARING and LIVE-EVAL-SHARING still said reuse had not run live; two pages said the public x402 facilitator had not been tried, although it had refused payments for its fee ceiling; the MCP guide read as if Claude Desktop had been tested.
- Found: a new advisory for `axios` 1.20.0, which the Stellar SDK pins ([SECURITY.md](../../SECURITY.md)). Fixed: `sdk/`, `scripts/` and `x402/` use 1.21.1.
- Kept for the day the RPC and testnet forget: ledger number, time and result of the 703 cited transactions, and the raw record of the twelve that matter most ([ledger-records.json](ledger-records.json)), with an offline check.
- Read again from the ledger: all nine lifetime extensions succeeded, the shared contracts are live until 21 January 2027. Storage price 1,171 stroops per KB.

## 23 December 2026: review, judge tour, documents
Local only. Nothing was pushed, deployed, paid or sent to the network, and no model was called.

**Found in our own review and fixed.** Seven faults, each shown by a failing test first. Four could have paid for the same item twice: an owner approval while the agent's own payment was open, an approval after the agent had bought the item, a purchase while the owner was signing, and an open payment left from an earlier task. The others: costs added up before the last payment had settled, a cancelled passkey prompt after the end of a run, and a second receipt row for one payment. A shop that never answers now ends after 75 seconds. Browser tests then showed an empty treasury after a direct link to the recording; fixed.

**New.** Judge tour from the recorded two-agent run and the five contests; "work at a glance" on the treasury; a multi-agent example that runs offline; [EVIDENCE-MAP.md](EVIDENCE-MAP.md), [DEVELOPERS.md](DEVELOPERS.md), [MARKET-VALIDATION.md](MARKET-VALIDATION.md) and a diagram of the trust boundaries. Tests run the examples and follow the links between the documents.

**Slow connections.** Measured on an emulated slow phone (1.6 Mbit/s, CPU slowed 4 times, compressed): text after 1.1 s, all modules after 4.3 s. Loading the modules ahead of time or the tour first changed neither value, so neither was kept. What was wrong: until the modules arrived, a link to the tour showed the overview and a press on a button was lost. Both work now.

## 22 December 2026: costs of v7 and v8, set-up check, correctness report
Local work, read-only simulations and lifetime extensions, then one live run.
- v7 and v8 compared over 1, 10 and 100 payments at the current storage price: [V8-ECONOMICS.md](V8-ECONOMICS.md). v7 stays the default.
- Found: the shared contracts would leave the live state from 24 December. **Extended** the same evening to about 21 January 2027: nine testnet transactions, 137.08 test XLM ([record](ttl-extensions.json)).
- The storage price fell from 4,352,029 to 4,744 stroops per KB when the network raised its target size. v7 and v8 were measured again. Next: [NEXT-LIVE-RUN.md](NEXT-LIVE-RUN.md).
- The owner sees and approves the exact set-up; the page compares the ledger with it afterwards: [PASSKEY.md](PASSKEY.md).
- Eight money rules, each with its tests and recorded transactions: [CORRECTNESS.md](CORRECTNESS.md).
- The five recorded contests for the last dollar are in the app, under Policy challenge.
- **Complete live run with two model-driven agents**: one agent payment, one owner payment signed with a (virtual) passkey, two reuses, combined report complete. Checked on the ledger: [results](LIVE-EVAL-SHARING.md).
- The starter shows an owner decision and a financial summary. A new map of old and new work: [PROVENANCE.md](PROVENANCE.md).

## 20 December 2026: second milestone, real testnet payments
**Done**
- The treasury screen makes real payments on testnet when the visitor chooses it: set-up, XLM and Circle's testnet USDC, x402 purchases, refusals, owner approval, suspend, resume, revoke, remaining budgets. The simulation stays and is labelled.
- The shared budget race with two payments sent together, five times recorded, with the contract's own error.
- Agent payments are protected across tabs and reloads, also in the playground. Open payments are settled by searching the ledger, without the shop's help.
- `@anthropic-ai/sdk` 1.23.0 installed for the server part only, tested against a server on the same computer. Ten evaluation tasks are ready.
- First phase of the 24-hour measurement. A contract test for payments of different age.
- The starter example was run on testnet: [approved payment](https://stellar.expert/explorer/testnet/tx/3703ab4e7414b87a8b87baa1a1dd9cc05dd82a7933b63170921995fa06e65727), two refusals, [suspension](https://stellar.expert/explorer/testnet/tx/2807af99927b460b0e6b84537760b391f39a903ff7b0b28871ea0e0daf2c55f1), refusal after it.

**Found while testing, and fixed**
- The button that asks the owner did not work for a payment that failed on the ledger.
- A payment with an unknown outcome was called "already made".

**Not done, and not claimed**
- No model was called. The complete task with real payments was run by a fixed script, and the page says so.
- The owner in recorded script runs is the script. On the page it is a click with software keys, not a passkey.
- Nothing was pushed or deployed. No existing contract was changed.

**Cost on testnet.** The recorded full run: 31 transactions, 5.72 test XLM. Four more races: 48 transactions, 10.51. Browser tests sent more transactions that are not listed one by one. All from Friendbot.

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
