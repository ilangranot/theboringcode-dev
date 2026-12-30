---
title: The Boring Code Dev
description: Coding rules for your AI agent, and a review of every change it makes. For Claude Code, Cursor and any MCP client. Source available.
url: https://theboringcode.dev/
---

# The Boring Code Dev

> If code should be only one thing, then it should be boring.

A set of simple rules wrapped in a source-available framework to improve your software development process. Proven.

## Philosophy

If code should be only one thing, then it should be boring.

## Getting started

![Getting started: in Claude Code, add https://mcp.theboringcode.dev/mcp/account with claude mcp add, then /mcp to sign in with Google; no Anthropic key needed](https://theboringcode.dev/img/getting_started.gif)

## README

Point your agent to theboringcode.dev

Best option, sign in with Google: use a free trial of our agent:

```sh
claude mcp add --transport http theboringcode https://mcp.theboringcode.dev/mcp/account
```

Or without signing in, just getting the basic rules, in your terminal:

```sh
claude mcp add --transport http theboringcode https://mcp.theboringcode.dev/mcp
```

Then, in Claude Code, type `/mcp`, pick theboringcode and choose Authenticate.

## Talk to our agent

[Sign up or log in](https://theboringcode.dev/account) and [chat](https://theboringcode.dev/account#chat): the Torah's closest rules for free, our agent's own words with your Anthropic key

## MCP tools

Your agent can read the rules before it writes code. When the code works, it sends the change for review, fixes the findings and sends it again until the review is clean.

- `review_code_changes` reviews a diff or a GitHub pull request against the Torah and returns numbered findings with file, line and fix.
- `get_the_torah` returns the rules for boring code: all of them, or one principle.
- `talk_to_theboringcode` answers a question about how a rule applies to your code.
- `list_principles` lists the titles of the Torah's principles.
- `query_the_torah` runs a SPARQL query on the graph that holds the rules.
- `walk_the_graph` shows the decisions behind a review, one step at a time.

## The Torah

The principles of writing boring code: [the_torah.md](https://theboringcode.dev/the_torah.md)

The rules live only in a knowledge graph: [theboringcode.dev/graph](https://theboringcode.dev/graph.md)

## GitHub

[github.com/ilangranot/theboringcode-dev](https://github.com/ilangranot/theboringcode-dev)

## Status

Public. More soon.

Member of the NVIDIA Inception program and AWS Activate. Listed in the [Claude directory](https://claude.ai/directory/connectors/theboringcode), the official [MCP Registry](https://registry.modelcontextprotocol.io/?q=theboringcode), [Glama](https://glama.ai/mcp/connectors/dev.theboringcode/theboringcode), [mcpservers.org](https://mcpservers.org/servers/ilangranot/theboringcode-dev), [TensorBlock](https://www.tensorblock.co/mcp/servers/github-ilangranot-theboringcode-dev-e6a52d8b) and [Grok Build Directory](https://grok-build.directory/plugins/the-boring-code).
