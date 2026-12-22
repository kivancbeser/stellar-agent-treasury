# Backlog

Order is the working order. "Approval" means the project owner has to say yes first.

## Must be done before a release
| # | Work | Needs |
|---|---|---|
| 0 | Live run with a passkey, two agents and a complete report, best before 25 December: [NEXT-LIVE-RUN.md](NEXT-LIVE-RUN.md). The shared contracts were extended to 21 January 2027 | Approval: testnet and model spending |
| 1 | 24-hour v7/v8 measurement: `mid`, `observe`, `finish` on 21 December | `finish` passed on four accounts; `mid` and `observe` missed |
| 2 | First paid evaluation, then one live run with testnet payments, all recorded | Approval: credential, spending |
| 3 | Replace the replay with a run from this version: replay and recording done locally (`docs/full-orbit/RECORDING.md`); the recording itself still to be made | Approval: model and testnet spending |
| 4 | Public repository, own Vercel project, spend limit, first deployment. Never the Build Your Bridge project or address | Approval: each |
| 5 | Judge guide, README and video for v0.4.0, checked from a clean checkout | 2 |

## Should be done
- Owner approval in the treasury with a real passkey, as in the playground.
- Settle one later v8 payment at the public x402.org facilitator. Approval: testnet write.
- Counters of the hosted planner that all server processes share, if live runs are opened to everyone.
- Second person reads `agent/service.mjs` and `web/agent/desk.js`.
- Ask three developers of agent products to try the starter. Approval: messages.

## Not planned for this version
Mainnet, more model providers, moving v7 accounts to v8, changes to deployed contracts, new integrations.
