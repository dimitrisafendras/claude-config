#!/usr/bin/env bash
# Check the form of a ticket description against claude/skills/new-ticket/references/ticket-definition.md.
# Usage: ticket-check.sh [--type task|bug|epic] [file]      (no file: standard input)
# Prints "ready" and exits 0, or one "missing: ..." line for each problem and exits 1. Exit 2: wrong use.
# It checks the form only. An agent judges if a criterion can pass or fail.
set -u
type=task
while [ $# -gt 0 ]; do
  case "$1" in
    --type) type="${2:-}"; shift 2 || break ;;
    -h|--help) sed -n '2,5s/^# //p' "$0"; exit 0 ;;
    *) break ;;
  esac
done
case "$type" in task|bug|epic) ;; *) echo "ticket-check: type is task, bug or epic" >&2; exit 2 ;; esac
file="${1:--}"
[ "$file" = - ] || [ -f "$file" ] || { echo "ticket-check: no file $file" >&2; exit 2; }

awk -v type="$type" '
  { sub(/\r$/, "") }
  /^```/ { code = !code }
  !code && /^##+[ \t]/ { h = tolower($0); sub(/^#+[ \t]+/, "", h); sub(/[ \t:]+$/, "", h); seen[h] = 1; next }
  h != "" && $0 !~ /^[ \t]*$/ {
    body[h]++
    if ($0 ~ /^[ \t]*([-*]|[0-9]+\.)[ \t]+(\[[ xX]\][ \t]+)?[^ \t]/) item[h]++
    if ($0 ~ /TBD|TODO|\?\?\?|<[a-z][^>]* [^>]*>/) holder[h] = 1
  }
  function need(name, list) {
    if (!body[name]) { print "missing: the part \"" name "\""; bad = 1 }
    else if (list && !item[name]) { print "missing: a list item in \"" name "\""; bad = 1 }
  }
  END {
    need("goal", 0); need("out of scope", 0)
    if (type == "epic") { need("done when", 1); need("subtasks", 1) }
    else {
      need("context", 0)
      if (body["done when"] && !body["acceptance criteria"]) need("done when", 1); else need("acceptance criteria", 1)
      need("test plan", 1)
      if (type == "bug") { need("steps to reproduce", 1); need("expected", 0); need("actual", 0) }
    }
    for (h in holder) { print "missing: real text in \"" h "\" (it has a placeholder)"; bad = 1 }
    if (body["open questions"]) { print "missing: the answers to \"open questions\""; bad = 1 }
    if (!bad) print "ready"
    exit bad
  }
' "$file"
