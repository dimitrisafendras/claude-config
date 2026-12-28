#!/usr/bin/env bash
# cloud-sync.sh finds what a cloud project has not got yet. No network.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/core" "$T/profile/cloud-projects"
printf '| Project | https://claude.ai/code/project/chan_x |\n\n```text\nDo the work.\n```\n' > "$T/profile/cloud-projects/app.md"
echo "no project here" > "$T/profile/cloud-projects/README.md"
export CLOUD_SYNC_ROOT="$T/core" CLOUD_SYNC_PROFILE="$T/profile" CLOUD_SYNC_RECORD="$T/record.tsv"
s() { bash "$ROOT/claude/scripts/cloud-sync.sh" "$@"; }
fail=0
check() { [ "$2" = "$3" ] || { echo "FAIL: $1: want $3, got $2"; fail=1; }; }

out=$(s status); check "a new project is stale" "$?" 1
check "two items" "$(printf '%s\n' "$out" | cut -f4 | tr '\n' ' ')" "instructions sharing "
check "the block" "$(s block app)" "Do the work."
export CLOUD_SYNC_NOW=1000000
s mark app instructions
check "sharing is left" "$(s status | cut -f4)" sharing
s mark app sharing
s status >/dev/null; check "marked" "$?" 0
check "sharing is checked again after 7 days" "$(CLOUD_SYNC_NOW=1604800 s status | cut -f4)" sharing
printf '| Project | https://claude.ai/code/project/chan_x |\n\n```text\nDo other work.\n```\n' > "$T/profile/cloud-projects/app.md"
check "a changed block is stale" "$(s status | cut -f2)" app
s mark app company.md 2>/dev/null; check "no other item" "$?" 2
exit $fail
