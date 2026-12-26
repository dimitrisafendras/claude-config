#!/usr/bin/env bash
# Pull a setup checkout only when each new commit on main came from a pull request of this side.
# A pull changes what runs on this computer (the links point into the checkout), and a cloud
# thread that has the setup repositories could push to main. So an unattended pull checks first.
# Usage: setup-pull.sh <checkout>
# Exit 0: current or pulled. Exit 1: held, nothing changed, one "held<TAB>sha<TAB>why" line each.
# Exit 2: cannot check (no GitHub origin, not on main, fetch failed). Nothing changed.
set -uo pipefail
dir="${1:?usage: setup-pull.sh <checkout>}"
die() { echo "setup-pull: $*" >&2; exit 2; }
[ "$(git -C "$dir" branch --show-current 2>/dev/null)" = main ] || die "$dir is not on main"
slug=$(git -C "$dir" config --get remote.origin.url | tr -d '\r' | sed -nE 's#.*github\.com[:/]([^/]+/[^/]+)$#\1#p')
slug=${slug%.git}
[ -n "$slug" ] || die "no GitHub origin in $dir"
git -C "$dir" fetch -q origin main || die "fetch failed in $dir"
new=$(git -C "$dir" rev-list --reverse HEAD..FETCH_HEAD) || die "cannot list the new commits"
[ -n "$new" ] || { echo "current"; exit 0; }
held=0
for sha in $new; do
  # A cloud thread works on a claude/ branch and marks its pull request body.
  from=$(gh api "repos/$slug/commits/$sha/pulls" --jq '[.[] | select(.merged_at != null and .base.ref == "main")][0]
    | if . == null then "none"
      elif (.head.ref | startswith("claude/")) or ((.body // "") | test("claude-projects-attribution")) then "cloud"
      else "ok" end' 2>/dev/null | tr -d '\r') || from=unknown
  case "$from" in
    ok) continue ;;
    none) why="no merged pull request (a direct push)" ;;
    cloud) why="a pull request of a claude/ branch or a cloud thread" ;;
    *) why="GitHub did not answer" ;;
  esac
  printf 'held\t%s\t%s\n' "${sha:0:12}" "$why"
  held=1
done
[ "$held" = 0 ] || { echo "setup-pull: read the commits, then pull by hand: git -C $dir pull --ff-only" >&2; exit 1; }
git -C "$dir" merge -q --ff-only FETCH_HEAD || die "the checkout cannot move forward to main"
echo "pulled $(git -C "$dir" rev-parse --short HEAD)"
