#!/usr/bin/env bash
# cloud-sync.sh finds what a cloud project has not got yet. No network.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/core/claude/cloud" "$T/profile/cloud-projects"
echo "shared rules" > "$T/core/claude/cloud/project-context.md"
echo "company rules" > "$T/profile/cloud-projects/company-context.md"
printf '| Project | https://claude.ai/code/project/chan_x |\n\n```text\nDo the work.\n```\n' > "$T/profile/cloud-projects/app.md"
echo "no project here" > "$T/profile/cloud-projects/README.md"
export CLOUD_SYNC_ROOT="$T/core" CLOUD_SYNC_PROFILE="$T/profile" CLOUD_SYNC_RECORD="$T/record.tsv"
s() { bash "$ROOT/claude/scripts/cloud-sync.sh" "$@"; }
fail=0
check() { [ "$2" = "$3" ] || { echo "FAIL: $1: want $3, got $2"; fail=1; }; }

out=$(s status); check "a new project is stale" "$?" 1
check "three items" "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" 3
check "the block" "$(s block app)" "Do the work."
for i in instructions project-context.md company-context.md; do s mark app "$i"; done
s status >/dev/null; check "all marked" "$?" 0
echo "more" >> "$T/core/claude/cloud/project-context.md"
check "only the changed file" "$(s status | cut -f4)" project-context.md
exit $fail
