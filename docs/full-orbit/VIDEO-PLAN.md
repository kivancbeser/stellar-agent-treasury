# Video plan: about 2 minutes 40 seconds

A plan for a screen recording. **Nothing is recorded, rendered or published.** It extends the [90-second script](DEMO-SCRIPT.md); its list of things not to say applies here too. Every scene of the main version is a replay, a calculation or a public page, so filming sends no transaction.

## Scenes and exact narration
| Time | On screen | Narration | Label in the picture |
|---|---|---|---|
| **0:00–0:07** Opening | First page. The race already loaded: press **Watch last-dollar race replay** as the first word is spoken | "Two agents. About one dollar left in their shared budget. Both ask for a dollar at the same moment. What happens?" | RECORDED REPLAY, 20 December 2026 |
| **0:07–0:24** The race | The race plays to its end, once. Hold on the refusal | "Stellar puts both payments in the same ledger. One is paid. The other is refused, because the shared budget is empty. We ran five races on testnet, and it ended this way each time. A script made these requests, not an AI." | RECORDED REPLAY |
| **0:24–0:42** The problem | [An example](https://stellar-agent-treasury.vercel.app/#about/example). Scroll slowly to "Why two limits are not enough" | "Think of a small research firm with two agents that buy data. Each may spend eight dollars a day. But the owner wants no more than twelve for both. Two separate limits cannot promise that." | "invented, for illustration" |
| **0:42–0:55** Shared treasury | [Judge tour, step 1](https://stellar-agent-treasury.vercel.app/#judge/1): the limits table | "Here, both agents spend from one treasury account. A contract on Stellar checks every agent payment against that agent's limit, and against the budget they share." | RECORDED REPLAY |
| **0:55–1:08** Real agents | [Step 3](https://stellar-agent-treasury.vercel.app/#judge/3) | "On the twenty-third of December, two agents driven by a real AI model got a research task. They looked at the offers, and at what they were allowed to pay." | RECORDED REPLAY, "Decisions by a real AI model" |
| **1:08–1:22** Purchase and reuse | [Step 4](https://stellar-agent-treasury.vercel.app/#judge/4) | "One agent bought hourly prices for two dollars in test U-S-D-C. The other agent wanted the same data, and got it without a second payment. The seller's terms allow that." | the same |
| **1:22–1:40** The exception | [Step 5](https://stellar-agent-treasury.vercel.app/#judge/5) | "A larger data set cost six dollars. That is more than either agent may pay at once, so an agent asked the owner. A person approved this one payment, with a passkey and a post-quantum key. No limit was changed." | the same, "Owner approval" |
| **1:40–1:54** Result | [Step 7](https://stellar-agent-treasury.vercel.app/#judge/7). Open the 6 USDC transaction in the explorer | "For the payments, you do not have to trust the agents' report. Each one is a public transaction, with its amount and its recipient." | Explorer page, address visible |
| **1:54–2:10** Why Stellar | Back to the race, both transactions in one ledger | "The race is why the budget is on Stellar and not inside each agent. Both agents meet the same contract, and it decides. Until then the money stays in the treasury." | RECORDED REPLAY |
| **2:10–2:28** For developers | [Your own limits](https://stellar-agent-treasury.vercel.app/#developers/policy): change one limit so that the answer changes, press **Copy** | "Developers can try their own limits, see the answer, and copy code for the S-D-K. There is also an experimental M-C-P server. It lets an assistant spend from a budget without seeing a key." | SIMULATION |
| **2:28–2:40** Closing | Closing screen | "Stellar Agent Treasury. Testnet only, open source, and not audited. One treasury, many agents, one budget that holds." | |

About 330 words, spoken at 130 words a minute. If it runs long, cut "The race is why..." to one sentence, not the labels.

## Optional scene: Claude Desktop, 25 seconds
**Only with a screen recording of a real session.** The [test of 27 December](MCP-DESKTOP-TEST.md) worked, but we have a report of it, not a recording. A new recording shows a newer version: say which one. Put it between 2:10 and 2:28 and shorten the developer scene.

| On screen | Narration |
|---|---|
| The question in Claude Desktop, then the `pay` call | Offline: "This is Claude Desktop with a simulated treasury on this computer. No payment here is real. It found the offers, and bought one within its limit." |
| The request, then your own terminal with `approve` | "For the larger one it had to ask. I approve in my own terminal, as a simulation. This server gives the assistant no tool for that." |
| A second, new chat: `payment_history`, then `get_purchased_data` | "In a new conversation, it reads what was already bought. Nothing is paid again." Only if the recording shows exactly that |

The picture must carry the label **OFFLINE SIMULATION, prices saved on 20 December 2026** the whole time. Do not show it next to a testnet transaction. Say "refused by the simulation" or "not allowed by its limits", never "refused on-chain". The third row needs about ten more seconds. What to capture: [CAPTURE-CHECKLIST.md](CAPTURE-CHECKLIST.md).

## Opening and closing screens
- **Opening:** none. The race starts at once. A title card would cost the first seconds.
- **Closing:** the site's own background and colors, still, four seconds:
  > **Stellar Agent Treasury**
  > One treasury. Multiple AI agents. One enforceable budget.
  > stellar-agent-treasury.vercel.app · github.com/kivancbeser/stellar-agent-treasury
  > Stellar testnet. Not audited.

## Recording
1. Browser window 1440 × 900 at 2× (2880 × 1800), export 1920 × 1200 or cropped to 1920 × 1080. Empty profile, no extensions, no bookmarks bar, notifications off.
2. Open every address of the table once before filming, so that nothing loads on camera. Check that the first page's top line shows the released version.
3. Record each scene as its own clip, with three still seconds before and after. Record the voice separately.
4. Move the pointer slowly, and rest it next to what is being said. Scroll in one movement.
5. Do not press "Live testnet payments", "Create a test treasury", "Live AI" or anything in the testnet playground.
6. If the explorer is slow, open the transaction in a second tab beforehand.
7. No terminal with a home folder, email address, key file or `owner` folder in the picture.

**Transitions:** straight cuts. One 0.3-second fade before the closing screen. No zoom effects. For a small detail, crop the 2× picture.

**Do not use** any part of the Build Your Bridge video.

## Captions
English, burned in or as a file. At most two lines of 42 characters. They follow the narration word for word, except:

| Spoken | Caption |
|---|---|
| "U-S-D-C", "S-D-K", "M-C-P" | USDC, SDK, MCP |
| "two dollars in test U-S-D-C" | 2 test USDC |
| "twenty-third of December" | 23 December 2026 |

At 1:22 add a small line under the caption: **Passkey + ML-DSA-44, 23 December 2026.** If the ML-DSA-65 payment of 24 December is mentioned anywhere, give it its own scene and the line **Separate demonstration, no AI model, 24 December 2026.** Never show it as part of the AI run.

## Check every sentence before publishing
| Sentence | Evidence |
|---|---|
| Five races, one paid and one refused each time | [races-testnet.json](races-testnet.json), [treasury-testnet.json](treasury-testnet.json), judge tour step 2 |
| About one dollar left | $1.05 before each race: the same records |
| Real AI model, 2 USDC, 6 USDC, reuse, a person with a passkey | [PASSKEY-SHARING-RUN-2026-12-23.md](PASSKEY-SHARING-RUN-2026-12-23.md). That a *person* touched the passkey is the operator's statement; the ledger shows only that the passkey signed |
| More than either agent may pay at once | $5 per payment for both, in the record. **Do not say "above its limit, so it was refused"** of the agent that asked: its recorded reason was that the shop is not one of its recipients (`RecipientNotAllowed`). Above the limit was the other agent's reason |
| The other agent got the data without a second payment | Both reuses are in the record. **Do not call this a measured saving** |
| The contract checks both limits | [CORRECTNESS.md](CORRECTNESS.md) |
| The code on the page | `scripts/test-policy-code.mjs`: the offline example runs as printed; the testnet example ran against a stand-in, **not on testnet**. Say "copy code", not "it works on testnet" |
| MCP server | [CLIENTS.md](../../integrations/mcp-budget/CLIENTS.md), with what was and was not tested. "Without seeing a key": the server on the same computer holds the agent's restricted key, the model does not |
