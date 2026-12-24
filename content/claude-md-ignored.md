---
title: Why Claude Code ignores your CLAUDE.md, and how to fix it
description: CLAUDE.md is context, not enforcement. Five fixes in order, from checking that the file loads to a hook that reviews every change.
url: https://theboringcode.dev/claude-md-ignored
---

# Why Claude Code ignores your CLAUDE.md, and how to fix it

**TL;DR:** Claude Code reads CLAUDE.md as context, not as enforced configuration. Check that the file loads, make each rule short and checkable, and move the rules that must always hold into a linter or a hook.

## Why it happens

Anthropic's docs say it directly: CLAUDE.md files shape what Claude does, but they [aren't a hard enforcement layer](https://code.claude.com/docs/en/memory). Specific, concise instructions are followed more consistently, and long files are followed less.

## Five fixes, in order

### 1. Check that the file loads

Start a new session, run `/context all` and look under **Memory files**. If your CLAUDE.md isn't listed, Claude never saw it.

### 2. Keep it under 200 lines

That is the size the docs recommend. Rules for one part of the codebase can move to `.claude/rules/` with a `paths` field, so they load only when Claude works on matching files.

### 3. Write rules you could check

"Write clean code" can't be checked. These can:

- A list is named after what it holds: `unpaidInvoiceList`, not `data`.
- Booleans start with `is`.
- Public functions come first, private ones last.

### 4. Give formatting to a formatter

If Prettier, ESLint or Ruff can enforce a rule, let it. A `PostToolUse` hook on `Edit|Write` runs it after every edit, whatever Claude decides. The [hooks guide](https://code.claude.com/docs/en/hooks-guide) has a ready example.

### 5. Review what a linter can't judge

Whether a name says what it holds, or a change does more than it needs to, takes a reviewer. Ask for a review of the diff before the agent reports back, or run one from a `Stop` hook, so that findings go back to the agent while it still has the context.

## Where The Boring Code fits

We make step 5. The Boring Code is a source-available MCP server with [one set of rules](https://theboringcode.dev/the_torah.md) (naming, minimal lines, structure, docs) and a review of each change. To try it without signing in:

```sh
claude mcp add --transport http theboringcode https://mcp.theboringcode.dev/mcp
```

- **What we measured:** in our last 14 test runs with the server connected, all 14 agents followed the naming rules. Only 8 of the 14 documented every public function. It's one small task on one model, and the [method and results](https://github.com/ilangranot/theboringcode-dev#studies--tests) are public.
- **What it won't do:** a clean review means the code follows the rules, not that it works. Run your tests too.
- **What it sees:** the changes your agent sends for review go to our server and to Anthropic, which writes the answer. See [privacy](https://theboringcode.dev/privacy).
- **When you don't need it:** if your rules are already written and a linter covers them, steps 1 to 4 are enough.
