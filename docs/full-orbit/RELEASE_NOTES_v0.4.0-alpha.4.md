# v0.4.0-alpha.4 (experimental, testnet only)

**Experimental, Stellar testnet only, not audited.** It follows [v0.4.0-alpha.3](RELEASE_NOTES_v0.4.0-alpha.3.md), which stays as it was published.

**No contract was changed or deployed, and no new testnet transaction was made for this release.** The recorded payments on the site are those of 20 to 24 December 2026.

## New since v0.4.0-alpha.3
- **For developers:** set limits for two agents on the site, see the answer to a payment, and copy code that has these limits.
- **What sharing changes:** the same work with and without reuse of data, with prices you can change. A simulation.
- **Budget MCP server, eight tools.** It lists what the shops sell and what was paid, reads earlier purchases again in a new conversation, and does not buy the same address again unless the call says so. Identical requests to the owner become one.
- **One command without a network:** `node integrations/mcp-budget/offline.mjs` shows the whole path with simulated payments. The simulation counts payments and ends the permission like the contract does.
- **Claude Desktop, simulated payments:** in an AI-assisted integration test, OpenAI Codex operated the app on the project owner's Mac. One conversation bought and asked, and a second one read both purchases without paying again. This was commit `ab2147c`, before the last corrections of the simulation ([report](MCP-DESKTOP-TEST.md)).
- **Clearer documents:** [three kinds of evidence](EVIDENCE-MAP.md#three-kinds-of-evidence), prior work, and what similar projects do better.

## Not shown by this release
- No real payment through Claude Desktop, no approval by a person there, and no test by an outside user.
- The new tools of the MCP server, and the testnet code that the site writes, were tested offline only.

## Known limits
- Two budget servers that run at once on one folder could both pay for the same address. The contract's limits still hold ([details](GUARANTEES.md#limits-of-the-budget-mcp-server)).
- agent-policy v7 is the default; v8 is experimental and has no independent review.
- The post-quantum key protects owner approvals and rule changes, not the whole system.
- No live AI model on the public site, no npm package, no mainnet, no audit, no customers.

More: [README](../../README.md#known-limits), [GUARANTEES.md](GUARANTEES.md), [SECURITY.md](../../SECURITY.md). The shared testnet contracts are live until 21 January 2027 and have to be extended before that ([record](ttl-extensions.json)).
