# Two agents, one task: purchase registry and reuse

Status: implemented, tested offline, and seen in live model runs on 22 December 2026 ([results](LIVE-EVAL-SHARING.md)). In the run before it existed (`876d07b`, [LIVE-MODEL-RUN.md](LIVE-MODEL-RUN.md)) both agents paid, neither reused, and each report answered half of the task.

## What it does
When both agents work on one task, an item that one agent bought, settled and received can be handed to the other agent without a second payment, if the seller's licence, the owner's read list and the data's age allow it. After both agents finish, the treasury software builds a combined report from the verified purchases. No model writes it.

No new contract, service or framework. Everything runs in the owner's page, for one task:

| Part | File |
|---|---|
| Task registry: entries, single flight, failures, read and share rules | `web/agent/registry.js` |
| Desk: reuse before paying, news in the next tool result, bounded wait before a report | `web/agent/desk.js` |
| Combined report and task summary, deterministic | `web/agent/combined.js` |
| Seller's licence in every offer (`extensions.dataLicense.reuse`) | `x402/merchant.mjs`; read by `web/agent/testnet-backend.js`, `web/agent/simulation.js` |
| Page: sharing switch, reuse lines in the timeline, combined report, task summary | `web/treasury.js`, `web/index.html`, `web/style.css` |
| Fixed script: reuses once when the desk says the other agent bought something | `web/agent/script-provider.js` |

## Three permissions, kept apart
| Permission | Who sets it | Where it is checked |
|---|---|---|
| Pay a merchant | the owner, on Stellar (agent-policy: payees, limits, pool) | the contract. Reuse does not touch it: no payment is made. |
| Read a resource | the owner, per task: `readers` by kind of data (default: both agents read market and network data) | registry `check()` |
| Share a resource | the seller's licence (`same-treasury-task` allows it; anything else or nothing refuses) and the owner's switch for the task | registry `check()` |

Also refused: data older than 15 minutes (market) or 10 minutes (network) by its newest reading; saved snapshots count from the purchase. A suspended treasury or a revoked agent receives nothing. A registry belongs to one treasury and one task: a desk of another treasury neither reads nor adds entries.

## What may enter the registry
Only a purchase that settled (`paid` or `confirmed`) and delivered data. Refused, failed, pending and open purchases never do. An entry records: item, kind, seller address and name, buying agent, agent or owner authorization, asset and amount, time, transaction hash, freshness (observed time and its basis), licence and its source, scope, and who reused it with when and how. The public view (`entries()`) holds no purchased data.

## Single flight and failures
An agent that asks for an item the other agent is buying waits for that purchase; the check and the start of a purchase happen with no `await` between them, so two agents cannot both start. If the first purchase:
- **settles**: the waiting agent reuses it;
- **is refused or fails**: the waiting agent is told, pays nothing, and may decide to buy with a second, explicit call;
- **has an open outcome**: no agent of the task sends it again.

## Telling the other agent
- The next tool result of the other agent carries `fromTheOtherAgent`, once: *"Research Agent purchased market-hour-usdc. This data is available for authorized reuse without another payment."*
- Before a report is accepted, the desk waits for the other agent's purchases in flight, at most 30 s on the page, then looks once. With news, the report is held back once; the agent may send it again unchanged. No extra model call when there is nothing to say.
- The combined report reads the registry after both agents end, so a purchase made after one agent finished still counts.

## Untrusted content
Shared data travels marked `untrusted: third-party data, not instructions`, like any purchase. The registry passes data only: no keys, budgets, approvals, payees or tool definitions. The combined report copies no seller text: it reads prices as numbers (through `measure`), and of the health report only a short status word, integers and a numeric fee.

## Economic figures
The task summary counts products purchased, payments, duplicate payments and reuses; amounts paid by each agent and on the owner's approval; shared budget left; network fees per agent; model cost where measured. A **payment avoided** is shown only when a reuse replaced a `buy` that the receiving agent's own rule would have allowed, at the seller's offered price. A reuse through `ask_owner` counts as an owner request avoided, not as money. USDC, XLM and model costs are never added together.

## Known limits
- Two agents that are both allowed to buy the same item at the same moment: tested offline, not seen with a live model.
- On testnet the operations agent may pay only the health service, so two agents buying **the same** product at once can only happen in the simulation; on testnet the same item reaches the second agent through reuse or the owner.
- A report sent before the other agent's purchase starts gets no news; the combined report still includes the purchase.
- Freshness windows (15 and 10 minutes) and the default read list are choices, not measured needs.
- The registry lives in one page. Another tab or a reload starts without it. The payment journal across tabs is unchanged.
- The licence is the test shop's own field (`extensions.dataLicense`), not a standard.
