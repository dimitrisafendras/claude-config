#!/usr/bin/env bash
# loop-status.sh: the status screen. A temp HOME and a fixed clock keep it the same on every machine.
# Case 1: an empty home (every part says "not installed" or "no ..."). Case 2: a home with a kill switch, a decision,
# a claim, a ledger, events and a routine stamp. Case 3: a wrong argument.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
S="$ROOT/claude/scripts/loop-status.sh"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
fail=0
chk() { [ "$2" = "$3" ] || { echo "FAIL: $1: got '$2' expected '$3'"; fail=1; }; }
has() { case "$2" in *"$3"*) ;; *) echo "FAIL: $1: output lacks '$3'"; echo "$2" | sed 's/^/    /'; fail=1 ;; esac; }
NOW=1800000000
iso() { TZ=UTC0 date -d "@$1" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || TZ=UTC0 date -r "$1" +%Y-%m-%dT%H:%M:%SZ; }

# 1. Empty home, no scripts: no failure.
H1="$T/h1"; mkdir -p "$H1"
mkdir -p "$T/none"
out=$(HOME="$H1" LOOP_STATUS_SCRIPTS="$T/none" LOOP_STATUS_NOW=$NOW bash "$S" 2>&1); rc=$?
chk "empty home exit" "$rc" 0
has "empty: autonomy" "$out" "not installed: autonomy.sh"
has "empty: install" "$out" "not installed: claude-config.repo"
has "empty: decisions" "$out" "not installed: decisions.sh"
has "empty: claims" "$out" "not installed: claims.sh"
has "empty: lanes" "$out" "no ledger"
has "empty: events" "$out" "not installed: events.sh"
has "empty: routines" "$out" "not installed: routines-sync.sh"

# 1b. Empty home, scripts there: the counts are zero.
out=$(HOME="$H1" LOOP_STATUS_SCRIPTS="$ROOT/claude/scripts" LOOP_STATUS_NOW=$NOW bash "$S" 2>&1); rc=$?
chk "empty home with scripts exit" "$rc" 0
has "empty: kill switch on" "$out" "autonomy on"
has "empty: no decisions" "$out" "count: 0"
has "empty: routine never run" "$out" "never"

# 2. A home with records.
H2="$T/h2"; D="$H2/.claude"; mkdir -p "$D/paralel" "$D/skills" "$D/routines"
printf '%s\n' "$ROOT" >"$D/claude-config.repo"
# one link of each kind is there, the others are missing
touch "$D/autonomy.sh"; mkdir -p "$D/skills/autonomy"; touch "$D/routines/sweep.md"
run() { HOME="$H2" LOOP_STATUS_SCRIPTS="$ROOT/claude/scripts" LOOP_STATUS_NOW=$NOW "$@"; }
HOME="$H2" bash "$ROOT/claude/scripts/autonomy.sh" off "test stop" >/dev/null
HOME="$H2" bash "$ROOT/claude/scripts/autonomy.sh" stamp sweep >/dev/null
HOME="$H2" bash "$ROOT/claude/scripts/decisions.sh" add --id d1 --ticket T-1 --question "Which one?" --option a --option b --default a >/dev/null
HOME="$H2" bash "$ROOT/claude/scripts/claims.sh" claim my-app:T-1 --owner lane-a --note "Fix it" >/dev/null
HOME="$H2" bash "$ROOT/claude/scripts/events.sh" add ci-watch merged --repo o/r --pr 7 >/dev/null
cat >"$D/paralel/o-r-2026-01-01.json" <<EOF
{"repo":"o/r","updated":"$(iso $((NOW - 7200)))","lanes":[
 {"lane":"A","items":["T-1"],"state":"running","pr":580,"lastReport":"$(iso $((NOW - 600)))"},
 {"lane":"B","items":["T-2"],"state":"blocked","pr":null,"lastReport":"$(iso $((NOW - 90000)))"},
 {"lane":"C","items":["T-3"],"state":"review","pr":581,"lastReport":"$(iso $((NOW - 7200)) | sed 's/Z$/.375Z/')"}]}
EOF
out=$(run bash "$S" 2>&1); rc=$?
chk "records exit" "$rc" 0
has "kill switch off with reason" "$out" "autonomy off"
has "kill switch reason" "$out" "test stop"
has "missing links counted" "$out" "missing links: scripts"
has "decision count" "$out" "count: 1"
has "decision line" "$out" "d1"
has "claim count" "$out" "count: 1"
has "lane A" "$out" "A  T-1  running  PR #580  updated 10m ago"
has "lane B" "$out" "B  T-2  blocked  PR -  updated 1d ago"
has "lane C, a time with milliseconds" "$out" "C  T-3  review  PR #581  updated 2h ago"
has "event report" "$out" "merged"
has "routine stamp" "$out" "sweep"
case "$out" in *"sweep                    never"*) echo "FAIL: sweep shows never after a stamp"; fail=1 ;; esac
has "routine never run" "$out" "never"

# 3. Wrong argument: exit 2. Help: exit 0.
HOME="$H2" bash "$S" --bad >/dev/null 2>&1; chk "wrong argument exit" "$?" 2
HOME="$H2" bash "$S" --help >/dev/null 2>&1; chk "help exit" "$?" 0


[ "$fail" = 0 ] && echo "loop-status: ok"
exit "$fail"
