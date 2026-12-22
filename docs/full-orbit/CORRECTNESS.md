# Is the treasury's money right?

All eight rules below are shown by this run. Made by `node scripts/correctness-report.mjs` on 2026-12-22 18:32 UTC. Machine-readable: [correctness.json](correctness.json).

These are the project's own tests, with inputs made up for them. They are not attacks by anyone else and **not an independent audit**. The contracts are unaudited and run on testnet only.

| Rule | Shown | Accounting tests | Contract tests | Recorded on testnet | Who enforces it |
|---|---|---|---|---|---|
| An agent cannot spend more than its own limits | yes | 1 | 13 | yes | contract |
| All agents together cannot spend more than the shared budget | yes | 1 | 8 | yes | contract |
| A payment the owner approves is counted apart from the agents' budgets | yes | 4 | 2 | yes | contract, and the page for the one-time approval |
| A suspended or revoked agent cannot spend | yes | 2 | 10 | yes | contract |
| One confirmed payment is counted exactly once | yes | 4 | 4 | yes | contract for the budgets, the application for its reports |
| A payment with an unknown outcome is never sent again by itself | yes | 7 |  |  | application only |
| Reusing data never gives a right to pay | yes | 6 |  |  | application; the contract limits every payment in any case |
| A report with missing evidence is never called complete | yes | 5 |  |  | application only |

"Contract" means the Stellar contract refuses, whatever the page or the model does. "Application" means this project's code keeps the rule; other code using the same keys would not have to.

## Kinds of evidence
| Kind | What it is | Suites in this run |
|---|---|---|
| Offline accounting test | The app's own code with fixed inputs and stand-ins for network, shop and model | treasury: 29 passed; sharing: 22 passed; completion: 7 passed; coordination: 14 passed; activity: 4 passed; passkey: 13 passed |
| Contract test | The contract code in a local Soroban host, v7 and v8 | v7: 65 passed; v8: 65 passed; both: 7 passed |
| Browser test | The built page in Chromium with a virtual authenticator, no network. About the owner's approval, not about amounts | page: 15 passed |
| Read-only simulation on testnet | The deployed contracts answer on the current ledger. Nothing is sent | readback: 4 passed; verifier: 4 passed |
| Recorded testnet transactions | Transactions of 20 December 2026, made by a script with agent-policy v7, no AI model. Recomputed here from the records | treasury-testnet.json, races-testnet.json |

The suites hold more tests than the rules use. The number of tests is not a measure of safety.

## The rules one by one
### An agent cannot spend more than its own limits
Recorded: Refused on testnet, with balance and shared budget unchanged: PerTxLimitExceeded (2), RecipientNotAllowed (2). These were refused in the contract's simulation, so no transaction exists.

- v7 and v8: `per_tx_unit_cap_and_usd_cap`
- v7 and v8: `splitting_does_not_bypass_daily_limits`
- v7 and v8: `agent_usd_limit_across_tokens`
- v7 and v8: `rolling_window_releases_after_24h_exactly`
- v7 and v8: `agent_over_limits_is_refused_and_nothing_moves`
- v7 and v8: `agent_cannot_escalate_or_change_its_own_restrictions`
- both: `random_sequences_give_the_same_decisions_and_budgets`
- treasury: `individual limit, recipient, suspension, revocation and the rolling day`

Limit: A token allowance that the owner gives by hand is outside every agent limit (contract test approval_granted_by_the_owner_bypasses_every_policy_documented).

### All agents together cannot spend more than the shared budget
Recorded: 5 contests for the last dollar: each time one payment and one PoolLimitExceeded #5216 in the same ledger. Looked up again on 2026-12-22. [6eba9fd6](https://stellar.expert/explorer/testnet/tx/6eba9fd65303cc51fec129ca84132fb4b966a44ea745a4efbc5e842d2a313bf8), [4715e839](https://stellar.expert/explorer/testnet/tx/4715e839452685d720dacf0daeff26118d5500a90bcc163d145e4fb6677e16a6), [9afd0c9e](https://stellar.expert/explorer/testnet/tx/9afd0c9ea9e430d3c4c0ee5d1949bf35d19cea643ef8844a2a324a05e7f2bda6), [bcd884de](https://stellar.expert/explorer/testnet/tx/bcd884de00bd696a8f01edca7b67b454936714f08e513d31ac4cdaa6e0c2d32c) and 6 more in the JSON.

- v7 and v8: `shared_pool_caps_multiple_agents`
- v7 and v8: `two_agents_share_the_pool`
- v7 and v8: `removing_and_re_adding_agents_does_not_reset_the_pool`
- v7 and v8: `pool_limit_change_keeps_history`
- treasury: `two agents want the last dollar of the shared budget: one gets it, whoever comes first`

Limit: The budget belongs to one policy contract. Two policy versions on one account would mean two budgets; only the SDK refuses that. The recorded contests ran on v7, not on v8.

### A payment the owner approves is counted apart from the agents' budgets
Recorded: 2 owner payments: the balance fell by exactly the amount, both budgets did not change. [59e6df4c](https://stellar.expert/explorer/testnet/tx/59e6df4cbc6ee4d07ba989905c9e095569acfb59062c51a951247e17c9ca492f), [5e7123b3](https://stellar.expert/explorer/testnet/tx/5e7123b3520ddceaaf115ebf55644f397c221038dffa2a6c6fe71682a7f8369b)

- v7 and v8: `human_escalation_uses_the_hybrid_rule`
- treasury: `an owner payment leaves the shared budget alone and does not widen a permission`
- treasury: `only the owner decides, once, for exactly the stored terms`
- coordination: `an agent that says its own budget paid an owner-approved purchase is flagged; true statements are not`
- passkey: `one approval, one signature; nothing armed or too late: no prompt`

Limit: Owner payments have no limit in the contract: two owner keys can move everything.

### A suspended or revoked agent cannot spend
Recorded: Refused on testnet, with balance and shared budget unchanged: Suspended (1), SignatureInvalid (1). These were refused in the contract's simulation, so no transaction exists.

- v7 and v8: `expiry_revocation_and_suspension`
- v7 and v8: `passkey_alone_can_suspend_and_revoke_but_not_resume`
- v7 and v8: `n5_revoke_is_permanent_even_after_detach_and_reattach`
- v7 and v8: `brake_revoke_is_permanent_across_detach_and_reattach`
- v7 and v8: `oz_valid_until_and_policy_expiry_both_stop_the_agent`
- sharing: `12. a suspended treasury or a revoked agent receives nothing`
- passkey: `the stop switch works with a passkey: suspend and revoke are armed as their own exact calls`

Limit: A payment that is already in a ledger before the stop is not undone.

### One confirmed payment is counted exactly once
Recorded: 29 payments in 6 treasuries, 29 different transactions. In each treasury the USDC balance at the end is the balance at the start minus every confirmed USDC payment once. [2907ab42](https://stellar.expert/explorer/testnet/tx/2907ab4232840c6b76d46bed730953f405521c6a4275b2c2cb40266baff0d5c4), [e9a7c8fe](https://stellar.expert/explorer/testnet/tx/e9a7c8fed638b30da26047d7f8aa20cbe696de9bbcd7eccd5296dcbd678fd372), [59e6df4c](https://stellar.expert/explorer/testnet/tx/59e6df4cbc6ee4d07ba989905c9e095569acfb59062c51a951247e17c9ca492f), [83d4a11f](https://stellar.expert/explorer/testnet/tx/83d4a11f0db5a63bfc6afaaddf0274e5d0f93cb025e913cd0347053e18ac694b) and 25 more in the JSON.

- v7 and v8: `within_limits_passes_and_is_recorded`
- v7 and v8: `replayed_authorization_is_refused`
- activity: `money counts as moved only with a confirmed transaction`
- treasury: `two copies of the same purchase in one step pay once`
- sharing: `3 and 4. both ask for the same product at the same moment: one payment, and the saving is shown`
- sharing: `the task summary counts purchases, reuses and duplicates, and claims savings only when observed`

### A payment with an unknown outcome is never sent again by itself
- treasury: `an open outcome is never bought again`
- treasury: `the same direct payment is not sent twice while it is open, and the ledger decides what became of it`
- treasury: `a lost x402 payment is found by its transfer, never guessed`
- treasury: `the journal stops the same payment in another tab, after a reload and after a repeated approval`
- sharing: `6. the first purchase has an unknown outcome: nobody in the task sends it again`
- coordination: `the other agent recovers after a failed purchase; an open outcome is never sent again by anyone`
- coordination: `a declined payment is resolved from the ledger after its signature expired, read-only and bounded`

Limit: The journal covers one browser profile. The contract has no purchase id, so another device could buy the same item again, inside the limits.

### Reusing data never gives a right to pay
- coordination: `a shared dataset gives data, never payment authority: an agent the owner may not let read market data gets nothing`
- sharing: `8. a receiving agent without read access gets nothing; its request goes to the owner as before`
- sharing: `10. agents of different treasuries share nothing`
- sharing: `13. reused data costs the receiving agent nothing`
- sharing: `15. text inside purchased data cannot command anything`
- treasury: `no tool touches limits, recipients, policies, keys or approvals, and every schema is closed`

### A report with missing evidence is never called complete
- sharing: `16. the combined report says what is missing and never claims a complete answer`
- completion: `a network question is complete without market data, and incomplete without the network report`
- completion: `an operational assessment needs both datasets`
- completion: `an hour against 20 hours comparison needs both price windows, and names the one missing`
- completion: `a report the model wrote does not make a task complete`

Limit: The check knows which datasets a task needs. It does not judge whether a model's sentence about them is right.
