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

## Who waits for whom
An agent waits for the other agent's purchase or owner request **only if it could receive the data**: sharing is on, the seller's licence allows it, the owner lets this agent read this kind of data, and this kind of data may be reused at all. Otherwise each agent decides alone, and its own request reaches the owner. Until 23 December 2026 an agent also waited when sharing was off, and its request never reached the owner ([the run that showed it](PASSKEY-RUN-2026-12-23.md)).

## Buying the same data again
With sharing off, or where reuse is not allowed, a second purchase is possible and never automatic for the owner. The approval names the earlier purchase: item, agent, amount, time, why it is not reused, and the extra cost. It is not called a duplicate when the merchant or the licence differs, or when the earlier data is too old to reuse. The owner is also told when the other agent is paying for the item, asks for it too, or has a payment for it with an unknown outcome. The warning uses this task's records only, and shows no data.

## What became of a request
Every item has one status (`web/agent/status.js`), and the agent gets it with its accounts: not requested, being bought, waiting for the other agent, waiting for the owner, being paid by the owner, declined by the owner, cancelled, no answer in time, not available from the other agent, refused by the rules, payment failed, outcome not known, paid but data not delivered, delivered, reused. Only "declined by the owner" means that the owner said no. A report that says so without such a record is marked on the page. The check uses fixed patterns and can miss a sentence.

## Settings of a run
The page shows agents, limits, shared budget, sharing, owner approval, payments, model and fee limits before a run. They are copied when it starts, cannot be changed while it runs, and are kept in the recording (`meta.config`). The sharing choice is kept for the tab: a reload does not switch it back on.

## Single flight and failures
An agent that asks for an item the other agent is buying, and that it could receive, waits for that purchase; the check and the start of a purchase happen with no `await` between them, so two agents cannot both start. If the first purchase:
- **settles**: the waiting agent reuses it;
- **is refused or fails**: the waiting agent is told, pays nothing, and may decide to buy with a second, explicit call;
- **has an open outcome**: neither agent sends it again, if the data could have been shared. Where it could not, the other agent's purchase is a separate one, and the owner is told about the open payment.
- **was paid but brought no data**: it is not called delivered, and the buyer does not pay again.

If the answer is lost after the payment was signed, the outcome is "not known", never "not sent".

## Telling the other agent
- The next tool result of the other agent carries `fromTheOtherAgent`, once: *"Research Agent purchased market-hour-usdc. This data is available for authorized reuse without another payment."*
- Before a report is accepted, the desk waits for the other agent's purchases in flight, at most 30 s on the page, then looks once. With news, the report is held back once; the agent may send it again unchanged. No extra model call when there is nothing to say.
- A payment that the owner has just approved is waited for, at most 90 s, and the report is held back once so that the agent can read the data. On 23 December 2026 an agent reported 0.7 s after the approval and missed it ([run](PASSKEY-SHARING-RUN-2026-12-23.md)).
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
