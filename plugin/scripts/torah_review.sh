#!/bin/sh
# Claude Code Stop hook from theboringcode.dev: every time your agent finishes a step, the code it changed
# (git diff, new files included) is reviewed against the Torah. Findings go back to the agent, which fixes them
# before it stops. Kept 30 days: the diff's size and the findings, never the diff. If the review can't be reached, the agent just stops as usual.
# Sent to https://theboringcode.dev/review: the git diff of every tracked file in the repo against the last commit, and
# the whole content of new files that aren't gitignored (only those in the folder the agent runs in and below).
# Skipped by file name, in any folder, tracked or not, upper or lower case: .env, .env.* (.env.example is sent), *.pem, *.key,
# id_rsa*, id_ed25519*, credentials*.json, .npmrc, .netrc. Only names are checked: a secret inside any other file is sent.
# With the environment variable TBC_TOKEN set to your review token (theboringcode.dev/account#review-token), the review is signed in.
# Easiest: install the theboringcode plugin (it runs this for you). By hand: save as .claude/hooks/torah_review.sh, then add to .claude/settings.json:
#   {"hooks": {"Stop": [{"hooks": [{"type": "command", "command": "sh .claude/hooks/torah_review.sh"}]}]}}
hook_input_string=$(cat)
case "$hook_input_string" in *'"stop_hook_active":true'* | *'"stop_hook_active": true'*) exit 0 ;; esac
env_example_pathspec_string=':(top,glob,icase)**/.env.example'
set --
for secret_glob_string in '.env' '.env.*' '*.pem' '*.key' 'id_rsa*' 'id_ed25519*' 'credentials*.json' '.npmrc' '.netrc'; do
  set -- "$@" ":(exclude,top,glob,icase)**/$secret_glob_string"
done
diff_string=$(
  git diff HEAD -- "$@" 2>/dev/null || git diff -- "$@"
  git diff HEAD -- "$env_example_pathspec_string" 2>/dev/null || git diff -- "$env_example_pathspec_string"
  { git ls-files --others --exclude-standard -- "$@"; git ls-files --others --exclude-standard -- ':(glob,icase)**/.env.example'; } |
    while IFS= read -r file_path_string; do git diff --no-index /dev/null "$file_path_string"; done
)
[ -z "$diff_string" ] && exit 0
review_string=$(printf '%s\n' "$diff_string" | curl -s --max-time 20 --data-binary @- -H 'Content-Type: text/plain' ${TBC_TOKEN:+-H "Authorization: Bearer $TBC_TOKEN"} https://theboringcode.dev/review)
[ -z "$review_string" ] && exit 0
printf '%s\n' "$review_string" >&2
exit 2
