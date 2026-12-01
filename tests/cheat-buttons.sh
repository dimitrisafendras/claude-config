#!/usr/bin/env bash
# The repo copies of the button row (the quick skill bar) agree: the example file, the example profile and DEFAULT_BUTTONS.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
CB="$ROOT/claude/scripts/cheat-buttons.sh"; EX="$ROOT/mods/cheatsheet/cheat-buttons.example.json"
fail=0
cmp -s "$EX" "$ROOT/profiles/example/cheat-buttons.json" || { echo "FAIL: profiles/example/cheat-buttons.json differs from mods/cheatsheet/cheat-buttons.example.json"; fail=1; }
cmp -s <(bash "$CB" json < "$EX") "$EX" || { echo "FAIL: cheat-buttons.example.json is not in the format of cheat-buttons.sh json"; fail=1; }
cmp -s <(bash "$CB" ts < "$EX") <(bash "$CB" block "$ROOT/mods/cheatsheet/hooks/register.tsx") \
  || { echo "FAIL: DEFAULT_BUTTONS in mods/cheatsheet/hooks/register.tsx differs from cheat-buttons.example.json (run prefs-sync.sh --apply)"; fail=1; }
[ "$(jq '.buttons | length' "$EX")" -le 8 ] || { echo "FAIL: more than 8 buttons (the mod shows 8)"; fail=1; }
# quoting: a quote and a backslash survive into the TypeScript lines
got="$(printf '%s' '{"buttons":[{"label":" it'"'"'s ","command":"/x","hint":"a\\b","send":true},{"label":"bad","command":"x"}]}' | bash "$CB" ts)"
want="  { label: 'it\\'s', command: '/x', isSend: true, hint: 'a\\\\b' },"
[ "$got" = "$want" ] || { echo "FAIL: ts quoting: got '$got' expected '$want'"; fail=1; }
[ "$fail" = 0 ] && echo "cheat-buttons: all tests passed"
exit "$fail"
