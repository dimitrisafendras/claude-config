#!/usr/bin/env bash
# ticket-check.sh: a ticket with all parts is ready; each missing part, placeholder or open question is named.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd); S="$ROOT/claude/scripts/ticket-check.sh"; fail=0
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
t() { out=$(bash "$S" --type "$2" "$T/f.md" 2>&1); rc=$?; [ "$rc" = "$3" ] && case "$out" in *"$4"*) ;; *) false ;; esac || { echo "FAIL: $1: rc=$rc $out"; fail=1; }; }
printf '## Goal\nExport.\n## Context\nNone now.\n## Acceptance criteria\n- [ ] A file downloads.\n## Test plan\n1. Select Export.\n## Out of scope\nPDF.\n' > "$T/f.md"
t "a full task" task 0 ready
t "a bug needs the steps" bug 1 'steps to reproduce'
grep -v 'A file downloads' "$T/f.md" > "$T/g.md"; mv "$T/g.md" "$T/f.md"
t "no criteria" task 1 'acceptance criteria'
printf '## Goal\nTBD\n## Context\nx\n## Done when\n- it downloads\n## Test plan\n1. run\n## Out of scope\nx\n## Open questions\n- which format?\n' > "$T/f.md"
t "a placeholder" task 1 'placeholder'
t "an open question" task 1 'open questions'
printf '## Goal\nx\n## Done when\n- all merged\n## Subtasks\n1. one\n## Out of scope\nx\n' > "$T/f.md"
t "a full epic" epic 0 ready
t "a wrong type" story 2 'type is'
# the template of the definition names each part that the script needs
D="$ROOT/claude/skills/ticket/references/ticket-definition.md"
for h in Goal Context "Acceptance criteria" "Test plan" "Out of scope" "Steps to reproduce" Expected Actual "Done when" Subtasks; do
  grep -q "^## $h\$" "$D" || { echo "FAIL: the definition has no part $h"; fail=1; }
done
[ "$fail" = 0 ] && echo "ticket-check: all tests passed"
exit "$fail"
