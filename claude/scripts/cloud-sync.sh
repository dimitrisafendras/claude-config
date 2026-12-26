#!/usr/bin/env bash
# What of the cloud projects is behind the repo. A Claude Project reads no repository
# for its instructions and context files, so each change is uploaded again (claude/cloud/sync.md).
# The record holds the hash of each uploaded item. Only `mark` writes. No network.
#
#   cloud-sync.sh status                 one line per stale item; exit 1 when one exists
#   cloud-sync.sh block <name>           the instructions text of a project
#   cloud-sync.sh recorded <name> <item> the hash of the last upload, or nothing
#   cloud-sync.sh mark <name> <item>     record that the item is now in the project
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
source_of() { # name item
  case "$2" in
    instructions) echo "$DIR/$1.md" ;;
    project-context.md) echo "$ROOT/claude/cloud/$2" ;;
    *) echo "$DIR/$2" ;;
  esac
}
# $(...) drops the trailing newlines, so the hash is the hash of the text that a page holds
hash_of() { # name item
  local text
  if [ "$2" = instructions ]; then text=$(block "$1"); else text=$(tr -d '\r' < "$(source_of "$1" "$2")"); fi
  printf '%s' "$text" | sha
}
recorded() { awk -F'\t' -v n="$1" -v i="$2" '$1==n && $2==i {print $3}' "$RECORD" 2>/dev/null; }
items() {
  echo instructions
  echo project-context.md
  local f
  for f in "$DIR"/*-context.md; do [ -f "$f" ] && basename "$f"; done
}

case "${1:-status}" in
  status)
    stale=0
    [ -n "$PROFILE" ] && [ -d "$DIR" ] || exit 0
    for f in "$DIR"/*.md; do
      name=$(basename "$f" .md)
      url=$(url_of "$f")
      [ -n "$url" ] && [ -n "$(block "$name")" ] || continue
      for item in $(items); do
        [ "$(recorded "$name" "$item")" = "$(hash_of "$name" "$item")" ] && continue
        printf 'stale\t%s\t%s\t%s\t%s\n' "$name" "$url" "$item" "$(source_of "$name" "$item")"
        stale=1
      done
    done
    exit "$stale" ;;
  block) block "${2:?project name}" ;;
  recorded) recorded "${2:?project name}" "${3:?item}" ;;
  mark)
    name="${2:?project name}" item="${3:?item}"
    [ -f "$(source_of "$name" "$item")" ] || { echo "no source for $name $item" >&2; exit 2; }
    new=$(hash_of "$name" "$item")
    mkdir -p "$(dirname "$RECORD")"
    { awk -F'\t' -v n="$name" -v i="$item" '!($1==n && $2==i)' "$RECORD" 2>/dev/null
      printf '%s\t%s\t%s\n' "$name" "$item" "$new"; } > "$RECORD.tmp" && mv "$RECORD.tmp" "$RECORD" ;;
  *) echo "usage: cloud-sync.sh status|block|recorded|mark" >&2; exit 2 ;;
esac
