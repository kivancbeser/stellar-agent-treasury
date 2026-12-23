# A run with a person at the passkey, 23 December 2026

Status: checked against the ledger by the team that wrote the software; no independent review. **The run finished, but it did not show data reuse.** It bought one dataset twice and exposed a fault in our software, fixed the same day. It is not the recording on the site; that is [the second run of the day](PASSKEY-SHARING-RUN-2026-12-23.md).

Stellar testnet, test money, throwaway accounts. Unaudited software. 23 December 2026, 09:05 to 09:07 UTC. Two agents decided by a live model (Claude Haiku 5.5). Agent-policy v7. Treasury `CDWQUHGWKOYRDCFGEEGJWEWMZK7EODS3BF5BGRIY25QQRU6IDLZMCKFG`.

Task: "Compare the price moves of XLM, BTC, ETH and SOL in the last hour with the last 20 hours."

## What a person did
By the operator's account, one person did all of this by hand in an ordinary browser window: created the passkey, read and approved the settings, approved the three rules of the set-up, started the task, and approved two payments. No automation tool controlled the browser (`navigator.webdriver` was false in the recording). The two agents chose what to ask for.

## Payments
| Amount | For | Authorized by | Transaction |
|---|---|---|---|
| 2 USDC | hourly prices | Research Agent, inside its own limits | [`7cb940f9…`](https://stellar.expert/explorer/testnet/tx/7cb940f9a086718676a264619956bdb34293cd4dc0cac9a54400658598fc3bc9) |
| 2 USDC | hourly prices, a second time | the owner, asked by the Operations Agent | [`537a126d…`](https://stellar.expert/explorer/testnet/tx/537a126db1eec6edebf80139cd15417a120cae7a7ab18e2399be4347b4b322c5) |
| 6 USDC | prices of 20 hours | the owner, asked by the Operations Agent | [`d973ab9b…`](https://stellar.expert/explorer/testnet/tx/d973ab9b1b921cc93e05a9801eaf1e096b085c63221dd09f7351e75e5bad0737) |

Why the owner was needed: 6 USDC is above the $5 limit per payment, and the Operations Agent may not pay the data shop at all.

| | Before | After |
|---|---|---|
| Balance | 40 USDC | 30 USDC |
| Shared budget left, 24 hours | $12 | $10.00 |
| Research Agent, own budget left | $8 | $6.00 |
| Operations Agent, own budget left | $8 | $8 |

The two payments of the owner changed the balance and no agent budget. The rules of the account were the same before and after.

Set-up and run together: 14 transactions, none failed, 0.4872073 test XLM in network fees. 14 model calls, 0.0046 USD at list price.

## What WebAuthn and the ledger establish
Both owner signatures were read from the transactions and checked again outside the page:
- The passkey that signed is the one registered in the account's owner rule, and the signature is valid.
- The signed challenge is the digest of exactly this transfer: this token, recipient and amount.
- The authenticator set its "user verified" flag, and the signature belongs to the site it was made on (`localhost`).
- The owner rule also needs a second key (ML-DSA). The ledger accepted both payments under that rule.

## What they do not establish
- **Who** touched the device, or whether that was a fingerprint, a face or the device password. The flag says that the authenticator verified its user, not how.
- That the key exists on one device only. Passkeys may be synced, and nothing here rules that out.
- That the person saw the right terms. WebAuthn has no trusted display: the page shows the terms, the system prompt names the site.
- That the second key is independent. In this test it was a throwaway key in the same browser tab.
- Anything about mainnet, real money or a security review.

## Why it did not show reuse
1. **Data sharing was off when the run started.** The person did not intend that. The records do not show how it was switched off. In that version a click on the empty space beside the words also switched it: possible, not proven.
2. So the Operations Agent bought the hourly prices again. The page did not say that the same data had already been bought.
3. **Our fault:** with sharing off, the Research Agent's request for the 20-hour prices was held behind the other agent's request, although it could never have received that data. Its request did not reach the owner.
4. The Research Agent then wrote that "the owner did not approve the purchase". That is wrong: the owner was never asked for it.

The combined report was complete, because the Operations Agent had bought both datasets. The Research Agent's own report was not: it lacks the 20-hour comparison.

## What changed afterwards
An agent waits only for data it may receive. The page shows the settings before a run and keeps them with the recording, warns before the same data is bought again, and marks a report that blames the owner for a decision that was never made. Details: [AGENT-SHARING.md](AGENT-SHARING.md). A [second run the same day](PASSKEY-SHARING-RUN-2026-12-23.md) used them, with sharing on: two payments, two reuses, nothing bought twice.
