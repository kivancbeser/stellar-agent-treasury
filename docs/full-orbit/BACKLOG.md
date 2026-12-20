# Backlog

Order is the working order. "Approval" means the project owner has to say yes first.

## Must be done before a release
| # | Work | Needs |
|---|---|---|
| 1 | 24-hour v7/v8 measurement: `start`, `mid`, `finish` | Approval: testnet writes |
| 2 | Install `@anthropic-ai/sdk` at an exact version, first live runs against the simulated treasury, record all of them | Approval: dependency, credential, spending |
| 3 | Connect `testnet-backend.js` to the treasury screen: set-up of a two-agent treasury, journal, "check the outcome" | Approval to test: testnet writes |
| 4 | USDC on testnet for the treasury: trustline and a small path payment by the throwaway account, or XLM if that is unreliable | Approval: testnet writes |
| 5 | The last-dollar scenario on testnet with two payments sent at the same moment, recorded with the contract's own answer | 3 |
| 6 | Replace the replay with a run from this version, if there is a complete one | 2, 3 |
| 7 | Run `examples/agent-treasury-starter/testnet.mjs` once and record it | Approval: testnet writes |
| 8 | Public repository, own Vercel project, spend limit, first deployment. Never the Build Your Bridge project or address | Approval: each |
| 9 | Judge guide, README and video for v0.4.0, checked from a clean checkout | 5, 6 |

## Should be done
- Settle one later v8 payment at the public x402.org facilitator. Approval: testnet write.
- Counters of the hosted planner that all server processes share, if live runs are opened to everyone.
- Second person reads `agent/service.mjs` and `web/agent/desk.js`.
- Ask three developers of agent products to try the starter. Approval: messages.

## Not planned for this version
Mainnet, more model providers, moving v7 accounts to v8, changes to deployed contracts, new integrations.
