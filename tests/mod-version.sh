#!/usr/bin/env bash
# A change to the code of a mod must bump its version.
# `claude plugin update` compares versions, so a hooks change with no new version never reaches an
# installed copy. For each mods/<name>, this fails when a commit changed mods/<name>/hooks/ after the
# last commit that changed the "version" line of mods/<name>/.claude-plugin/plugin.json.
# It reads the git history only. A shallow clone (CI checks out with depth 1) has no history: then it skips.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT" || exit 1

if ! git rev-parse --git-dir >/dev/null 2>&1; then
  echo "mod-version: skipped: not a git checkout"; exit 0
fi
if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = true ]; then
  echo "mod-version: skipped: shallow clone"; exit 0
fi

fail=0
for d in mods/*/; do
  [ -d "$d" ] || continue
  name=$(basename "$d")
  manifest="mods/$name/.claude-plugin/plugin.json"
  [ -f "$manifest" ] || continue
  # The last commit that added or removed a "version" line of the manifest.
  bump=$(git log -1 --format=%H -G'"version"[[:space:]]*:' -- "$manifest")
  # A mod that is not committed yet has no history to check.
  [ -n "$bump" ] || continue
  late=$(git log --format='%h %s' "$bump..HEAD" -- "mods/$name/hooks/")
  if [ -n "$late" ]; then
    version=$(jq -r '.version // "none"' "$manifest" | tr -d '\r')
    echo "FAIL: mods/$name: hooks changed after the last version change ($version, $(git log -1 --format=%h "$bump")); bump the version in $manifest:"
    printf '%s\n' "$late" | cut -c1-120 | sed 's/^/    /'
    fail=1
  fi
done

[ "$fail" = 0 ] && echo "mod-version: each mod's hooks changed no later than its version"
exit "$fail"
