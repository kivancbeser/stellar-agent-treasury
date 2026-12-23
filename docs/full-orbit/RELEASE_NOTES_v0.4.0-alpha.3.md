# v0.4.0-alpha.3 (experimental, testnet only)

**Experimental, Stellar testnet only, not audited.** It follows [v0.4.0-alpha.2](RELEASE_NOTES_v0.4.0-alpha.2.md), which stays as it was published.

## New since v0.4.0-alpha.2
- **A simpler site.** The overview starts with one example payment and three steps. Input fields, technical foundations and long lists open on request. The treasury page no longer starts with empty counters and tables. No evidence or limit was removed.
- **New treasuries get an ML-DSA-65 owner key**, the size the Stellar developer skill recommends as a minimum. Older accounts keep ML-DSA-44. One treasury with it was made on testnet and paid 6 USDC ([record](mldsa65-testnet.json)).
- **An agent payment settled at the public x402.org facilitator**, with the experimental agent-policy v8: 2 USDC, 21,535 stroops of network fee ([record](v8-public-facilitator.json), [details](V8-READINESS.md)). With the default v7 an agent's first payment is still above the default fee ceiling.
- **Budget MCP server:** it agrees with the client on a supported protocol version, marks the tools that spend, and keeps a log of its calls.

## What these records show, and what not
- Both testnet runs are **one payment each, made by a script** with throwaway software keys: no AI model, no passkey, no person who approved.
- A passkey together with ML-DSA-65 has not been tried on testnet.
- v8 has no independent review. **v7 stays the default.** Network prices change; a v8 payment may not always fit the public facilitator.
- The run on the site is the one of 23 December 2026, made with commit `085d53e`, not with this release. It used ML-DSA-44. The Operations Agent's own report in it is incomplete; the combined report is complete.

## Unchanged
- No contract was changed or deployed.
- No live AI model on the public site, no npm package, no mainnet, no audit.
- The MCP servers have not been tested with Claude Desktop or Claude Code.

## Known limits
See the [README](../../README.md#known-limits), [GUARANTEES.md](GUARANTEES.md) and [SECURITY.md](../../SECURITY.md). The shared testnet contracts are live until 21 January 2027 and have to be extended before that ([record](ttl-extensions.json)).
