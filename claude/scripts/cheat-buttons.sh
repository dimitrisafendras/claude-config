#!/usr/bin/env bash
# Makes the repo copies of the button row (the quick skill bar of the cheatsheet mod) from a cheat-buttons.json on stdin.
#   cheat-buttons.sh json   the file, one button on each line: mods/cheatsheet/cheat-buttons.example.json, profiles/example/cheat-buttons.json
#   cheat-buttons.sh ts     the DEFAULT_BUTTONS lines between "cheat-buttons:begin" and "cheat-buttons:end" in mods/cheatsheet/hooks/register.tsx
#   cheat-buttons.sh block <register.tsx>   print the lines that are now between the markers
# The ts lines use the same limits as parseButtons: trimmed text, a label of 16 characters, a hint of 120, at most 8 buttons.
# prefs-sync.sh writes the copies from ~/.claude/cheat-buttons.json; tests/cheat-buttons.sh checks that they agree.
set -euo pipefail
jq() { command jq "$@" | tr -d '\r'; }   # jq on Windows writes CRLF; the repo files have LF
case "${1:-}" in
  json)
    jq -r '"{\n  \"buttons\": [\n"
      + ([.buttons[] | "    " + (tojson | gsub("\",\""; "\", \"") | gsub("\":"; "\": ") | gsub("^\\{"; "{ ") | gsub("\\}$"; " }") | gsub(",\""; ", \""))] | join(",\n"))
      + "\n  ]\n}"';;
  ts)
    jq -r --arg sq "'" '
      def trim: gsub("^\\s+|\\s+$"; "");
      def q: $sq + (gsub("\\\\"; "\\\\") | gsub($sq; "\\" + $sq)) + $sq;
      [.buttons[]
       | select((.label | type) == "string" and (.command | type) == "string")
       | { label: (.label | trim | .[0:16]), command: (.command | trim), send: (.send == true),
           hint: (if (.hint | type) == "string" then .hint | trim | .[0:120] else "" end) }
       | select(.label != "" and (.command | test("^/[A-Za-z0-9:_-]+( [^\\n]{0,80})?$")))
      ][0:8][]
      | "  { label: \(.label | q), command: \(.command | q), isSend: \(.send)"
        + (if .hint == "" then "" else ", hint: \(.hint | q)" end) + " },"';;
  block)
    sed -n '/cheat-buttons:begin/,/cheat-buttons:end/{/cheat-buttons:/d;p;}' "${2:?block needs the register.tsx path}";;
  *) echo "usage: cheat-buttons.sh json|ts < cheat-buttons.json, or cheat-buttons.sh block <register.tsx>" >&2; exit 2;;
esac
