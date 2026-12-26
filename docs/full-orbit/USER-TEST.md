# Five-minute user test

A package for asking people outside the project. **Nobody has been contacted with it yet, and there are no results.** What the answers may be used for: [MARKET-VALIDATION.md](MARKET-VALIDATION.md).

Ask for permission before you take notes. Write down no names, employers, handles or addresses. Say nothing while the person tries: do not explain, defend or help until the time is up.

## Invitation
> Hi. I am building a testnet project that lets several AI agents spend from one shared budget. Could you try one page for five minutes and tell me what is unclear? No wallet, no sign-up, no real money. I am not selling anything, and criticism helps me more than praise. May I note down, without your name, what worked and what did not?

## Which version to use
| Person | Start | Tasks |
|---|---|---|
| Developer of AI agents | [Developers page](https://stellar-agent-treasury.vercel.app/#developers) | A1, A2, A3 |
| Stellar developer | [Judge tour](https://stellar-agent-treasury.vercel.app/#judge) | B1, B2, B3 |
| Business user, no blockchain knowledge | [First page](https://stellar-agent-treasury.vercel.app/) | C1, C2, C3 |

Read each task aloud. Start the clock after reading it. Stop at the time limit.

### Developers of AI agents
"You have two agents that buy data. Think aloud while you work."

| Task | Success | Limit |
|---|---|---|
| **A1.** Set up two agents that may spend at most $4 a payment, and $9 together in a day. Find out what happens to a payment of $6 | Says that it is refused and that a person could approve it | 2 min |
| **A2.** Get code with your settings that you could run without a network | Copies the offline example. Better: runs it | 2 min |
| **A3.** Explain what your program must do when a payment's result is "unknown" | Says: do not pay again, check first | 1 min |

With more time, on their own computer: `npm ci --prefix sdk --ignore-scripts && node integrations/mcp-budget/offline.mjs`. Note where it stops, word for word.

### Stellar developers
"You are deciding whether you would trust this with a team's budget."

| Task | Success | Limit |
|---|---|---|
| **B1.** Find proof that two payments competed for the same budget, and open both transactions | Opens the paid and the refused transaction | 2 min |
| **B2.** Which actions need the post-quantum key, and which do not? | Names agent payments as not covered | 2 min |
| **B3.** Name one thing that the contract does not check | Names repeated purchases, usefulness or delivery | 1 min |

### Business users
"Imagine that you run a small firm, and two software agents buy information for you. You do not need to know anything about blockchains."

| Task | Success | Limit |
|---|---|---|
| **C1.** In your own words: what does this do? | Mentions a shared limit for several agents. "AI wallet" alone does not count | 1 min |
| **C2.** In the recorded run, who paid for the 6-dollar purchase, and why was it not the agent? | Says: the owner, because it was above the agent's limit | 2 min |
| **C3.** Would these two agents have paid more if they did not share data? Find it out | Opens the comparison and reads both totals. Notices that it is a simulation | 2 min |

## Five questions afterwards
Ask all five, in this order, in these words.

1. What do you think this is for?
2. What was unclear, or slower than you expected?
3. How do you, or people you work with, handle such spending today?
4. What would have to be true before you would use something like this? "Nothing would" is a good answer too.
5. What did you expect to find that was not there?

For written answers there is the [published survey](https://forms.gle/zYRVpjUY15624eWM7). Its answers are read by the owner of the form only.

## Observation sheet
One per person. Copy it.

```
Id:              T-01
Date, version:   (the commit in the top line of the site)
Group:           agent developer / Stellar developer / business
How we met:      (channel, no name)
Permission to take notes: yes / no

Task  Done alone?  Seconds  First place they looked        Words they used
_1    yes/no       ___      ______________________         "..."
_2    yes/no       ___      ______________________         "..."
_3    yes/no       ___      ______________________         "..."

Did they notice what was recorded, live or simulated?  yes / no / wrong
Misunderstandings:
Answers 1 to 5:
Quote, with permission only:
Known to the project before?  yes / no
```

## From feedback to change
| Id | What happened | How many had it | Severity | Decision | Commit |
|---|---|---|---|---|---|
| | | | | | |

**Severity:** *blocks* (could not finish), *misleads* (finished with a wrong idea), *slows*, *wish*. Fix "misleads" first: a wrong idea about what is recorded or protected is worse than a slow page.

## How to report the results
- "3 of 4 people finished task A1 alone." Not "75% success".
- Report failed tasks, and people who saw no use for it.
- Say how you found them. Friends and hackathon participants are not a market.
- One person trying the page is one product trial. It is not a user, a pilot or a customer.
