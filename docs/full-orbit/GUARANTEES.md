# What is guaranteed, and by whom

| Statement | Contract | SDK | This browser | Shop |
|---|---|---|---|---|
| An agent cannot pay above its limits, the shared limit, or an unapproved recipient | **Yes** | Checks first | – | – |
| A suspended, revoked or expired agent cannot pay | **Yes** | – | – | – |
| One signature pays once | **Yes** (nonce and expiry) | – | – | – |
| An owner approval covers one exact payment | **Yes** | Compares payee, asset, amount and address with the new offer before signing | Button works once | – |
| An x402 payment counts as paid only if the ledger shows payer, payee, asset and amount | – | **Yes** | Shows it as open otherwise | – |
| The same purchase is not made twice | **No** | No | Yes, within the limits below | Not promised |
| You receive the data you paid for | No | No | Says so if it is missing | Its responsibility |
| v7 and v8 agents do not add up to two budgets | **No** | Refuses to add the second one | Scanner warns | – |

## What happens when something goes wrong
| Case | Result |
|---|---|
| Page reloaded, or tab duplicated, during an owner approval | The journal in `localStorage` has an entry from before the payment. It is not sent again until the outcome is known |
| Two tabs approve the same request | A browser lock lets one through, the other is told it was already started |
| Double click | The second click finds no waiting request |
| Connection lost after signing | Outcome "not known", never "failed". The item cannot be bought again in this run |
| Confirmation takes too long | Stays open. "Check the outcome" reads the ledger and sends nothing |
| Shop names a wrong or foreign transaction | "Not verified", stays open |
| Shop does not answer, or gives no reference | Stays open. The page links to the account's payments |
| Owner approves after the offer changed | Nothing is signed |
| A model turn fails or times out | The run ends. It is not repeated, because it may have been billed |

## Limits of the browser guard
- It knows this browser only. Another device, a private window or cleared storage does not see the journal. The contract's budgets still hold.
- It covers owner approvals in the testnet playground. Agent purchases there are protected within one tab. The treasury screen is simulated, so it does not need it yet.
- Nothing proves delivery. A shop can take a valid payment and send nothing.
- In the simulation, "paid" means the SDK's model of the contract allowed it. It is not evidence about the ledger.
