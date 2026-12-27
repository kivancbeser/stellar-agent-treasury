# Demo video: 90 seconds

A longer version that opens with the race: [VIDEO-PLAN.md](VIDEO-PLAN.md).

A script for a screen recording of the published site. Nothing is recorded or published yet. Every scene is a replay or a simulation, so filming sends no transaction.

**Before filming.** Open the site at 1440 × 900 with an empty browser profile. Leave the badges in the picture: they tell the viewer what is recorded. Speak slowly; the text is about 190 words.

| Time | On screen | Say |
|---|---|---|
| **0:00** Hook | First page. The moving picture, on "Last dollar" | "Give every AI agent its own limit, and together they can still spend more than you meant to. Stellar Agent Treasury gives them one treasury and one budget that a contract enforces." |
| **0:15** One team budget | Scroll to "What is different here?" | "Each agent has its own limit, and one budget covers all of them together. The money stays in the smart account, and a contract checks every agent payment." |
| **0:30** Last dollar | Back to the top. Press **Watch last-dollar race replay**. Let it finish. Press **›** and **Play again** for a second race | "One dollar and five cents are left. Two agents ask for one dollar at the same moment. Alone, each request would pass. Stellar puts both in the same ledger. One is paid. One is refused. We recorded this five times on testnet, with a script making the requests." |
| **0:55** Owner and accounts | Scroll to "Where did the money go?" Point at the dark card, then at the dashed one | "In this recorded run, from 23 December, a real AI model decided. The agents used two of twelve dollars, so ten remain. A six-dollar purchase was more than either agent may pay at once. A person approved that one payment with a passkey and a post-quantum key. It does not touch the agents' budget." |
| **1:15** Proof and limits | Press **Verify on-chain proofs**. Open the refused transaction on Stellar Expert. End on "Scope & Verification Status" | "Every payment is on the public ledger. This is testnet only and not audited. The post-quantum key protects owner approvals, not the whole system. The code is open." |
| **1:30** End | Name and address of the site | |

## Do not say
- "First", "only", "quantum-safe" or "production-ready".
- That the AI run used ML-DSA-65. The recorded AI run is from 23 December and used ML-DSA-44. The passkey and ML-DSA-65 payment of 24 December was a separate demonstration without a model.
- That Claude Desktop made a real payment, or that a person approved in the [test of 27 December](MCP-DESKTOP-TEST.md). The payments were simulated and the owner's answer was scripted.
- That a payment can never happen twice. The contract limits the total; the software avoids repeats.
- That AI agents ran the races. A script did.
- That the video shows a live payment. It shows recordings.
- That the contracts are new for Full Orbit. They come from Hybrid PQ Signer ([boundary](../../README.md#prior-work-boundary)).
- Any survey result that is not counted in [MARKET-VALIDATION.md](MARKET-VALIDATION.md).

## If something is slow
Stellar Expert can take a few seconds. Open the transaction in a second tab before filming. If it is down, show the same transaction in the judge tour, step 7.
