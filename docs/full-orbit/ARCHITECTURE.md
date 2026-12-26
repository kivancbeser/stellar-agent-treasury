# Stellar Agent Treasury: how it is put together

For small teams that run several agents which buy APIs, data or services from one stablecoin treasury. There are no users yet. For code that uses it: [DEVELOPERS.md](DEVELOPERS.md).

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

## Who trusts whom
```mermaid
flowchart LR
  subgraph untrusted["Untrusted input"]
    M["AI model<br/>chooses an item and a reason"]
    S["x402 merchant<br/>price, payee, data"]
  end
  subgraph app["The app: checks, no authority over limits"]
    T["Agent tools<br/>fixed list, strict input"]
    C["Treasury coordinator<br/>desk, registry, journal"]
  end
  subgraph keys["Signing layer: holds keys"]
    A["Agent key<br/>one per agent"]
    O["Owner keys<br/>passkey or software key, and ML-DSA"]
  end
  subgraph chain["Stellar network: decides"]
    W["Soroban smart account<br/>OpenZeppelin 0.8.0"]
    P["Spending policy<br/>agent-policy v7: agent limits, shared budget"]
    U["USDC contract"]
  end
  F["x402 facilitator<br/>submits, pays the network fee"]
  H(["Owner, a person"])
  M -- tool call --> T --> C
  C -- "result, marked as third-party text" --> M
  C -- "asks for terms" --> S
  C -- "valid request" --> A
  C -- "exceeds a limit" --> H
  H -- "approves one exact payment" --> O
  A -- "signed payment" --> S
  O -- "signed payment" --> S
  S --> F -- transaction --> W
  W -- "agent payments only" --> P
  W --> U
  C -. "reads the ledger to confirm" .-> W
```

| Boundary | What crosses it | What cannot |
|---|---|---|
| Model to tools | An item name and a reason | An amount, a payee, a key, an approval, a limit |
| Merchant to coordinator | Terms and data | Instructions: the data is marked as text. Changed terms after an approval are refused |
| Coordinator to signing layer | One exact payment | A change of rules by an agent key |
| Signing layer to the network | A signature that is valid once, for a few ledgers | |
| Facilitator to the network | The signed payment, unchanged | Another amount or payee: the signature would not fit |
| Policy to payment | Yes or no for every agent payment | Owner payments do not pass the agent policy: the two owner keys authorize them |

If the app is wrong or taken over, the contracts still hold each agent to its limits. They do not protect the owner keys in the page: whoever controls the page while an owner key is unlocked could ask it to sign. That is why testnet treasuries use throwaway keys.

## Smart account or vault
Other projects enforce a shared budget too, in a contract that holds the money. We attach the limits to the account that already holds it. We read AgentVault's source and README on 24 December 2026 and did not run it.

| | Vault contract, for example [AgentVault](https://github.com/forfito10/stellar-agent-vault) (`37d3b53`) | Stellar Agent Treasury |
|---|---|---|
| Money | In the vault contract, after a deposit | In the smart account itself |
| Shared budget | Yes, per task, on-chain | Yes, per account, in USD over any 24 hours, on-chain |
| Two requests at once | Decided by its contract. Its README shows refusals from simulation | Decided by our contract. [Five recorded races](REVIEW-PACKAGE.md#five-shared-budget-races) with the refusal on the ledger |
| Above the limit | No single-payment exception in its contract | The owner approves one payment with a passkey and ML-DSA. This protects that approval, not the whole system |
| Same invoice twice | **Refused by the contract** | Stopped by our app only |
| Live demo | **One command** | In the browser |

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
| Live AI | A real model, or an explicit "not possible here" | Simulated, or real on testnet: the visitor chooses |
| Policy challenge | You | Simulated, or real on testnet: the visitor chooses |
| Recorded replay | Claude, on 23 December 2026; a person approved for the owner, with a passkey | Real testnet transactions, with links |

## Simulated or real payments
The switch on the treasury card is separate from the mode. The page starts with the simulation, because it needs no waiting.

| | Simulation | Testnet |
|---|---|---|
| Code | `simulation.js` | `testnet-setup.js`, `testnet-backend.js` |
| Who decides about a payment | The SDK's copy of the contract rules | agent-policy v7, unchanged |
| Set-up | None | About 40 seconds: smart account, stop switch, 40 test USDC bought on the testnet exchange, two agents |
| Budgets | $20 each, $30 shared | $8 each, $12 shared, $5 per payment |
| Owner | A button | A button that signs with two throwaway software keys, or the visitor's own passkey together with an ML-DSA-65 key in the tab |

Every result says how the page knows it: browser simulation, contract answer to the signed request (not sent), confirmed on the ledger, on the ledger but failed, not accepted by the network, not known yet, or recorded.

## Who gets the last dollar
`challenge.js` spends with ordinary payments until one more fits the shared budget. Then both payments are signed and accepted by the contracts in a simulation, against the same ledger state, and sent together from two fee accounts. The page does not choose.

Five recorded races on 20 December 2026: in each, one payment was confirmed and the other failed in the same ledger with `PoolLimitExceeded` (#5216). The Research Agent was paid twice, the Operations Agent three times. Records: [full run](treasury-testnet.json), [four more races](races-testnet.json).
