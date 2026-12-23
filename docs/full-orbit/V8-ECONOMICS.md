# What a two-agent treasury costs, on v7 and v8

The testnet's storage price changed by a factor of more than 900 within one hour on 22 December 2026. This page has both measurements. Costs are in test XLM.

| | 18:28 UTC | 19:18 UTC |
|---|---|---|
| Rent price, stroops per KB | 4,352,029 | **4,744** |
| Average live state | 7.225 GB | 7.248 GB |
| The network's target size | 7.0 GB | **9.0 GB** |

**Why it fell:** the live state did not shrink. The network's target size was raised from 7.0 to 9.0 GB. Above the target the price rises 5,000 times faster than below it. All other price settings are the same in both readings.

**Can it come back? Yes.** The state grew by about 0.19 GB in 5,500 ledgers (under 8 hours). If it kept growing at that speed, it would pass 9 GB around **25 December**, and the price would then jump again within hours. This is a straight line through three readings, not a forecast by the network. Below the target the price stays at or under 10,000 stroops per KB.

## Now: 22 December, 19:18 UTC
- **Both versions are affordable and stay under this shop's 2 XLM limit**, also without paying records in advance. The highest payment is 0.43 on v7 and 0.12 on v8.
- **Paying in advance is not needed at this price** and makes every total higher. It protects single payments when the price rises.
- **v8 costs more to register** (0.63 against 0.35 for two agents) **and less to pay.** Over a whole life it saves 4% for one payment and about half for 100.
- **v7 stays the default.** The price no longer forces a change, and v7 has the evidence.

### The whole life of a treasury
Local measurement of the deployed policy Wasm, priced with the network's settings of that moment. Creating the smart account adds 0.07 to every row (simulated).

| Payments | Version | Two agents registered | Stop switch | In advance | First payment of each agent | All payments | Total |
|---|---|---|---|---|---|---|---|
| 1 | v7 | 0.35 | 0.04 | none | 0.43 | 0.43 | **0.82** |
| 1 | v8 | 0.63 | 0.04 | none | 0.12 | 0.12 | **0.79** |
| 10, one a day | v7 | 0.35 | 0.04 | none | 0.43 and 0.41 | 1.18 | **1.57** |
| 10, one a day | v8 | 0.63 | 0.04 | none | 0.12 and 0.10 | 0.35 | **1.02** |
| 100, ten a day | v7 | 0.35 | 0.04 | none | 0.43 and 0.40 | 1.87 | **2.25** |
| 100, ten a day | v8 | 0.63 | 0.04 | none | 0.12 and 0.09 | 0.50 | **1.16** |
| 100, ten a day | v7 | 0.35 | 0.04 | 1.17 | 0.07 and 0.07 | 0.79 | **2.35** |
| 100, ten a day | v8 | 0.63 | 0.04 | 0.41 | 0.003 and 0.002 | 0.16 | **1.23** |

### Single operations
Simulated on the real contracts, on two v7 and two v8 accounts from 20 December. Includes the RPC's margin.

| Operation | v7 | v8 |
|---|---|---|
| Create the smart account | 0.0736 | 0.0736 |
| Add an emergency rule | 0.0231 | 0.0231 |
| Register one more agent (one asset) | 0.1194 | 0.2450 |
| Agent payment, the first of a new day | 0.0552 | 0.0036 |
| Owner-approved payment | 0.0028 | 0.0028 |
| Change the shared limit | 0.0026 | 0.0025 |
| Suspend all agents | 0.0718 | 0.0718 |
| Revoke one agent | 0.0723 | 0.0723 |
| Resume | 0.0320 | 0.0320 |

### Facilitators
| Limit | v7 | v8 |
|---|---|---|
| This shop's own facilitator, 2 XLM | every payment fits | every payment fits |
| 0.005 XLM, the default of the x402 Stellar package (2.34.0) | only later payments that extend no record (0.0016), and owner payments | with records paid in advance every payment fits (at most 0.0026 in the local measurement); without, the first payments do not (0.12) |

The public x402.org facilitator lists Stellar testnet as supported (read on 22 December). It does not publish its fee limit, and until 22 December only an owner-approved payment had settled there ([record](../../x402/evidence.json)). On 23 December one agent payment with v8 did ([record](v8-public-facilitator.json)). That it uses the default is an **assumption**.

## The shared contracts were extended
They would have left the live state from 24 December. On 22 December, 19:17 UTC, nine entries were extended to 30 days with nine transactions and **137.0810 test XLM** (real fees). They now last until about **21 January 2027, 19:17 UTC**. Only `ExtendFootprintTtl` was used. The content of every entry has the same hash before and after. Transactions, ledgers and exact values: [ttl-extensions.json](ttl-extensions.json).

The three older contracts of the signer demo and the Build Your Bridge version (USD policy v1, dual-limit policy v2, test oracle) were extended the same way at 20:15 UTC: six transactions, **61.9281 test XLM**, until about 21 January 2027 ([ttl-extensions-earlier.json](ttl-extensions-earlier.json)). The unsupported function guard was not extended and ends on 25 December.

A treasury's own records are separate: each account has its own lifetime.

## Earlier the same day: 18:28 UTC, very high price
Kept as evidence of what a high price does. Files: [economics](economics-high-rent-2026-12-22.json), [simulations](economics-simulated-high-rent-2026-12-22.json), [lifetimes](contract-lifetimes-high-rent-2026-12-22.json). "Now" in this section means 18:28 UTC.

### Short answer
- **v7 cannot buy from a shop now.** Its cheapest payment after set-up is about 43 XLM when payments follow each other. The shop accepts at most 2 XLM.
- **v8 can, but only when the agents' records are paid for in advance.** Then every payment in all five schedules stays under 2 XLM, the highest at 1.10 XLM. Without that step its first two payments cost 110 and 83 XLM.
- **v8 does not make the treasury cheap.** It costs more to register an agent and less to pay. For one single payment v8 saves 4%. For 100 payments it saves about half.
- **Neither version fits the public x402.org facilitator now.** Its limit is 0.005 XLM and the cheapest v8 payment is 0.0104 XLM.

### The whole life of a treasury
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

Creating the smart account adds 65 XLM to every row (simulated). Paying in advance is a move from payments to set-up, not a saving: it **raises** the total. It is there so that no single payment is refused for its fee. Two more schedules (10 payments ten minutes apart, 100 payments over 28 days) are in [the file](economics-high-rent-2026-12-22.json).

At the network's target size (10,000 stroops per KB) the same treasuries would cost 1.6 to 5.7 XLM in total. That is a **projection**, not a price anyone can pay today.

### Single operations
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

### Where the money goes
| Cost | v7 | v8 |
|---|---|---|
| New storage | Three or more records per agent, each paid for at least 7 days | One agent record and one list of spends |
| Lifetime | Every record a payment reads is extended to 30 days once it has fewer than 29 | Own records paid to 30 days at registration, topped up on the last day. The list lives 2 days |
| Growth | Each payment makes permanent records longer | Each payment adds 45 bytes to the short-lived list |
| Same for both | The account's rule, signer and policy records, and the token balance: extended to 30 days once they have fewer than 29 | |

That last line is why v8 also needs the advance payment. `keepAgentRecordsAlive` covers these records too and takes the number of days the agents will pay.

### Limits that a high price reaches
A Stellar transaction states its fee in 32 bits, so it can offer at most about 429 XLM. At this price registering the first v8 agent took 303 XLM, and extending the shared contracts to 14 days was simulated at about 58,000 XLM, only possible in many small steps.

## How it was measured
| Kind | How | Reproduce |
|---|---|---|
| Simulated | Signed calls on real accounts, answered by the RPC. `sendTransaction` is replaced by a function that throws | `node scripts/economics-simulate.mjs` (needs the throwaway keys, which are not in the repository) |
| Local | The deployed Wasm, fetched by hash, in a local Soroban host. Two assets, one payee per agent, as in the app | `node scripts/economics.mjs` |
| Projection | The same resources at another rent price | `node scripts/economics.mjs --price 10000` |

**Not measured:** a real payment at either price, a first payment on a new account on testnet (a simulation cannot build on another one, so this would need a new treasury), and the price of the next days. Not included in the local figures: transaction size, inclusion fee and RPC margin.

**Corrected during the work:** the local host kept the owner's one-time number for the longest possible time, which made each set-up step about 38 XLM too expensive. The script now prices it at the network's minimum.
