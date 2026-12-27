# Market validation

Status, 23 December 2026: **outreach has started, nothing is validated.** There are no users, pilots or customers. This page holds the questions, an empty table for the answers, and the rules for counting them.

## What counts as what
Never add these up, and never report one as another.

| Kind | Means | Count | Source |
|---|---|---|---|
| Outreach | A public post that asks for answers | 2 | [Survey](https://forms.gle/zYRVpjUY15624eWM7), shared in the x402 channel of the Stellar Developers Discord and in the Stellar Hacks Telegram group |
| Survey response | Somebody filled in the form | not recorded here | The owner of the form reads it |
| Product trial | Somebody outside the project used the page | 0 known | |
| Integration attempt | Somebody tried the SDK or the MCP server in their own code | 0 known | |
| Pilot interest | Somebody asked to try it on a real task | 0 known | |
| Paying customer | Money received | 0 | |

A published survey is outreach. It is not evidence of demand.

## Who might need it
All of these are **hypotheses**.

| Segment | Situation we assume | What they may use today |
|---|---|---|
| Small teams whose agents buy data or API calls | Two or more agents draw on the same money | One wallet per agent, topped up by hand; prepaid API credits; a check in their own code |
| Developers of agent frameworks and MCP tools | A user asks "can it pay for that?" | A hot wallet with little money; no payments at all |
| Sellers of x402 services | Buyers will not give an agent a key | Prepaid accounts, API keys |
| Small on-chain treasuries | A bot needs routine payments, people approve the rest | A multisig for everything; a separate small wallet |

## Hypotheses, not validated
| # | Hypothesis | What would show it is wrong |
|---|---|---|
| H1 | Teams run several agents on one budget, not one agent on one wallet | Most people asked run one agent, or give each its own money and are content |
| H2 | A limit in their own code is not enough for them | They trust it, or their amounts are too small to care |
| H3 | They want to approve exceptions one by one | They would rather raise the limit or say no |
| H4 | Agents of one team buy the same data twice | They do not, or a cache already solves it |
| H5 | Stablecoins on Stellar are acceptable for this | They only accept cards, invoices or another chain |
| H6 | A developer can add it within a day | Integration attempts stop earlier |

A five-minute test with tasks, for three kinds of people: [USER-TEST.md](USER-TEST.md).

## Neutral questions
Ask about what happened, not about this product. Do not show it before the last question.

1. Do you run software agents that spend money, or could? What did they last pay for?
2. How do you decide how much an agent may spend? What happens when it needs more?
3. If you have several agents: how do you divide the money between them?
4. Tell me about the last time an agent, a script or a bot spent something it should not have. What did you do?
5. Have two of your tools or agents ever paid for the same thing? How did you notice?
6. Who has to approve a payment today, and how long does it take?
7. What have you tried or built for this? What did it cost you in time or money?
8. What would stop you from letting an agent pay on its own?
9. (After showing the page) What is unclear? What would you need before you tried it on a real task?

## Interview notes, anonymised
Copy per conversation. No names, employers, handles or addresses. Ask before taking notes.

```
Id:            I-01
Date:
How we met:    (channel, no name)
Role:          (for example "developer, team of 3")
Agents today:  (number, what they do, do they pay)
Last problem:  (what happened, in their words)
Today's way:   (tool or workaround, its cost)
Quote:         (only with permission)
Hypotheses:    (H1 for / against / nothing)
Asked to try:  yes / no / not asked
```

## Evidence
Empty on purpose. A row needs a date and a source the project's owner can show.

| Date | Kind (from the first table) | Segment | What was said or done | For or against | Source |
|---|---|---|---|---|---|
| | | | | | |

## From feedback to change
| Date | Feedback (id) | Decision | Commit |
|---|---|---|---|
| | | | |

## Before the results are used anywhere
- Give the number of answers and where people were asked. A few answers from hackathon channels are not a market.
- Report answers against a hypothesis as well as answers for it.
- Do not turn "interesting" into interest in a pilot.
