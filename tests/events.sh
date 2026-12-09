#!/usr/bin/env bash
# events.sh appends one JSON line for each event, refuses bad input, loses no line under parallel writers,
# and the report counts what the loops did with no person.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
export EVENTS_FILE="$T/e.jsonl"
export DECISIONS_FILE="$T/d.json"
S="$ROOT/claude/scripts/events.sh"
fail=0
chk() { [ "$2" = "$3" ] || { echo "FAIL: $1: got '$2' expected '$3'"; fail=1; }; }
bad() { if "$@" >/dev/null 2>&1; then echo "FAIL: should refuse: $*"; fail=1; fi; }
# last <python expression of e>: a field of the last line
last() { tail -1 "$EVENTS_FILE" | python3 -X utf8 -c "import json,sys;e=json.loads(sys.stdin.read());print($1)"; }

# 1. One add: the fields, the order of the keys, a UTC time.
bash "$S" add ci-watch merged --repo o/r --pr 7 --ticket T-7 --session s1 --detail '{"how":"squash"}' >/dev/null
chk "one line" "$(wc -l <"$EVENTS_FILE" | tr -d ' ')" 1
chk "fields" "$(last "' '.join(list(e))")" "ts src event repo pr ticket session detail"
chk "values" "$(last "' '.join(str(x) for x in (e['src'],e['event'],e['repo'],e['pr'],e['ticket'],e['session'],e['detail']['how']))")" "ci-watch merged o/r 7 T-7 s1 squash"
chk "ts is ISO UTC" "$(last "e['ts'].endswith('Z') and len(e['ts'])")" 20
bash "$S" add ops-board lane-check >/dev/null
chk "only the required fields" "$(last "' '.join(list(e))")" "ts src event"

# 2. Bad input is refused and writes nothing.
n=$(wc -l <"$EVENTS_FILE" | tr -d ' ')
bad bash "$S" add
bad bash "$S" add onlysrc
bad bash "$S" add "Bad Src" merged
bad bash "$S" add ci-watch "Bad Event"
bad bash "$S" add ci-watch merged --pr seven
bad bash "$S" add ci-watch merged --detail 'not json'
bad bash "$S" add ci-watch merged --detail '[1]'
bad bash "$S" add ci-watch merged --unknown x
bad bash "$S" add ci-watch merged --repo
bad bash "$S" nonsense
bad bash "$S" report --days x
bad bash "$S" report --since nope
chk "nothing written" "$(wc -l <"$EVENTS_FILE" | tr -d ' ')" "$n"

# 3. Parallel writers: no line is lost or cut.
: >"$EVENTS_FILE"
for i in 1 2 3 4 5 6 7 8; do bash "$S" add loadtest fix-try --pr "$i" >/dev/null & done
wait
chk "parallel lines" "$(wc -l <"$EVENTS_FILE" | tr -d ' ')" 8
chk "parallel lines parse" "$(python3 -X utf8 -c "import json,os;print(len([json.loads(l) for l in open(os.environ['EVENTS_FILE'])]))")" 8
[ ! -d "$EVENTS_FILE.lock" ] || { echo "FAIL: the lock folder stays"; fail=1; }

# 4. The report. Fixed times, so the numbers are fixed.
ev() { printf '{"ts":"%s","src":"%s","event":"%s"%s}\n' "$1" "$2" "$3" "$4" >>"$EVENTS_FILE"; }
: >"$EVENTS_FILE"
ev 2025-12-31T10:00:00Z ci-watch merged ',"repo":"o/r","pr":99'          # before --since: not counted
ev 2026-03-01T10:00:00Z ci-watch watch-added ',"repo":"o/r","pr":1'
ev 2026-03-01T12:00:00Z ci-watch merged ',"repo":"o/r","pr":1'            # 2 h, no person
ev 2026-03-01T10:00:00Z ci-watch watch-added ',"repo":"o/r","pr":2'
ev 2026-03-01T11:00:00Z ci-watch fix-try ',"repo":"o/r","pr":2'
ev 2026-03-01T12:00:00Z ci-watch fix-try ',"repo":"o/r","pr":2'
ev 2026-03-01T14:00:00Z ci-watch pr-merged ',"repo":"o/r","pr":2'         # 4 h, alias of merged, two fix tries
ev 2026-03-02T10:00:00Z ci-watch watch-added ',"repo":"o/r","pr":3'
ev 2026-03-02T10:30:00Z decisions decision-added ',"repo":"o/r","pr":3,"ticket":"T-3"'
ev 2026-03-02T11:00:00Z ci-watch merged ',"repo":"o/r","pr":3,"ticket":"T-3"'   # 1 h, one decision record
ev 2026-03-02T12:00:00Z ci-watch watch-added ',"repo":"o/r","pr":4'
ev 2026-03-02T12:10:00Z ci-watch flaky-rerun ',"repo":"o/r","pr":4'
ev 2026-03-02T12:20:00Z ci-watch hold ',"repo":"o/r","pr":4,"detail":{"reason":"ci-red"}'
ev 2026-03-02T13:20:00Z ci-watch hold ',"repo":"o/r","pr":5,"detail":{"reason":"ci-red"}'
ev 2026-03-02T13:30:00Z ci-watch held ',"repo":"o/r","pr":6,"detail":{"reason":"needs-review"}'
ev 2026-03-02T13:40:00Z ci-watch hold ',"repo":"o/r","pr":8'
ev 2026-03-02T14:00:00Z memory-governor turn-dropped ''
echo 'this line is not JSON' >>"$EVENTS_FILE"
cat >"$DECISIONS_FILE" <<'EOF'
[{"id":"a","options":["x","y"]},{"id":"b","options":["x","y"],"resolved":"x"},{"id":"c","options":["x","y"]}]
EOF
out=$(bash "$S" report --since 2026-01-01)
want="events since 2026-01-01T00:00:00Z: 16
PRs merged: 3
PRs merged with no person (no decision record, no fix try): 1
Fix tries: 2
Flaky reruns: 1
Holds: 4 (ci-red 2, needs-review 1, no reason given 1)
Median hours from watch to merge: 2.0 (3 PRs)
Open decision records: 2"
chk "report" "$(printf '%s' "$out" | tr -d '\r')" "$want"
# A window that holds nothing gives zeros, not an error; a missing file too.
out=$(bash "$S" report --since 2030-01-01 | tr -d '\r')
echo "$out" | grep -q '^PRs merged: 0$' || { echo "FAIL: empty window: $out"; fail=1; }
echo "$out" | grep -q 'Median hours from watch to merge: -' || { echo "FAIL: empty median: $out"; fail=1; }
out=$(EVENTS_FILE="$T/none.jsonl" bash "$S" report --days 3 | tr -d '\r')
echo "$out" | grep -q '^events since .*: 0$' || { echo "FAIL: missing file: $out"; fail=1; }
# --days reaches back from now: an event of today is in, one of 2025 is out.
: >"$EVENTS_FILE"
bash "$S" add ci-watch merged --repo o/r --pr 1 >/dev/null
ev 2025-01-01T00:00:00Z ci-watch merged ',"repo":"o/r","pr":2'
chk "days window" "$(bash "$S" report --days 2 | tr -d '\r' | sed -n 2p)" "PRs merged: 1"

[ "$fail" = 0 ] && echo "events: all tests passed"
exit "$fail"
