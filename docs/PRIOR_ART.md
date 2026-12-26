# Prior art and how this project differs

First review 2026-12-17, additions 2026-12-23 and 2026-12-24. From public repositories and documentation. Rows other than OpenZeppelin's spending-limit policy and Manatee's verifier, which we read in source, are summaries of what those projects describe publicly. They may be incomplete or out of date. Corrections welcome.

| Project | What it does | Overlap with this project | Difference |
|---|---|---|---|
| **Stellar docs** — *Choosing an ML-DSA Setup*, *Adding ML-DSA to an Existing Account* | Official guidance: ML-DSA for sensitive actions only; upgrade existing accounts by add → test → tighten | The design idea and the upgrade order come from here | Guidance only. We ship a scanner, an upgrade planner that enforces the order, and a USD allowance policy |
| **Manatee Wallet** (Lightsail Network) | Passkey + ML-DSA smart-account wallet; ML-DSA verifier (MIT) | We reuse its verifier unchanged; signatures are format-compatible | A wallet, not infrastructure for other wallets. No USD allowance, scanner or upgrade planner |
| **OpenZeppelin `stellar-accounts` spending-limit policy** | Reusable policy: rolling-window limit on transfers, in token units | Same policy pattern: rolling window, transfer interception | Ours prices spending in **USD** via Reflector, shares one budget across rules and tokens, and gates the **passkey-only** path while large amounts need ML-DSA |
| **OpenZeppelin threshold policies** | m-of-n signer thresholds | — | A threshold below n can make ML-DSA optional. Our scanner flags it and our planner refuses it (shown on testnet) |
| **Nido / Perch** | Passkey + ML-DSA-65 policy framework | Hybrid passkey + ML-DSA authorization | No Reflector-priced cumulative allowance or account scanner described |
| **LATTICE** | OZ policy requiring ML-DSA per call; Ed25519; token-unit allowances | Policy-based ML-DSA on OZ accounts | Ours: passkey as everyday signer, USD pricing, upgrade path for existing accounts |
| **AegisQ** | Reflector USD limit inside a custom account | Oracle-priced limit | Custom account rather than a reusable OZ policy; no in-place upgrade of existing OZ accounts |
| **brunomlr/mldsa-smart-account-demo** | ML-DSA verifier for OZ accounts (demo) | ML-DSA External signer | No allowance, scanner or planner |
| **Agent spending-limit builds at Stellar hackathons** (e.g. StellarGuard, SpendGuard, Watchdog, OrbitSafe — Stellar Hacks: Agents; found via Stellar Raven/Scout, 2026-12-17) | On-chain spending rules for AI-agent wallets | Contract-enforced spending limits | Agent wallets with their own limit contracts; none of those found add post-quantum signatures or upgrade existing OZ accounts |
| **Crossmint smart wallets** ([v3.0.0](https://github.com/crossmint/stellar-smart-account/releases/tag/v3.0.0), released 2026-12-14) | Own account contract with ML-DSA-65 and 87 signers, alone or in a multisig with a classic key; versioned migrations; policies for AI-agent signers | Hybrid signing, in-place upgrade, agent limits | Different account family (custom `__check_auth`), not OpenZeppelin |

## Added 23 December 2026

From the projects' own READMEs, and Veil's verifier source. We ran none of them. A feature that is not mentioned here may still exist.

| Project | What it describes | Overlap | Difference we see |
|---|---|---|---|
| [Veil](https://github.com/Miracle656/veil) (`a94545c`) | OpenZeppelin-based passkey wallet with ML-DSA-65; agent key with a daily limit and a recipient list; x402 | Hybrid owner, limited agent | A consumer wallet. A budget shared by several agents is not described |
| [Latch](https://github.com/3K1-Labs/latch-contracts) (`c2c7285`) | OpenZeppelin-based accounts with an ML-DSA-65 verifier, session and spending-limit policies | Verifier and policies | Contracts for accounts, not an agent treasury |
| [Halyard](https://github.com/devorun/halyard) (`933aa50`) | ML-DSA-65 owner, Ed25519 agent with a budget and approved recipients; MCP server; x402 | **Strong** | A budget shared by several agents and USD pricing are not described; ours has both |
| [Kikko](https://github.com/FatihX1X/Kikko) (`548bb31`) | ML-DSA-65 vault; agent keys are ML-DSA too; Claude through MCP; recovery | **Strong** | Its agents are post-quantum and it has recovery. Ours are not and have none |
| [Purq](https://github.com/Zireaelst/purq) (`50b4b52`) | ML-DSA-65 for owner and agent; pays through the public x402.org facilitator | **Strong** | Its agent payments settle through the public facilitator. Ours need our own with the default policy; with the experimental v8 one payment settled there |
| [OrbitGuard](https://github.com/xoqoniy/orbitguard) (`9d6b55b`) | ML-DSA-44 owner, Ed25519 agent with limits, in one contract | **Strong** | Own contract, not an OpenZeppelin account |
| [Quasar](https://github.com/gifarz/quasar) (`1e115c5`) | ML-DSA-65 guardian, passkey operators, limited agent keys, HTTP 402 channels | **Strong** | Own account contract; payment channels, which we lack |

**A post-quantum owner key with a limited agent key is therefore not special to this project.** What we put forward is one budget that several agents share, enforced by the contract and [tested with simultaneous payments](full-orbit/REVIEW-PACKAGE.md#five-shared-budget-races). **That is not unique either**: see AgentVault below.

## Added 24 December 2026: shared budgets

From READMEs, and the contract source of the first three. We ran none of them.

| Project | What it has | Difference we see |
|---|---|---|
| [AgentVault](https://github.com/forfito10/stellar-agent-vault) (`37d3b53`) | **One on-chain budget per task, shared by several agents.** Limits per agent and UTC day, a list of merchants. **Refuses the same invoice twice on-chain, and has a one-command live demo. We have neither** | The money sits in its own vault contract. Ours stays in the smart account, counts USD over any 24 hours, lets the owner approve one payment above a limit, and shows the last-dollar refusal on a ledger, not only in simulation |
| [Leash](https://github.com/xenon231tech/leash) | "One vault, many agents", x402 | Limits per agent. A total for all agents is not described |
| [Bridle](https://github.com/Hoya1203/bridle) | Vault with rolling limits | Totals per agent and per agent and payee, not for all agents together |
| [AgentLeash](https://github.com/jayhahn1/agentleash) | Several agents compete for one payment | One payment, not a shared budget |
| [Kendali](https://github.com/0xyudz/kendali) | Treasury for agents | A shared daily budget is on its roadmap |

## Added 26 December 2026: limits inside a smart account

From READMEs and contract source, at the commits below. We ran none of them, and they may have changed since. "Not identified" means that we did not see it in the reviewed version.

| Project, reviewed version | What it has | How ours differs |
|---|---|---|
| [Stipend](https://github.com/Abhishek-B-R/hack-stellar-full-orbit), `a5d0e4b`, 25 December 2026 | **The closest to ours.** OpenZeppelin smart account, a USD budget per agent for 30 days, approved vendors, x402, an MCP server, one-time approval with a passkey. Its refusals are failed transactions on the ledger, and one command runs a live demo | Ours adds one USD budget for all agents together, an ML-DSA key for owner approvals and a recorded run with an AI model. We did not identify these in the reviewed version |
| [Quasar](https://github.com/gifarz/quasar), `6330f0b`, 26 December 2026 (newer than the row above) | USD caps for each agent key inside the account, an ML-DSA-65 guardian, passkeys, payment channels | Ours adds one budget for all agents together. We did not identify one in the reviewed version. It has payment channels, which we lack |
| [AegisPQ](https://github.com/mevlanayalcin/aegispq-stellar), `f5ff2bf`, 16 December 2026 | ML-DSA vault. Two workers race to pay one invoice, and its contract lets one payment through | It protects against paying an invoice twice, which our contract does not. Our races test a shared budget |

## What we added in Hybrid PQ Signer (as of 17 December 2026)

None of the parts is new on its own: hybrid signatures, in-place upgrades and spending limits all exist. Our contribution was to combine them for **existing** OZ smart accounts. Many related projects have appeared since, and we have not checked whether one of them does the same:

1. A **conservative scanner** that reports every authorization path still usable without ML-DSA, including threshold-policy and self-scoped admin bypasses, and never calls unknown setups secure.
2. An **upgrade planner** that follows add → test → protect → tighten, derives progress from chain state, and refuses configurations it cannot reason about.
3. A **cumulative, oracle-priced allowance** that decides when the post-quantum signature is required.

We make no claim to be first, and no claim about adoption or demand.
