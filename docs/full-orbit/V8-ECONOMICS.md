# What a two-agent treasury costs now, on v7 and v8

Measured on 22 December 2026, 18:28 UTC, at a rent price of **4,352,029 stroops per KB**. That is 435 times the price at the network's target size. The price rose from 4,221,018 to 4,352,029 in the twenty minutes of this work, so read every XLM figure as "at that moment". **No transaction was sent.**

## Short answer
- **v7 cannot buy from a shop now.** Its cheapest payment after set-up is about 43 XLM when payments follow each other. The shop accepts at most 2 XLM.
- **v8 can, but only when the agents' records are paid for in advance.** Then every payment in all five schedules stays under 2 XLM, the highest at 1.10 XLM. Without that step its first two payments cost 110 and 83 XLM.
- **v8 does not make the treasury cheap.** It costs more to register an agent and less to pay. For one single payment v8 saves 4%. For 100 payments it saves about half.
- **Neither version fits the public x402.org facilitator now.** Its limit is 0.005 XLM and the cheapest v8 payment is 0.0104 XLM.
- **The more urgent problem is not v7 or v8.** The shared contracts leave the live state from 24 December, see below.

## The whole life of a treasury
Local measurement of the deployed policy Wasm, priced with the network's settings of that moment. In test XLM.

| Payments | Version | Two agents registered | Stop switch | Records paid in advance | All payments | Total | Payments above 2 XLM |
|---|---|---|---|---|---|---|---|
| 1 | v7 | 313 | 33 | none | 392 | **738** | 1 of 1 |
| 1 | v8 | 569 | 33 | none | 110 | **712** | 1 of 1 |
| 1 | v7 | 313 | 33 | 707 | 44 | **1,096** | 1 of 1 |
| 1 | v8 | 569 | 33 | 227 | 1.1 | **831** | 0 |
| 10, one a day | v7 | 313 | 33 | none | 1,062 | **1,408** | 10 of 10 |
| 10, one a day | v8 | 569 | 33 | none | 305 | **907** | 10 of 10 |
| 10, one a day | v7 | 313 | 33 | 1,076 | 96 | **1,518** | 2 of 10 |
| 10, one a day | v8 | 569 | 33 | 373 | 6.1 | **981** | 0 |
| 100, ten a day | v7 | 313 | 33 | none | 1,545 | **1,891** | 28 of 100 |
| 100, ten a day | v8 | 569 | 33 | none | 323 | **926** | 20 of 100 |
| 100, ten a day | v7 | 313 | 33 | 1,076 | 575 | **1,997** | 10 of 100 |
| 100, ten a day | v8 | 569 | 33 | 373 | 21 | **995** | 0 |

Creating the smart account adds 65 XLM to every row (simulated). Paying in advance is a move from payments to set-up, not a saving: it **raises** the total. It is there so that no single payment is refused for its fee. Two more schedules (10 payments ten minutes apart, 100 payments over 28 days) are in [economics.json](economics.json).

At the network's target size (10,000 stroops per KB) the same treasuries would cost 1.6 to 5.7 XLM in total. That is a **projection**, not a price anyone can pay today.

## Single operations
Simulated on the real contracts and the current ledger, on two v7 and two v8 accounts from 20 December. The figures include the RPC's margin, so the charge is lower. The accounts of one version differ by less than 0.01 XLM.

| Operation | v7 | v8 |
|---|---|---|
| Create the smart account | 64.80 | 64.80 |
| Add an emergency rule | 18.07 | 18.07 |
| Register one more agent (one asset) | 104.32 | 219.94 |
| Agent payment, the first of a new day | 48.47 | 1.06 |
| Owner-approved payment | 0.0132 | 0.0132 |
| Change the shared limit | 0.0130 | 0.0130 |
| Suspend all agents | 64.14 | 64.14 |
| Revoke one agent | 64.53 | 64.53 |
| Resume | 26.70 | 26.70 |

An owner payment is cheap here because the owner's records had been extended a day earlier. Suspending is expensive the first time, because it writes a new record and extends the emergency rule for 30 days.

## Where the money goes
| Cost | v7 | v8 |
|---|---|---|
| New storage | Three or more records per agent, each paid for at least 7 days | One agent record and one list of spends |
| Lifetime | Every record a payment reads is extended to 30 days once it has fewer than 29 | Own records paid to 30 days at registration, topped up on the last day. The list lives 2 days |
| Growth | Each payment makes permanent records longer | Each payment adds 45 bytes to the short-lived list |
| Same for both | The account's rule, signer and policy records, and the token balance: extended to 30 days once they have fewer than 29 | |

That last line is why v8 also needs the advance payment. `keepAgentRecordsAlive` now covers these records too and takes the number of days the agents will pay.

## The shared contracts run out before the deadline
Every treasury uses the same deployed contracts. Their time on the ledger ends as follows ([contract-lifetimes.json](contract-lifetimes.json), `node scripts/contract-lifetimes.mjs`):

| Contract | Ends about (UTC) | Extend to 14 days, simulated |
|---|---|---|
| ML-DSA-44 verifier | 24 December, 10:42 | 1,716 XLM |
| Smart account code | 24 December, 10:52 | 21,584 XLM |
| agent-policy v7 | 26 December, 11:36 | 15,497 XLM |
| agent-policy v8 | 26 December, 18:38 | 17,916 XLM |
| agent-brake | 27 December, 02:51 | 1,742 XLM |
| WebAuthn verifier | June 2027 | not needed |

After that a contract is archived, not lost. Someone must pay to restore it before it can be used. From 24 December this stops every new treasury and every owner signature, also in the earlier version of this project, which uses the same account code and verifier.

A Stellar transaction states its fee in 32 bits, so it can offer at most about 429 XLM. An extension can be split into short steps. A restore cannot, and by the formula the account code would need several thousand XLM at this price. **Inferred, not tried:** once archived, the account code may not be restorable with an ordinary transaction until the price falls. The same limit also stands above registering a v8 agent: 303 XLM now.

## How it was measured
| Kind | How | Reproduce |
|---|---|---|
| Simulated | Signed calls on real accounts, answered by the RPC. `sendTransaction` is replaced by a function that throws | `node scripts/economics-simulate.mjs` (needs the throwaway keys, which are not in the repository) |
| Local | The deployed Wasm, fetched by hash, in a local Soroban host. Two assets, one payee per agent, as in the app | `node scripts/economics.mjs` |
| Projection | The same resources at another rent price | `node scripts/economics.mjs --price 10000` |

**Not measured:** a real transaction at this price, a first payment on a new account on testnet (a simulation cannot build on another one, so this would need a new treasury), and the price of the next days. Not included in the local figures: transaction size, inclusion fee and RPC margin.

**Corrected during the work:** the local host kept the owner's one-time number for the longest possible time, which made each set-up step about 38 XLM too expensive. The script now prices it at the network's minimum.
