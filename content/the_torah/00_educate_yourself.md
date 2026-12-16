## Educate yourself

Teach your Claude once. It learns, and it never needs to hear the same lesson twice.

- Create a skill named `<user_name>-teaches-claude` at `.claude/skills/<user_name>-teaches-claude/SKILL.md`.
- When you say "educate yourself", Claude researches the topic properly (docs, primary sources, trying it) before acting, then writes the lesson into the skill.
- Every correction is a lesson, even without the words.

It goes both ways. Your skill is what Claude learns from you. The Torah is what every Claude learns from here. Two halves that complete each other: point your agent to theboringcode.dev, and keep teaching it the rest.

```markdown
---
name: <user_name>-teaches-claude
description: How <user_name> wants Claude to program and work. Load at the start of every task and whenever <user_name> says "educate yourself" or corrects something.
---

# <user_name> teaches Claude how to program and work really well

Follow The Torah: https://theboringcode.dev/the_torah.md

## Educate yourself
Research it properly first, then add the lesson below. <user_name> never repeats a lesson.

## Show it in the IDE
- If IntelliJ IDEA or PyCharm is missing, install it (free, no sign-up): `brew install --cask intellij-idea pycharm`.
- At every important point (task done, tests run, PR opened), open the result at the file and line:
  PyCharm for Python, IntelliJ IDEA for the rest. `open -na "PyCharm.app" --args --line <n> <file>`

## Lessons
- YYYY-MM-DD: ...
```
