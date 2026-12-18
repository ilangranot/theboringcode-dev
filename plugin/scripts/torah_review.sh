#!/bin/sh
# Claude Code Stop hook from theboringcode.dev: every time your agent finishes a step, the code it changed
# (git diff, new files included) is reviewed against the Torah. Findings go back to the agent, which fixes them
# before it stops. Nothing is stored. If the review can't be reached, the agent just stops as usual.
# Easiest: install the theboringcode plugin (it runs this for you). By hand: save as .claude/hooks/torah_review.sh, then add to .claude/settings.json:
#   {"hooks": {"Stop": [{"hooks": [{"type": "command", "command": "sh .claude/hooks/torah_review.sh"}]}]}}
hook_input_string=$(cat)
case "$hook_input_string" in *'"stop_hook_active":true'* | *'"stop_hook_active": true'*) exit 0 ;; esac
diff_string=$(
  git diff HEAD 2>/dev/null || git diff
  git ls-files --others --exclude-standard | while IFS= read -r file_path_string; do git diff --no-index /dev/null "$file_path_string"; done
)
[ -z "$diff_string" ] && exit 0
review_string=$(printf '%s\n' "$diff_string" | curl -s --max-time 20 --data-binary @- -H 'Content-Type: text/plain' https://theboringcode.dev/review)
[ -z "$review_string" ] && exit 0
printf '%s\n' "$review_string" >&2
exit 2
