# Agent treasury: how it is put together

For small teams that run several agents which buy APIs, data or services from one stablecoin treasury. There are no users yet.

| Step | Who does it | Code |
|---|---|---|
| 1. Decide what to buy | The model. It can call seven tools and nothing else | `web/agent/tools.js`, `runner.js` |
| 2. Check the request | The desk: known item, valid text, no repeat, at most 6 purchases | `web/agent/desk.js` |
| 3. Build the payment | The backend takes payee, asset and amount from the shop's offer, never from the model | `simulation.js`, `testnet-backend.js` |
| 4. Sign | The agent's own key, in the browser. The model and the model server never see it | `sdk/src/agent-session.js` |
| 5. Allow or refuse | The agent-policy contract, on every agent payment | `contracts/agent-policy` |
| 6. Approve an exception | The owner, with a button that is not among the tools | `desk.decide()` |
| 7. Settle | The x402 shop's facilitator. The SDK then looks for the exact transfer on the ledger | `sdk/src/x402.js` |
| 8. Deliver | `submit_report`, plus a cost summary the model did not write | `economics.js` |

## The model cannot
Ask for a limit, recipient, policy, key, suspension or approval change: no such tool exists, and unknown tools and fields are rejected. It cannot name an amount or a payee. Purchased data reaches it marked as third-party text.

This does not make its judgement right. A fooled model can still waste the agent's budget at approved shops. The limits decide how much that can cost.

## Providers
A provider is `{ kind, name, complete({ system, tools, messages, signal }) }`. There are two:
- `agent/claude-provider.mjs`, `kind: 'model'`: Claude through the official SDK, on the server only.
- `web/agent/script-provider.js`, `kind: 'script'`: a fixed script for tests and for the walkthrough. Everything that shows it says "no AI".

The page takes the label from the answer. If a model fails, the run fails with a reason. Nothing else continues it.

We use the Messages API with our own loop instead of Claude Managed Agents, because each call must pass through the desk in the visitor's browser, where the keys are.

## The hosted planner (`POST /api/agent`)
One request is one model turn. The server stores no conversation. It returns the conversation with a signed token that carries its hash, step, cost and end time, so a client cannot write its own history and use the endpoint as a free model. Limits: [MODEL-OPERATIONS.md](MODEL-OPERATIONS.md).

## Three modes
| Mode | Decisions | Payments |
|---|---|---|
| Live AI | A real model, or an explicit "not possible here" | Simulated in this version. The testnet backend is written and tested with a stand-in, not connected |
| Policy challenge | You | Simulated by `simulateAgentPayment()`. No contract code is shown, because no contract answered |
| Recorded replay | Claude, on 19 December 2026 | Real testnet transactions, with links |
