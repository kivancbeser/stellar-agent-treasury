# For a code reviewer: where to look first

What changed since Hybrid PQ Signer `v0.3.0-alpha.6`: `git diff 87e4a94..HEAD`.

## What to look at first
1. **Can a model move money or rules it should not?** `web/agent/tools.js` (tool list and validation), `web/agent/desk.js` (every request), `agent/service.mjs` (hosted planner, signed stateless runs, limits), `agent/claude-provider.mjs`.
2. **Can one payment happen twice?** `web/agent/journal.js`, `web/agent/testnet-backend.js`, `web/playground.js` (`agentOnce`), `web/reconcile.js`, `sdk/src/x402.js` (`findTransfer`).
3. **Is every claim on the page backed by what happened?** `web/treasury.js`, `web/agent/challenge.js`, `web/agent/economics.js`. Look for hard-coded winners, codes or results.
4. **Testnet set-up and keys.** `web/agent/testnet-setup.js`, `sdk/src/testnet-usdc.js`, `sdk/src/agent-session.js` (`prepareAgentPay`, `prepareApproval`).
5. **Contracts.** Unchanged and not redeployed. New test only: `contracts/agent-policy-compare/src/compare.rs`, `staggered_spends_expire_one_by_one_...`.

## How it compares
A shared on-chain budget for several agents is not unique to this project. The nearest one we found:

| | Vault contract, for example [AgentVault](https://github.com/forfito10/stellar-agent-vault) (`37d3b53`) | Stellar Agent Treasury |
|---|---|---|
| Money | In the vault contract, after a deposit | In the smart account itself |
| Shared budget | Yes, per task, on-chain | Yes, per account, in USD over any 24 hours, on-chain |
| Two requests at once | Decided by its contract. Its README shows refusals from simulation | Decided by our contract. [Five recorded races](REVIEW-PACKAGE.md#five-shared-budget-races) with the refusal on the ledger |
| Above the limit | No single-payment exception in its contract | The owner approves one payment with a passkey and ML-DSA. This protects that approval, not the whole system |
| Same invoice twice | **Refused by the contract** | Stopped by our app only |
| Live demo | **One command** | In the browser |

More: [PRIOR_ART.md](../PRIOR_ART.md).

## Commands
Offline, no network, no cost:
```
node scripts/verify.mjs --clean          # clean clone, all local suites
node --test scripts/test-treasury.mjs agent/test.mjs scripts/test-ui.mjs scripts/test-policy-versions.mjs
node agent/evaluate.mjs plan             # ten model tasks and a cost estimate
node agent/evaluate.mjs dry              # the evaluation harness with the fixed script
```
Browser (Playwright from a sibling checkout), local server `node scripts/serve-local.mjs 5191` after `node scripts/build-site.mjs`:
```
node sdk/test/treasury-screens.mjs http://127.0.0.1:5191 <shots>     # simulation, desktop and mobile
node sdk/test/web-navigation.mjs http://127.0.0.1:5191
```
Testnet writes, throwaway accounts, test funds only:
```
E2E_TESTNET_WRITE=1 node sdk/test/treasury-live.mjs http://127.0.0.1:5191 <shots> desktop|mobile
E2E_TESTNET_WRITE=1 node sdk/test/treasury-faults.mjs http://127.0.0.1:5191
E2E_TESTNET_WRITE=1 DEMO_URL=http://127.0.0.1:5191/ node sdk/test/web-open-payments.mjs
E2E_TESTNET_WRITE=1 node x402/treasury-testnet.mjs --races 4
```
Paid model runs are not part of this review. `agent/evaluate.mjs run` refuses without `EVAL_PAID=1`.

The treasury's rules and which test shows each one: [CORRECTNESS.md](CORRECTNESS.md). Costs now: [V8-ECONOMICS.md](V8-ECONOMICS.md). What is new and what is older: [PROVENANCE.md](PROVENANCE.md).

## Evidence on testnet
| Record | What |
|---|---|
| [treasury-testnet.json](treasury-testnet.json) | Full live run: set-up, USDC and XLM payments, refusals #5212 and #5213, owner approval, x402 purchases, suspend, resume, revoke |
| [races-testnet.json](races-testnet.json) | Four more shared-budget races |
| [faults-testnet.json](faults-testnet.json) | 14 fault checks: late confirmation, reload, two tabs, lost connection, repeated approval, silent shop, signature never delivered |
| [measure-v8-day.json](measure-v8-day.json), [measure-stagger.json](measure-stagger.json) | The 24-hour measurement (finished, `mid` and `observe` missed) and the staggered one (finished, passed on v7 and v8) ([schedule](MEASUREMENT-SCHEDULE.md)) |
| [agent-run-v6.json](agent-run-v6.json) | The recorded replay: two model-driven agents, one agent payment, one owner payment approved by a person with a passkey, two reuses ([checked on the ledger](PASSKEY-SHARING-RUN-2026-12-23.md)) |
| [agent-run-v5.json](agent-run-v5.json) | The recording shown before: approved by a test script with a virtual passkey ([check](LIVE-EVAL-SHARING.md)) |
| [PROGRESS.md](PROGRESS.md) | Starter example run with links |

### Five shared-budget races
Also in the app under Policy challenge. All ten transactions were looked up again on 22 December ([record](races-check.json), `node scripts/check-races.mjs`).

Each time both final requests were accepted alone by the contracts in a simulation against the same state, then sent together from two fee accounts. The ledger decided.

| # | Ledger | Research Agent | Operations Agent |
|---|---|---|---|
| 1 | 6353541 | paid, fee 0.0800693 XLM, [6eba9fd6](https://stellar.expert/explorer/testnet/tx/6eba9fd65303cc51fec129ca84132fb4b966a44ea745a4efbc5e842d2a313bf8) | failed, PoolLimitExceeded #5216, fee 0.0017879 XLM, [4715e839](https://stellar.expert/explorer/testnet/tx/4715e839452685d720dacf0daeff26118d5500a90bcc163d145e4fb6677e16a6) |
| 2 | 6353557 | failed, PoolLimitExceeded #5216, fee 0.0017961 XLM, [9afd0c9e](https://stellar.expert/explorer/testnet/tx/9afd0c9ea9e430d3c4c0ee5d1949bf35d19cea643ef8844a2a324a05e7f2bda6) | paid, fee 0.0800614 XLM, [bcd884de](https://stellar.expert/explorer/testnet/tx/bcd884de00bd696a8f01edca7b67b454936714f08e513d31ac4cdaa6e0c2d32c) |
| 3 | 6353572 | failed, PoolLimitExceeded #5216, fee 0.0017961 XLM, [86c1805e](https://stellar.expert/explorer/testnet/tx/86c1805e0e66bb30b03be38c250d19d733ed5324f1a3556a14603aa53009cfef) | paid, fee 0.0800613 XLM, [c5d78ca5](https://stellar.expert/explorer/testnet/tx/c5d78ca56e474623afa7c655754a4d01cf0c39051c2a3d889e6783847755642b) |
| 4 | 6353586 | paid, fee 0.080069 XLM, [62be657b](https://stellar.expert/explorer/testnet/tx/62be657bfab7d55be2bb8375d3350f7c880b6a663ee6318b1113412352c7f458) | failed, PoolLimitExceeded #5216, fee 0.0017876 XLM, [05f8feae](https://stellar.expert/explorer/testnet/tx/05f8feaec681a33ab5cb6ff593f94eca1c98f7b9618fcca9c58fbe297f28f27c) |
| 5 | 6353601 | failed, PoolLimitExceeded #5216, fee 0.0017958 XLM, [42faebac](https://stellar.expert/explorer/testnet/tx/42faebac24ebd20378d4580bed7dde3e2751af2ff7f9ceca9347ce593559c79b) | paid, fee 0.080111 XLM, [41ac9e1b](https://stellar.expert/explorer/testnet/tx/41ac9e1b1e2359bac5d1f92335259b9872ab3c26579eb0375f26a0aeb92c132d) |

### Payment reconciliation
- An open payment is settled from the ledger only: by its transaction hash, or for x402 by searching transfer events for the exact payer, payee, asset and amount within the ledgers in which the signature was valid. One match: paid. None after the signature expired: not paid. Anything else stays open.
- Faults were forced in the real page while paying on testnet; the treasury balance was compared after each. 14 of 14 passed; the playground's open-payment test 16 of 16.

## Known limits
- The browser journal covers one browser profile. Another device, a private window, cleared storage, or the agent key used outside this page are not covered. The contract has no purchase id; budgets still cap the damage.
- In the live treasury the owner can choose a passkey or a throwaway software key. One 6 USDC testnet payment was approved with a passkey, by a test script with a virtual authenticator; on 23 December a person approved three more with their own passkey ([first run](PASSKEY-RUN-2026-12-23.md), [second run](PASSKEY-SHARING-RUN-2026-12-23.md)).
- The contracts the treasury uses are live until about 21 January 2027 and must be extended again after that ([record](ttl-extensions.json)).
- The testnet's storage price changes a lot, and with it every fee ([V8-ECONOMICS.md](V8-ECONOMICS.md)).
- After one race the shared budget is used for 24 hours; a new test treasury is needed. Set-up takes about 40 seconds.
- The recorded replay is one run of 23 December with a real model and real testnet payments. One agent's own report in it is incomplete, and the page says so. One run is not a success rate; earlier passes, failures included, are in [LIVE-EVAL-SHARING.md](LIVE-EVAL-SHARING.md) and [model-runs.jsonl](model-runs.jsonl).
- Model cost figures are estimates. Hosted-planner counters are per process; the Console spend limit is the hard cap.
- One AI implementer, no human security review. Not audited.

## Differences from v0.3.0-alpha.6
No contract source changed and nothing was redeployed.

| Area | Change |
|---|---|
| SDK | Policy pinned per account, refusal of a second shared budget, v8 knowledge; contract codes, fee and ledger on failed transactions; two-step payments with the hash known before sending; `findTransfer`; testnet USDC helper |
| Agent | New: tools, desk, runner, journal, simulation, testnet backend and set-up, challenge, cost summary; hosted planner with the Claude SDK 1.23.0 (server only), evaluation of ten tasks |
| Web | New Agent treasury screen with three modes and a simulation / testnet switch; playground agent payments guarded across tabs; open payments settled from the ledger |
| x402 | USDC items and payees for the treasury; treasury test script |
| Scripts and tests | 24-hour and staggered measurements, fault and live browser tests, offline SDK tests |
| Docs | This folder |
| Build | `vercel.json` installs `agent/`; version 0.4.0-alpha.3 |
