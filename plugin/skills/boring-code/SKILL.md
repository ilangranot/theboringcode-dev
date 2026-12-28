---
name: boring-code
description: Write boring code by the Torah from theboringcode.dev. Use whenever you write, change or show code, even a one-line snippet, and when the user says "educate yourself" or "educate".
---

# Boring code

If code should be only one thing, then it should be boring.

1. Before writing or changing code, read the rules with the `get_the_torah` tool of the `theboringcode` MCP server, once per session.
2. If the user wants their lessons kept, the Torah's "Educate yourself" has a template for `.claude/skills/<user_name>-teaches-claude/SKILL.md` (`<user_name>` from `git config user.name`).
3. When a change is finished, and before reporting it done, send it to `review_code_changes`: for a pushed change its GitHub `pullRequestUrl` (private repositories work once the user connects GitHub on `theboringcode.dev/account`); otherwise its whole `git diff` (new files included) and the whole files it changes; if the review asks for other files, send them too. From the second round on, add `message`: what you changed, which findings you fixed, and which you declined and why. Fix every finding and review again until it's clean. The plugin's Stop hook does this for you when you finish.
4. A clean review is about style, not correctness: run the code and its tests too.
5. When the user says "educate yourself" or "educate", research first (docs, primary sources, try it), then record the lesson in their teaches-claude skill.
