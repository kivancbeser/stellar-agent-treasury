# Where this project comes from

This repository continues an existing project. Nothing here hides that.

| | |
|---|---|
| Original project | Hybrid PQ Signer, https://github.com/kivancbeser/hybrid-pq-signer |
| Baseline | `v0.3.0-alpha.6`, commit `87e4a9497e6cb1827e7bebb4e99bd8739f63519c`, 19 December 2026 |
| History | All 35 commits up to the baseline are kept as they were, with author and date |
| Earlier competition | The baseline was submitted to **Build Your Bridge**. Its repository, tags, site, contracts and videos are not changed from here |
| This competition | **Stellar Hacks: Full Orbit** |
| Branch | `full-orbit/v0.4.0` |

## Timeline
| Date (UTC+1) | What |
|---|---|
| 17 Dec 2026, 15:28 | First commit: passkey and ML-DSA signatures for OpenZeppelin smart accounts |
| 17 to 18 Dec | v0.1: verifier contracts, account upgrade, Touch ID test |
| 19 Dec, until 12:06 | v0.3.0-alpha.1: agent-policy contract, shared budget, emergency stop |
| 19 Dec | alpha.2 to alpha.6: x402 shop, one recorded model run, v8 experiment, new app design |
| 20 Dec | Baseline checked in a clean copy. Work for Full Orbit starts |

## Existed before 20 December
The contracts (agent-policy v7 and v8, agent-brake, verifiers), the SDK, the x402 shop and facilitator, the testnet playground, the judge tour, the visual design, the read-only MCP server, and the recorded model run of 19 December that the replay mode shows.

## New for Full Orbit
Everything after the baseline commit:
```bash
git log --oneline 87e4a94..HEAD
git diff --stat 87e4a94..HEAD
```
In short: the agent treasury screen, the interface between a model and the treasury, the hosted planner with cost limits, the simulated treasury, the payment journal shared by tabs, v8 support in SDK and scanner, the 24-hour measurement script and the starter example. [PROGRESS.md](PROGRESS.md) has the details and what is not done.

AI coding tools (Claude Code) were used for the work. Commits say so.
