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
| Page reloaded, or tab duplicated, during a payment | The journal in `localStorage` has an entry from before the payment. It is not sent again until the outcome is known |
| Two tabs make the same payment or approve the same request | A browser lock lets one through, the other is told it was already started |
| Double click | The second click finds no waiting request |
| Connection lost after signing | Outcome "not known", never "failed". The same payment is blocked in all tabs until the ledger has answered |
| Confirmation takes too long | Stays open. "Check the outcome" reads the ledger and sends nothing |
| Shop names a wrong or foreign transaction | "Not verified", stays open |
| Shop does not answer, or gives no reference | Stays open. The check searches the ledger for exactly this transfer (payer, payee, asset, amount, and the few ledgers in which the signature was valid). Found once: paid. Not found after the signature expired: it never happened and never can |
| Two agents ask for the last of the shared budget at the same moment | The ledger applies one first. The other fails with the contract's error, moves no money and pays a small network fee |
| Owner approves after the offer changed | Nothing is signed |
| A model turn fails or times out | The run ends. It is not repeated, because it may have been billed |

## Limits of the browser guard
- It knows this browser only. Another device, a private window or cleared storage does not see the journal. The contract's budgets still hold.
- It covers agent payments and owner approvals, in the treasury and in the playground. It blocks the same agent, payee, asset and amount (or the same item) only while the outcome is open. Asking again later, on purpose, is a new payment.
- The contract has no purchase number. An agent key that is used outside this browser can make the same purchase twice, up to its budget.
- A tab that is closed for good takes its throwaway keys with it. Its open entry can then no longer be checked on the page, only in an explorer.
- If two equal payments happened in the same few ledgers, or the node no longer has those ledgers, the check does not guess: the entry stays open.
- Nothing proves delivery. A shop can take a valid payment and send nothing.
- In the simulation, "paid" means the SDK's model of the contract allowed it. It is not evidence about the ledger.

## Limits of the budget MCP server
- `pay` does not buy an address again that this agent, the owner or a sharing agent already bought, unless the call says so. One running server also keeps two calls at the same moment apart.
- **Two servers that run at once on one folder are not kept apart for `pay`.** Both could buy the same address. The contract's limits still hold for the total. Requests to the owner are kept apart between servers too.
- These are rules of the software. The contract does not know what was bought.

## Tested with real payments
`sdk/test/treasury-faults.mjs` runs the page on testnet and cuts its network on purpose. It compares the treasury's balance after each fault. Result of 20 December 2026: 14 of 14 checks passed, no payment was made twice ([record](faults-testnet.json)).
