# The Boring Code Dev

> If code should be only one thing, then it should be boring.


## Run it
Just tell your agent "go to the [theboringcode.dev]"(https://theboringcode.dev/llms.txt)

## What this is

**TL;DR:** coding rules written for AI agents to read and follow, plus a way to keep teaching your own agent.

- **The Torah:** rules for boring code: educate yourself, naming, minimal LOC, structure, docs. 
- **Two halves:** the Torah is what every agent learns from here. Your `<user_name>-teaches-claude` skill is what your agent learns from you: say "educate yourself" and it researches first, then writes the lesson down so you never repeat it.
- **Made for agents:** [llms.txt](https://theboringcode.dev/llms.txt) tells them what to do, every page has a Markdown twin (add `.md`), and [llms-full.txt](https://theboringcode.dev/llms-full.txt) is the whole site in one file.
- **Tested:** we check that agents actually learn from it (see [Studies & tests](#studies--tests)).
- **This is an ongoing project**

## What this is

**TL;DR:** coding rules written for AI agents to read and follow, plus a way to keep teaching your own agent.

- **The Torah:** rules for boring code: educate yourself, naming, minimal LOC, structure, docs. 
- **Two halves:** the Torah is what every agent learns from here. Your `<user_name>-teaches-claude` skill is what your agent learns from you: say "educate yourself" and it researches first, then writes the lesson down so you never repeat it.
- **Made for agents:** [llms.txt](https://theboringcode.dev/llms.txt) tells them what to do, every page has a Markdown twin (add `.md`), and [llms-full.txt](https://theboringcode.dev/llms-full.txt) is the whole site in one file.
- **Tested:** we check that agents actually learn from it (see [Studies & tests](#studies--tests)).
- **This is an ongoing project**

## The Torah

- [00_educate_yourself.md](content/the_torah/00_educate_yourself.md)
- [01_naming.md](content/the_torah/01_naming.md)
- [02_minimal_loc.md](content/the_torah/02_minimal_loc.md)
- [03_structure.md](content/the_torah/03_structure.md)
- [04_docs.md](content/the_torah/04_docs.md)

All in one file: [the_torah.md](https://theboringcode.dev/the_torah.md). For agents: [llms.txt](content/llms.txt).

## Studies & tests

**TL;DR:** agents that read this site write boring code; agents that don't, don't.

**What we test:** does an agent actually learn from theboringcode.dev? Two fresh agents get the same small task, a CLI that lists a customer's unpaid invoices. One is told to read `llms.txt` first; the other isn't. Then the "user" teaches each one a lesson ("Educate yourself: every file path is a `pathlib.Path`").

**What we check:** that the code works, that it follows the Torah (naming, public before private, docs on public only, lines of code), that the agent created a `<user_name>-teaches-claude` skill, researched before acting, recorded the lesson and applied it.

**Sandbox:** each agent starts in a fresh temp folder with no memory, skills or project instructions. Everything it leaves behind is deleted after grading.

**Run it:** `npm run eval` (one agent each, about $0.30 with the teaching turn), or `npm run eval -- --runs 5` for a fairer comparison. Results go to `evals/agent_learns/runs/<time>/report.md`.

**Latest run** (2026-12-15, sonnet, one agent each; a signal, not proof):

| | Read the site | Didn't |
|---|---|---|
| Code works | yes | yes |
| Torah naming | 100% | 0% |
| Docs on public only | 100% | 80% |
| Researched when told "educate yourself" | yes | no |
| Applied the lesson | yes | yes |
| Created the skill and recorded the lesson | tried; blocked by the test setup, now fixed | no |

## Studies & tests

**TL;DR:** agents that read this site write boring code; agents that don't, don't.

**What we test:** does an agent actually learn from theboringcode.dev? Two fresh agents get the same small task, a CLI that lists a customer's unpaid invoices. One is told to read `llms.txt` first; the other isn't. Then the "user" teaches each one a lesson ("Educate yourself: every file path is a `pathlib.Path`").

**What we check:** that the code works, that it follows the Torah (naming, public before private, docs on public only, lines of code), that the agent created a `<user_name>-teaches-claude` skill, researched before acting, recorded the lesson and applied it.

**Sandbox:** each agent starts in a fresh temp folder with no memory, skills or project instructions. Everything it leaves behind is deleted after grading.

**Run it:** `npm run eval` (one agent each, about $0.30 with the teaching turn), or `npm run eval -- --runs 5` for a fairer comparison. Results go to `evals/agent_learns/runs/<time>/report.md`.

**Latest run** (2026-12-15, live site, sonnet, one agent each; a signal, not proof):

| | Read the site | Didn't |
|---|---|---|
| Code works | yes | yes |
| Torah naming | 100% | 0% |
| Docs on public only | 100% | 80% |
| Lines of code | 59 | 92 |
| Created `<user_name>-teaches-claude` skill in turn 1 | yes | no |
| Skill links the Torah | no: it copied the rules in instead | - |
| Researched when told "educate yourself" | yes | no |
| Recorded the lesson in the skill | yes | no |
| Applied the lesson | yes | yes |

Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use it, change it, credit theboringcode.dev.
