# Stellar Agent Treasury v0.4.0-alpha.1

First version under this name. **Experimental, Stellar testnet only, not audited.** It continues Hybrid PQ Signer v0.3.0-alpha.6, which stays the technical foundation. [What is new and what is older](PROVENANCE.md).

## New since v0.3.0-alpha.6
- **Agent treasury.** Two agents, each with its own limits, pay from one treasury and one shared budget. It runs as a simulation, as a recording, or with real payments on testnet.
- **Two model-driven agents on one task.** The model chooses items and gives reasons. It holds no key and sets no amount, recipient or limit.
- **Buy once, reuse.** Data one agent bought goes to the other without a second payment, inside one treasury and one task, if the seller's terms allow it.
- **Owner approval with a passkey** that signs only the exact call shown on the page.
- **The race for the last dollar**, five times on testnet, shown in the app.
- **Unknown outcomes stay open.** A payment without an answer is settled from the ledger and not sent again.
- **Recording and replay** of a complete run, a judge tour made from it, an experimental MCP server that pays inside a budget, two offline examples, a developer guide and an evidence map.

## Names
The product, the website and the documents are called Stellar Agent Treasury. The SDK package (`hybrid-pq-signer-sdk`), the MCP server name, contract names and addresses, signature formats and all records keep the names they had.

## Not in it
- No contract was changed or deployed. agent-policy v7 is the default, v8 is experimental.
- No live AI model on a public site.
- No testnet payment in the agent treasury approved by a person with a real device: the recorded one was approved by a test script with a virtual passkey.
- No npm package, no mainnet, no audit.

## Known limits
See the [README](../../README.md#known-limits), [GUARANTEES.md](GUARANTEES.md) and [SECURITY.md](../../SECURITY.md). The shared testnet contracts are live until 21 January 2027 and have to be extended before that ([record](ttl-extensions.json)).
