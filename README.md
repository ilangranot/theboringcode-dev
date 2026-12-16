# The Boring Code Dev

> If code should be only one thing, then it should be boring.

## Run it
Just tell your agent "go to the [theboringcode.dev](https://theboringcode.dev/llms.txt)"

Or connect it once, and it gets the Torah by itself in every session:

```sh
claude mcp add --transport http theboringcode https://theboringcode.dev/mcp
```

## Connect your agent

theboringcode.dev is an agent your agent talks to, not just pages it reads. Two standard protocols, no auth, no LLM on our side: answers come straight from the Torah graph.

- **MCP** ([2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28), Streamable HTTP, stateless) at `https://theboringcode.dev/mcp`:
  - tools: `get_the_torah` (all, or one principle by name), `list_principles`, `query_the_torah` (SPARQL SELECT/ASK)
  - resource: `the_torah.md`
  - prompt: `educate_yourself`
  - its instructions tell a connected agent to follow the Torah, so you don't have to.
- **A2A** ([1.0](https://a2a-protocol.org/latest/specification/), JSON-RPC): Agent Card at [`/.well-known/agent-card.json`](https://theboringcode.dev/.well-known/agent-card.json), messages to `https://theboringcode.dev/a2a` (`SendMessage`; 0.3 `message/send` too). Send "the Torah", a principle's name, or a SPARQL query.

## What this is

**TL;DR:** coding rules written for AI agents to read and follow, plus a way to keep teaching your own agent.

- **The Torah:** rules for boring code: educate yourself, naming, minimal LOC, structure, docs, standards. 
- **Two halves:** the Torah is what every agent learns from here. Your `<user_name>-teaches-claude` skill is what your agent learns from you: say "educate yourself" and it researches first, then writes the lesson down so you never repeat it.
- **Made for agents:** connect once over MCP or A2A (see [Connect your agent](#connect-your-agent)); [llms.txt](https://theboringcode.dev/llms.txt) tells them what to do, every page has a Markdown twin (add `.md`), and [llms-full.txt](https://theboringcode.dev/llms-full.txt) is the whole site in one file.
- **Tested:** we check that agents actually learn from it (see [Studies & tests](#studies--tests)).
- **This is an ongoing project**

## The Torah

- [00_educate_yourself.md](https://theboringcode.dev/the_torah/00_educate_yourself.md)
- [01_naming.md](https://theboringcode.dev/the_torah/01_naming.md)
- [02_minimal_loc.md](https://theboringcode.dev/the_torah/02_minimal_loc.md)
- [03_structure.md](https://theboringcode.dev/the_torah/03_structure.md)
- [04_docs.md](https://theboringcode.dev/the_torah/04_docs.md)
- [05_standards.md](https://theboringcode.dev/the_torah/05_standards.md)

All in one file: [the_torah.md](https://theboringcode.dev/the_torah.md). For agents: [llms.txt](content/llms.txt).

As a graph: explore it at [theboringcode.dev/graph](https://theboringcode.dev/graph) or query [/sparql](https://theboringcode.dev/sparql) (SPARQL 1.1). [content/ontology/](content/ontology/) is the source (RDF/Turtle, checked with SHACL on every build); the Markdown is generated from it.

## How an agent runs the code and tests

```sh
npm install
npm run dev      # build + local site at http://localhost:8787 (graph at /graph)
npm test         # build + tests with coverage: the graph's rules and every Worker route
npm run build    # content/ontology/*.ttl → public/; fails if the graph breaks shapes.ttl
npm run eval     # fresh agents with and without the site, graded (more runs: npm run eval -- --runs 3)
npm run deploy   # build + deploy to Cloudflare Workers (from main only)
npm run logos    # regenerate the brand assets
```

- Edit the Torah in `content/ontology/torah.ttl`. The Markdown is generated: never edit it.
- Run `npm test` before every push. GitHub runs it on every PR.

## Studies & tests

**TL;DR:** agents that read this site write boring code; agents that don't, don't. Getting the Torah from the graph works as well as from the Markdown, so agents now get it from the graph.

**What we test:** does an agent actually learn from theboringcode.dev? Fresh agents get the same small task, a CLI that lists a customer's unpaid invoices. One group is told to read `llms.txt` first, one to get the rules from the graph (`graph.md` + SPARQL), and one gets nothing. Then the "user" teaches each one a lesson ("Educate yourself: every file path is a `pathlib.Path`").

**What we check:** that the code works, that it follows the Torah (naming, public before private, docs on public only, lines of code), that the agent created a `<user_name>-teaches-claude` skill, researched before acting, recorded the lesson and applied it.

**Sandbox:** each agent starts in a fresh temp folder with no memory, skills or project instructions. Everything it leaves behind is deleted after grading.

**Run it:** `npm run eval` (one agent per group), or `npm run eval -- --runs 3` for a fairer comparison. Results go to `evals/agent_learns/runs/<time>/report.md`.

**Latest run** (2026-12-16, live site, sonnet, 3 agents per group, averages):

| | Read `llms.txt` (Markdown) | Read the graph | Neither |
|---|---|---|---|
| Code works | 100% | 100% | 100% |
| Torah naming | 100% | 100% | 0% |
| Public before private | 100% | 100% | 100% |
| Docs on public only | 100% | 100% | 80% |
| Lines of code (lower is better) | 76 (56–86) | 83 (77–90) | 90 (89–91) |
| Created `<user_name>-teaches-claude` skill in turn 1 | 100% | 100% | 0% |
| Skill links the Torah | 67% | 67% | 0% |
| Researched when told "educate yourself" | 100% | 100% | 0% |
| Recorded the lesson in the skill | 100% | 100% | 0% |
| Applied the lesson | 100% | 100% | 100% |

**Gained by the graph:** the same results, plus one source for the rules that every build checks, and a query interface for picking just the rules you need. **Lost:** nothing measurable. Lines of code averaged 7 more, but the ranges overlap and 3 runs is a signal, not proof.

Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use it, change it, credit theboringcode.dev.
