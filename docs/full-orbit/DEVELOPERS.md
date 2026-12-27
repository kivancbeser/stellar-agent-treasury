# Build with Stellar Agent Treasury

`git clone --branch v0.4.0-alpha.4 https://github.com/kivancbeser/stellar-agent-treasury`. The SDK package is still called `hybrid-pq-signer-sdk`. <!-- release -->

Three ways in, from the smallest to the largest. All use interfaces that exist in this repository. Stellar testnet only, not audited; the packages are not published on npm, so you work from a clone.

| You have | Use | Start here |
|---|---|---|
| A JavaScript agent that should be able to pay | The SDK: a smart account, one restricted key per agent | [1. SDK](#1-an-agent-in-javascript) |
| An agent in an MCP client | The budget MCP server: eight tools, no treasury key in the client | [2. MCP](#2-an-mcp-client) |
| An app that runs several agents | The desk and the registry on top of the SDK: shared purchases, owner requests | [3. Team](#3-an-app-with-several-agents) |

**Five minutes, no network:** set your limits on the [Developers page](https://stellar-agent-treasury.vercel.app/#developers/policy), copy the offline example and run it. Its testnet example has the same limits, sends real test transactions and needs a merchant with a USDC trustline.

What each part needs:

| Part | Runs offline | Needs testnet | Needs a model provider | Needs the owner | Status |
|---|---|---|---|---|---|
| `examples/agent-treasury-starter/index.mjs` | yes | | | decides in code | tested by `scripts/test-examples.mjs` |
| `examples/agent-treasury-starter/team.mjs` | yes | | no, the calls are written out | decides in code | tested by `scripts/test-examples.mjs` |
| `examples/agent-treasury-starter/testnet.mjs` | | yes, sends transactions | | makes both owner keys itself | run on 20 December 2026 |
| SDK, `sdk/src` | the budget model and all encoding | for payments | | for set-up, exceptions, changes | works without the app |
| MCP budget server, `integrations/mcp-budget` | its tests | for payments | your client brings it | for set-up and approvals | **experimental** |
| Read-only MCP server, `sdk/mcp/server.mjs` | simulations | for reads | your client brings it | no | works without the app, no keys |
| Desk, registry, runner, `web/agent` | yes, with the simulation | with the testnet backend | only for a real model | for exceptions | part of the app: **no stable interface yet** |
| Contracts, `contracts/agent-policy` | `cargo test` | deployed (v7) | | | usable by any OpenZeppelin smart account 0.8.0 |

## 1. An agent in JavaScript
Install once: `npm ci --prefix sdk --ignore-scripts`. See the answers without a network first:

```bash
node examples/agent-treasury-starter/index.mjs
```

With real contracts, the same steps are ([`testnet.mjs`](../../examples/agent-treasury-starter/testnet.mjs) is the whole file):

```js
import { AgentSession, agentRefusalAdvice } from './sdk/src/index.js';

const session = new AgentSession();                 // new keys, in memory only
await session.create({ startXlm: 20 });             // a smart account with two owner keys, on testnet
const agent = await session.addAgent('buyer', {
  symbols: ['XLM'], maxPerTxUnits: 1, maxPerTxUsd: '1', dailyLimitUsd: '2',
  poolLimitUsd: '3',                                // the budget all agents of this account share
  recipients: [shop], lifetimeSeconds: 3600,
});

const r = await session.agentPay(agent.ruleId, { to: shop, amount: '0.5' });
if (r.outcome === 'refused' && agentRefusalAdvice(r.name).human) {
  const request = session.requestApproval({ ruleId: agent.ruleId, to: shop, amount: '1.5', reason: 'a larger data set' });
  await session.approve(request);                   // both owner keys sign this one payment
}
```

`r.outcome` is `confirmed`, `refused` (the contract said no before anything was sent) or `failed-on-chain`. A network error is thrown, never reported as a refusal. For x402 sellers use `payX402(session, url, { by: agent.ruleId })`; it can also answer `declined` or `unverified-receipt`. **Treat those as open: do not pay again** before `findTransfer` has read the ledger.

## 2. An MCP client
The server speaks MCP over stdio. It holds the agent's restricted key; the owner keys are in another file that it never opens. Set-up, tools and the owner's commands: [integrations/mcp-budget](../../integrations/mcp-budget/README.md).

```json
{ "hpq-budget": { "command": "node", "args": ["/ABSOLUTE/PATH/stellar-agent-treasury/integrations/mcp-budget/server.mjs"] } }
```

**Tested with:** a scripted MCP client, and a program that hands the tools to Claude Haiku 5.5 through the API. Claude Code 2.1.358 connects to the offline server. In Claude Desktop, two conversations bought, asked and read purchases again, with simulated payments, at commit `ab2147c`, operated by OpenAI Codex on the project owner's Mac ([report](MCP-DESKTOP-TEST.md)). **Not tested:** real payments through Claude Desktop, later changes there, a conversation in Claude Code. `node integrations/mcp-budget/client-config.mjs desktop` prints the settings with your paths; [CLIENTS.md](../../integrations/mcp-budget/CLIENTS.md) has the steps for both.

Without a testnet treasury: `node integrations/mcp-budget/offline.mjs` shows the whole path in one command.

## 3. An app with several agents
```bash
node examples/agent-treasury-starter/team.mjs
```

One agent buys, the second gets the same data without a payment, and a larger payment waits for the owner:

```js
const registry = createRegistry({ treasury: treasury.account(), task: 'task-1' });   // one per treasury and task
const research = createDesk({ backend: treasury, agent: 'research', registry, run: 'task-1' });
const operations = createDesk({ backend: treasury, agent: 'operations', registry, run: 'task-1' });

await research.call('buy', { item: 'market-hour', reason: 'hourly prices for the report' });
await operations.call('buy', { item: 'market-hour', reason: 'the same prices' });    // reused, nothing paid
await research.call('ask_owner', { item: 'market-day', reason: 'needs a full day' });
await research.decide(research.requests()[0].id, 'approve');                         // your button, never a tool
```

Things to know before you use it:
- `desk.call(tool, input)` is what a model's tool call becomes. A model gives an item and a reason, never an amount, a payee or a key.
- `decide` must stay out of the model's reach. It is not in the tool list ([tools.js](../../web/agent/tools.js)).
- The catalogue holds this project's own test items, and there are two agent names. A shop of your own needs a change in `tools.js` and `registry.js`.
- Reuse is decided by your app, not by the contract, and only where the seller's terms allow it ([AGENT-SHARING.md](AGENT-SHARING.md)).
- Keep a `journal` ([journal.js](../../web/agent/journal.js)): without one, a restarted app does not know which payment is still open.

## What you must not rely on
- The contract limits what is paid. It does not know whether a purchase is useful, whether data arrived, or that the same thing was bought before.
- agent-policy v7 is the default. v8 is experimental ([V8-READINESS.md](V8-READINESS.md)).
- Fees on testnet change by large factors ([V8-ECONOMICS.md](V8-ECONOMICS.md)).
- The guarantees, one by one, and who gives them: [GUARANTEES.md](GUARANTEES.md). How the parts trust each other: [ARCHITECTURE.md](ARCHITECTURE.md#who-trusts-whom).
