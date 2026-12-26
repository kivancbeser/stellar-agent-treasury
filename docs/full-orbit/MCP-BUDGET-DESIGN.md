# Design: a budget for any MCP agent (testnet)

21 December 2026. Short design for `integrations/mcp-budget/`.

## Why
Agents already run in Claude Desktop, Claude Code and other MCP clients. Today, giving one of them money means giving it a key. This server gives the agent a **budget** instead: it can pay x402 sellers from a shared stablecoin treasury, and the Stellar smart account (agent-policy) decides every payment. Anything above the limits goes to the owner, who approves one exact payment.

## Goals
- Any MCP client can buy from an x402 seller without holding a key.
- The model sees prices, limits and results, never a key. It cannot change limits, recipients or rules.
- A payment whose outcome is unknown is never sent again automatically; the ledger is checked first.
- Set-up in one command on testnet; the same agent-policy contracts as the web treasury.

## Not goals
- Mainnet, real funds, custody of real keys.
- A sandbox against software that can already read this machine's files. The boundary that holds is the on-chain policy, not the process.

## Approaches considered
1. **Extend the read-only server `sdk/mcp/server.mjs`.** Rejected: it is documented and tested as "holds no keys"; adding a key would change a published promise.
2. **New server that holds only the agent's restricted key (chosen).** The owner keys live in a separate file that the server never opens. Approvals go through a file queue and a separate owner command.
3. **Server that forwards to the web desk over HTTP.** Rejected: needs the browser open, and adds a second place where requests are checked.

## Shape
| Part | Holds | Does |
|---|---|---|
| `server.mjs` (MCP, stdio) | agent key, a throwaway fee payer | `budget_status`, `check_price`, `pay`, `request_approval`, `approval_status` |
| `owner.mjs` (command line) | owner keys (software, testnet) | `setup`, `status`, `pending`, `approve`, `decline`, `suspend`, `resume`, `revoke` |
| `~/.hpq-budget/agent.json` | what the server may read | mode 600 |
| `~/.hpq-budget/owner/owner.json` | owner keys | mode 600, never read by the server; the server refuses to start if the agent file contains owner keys |
| `~/.hpq-budget/approvals/` | requests and their results | written by the server (request) and the owner (result) |
| `~/.hpq-budget/journal.json` | every signed agent payment until its outcome is known | read before every payment |

Added on 26 December 2026: `list_services`, `payment_history` and `get_purchased_data`, and the folder `purchases/` with what the agent bought ([README](../../integrations/mcp-budget/README.md)).

Rules in `pay`:
- the URL's origin must be one of the shops set at set-up;
- `max_amount` is required and the seller's price must not be above it;
- the contract decides; a refusal is returned with its name and whether the owner can approve it;
- after signing, an unknown outcome stays open in the journal; the next call for the same seller first asks the ledger (`findTransfer`).

Owner approval shows the agent's reason as the agent's words, the seller's current terms, and pays exactly that request (`payX402` with `approved`, which refuses if the seller changed price, payee or asset).

## Left to the builder
Output sizes, wording of messages, the test split.
