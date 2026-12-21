# Publishing v0.4.0 for Full Orbit

Nothing in this file has been done. Each gate needs the owner's approval, given separately. The Build Your Bridge submission stays as it is: its repository, tags, Vercel projects and `hybrid-pq-signer-experimental.vercel.app` are not touched by any step here.

## Ready now (checked locally on 21 December 2026)
| | |
|---|---|
| Secrets | None in tracked files, in the new history since `87e4a94` or in `dist/`: secret keys, model keys, private key blocks, cloud tokens. Throwaway keys stay in `~/.hpq-measure/`, outside the repository |
| Personal data | Commits use the GitHub noreply address. Names and links are the ones already public in the original repository |
| Dependencies | `npm audit --omit=dev`: 0 known vulnerabilities in `x402/` and `agent/` |
| Model on the server | Off unless `AGENT_PROVIDER` is set. With it off, `/api/agent` answers "No model is configured" and calls nothing; the page offers the recorded run and the walkthrough without AI |
| Requests from other sites | `/api/agent` refuses them (403) |
| Headers | Same set as `vercel.json` in the local server: CSP without inline scripts except one hashed, no framing, no sniffing |
| Link preview | `og:` and `twitter:` tags with `media/og-card.png`, written only when the site address is known (see Gate C). Without it the tags are left out, never pointed at another site |
| Tests | `node scripts/verify.mjs --clean` on 8e3d12f: 57 passed, 0 failed, 6 skipped (the testnet suites, which need E2E_TESTNET_WRITE) |

## Gate A: a public repository
Proposed: a **new** repository, for example `kivancbeser/hybrid-pq-signer-agent-treasury`, MIT, with this branch as its default branch. The history from `87e4a94` back is the original repository's, which is public already.

Before pushing: `git remote -v` shows only `baseline` (push disabled) and the pre-push hook refuses every push. Both stay for the original. A new remote is added for the new repository only, and the hook is changed to allow that one remote and nothing else.

Not in the repository: `.review/`, `verify-result.json`, `~/.hpq-measure/`, `dist/`.

## Gate B: a Vercel project
A **new** project, not one of the Build Your Bridge projects. Settings come from `vercel.json`: build `node scripts/build-site.mjs`, output `dist`, functions `api/agent.mjs` and `api/x402.mjs`.

Environment variables: **none**. Specifically not `AGENT_PROVIDER` and no model key: visitors see the recorded run, the walkthrough without AI and the testnet paths. A live model for visitors would need its own approval, a key with a spend limit in the Console and `AGENT_RUN_SECRET`.

The x402 shop runs as a function with a throwaway Friendbot account in memory. Friendbot limits can make a cold start slow.

## Gate C: the addresses
Once the repository and the site exist, one commit:
1. `version.json`: `"repository"` and `"site"` (https, no slash at the end).
2. `README.md`: the demo links point at the new site, and the first lines say which address belongs to which version.
3. Rebuild. The page footer then links to the exact commit, and the link preview appears.

After the deployment, check from outside:
```
curl -sI https://<site>/ | grep -iE "content-security|x-frame"
curl -s https://<site>/api/agent                   # "available": false
curl -s -o /dev/null -w '%{http_code}\n' "https://<site>/api/x402?item=sample"   # 402
```
Then open `#treasury` on a phone and a computer, run the simulation and one testnet set-up, and paste the address into X to see the card.

## After publishing
- The X post and the profile link point at the new site.
- The submission text names both versions and says what was added after Build Your Bridge.
- Competition submission: a separate approval.
