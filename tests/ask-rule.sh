#!/usr/bin/env bash
# ask-rule.sh: one definition of "ambiguous". The section "Stop or decide" of claude/CLAUDE.md says when a
# skill stops and asks and when it decides and records. A skill does not add its own rule to ask.
# This test fails when a file under claude/skills/ holds an ask phrase that the allowlist does not name,
# when an allowlist line is stale (the file no longer holds the phrase), and when the row of an allowlist
# line is not text of claude/CLAUDE.md. ASK_RULE_SKILLS points the test at another skills folder.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SKILLS="${ASK_RULE_SKILLS:-$ROOT/claude/skills}"
RULES="$ROOT/claude/CLAUDE.md"

# The ask phrases (extended regular expressions, case is ignored).
PHRASES=(
  "asks? the (user|person)"
  "stop and ask([.,;]| on)"
  "ask before"
  "ask whether"
  "on (their|the user's|the person's) yes"
  "(user|person)'s (own )?yes"
  "waits? for (a|their|the user's) yes"
  "confirm with the (user|person)"
  "let (the user|the person|them) decide"
  "offers? (one line|to archive)"
  "bring it to the user"
  "cannot find it, ask"
  "go-ahead"
  "person approves|approval of the person"
)

# The asks that stay: <file under claude/skills>|<phrase as above>|<text of claude/CLAUDE.md that justifies it>
ALLOW=(
  "deploy/SKILL.md|stop and ask([.,;]| on)|a sign-in that only I can do"
  "deploy/references/verify.md|asks? the (user|person)|a sign-in that only I can do"
  "test-in-chrome/SKILL.md|asks? the (user|person)|a sign-in that only I can do"
  "start-work/references/monitor.md|asks? the (user|person)|a sign-in that only I can do"
  "test-in-chrome/SKILL.md|ask before|A message to other people"
  "start-browser/SKILL.md|asks? the (user|person)|the facts permit two different results"
  "start-work/references/coordinates.md|asks? the (user|person)|the facts permit two different results"
  "merge-when-green/SKILL.md|asks? the (user|person)|permission check of Claude Code"
  "paralel/references/keep-it-running.md|asks? the (user|person)|permission check of Claude Code"
  "paralel/references/keep-it-running.md|(user|person)'s (own )?yes|permission check of Claude Code"
  "paralel/references/lanes.md|go-ahead|permission check of Claude Code"
  "ship-mod/SKILL.md|person approves|approval of the person|My go-ahead is for one change"
)

fail=0
bad() { echo "FAIL: $1"; fail=1; }
[ -d "$SKILLS" ] || { echo "FAIL: no skills folder $SKILLS"; exit 1; }

# allowed <file> <phrase>: the allowlist names this pair
allowed() {
  local a
  for a in "${ALLOW[@]}"; do [ "${a%|*}" = "$1|$2" ] && return 0; done
  return 1
}

for p in "${PHRASES[@]}"; do
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    rel=${f#"$SKILLS"/}
    allowed "$rel" "$p" && continue
    bad "$rel asks the person (\"$p\"): decide by claude/CLAUDE.md, \"Stop or decide\", or add an allowlist line"
    grep -niE -- "$p" "$f" | cut -c1-160 | sed 's/^/    /'
  done < <(grep -rliE --include='*.md' -- "$p" "$SKILLS" 2>/dev/null)
done

for a in "${ALLOW[@]}"; do
  row=${a##*|}; pair=${a%|*}; file=${pair%%|*}; phrase=${pair#*|}
  grep -Fq -- "$row" "$RULES" || bad "allowlist line for $file: the row \"$row\" is not in claude/CLAUDE.md"
  [ -n "${ASK_RULE_SKILLS:-}" ] && continue
  grep -qiE -- "$phrase" "$SKILLS/$file" 2>/dev/null || bad "allowlist line for $file is stale: it no longer holds \"$phrase\""
done

[ "$fail" = 0 ] && echo "ask-rule: every ask in the skills is a case of \"Stop and ask\" in claude/CLAUDE.md"
exit "$fail"
