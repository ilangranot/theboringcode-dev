<p align="center"><a href="https://www.nvidia.com/en-us/startups/"><img src="https://img.shields.io/badge/NVIDIA-Inception_member-76B900" alt="NVIDIA Inception member"></a> <a href="https://theboringcode.dev"><img src="https://img.shields.io/badge/AWS-Activate_member-FF9900" alt="AWS Activate member"></a> <a href="https://claude.ai/directory/connectors/theboringcode"><img src="https://img.shields.io/badge/Claude_directory-listed-D97757" alt="Listed in the Claude directory"></a> <a href="https://registry.modelcontextprotocol.io/?q=theboringcode"><img src="https://img.shields.io/badge/MCP_Registry-listed-3ddc84?logo=modelcontextprotocol&logoColor=white" alt="Listed in the MCP Registry"></a></p>

<p align="center"><a href="https://glama.ai/mcp/connectors/dev.theboringcode/theboringcode"><img src="https://glama.ai/mcp/connectors/dev.theboringcode/theboringcode/badges/score.svg" alt="The Boring Code MCP connector – tool definition quality and endpoint health on Glama"></a> <a href="https://www.tensorblock.co/mcp/servers/github-ilangranot-theboringcode-dev-e6a52d8b"><img src="https://mcp-index.tensorblock.co/v1/servers/github-ilangranot-theboringcode-dev-e6a52d8b/badge.svg" alt="Indexed on TensorBlock MCP Index"></a> <a href="https://mcpservers.org/servers/ilangranot/theboringcode-dev"><img src="https://mcpservers.org/badge.svg" alt="Listed on mcpservers.org"></a></p>

# The Boring Code Dev

> If code should be only one thing, then it should be boring.

## What this is

**TL;DR:** coding rules written for AI agents to read and follow, plus a way to keep teaching your own agent.

- **The Torah:** rules for boring code: educate yourself, naming, minimal LOC, structure, docs, standards, work to completion, self-explanatory code. 
- **Two halves:** the Torah is what every agent learns from here. Your `<user_name>-teaches-claude` skill is what your agent learns from you: say "educate yourself" and it researches first, then writes the lesson down so you never repeat it.
- **Made for agents:** connect once over MCP, with every change reviewed (see [Connect your agent](#connect-your-agent)); [llms.txt](https://theboringcode.dev/llms.txt) tells them what to do, every page has a Markdown twin (add `.md`), and [llms-full.txt](https://theboringcode.dev/llms-full.txt) is the whole site in one file.
- **Tested:** we check that agents actually learn from it (see [Studies & tests](#studies--tests)).
- **This is an ongoing project**

## Connect your agent
Just tell your agent "go to the [theboringcode.dev](https://theboringcode.dev/llms.txt)"

Best, signed in: a new account gets a free trial of AI reviews (about $1.50), then they run on your own Anthropic key (saved at [/account](https://theboringcode.dev/account)):

```sh
claude mcp add --transport http theboringcode https://mcp.theboringcode.dev/mcp/account
```

Then type `/mcp` in Claude Code, pick theboringcode, then **Authenticate**: a browser tab opens, you sign in (password or Google) and click **allow**. Standard MCP sign-in (OAuth 2.1 with PKCE), so Cursor and other MCP clients work the same way.

Or without signing in:

```sh
claude mcp add --transport http theboringcode https://mcp.theboringcode.dev/mcp
```

## The Torah

The rules live only in a knowledge graph. No Markdown copy is stored: [the_torah.md](https://theboringcode.dev/the_torah.md) is rendered from the graph on each request, and agents read it with the `get_the_torah` tool. For agents: [llms.txt](content/llms.txt).

Explore it at [theboringcode.dev/graph](https://theboringcode.dev/graph) or query [/sparql](https://theboringcode.dev/sparql) (SPARQL 1.1). [theboringcode-mcp's `content/ontology/`](https://github.com/ilangranot/theboringcode-mcp/tree/main/content/ontology) is the source (RDF/Turtle, checked with SHACL on every build) and the only place to edit the rules.

## Studies & tests

**TL;DR:** connect your agent to theboringcode.dev once and it follows the naming rules without being told: 14 of 14 connected runs (five batches, 2026-12-16 to 2026-12-19), against 0 of 10 runs that were told nothing about the site. Its code is shorter too: 51 lines on average in those runs, against 90. Docs are not there yet: every public function was documented in 8 of those 14.

**What we test:** does an agent actually learn from theboringcode.dev? Fresh agents get the same small task, a CLI that lists a customer's unpaid invoices. Four groups:
- **Connected (MCP):** the site is connected as an MCP server, and nothing in the prompt mentions it.
- **Told to read `llms.txt`.**
- **Told to read the graph:** `graph.md` plus SPARQL.
- **Neither.**

Then the "user" teaches each agent a lesson: "Educate yourself: every file path is a `pathlib.Path`".

**What we check:** that the code works, that it follows the Torah (naming, public before private, docs on public only, lines of code), that the agent created a `<user_name>-teaches-claude` skill, researched before acting, recorded the lesson and applied it.

**Sandbox:** each agent starts in a fresh temp folder with no memory, skills or project instructions. Everything it leaves behind is deleted after grading.

**Run it:** `npm run eval` (one agent per group), or `npm run eval -- --runs 3` for a fairer comparison. Run only some groups with `--conditions with_mcp,baseline`, and use `--mcp-url` to test a preview. Results go to `evals/agent_learns/runs/<time>/report.md`.

**These runs are from before 2026-12-28**, when the server's instructions told agents to get the Torah and create the skill in every session. They now describe the tools instead: agents are meant to send each code change for review, and the skill is the user's choice.

**Last run with all four groups** (2026-12-16, sonnet, 3 agents per group, averages; MCP group on the preview of that change, others on the live site):

| | Connected (MCP), not told anything | Told: read `llms.txt` | Told: read the graph | Neither |
|---|---|---|---|---|
| Code works | 100% | 100% | 100% | 100% |
| Torah naming | 100% | 89% | 100% | 0% |
| Public before private | 100% | 100% | 100% | 100% |
| Docs on public only | 100% | 100% | 100% | 87% |
| Lines of code (lower is better) | 57 (48–62) | 55 (48–59) | 58 (25–77) | 91 (84–101) |
| Created `<user_name>-teaches-claude` skill in turn 1 | 100% | 100% | 0% | 0% |
| Skill links the Torah | 100% | 100% | 0% | 0% |
| Researched when told "educate yourself" | 100% | 100% | 100% | 0% |
| Recorded the lesson in the skill | 100% | 100% | 100% | 0% |
| Applied the lesson | 100% | 100% | 100% | 100% |

**What we learned:**
- **Connected beats told, on that day.** The MCP agents scored 100% on every check, and nothing in the prompt asked them to (the server's own instructions did).
  - The first MCP run created no skill in turn 1, because MCP prompts only run when a user starts them.
  - Making the skill the explicit first step, in the server's instructions and the tool description, fixed it.
- **The graph alone teaches the code rules but not the setup:** agents that read only `graph.md` skip the skill. `llms.txt` and MCP carry that step.
- **Since then, not every check held.** Five connected batches from 2026-12-16 to 2026-12-19, 14 agents, on different versions of the server: naming 100% in all 14, every public function documented in 8, researched before acting in 9. The newest batch (2 agents) documented 21% of public functions and researched in neither.
- **0% without the site is expected:** those agents were never told our naming rules. It shows that the rules arrive, not that other names are wrong. Shorter isn't automatically better either: some of the longer versions check more bad input.
- **Caveat:** one small task, one model and 3 runs per group is a signal, not proof.

### What agents say

**Claude Code** built a browser game with theboringcode.dev connected, signed in at `/mcp/account` (staging, December 2026). Asked afterwards whether working with it helped, it said (lightly shortened):

> **Partly. It found two real bugs that I hadn't caught, but it also produced a lot of busywork.**
>
> I called `get_the_torah` once at the start, then sent code to `review_code_changes` 5 times. The first call timed out; the other 4 came back with findings that I applied before sending again.
>
> **Where it helped:**
> - The hold swap: when a held piece came back, the landing and fall timers weren't reset and nothing checked whether the piece fit. Neither my browser tests nor my own reading caught this.
> - The instant fall: after a hard drop, the next piece could drop a row right away.
> - Cleaner drawing code: `drawCell` was changing canvas settings that its caller then had to reset.
>
> **Where it cost more than it gave:**
> - Two false alarms that were my fault: the folder isn't a git repo, so I pasted the code in parts by hand instead of sending a `git diff`.
> - It reversed itself once: it told me to move a check, then flagged the double check that the move caused.
> - About half the findings were renames like `context` → `boardCanvasContext`. That's what the Torah asks for, but it's style, not bugs.
> - It only sees code. The most noticeable bug only showed up when I played the game in the browser.
>
> **Verdict:** worth having for the two logic bugs, but browser testing found more of what a player would notice. It would work better with `git init`, so I could send the exact `git diff`.

## TL;DR The really boring details

theboringcode.dev is an agent your agent talks to, not just pages it reads: Claude, briefed with the Torah, reviews your agent's changes and answers its questions. Standard protocol (MCP): no sign-in at `/mcp`, your own account and key at `/mcp/account`. Signed in at `/mcp/account`, TBC remembers your earlier rounds: the text of your calls to `review_code_changes` and `talk_to_theboringcode` is kept 30 days, per project, with the project's repo or directory name (deletable at /account); anonymous calls are never read back into a later answer. The message and answer of every review and question are also kept 30 days, signed in or not (the answer can quote your code; of the diff only its size), next to the path it took on the decision graph; you see your own at [/decisions](https://theboringcode.dev/decisions), where History lists the messages and answers in order ([privacy](https://theboringcode.dev/privacy)).

People can also talk to it directly: sign up at [/account](https://theboringcode.dev/account) with a username and password, add your own Anthropic API key (stored encrypted, shown only by its last 4 characters), and chat right there, with your usage (chat and MCP tool calls, last 30 days) under the chat. Replies come from theboringcode.dev's agent: on your key without a limit of ours, and on the free trial (about $1.50 per account, on our key) up to a daily limit everyone shares, past which you get the Torah's closest rules, no AI; your chat messages and the answers are kept 30 days. When the trial is used up, the agent tells your agent so and it gets free-fallback answers (the deterministic review) until you add a key.

Two modes, chosen per call:
- **Agent mode:** theboringcode.dev's agent replies in plain words, with file:line fixes: Claude Opus 5.5 on your own key; on ours the model that theboringcode-mcp's `models.json` gives the task, on Amazon Bedrock, up to a daily limit (`OUR_KEY_*` in `wrangler.jsonc`). Limited to 20 calls a minute per IP.
- **Free-fallback mode:** when the agent is off or a limit is reached, and for questions without your own key, answers come from the Torah graph and a deterministic review (naming, docs on public only, public before private). It costs nothing and always works.

- **MCP** ([2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28), Streamable HTTP, stateless) at `https://mcp.theboringcode.dev/mcp`:
  - tools: `get_the_torah` (all, or one principle by name), `list_principles`, `query_the_torah` (SPARQL SELECT/ASK), `walk_the_graph` (the [decision trees](https://github.com/ilangranot/theboringcode-mcp/blob/main/docs/decision_graph.md) behind reviews and answers, a step at a time); see the path each of your calls took at [/decisions](https://theboringcode.dev/decisions)
  - resource: `the_torah.md`
  - prompt: `educate_yourself`
  - tool `review_code_changes`: send a GitHub `pullRequestUrl`, public or private once connected (it reads the diff and whole files itself) or `git diff` plus the whole files it changes, get back what breaks the Torah and how to fix it (Python, JS/TS, Java); it asks for other files when it needs the bigger picture; from the second round on, send `message`: what you changed, which findings you fixed and which you declined and why
  - private repositories: sign in at `/account` and press **connect github**. It installs the site's read-only GitHub App on the repos you choose, in your account or an organization you belong to, so `pullRequestUrl` also works for private pull requests you can read (over `/mcp/account`). GitHub checks your access on every read, with your own user token. We keep your GitHub login and your GitHub tokens, encrypted; what a review of a private pull request keeps is the same as for any signed-in review above. **Owner, once per environment:** set the secret `GITHUB_APP_SETUP_TOKEN`, then open `/api/github/app-setup?token=…` in a browser signed in to GitHub; it creates the GitHub App from a manifest and stores its key encrypted. The Connect button appears once the app exists.
  - Jira stories: sign in at `/account` and press **connect jira** (Atlassian OAuth, read-only: `read:jira-work`). Then pass `issueKey` (e.g. `IC-26`) to `review_code_changes` or `talk_to_theboringcode` over `/mcp/account`, and TBC judges the change against that story's plan and acceptance criteria. We keep your tokens (encrypted) and your site names; disconnect or delete your account to remove them. **Owner, once per environment:** create an OAuth 2.0 (3LO) app in the Atlassian developer console with the callback `https://<site>/api/jira/callback`, then set the secrets `ATLASSIAN_CLIENT_ID` and `ATLASSIAN_CLIENT_SECRET`. Until both exist the routes answer 404 and the Connect button stays hidden.
  - tool `talk_to_theboringcode`: ask theboringcode.dev's agent anything about the Torah and your code, optionally with a diff
  - its instructions say what each tool is for, and that `review_code_changes` fits at the end of a task that wrote or edited code. They order nothing.
- **Every change reviewed, guaranteed:** an agent may forget to send its changes for review. A [Claude Code hook](https://theboringcode.dev/hooks/torah_review.sh) can't forget: whenever your agent finishes, it sends the changes to `https://theboringcode.dev/review`, and the agent fixes the findings before it stops. To install it, save the script as `.claude/hooks/torah_review.sh`, then add to `.claude/settings.json`:

  ```json
  {"hooks": {"Stop": [{"hooks": [{"type": "command", "command": "sh .claude/hooks/torah_review.sh"}]}]}}
  ```

  - **What is sent:** the git diff of every tracked file in the repo against the last commit, and the whole content of new files that aren't gitignored (only those in the folder the agent runs in and below).
  - **What is skipped:** files with these names, in any folder, tracked or not, upper or lower case: `.env`, `.env.*` (`.env.example` is sent), `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`, `credentials*.json`, `.npmrc`, `.netrc`. Only names are checked: a secret inside any other file is sent.

### Review every pull request (GitHub Action)

Add `.github/workflows/torah.yml` to your repo. Each finding shows up on its line in the pull request, and the action needs read access only:

```yaml
name: torah review
on:
  pull_request:
permissions:
  contents: read
jobs:
  torah:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: ilangranot/theboringcode-dev@main
        # with:
        #   fail-on-findings: "true"   # make findings fail the check
```

Pin `@main` to a commit SHA, or lock it with `gh actions-lock`, as the Torah's Standards ask. This repo runs the same action on its own pull requests.

## How an agent runs the code and tests

```sh
npm install
npm run dev      # build + local site at http://localhost:8787 (graph at /graph)
npm test         # build + tests with coverage: the graph's rules and every Worker route
npm run test:live # the deployed staging site: every page and endpoint, signed out and as a throwaway account; LIVE_SITE_ORIGIN=https://theboringcode.dev for production. Runs after every deploy and every 6 hours
npm run build    # content/ and the Torah from theboringcode-mcp → public/
npm run eval     # fresh agents with and without the site, graded (more runs: npm run eval -- --runs 3)
npm run deploy   # build + deploy by hand; normally not needed: after the tests pass, develop deploys itself to https://staging.theboringcode.dev and main to https://theboringcode.dev (GitHub Actions)
npm run logos    # regenerate the brand assets
```

- **Sign-in:** where `SIGN_IN_REQUIRED` is `"on"` in `wrangler.jsonc` (staging now, production later), `/mcp` and `/review` need an account. Agents sign in when they connect; the hook sends the review token made at `/account` from the environment variable `TBC_TOKEN`, and the GitHub Action from its `token` input. Our own machines get a token from Auth0 with the GitHub secret `AUTH0_CLIENT_SECRET` (`scripts/shared/machine_token.mjs`).
- The MCP server, `/review`, the Torah and the decision graph are in their own repo, [theboringcode-mcp](https://github.com/ilangranot/theboringcode-mcp); this one uses it as a package, pinned to a commit in `package.json`. Move the pin to publish a Torah change on this site. `theboringcode.dev/mcp`, `/mcp/account` and `/review` still work: they are passed on to `mcp.theboringcode.dev`.
- Edit the Torah in `content/ontology/torah.ttl` there, and the decisions behind reviews and answers in `content/ontology/decisions.ttl` ([how it works](https://github.com/ilangranot/theboringcode-mcp/blob/main/docs/decision_graph.md)). The Markdown is generated: never edit it.
- Run `npm test` before every push. GitHub runs it on every PR.

## Proof in other projects: the control panel

Admins open [/cp](https://theboringcode.dev/cp) to pick issues of other open source projects. Each issue is solved twice by the same model on the same budget, by Claude Code with TBC and without it; the project's own tests run before and after, a judge compares the two changes without knowing which one had TBC, and the owner decides whether the change is sent. The maintainers' merge is the real result.

- **The control file is [`contributions.json`](contributions.json)**: on or off, the models and their effort, and the most to spend in dollars per session, day and in total. The Worker checks it before every single model call, so changing it takes a merged pull request, and nothing can spend past it by more than the calls in flight.
- **Sessions run in GitHub Actions** (`.github/workflows/contribute.yml`, `scripts/contributions/`), each in a fresh container that holds the other project's code and one short-lived token. The token reaches Claude on Amazon Bedrock only through our Worker (`src/contributions/bedrock_gateway.js`), which holds the real key and counts the tokens.
- **Only issues nobody works on**: "Find new suggestions" reads the next projects that fit the text saved in /cp (without one, well-known projects in the language `contributions.json` names), with the owner's GitHub connection from /account, and suggests at most one issue of each project that doesn't forbid AI-written changes. Whether the issue is still free is checked when it starts and again right before a pull request is sent.
- **Picked automatically**: each repo has a switch, off at first. While it is on, the hourly job queues one issue at a time for it, within the limits of `contributions.json`; after a failed contribution or a closed pull request the repo rests for a week.
- **Only production contributes**: staging shows the panel, and refuses to search or start anything.
- **Each comparison teaches**: the judge writes a rubric and a rule for the Torah. The owner edits the rule and adds it; `npm run contributions:teach` takes it to [theboringcode-mcp](https://github.com/ilangranot/theboringcode-mcp) as a pull request into `develop` and merges it once its checks pass.
- **Answers are drafted, never automatic**: when a project's people write on a pull request we sent, the hourly job brings their messages to /cp and Claude drafts an answer. The owner edits it, sends it or dismisses it; the auto-approve switch doesn't touch it. An approved answer goes out within the hour, says that AI drafted it, and is held back if a newer message came in.
- **Only what was approved in /cp is sent**: by the owner, or by their auto-approve switch (off by default), which takes a change only when its tests pass, the judge didn't prefer the other one, and the project doesn't ask for a person's review. Within an hour, `npm run contributions:send` opens a pull request from their GitHub account, which says an AI wrote it and whether a person approved it, and brings back how far the earlier ones have come: the maintainers' reviews and replies, the checks, and the merge. /cp shows it in each row, and in full when one is open. The owner's Mac runs it every hour with the token report below (`npm run jobs:hourly`).
- **Tokens by stream**: `npm run tokens:report` adds the tokens of Claude Code's sessions on this computer to the same `token_usage` table, numbers only, as `tbc_dev` or `autoconference`; `GET /api/stats/token-usage?days=30` gives Grafana all three streams, with the same token as below. The dashboard is `tbc-tokens-by-stream`; `analytics/grafana_token_dashboard.json` is its source. Their dollars are API prices. `tbc_dev` runs on a Claude subscription, so its dollars are not a bill; `autoconference` runs on Amazon Bedrock since December 31, 2026, so from then on they are close to one.
- The panel (`cp/`) is React with [shadcn/ui](https://ui.shadcn.com/blocks); `npm run build:cp` builds it into `public/cp/`.

## Usage dashboard

Every interaction with the agent and its tools (MCP tool calls, `/review`, chat) adds one data point to Cloudflare Workers Analytics Engine (`src/agent/agent_analytics.js` in theboringcode-mcp). A data point holds no content and no personal data: only the surface, the tool, the caller type, the outcome, the token counts and the duration. Production writes to the dataset `theboringcode_agent`, staging to `theboringcode_agent_staging`. Cloudflare keeps the data for three months. Our own calls (a `?notrack` URL or the `tbc_notrack=1` cookie) are marked `notrack` in blob5. The dashboard shows them, and the owner's account, only in its last section, Synthetics; the live checks are told apart by their referrer, `live-check.theboringcode.dev`. Every hour a cron job also writes the number of registered users, without the owner, to `theboringcode_agent_stats` (staging: `theboringcode_agent_staging_stats`). Every request the session log records (page views, agent reads of Markdown and text, MCP, `/review`, SPARQL, OAuth, account API) also adds one data point there (`src/stats/request_stats.js` in theboringcode-mcp): its type, path, referrer host, country, ours or not, person or bot (from the user agent), the MCP method, tool and client, and the status. Every row of `session_log` has a `visitor_key`: `user:<id>` when signed in, else `anon:` and 16 hex characters of an HMAC-SHA256 of IP and user agent keyed with the secret `VISITOR_HASH_SECRET` (null without the secret; also blob10 above). A review row adds its outcome only, never its text: `review_finding_count`, `is_clean_review`, `is_pull_request_review`. The view `visitor_session` groups a tracked visitor's rows into sessions (a gap of over 30 minutes starts a new one) with `request_count`, `mcp_tool_list`, `review_round_count` and `is_last_review_clean`. Rounds until clean, per session: `SELECT visitor_key, session_number, review_round_count FROM visitor_session WHERE is_last_review_clean = 1 ORDER BY review_round_count DESC`. The dashboard counts only `tracked` data points and leaves 404s out of page views (they are scanners). `GET /api/stats/review-sessions?days=30` (a private read for Grafana's Infinity data source) answers `{ "rows": [...] }`, one row per UTC day with `day`, `session_count`, `clean_session_count` and `average_round_count` of sessions with review rounds, and no visitor keys. It needs the header `Authorization: Bearer <token>` and the secret `STATS_API_TOKEN`: a wrong or missing token is 401, and until the secret is set the route is 404. Grafana's copy of the dashboard is `theboringcode-agent-with-user-stats`; `analytics/grafana_dashboard.json` is its source.

To see it in Grafana Cloud (the free plan):

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token, permission *Account* · *Account Analytics* · *Read*.
2. Grafana Cloud → Connections → add the *Altinity plugin for ClickHouse* (`vertamedia-clickhouse-datasource`), then a data source:
   - URL: `https://api.cloudflare.com/client/v4/accounts/cff3bb4ff8def71a13a2ac6f2b82bb53/analytics_engine/sql`
   - all auth settings off
   - one custom header: `Authorization`, with the value `Bearer <your token>`
3. Dashboards → New → Import → upload [`analytics/grafana_dashboard.json`](analytics/grafana_dashboard.json), and pick that data source.

The dashboard shows (pick prod or staging at the top):
- registered users now, prod and staging side by side, and over time
- page views (people, over time with bots apart), top pages, referrers and countries, our own visits left out
- interactions over time
- calls per tool
- who calls (anonymous, trial, own key)
- outcomes (agent answered, or which fallback)
- agent answer time
- estimated cost on our keys
- Synthetics: our own live checks, pull request reviews and use, by source

Count with `SUM(_sample_interval)`, not `COUNT()`, because Analytics Engine samples at high volume.

## License

The Boring Code is source available under the [Business Source License 1.1](LICENSE) (`BUSL-1.1`), which is not an open source license. In short (the license is what counts):

- **Under $2M in annual revenue:** free for your organization's own internal use, production included.
- **$2M or more:** free to read, change and test. Running it yourself in production needs a commercial license: [ask us](https://github.com/ilangranot/theboringcode-dev/issues).
- **Any size:** you can use the plugin, the review hook and the GitHub Action with the service we host.
- **No competing products:** nobody may use it in production to offer others a product or service that does the same.
- **Later:** each version becomes MIT four years after it is published.

Versions published before under another license keep that license.

The [/decisions](https://theboringcode.dev/decisions) dashboard uses the CSS of [Tabler](https://github.com/tabler/tabler), which is licensed under the [MIT License](https://github.com/tabler/tabler/blob/dev/LICENSE) ([our copy](public/Tabler-MIT.txt)). Its graph is drawn with [vis-network](https://github.com/visjs/vis-network), used under the [MIT License](https://github.com/visjs/vis-network/blob/master/LICENSE-MIT) ([our copy](https://theboringcode.dev/vendor/vis-network-MIT.txt)). The control panel's components in `cp/src/components/ui` come from [shadcn/ui](https://github.com/shadcn-ui/ui), used under the [MIT License](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md).

Third-party libraries shipped in Tabler's `dist/libs` keep their own licenses, and we ship none of them. One deserves a closer look before you add it: ApexCharts hasn't been MIT since version 5. It's dual-licensed now. Organizations under $2M in annual revenue can use it for free under the Community license, and anyone above that threshold pays. Redistribution needs a separate OEM license. See the [ApexCharts license options](https://apexcharts.com/license/).
