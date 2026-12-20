# Agent treasury starter

Two agents, one shared budget, one refused payment. Node 20 or newer.

```bash
npm ci --prefix ../../sdk --ignore-scripts
node index.mjs
```
`index.mjs` runs offline. It uses the SDK's model of the contract, so nothing is sent and no key exists. You should see one paid and one refused request for the last dollar.

To set your own limits, copy `config.example.json` to `config.json`. Amounts are text in USD. There is no field for a key, and none belongs there.

## On testnet
```bash
E2E_TESTNET_WRITE=1 node testnet.mjs
```
This makes a throwaway account with test XLM, adds two agents and sends three kinds of request to the real contracts. Keys live in memory only. State: written for v0.4.0, **not run yet**.

## Who can do what
| Part | Can | Cannot |
|---|---|---|
| Your model | Name an item and give a reason | See a key, choose an amount or payee, change a limit |
| The agent's key | Pay approved recipients inside its limits | Pay more, pay others, change its own rule |
| The contract | Refuse any agent payment, whatever your code did | Judge whether a purchase makes sense |
| The emergency rule | Stop or revoke agents with one owner key | Pay, or start agents again |
| The owner, with both keys | Approve one exact payment, change rules, resume agents | |

An owner payment does not use the agents' budget and does not raise it. Testnet only, not audited.
