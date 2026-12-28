#!/usr/bin/env bash
# Which cloud projects have old typed instructions, or a sharing switch that nobody checked this week.
# A project reads its rules from its repositories; only the instructions are pasted (claude/cloud/sync.md).
# The record holds the hash of each pasted text. Only `mark` writes. No network.
#
#   cloud-sync.sh status                 one line per stale item; exit 1 when one exists
#   cloud-sync.sh block <name>           the instructions text of a project
#   cloud-sync.sh recorded <name> <item> the hash of the last paste, or nothing
#   cloud-sync.sh mark <name> <item>     record that the text is now in the project
# <item> is `instructions`, or `sharing`: the switch "Let Claude access this project from elsewhere"
# was seen on. That mark holds 7 days, so a switch that somebody turned off is found again.
set -uo pipefail
CL="${CLAUDE_HOME:-$HOME/.claude}"
ROOT="${CLOUD_SYNC_ROOT:-$(tr -d '\r' < "$CL/claude-config.repo" 2>/dev/null)}"
PROFILE="${CLOUD_SYNC_PROFILE:-$(tr -d '\r' < "$CL/claude-config.profile" 2>/dev/null)}"
case "$PROFILE" in ''|/*|[A-Za-z]:*) ;; *) PROFILE="$ROOT/profiles/$PROFILE" ;; esac
RECORD="${CLOUD_SYNC_RECORD:-$CL/cloud-sync.tsv}"
DIR="$PROFILE/cloud-projects"

sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi | cut -d' ' -f1; }
url_of() { grep -Eo 'https://claude\.ai/code/project/[A-Za-z0-9_-]+' "$1" | head -1; }
block() { awk '/^```text/{f=1;next} /^```/{f=0} f' "$DIR/$1.md" | tr -d '\r'; }
# $(...) drops the trailing newlines, so the hash is the hash of the text that a page holds
hash_of() { local text; text=$(block "$1"); printf '%s' "$text" | sha; }
now() { echo "${CLOUD_SYNC_NOW:-$(date +%s)}"; }
shared() { # the sharing mark of a project is younger than 7 days
  local at; at=$(recorded "$1" sharing)
  case "$at" in ''|*[!0-9]*) return 1 ;; esac
  [ $(( $(now) - at )) -lt 604800 ]
}
recorded() { awk -F'\t' -v n="$1" -v i="$2" '$1==n && $2==i {print $3}' "$RECORD" 2>/dev/null; }

case "${1:-status}" in
  status)
    stale=0
    [ -n "$PROFILE" ] && [ -d "$DIR" ] || exit 0
    for f in "$DIR"/*.md; do
      name=$(basename "$f" .md)
      url=$(url_of "$f")
      [ -n "$url" ] && [ -n "$(block "$name")" ] || continue
      [ "$(recorded "$name" instructions)" = "$(hash_of "$name")" ] ||
        { printf 'stale\t%s\t%s\tinstructions\t%s\n' "$name" "$url" "$f"; stale=1; }
      shared "$name" || { printf 'stale\t%s\t%s\tsharing\t%s\n' "$name" "$url" "$f"; stale=1; }
    done
    exit "$stale" ;;
  block) block "${2:?project name}" ;;
  recorded) recorded "${2:?project name}" "${3:?item}" ;;
  mark)
    name="${2:?project name}" item="${3:?item}"
    [ -f "$DIR/$name.md" ] || { echo "no source for $name $item" >&2; exit 2; }
    case "$item" in
      instructions) new=$(hash_of "$name") ;;
      sharing) new=$(now) ;;
      *) echo "no source for $name $item" >&2; exit 2 ;;
    esac
    mkdir -p "$(dirname "$RECORD")"
    { awk -F'\t' -v n="$name" -v i="$item" '!($1==n && $2==i)' "$RECORD" 2>/dev/null
      printf '%s\t%s\t%s\n' "$name" "$item" "$new"; } > "$RECORD.tmp" && mv "$RECORD.tmp" "$RECORD" ;;
  *) echo "usage: cloud-sync.sh status|block|recorded|mark" >&2; exit 2 ;;
esac
