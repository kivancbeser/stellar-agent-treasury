# Stellar Agent Treasury v0.4.0-alpha.2

**Experimental, Stellar testnet only, not audited.** It follows [v0.4.0-alpha.1](RELEASE_NOTES_v0.4.0-alpha.1.md), which stays as it was published.

## New since v0.4.0-alpha.1
- **The site plays a run approved by a person with a passkey**, 23 December 2026, 10:22 to 10:25 UTC: two agents decided by a live AI model, 2 USDC paid by an agent, 6 USDC with the owner's keys, two reuses, no duplicate payment, 40 to 32 test USDC ([record and checks](PASSKEY-SHARING-RUN-2026-12-23.md)). It replaces the run approved by a test script with a virtual passkey, which stays in the repository.
- **A guide with four steps** on the treasury page, and one window for the set-up, the start and each decision. It shows what is happening and what comes next.
- **Agents wait only for data they may receive.** In [an earlier run with sharing off](PASSKEY-RUN-2026-12-23.md), one agent's request was held behind the other's, although it could never have received that data.
- **A report waits for a payment the owner has just approved.** In the recorded run one report was sent 0.7 seconds after the approval, without the data being bought.
- **A repeated purchase is shown before the owner approves it**, and the settings of a run are named before it starts and kept in the recording.
- Two true sentences of an agent about the owner are no longer marked as wrong.
- `axios` 1.22.0 in the packages for Node ([GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r), moderate). The site does not contain it.

## What the recorded run shows, and what not
- **It was made with commit `085d53e`, not with this release.** The later changes to coordination and set-up were tested offline and in a browser with simulated payments, not in a live run and not with a physical device.
- **The Operations Agent's own report is incomplete:** it lacks the 20-hour data. The Research Agent's report and the combined report are complete.
- By the operator's account one person approved by hand. **The ledger proves that the registered passkey signed exactly this payment. It does not prove a fingerprint or who the person was.**
- One run is not a success rate, and it does not measure what sharing saves. [All model runs](model-runs.jsonl) are listed, also those that went wrong.

## Unchanged
- No contract was changed or deployed. agent-policy v7 is the default, v8 is experimental.
- No live AI model on the public site, no npm package, no mainnet, no audit.
- The MCP servers have not been tested with Claude Desktop or Claude Code.

## Known limits
See the [README](../../README.md#known-limits), [GUARANTEES.md](GUARANTEES.md) and [SECURITY.md](../../SECURITY.md). The shared testnet contracts are live until 21 January 2027 and have to be extended before that ([record](ttl-extensions.json)).
