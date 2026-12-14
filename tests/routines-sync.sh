#!/usr/bin/env bash
# routines-sync.sh lists the scheduled tasks that the routine files ask for, with the one-line prompt, and finds
# a task that is missing or drifted. It creates nothing.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
S="$ROOT/claude/scripts/routines-sync.sh"
fail=0
chk() { [ "$2" = "$3" ] || { echo "FAIL: $1: got '$2' expected '$3'"; fail=1; }; }
tab=$'\t'

# 1. The real repo: one line for each routine that has a schedule; templates and README give none.
out=$(bash "$S" list | tr -d '\r')
n=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
files=0; for f in "$ROOT"/routines/*.md; do case "$(basename "$f")" in README.md|project-daily.md|project-morning.md) ;; *) files=$((files+1));; esac; done
# A routine with two times gives two lines.
extra=$(grep -l '^schedule: \[' "$ROOT"/routines/*.md | wc -l | tr -d ' ')
chk "one line for each routine (and each extra time)" "$n" "$((files + extra))"
cron=$(sed -n 's/^schedule: "\([^"]*\)".*/\1/p' "$ROOT/routines/loop-health.md")
printf '%s\n' "$out" | grep -qxF "loop-health${tab}${cron}${tab}Read ~/.claude/routines/loop-health.md and do exactly what it says." \
  || { echo "FAIL: no exact line for loop-health (cron $cron)"; fail=1; }
printf '%s\n' "$out" | grep -qxF "daily-digest-2${tab}0 18 * * *${tab}Read ~/.claude/routines/daily-digest.md and do exactly what it says." \
  || { echo "FAIL: no second line for daily-digest"; fail=1; }
if printf '%s\n' "$out" | grep -Eq '^(project-daily|project-morning|README)'; then echo "FAIL: a template or the README gives a task"; fail=1; fi
# Every line has three columns and a prompt of one line.
bad=$(printf '%s\n' "$out" | awk -F'\t' 'NF != 3 || $3 !~ /^Read ~\/\.claude\/routines\/[a-z-]+\.md and do exactly what it says\.$/' | wc -l | tr -d ' ')
chk "columns and prompt" "$bad" 0
# The Monday routines do not run in the same 30 minutes (five of them did, at 08:00 to 08:50).
mon=$(printf '%s\n' "$out" | awk -F'\t' '$2 ~ / 1$/ {split($2,a," "); print a[2]*60+a[1]}' | sort -n)
prev=""; close=0
for m in $mon; do [ -n "$prev" ] && [ $((m - prev)) -lt 30 ] && close=1; prev=$m; done
chk "Monday-only routines are 30 minutes apart or more" "$close" 0

# 2. check: ok, missing, drifted, extra; the exit code; project tasks are not extra.
mkdir -p "$T/r"
cat >"$T/r/alpha.md" <<'EOF'
---
name: alpha
description: a
schedule: "0 9 * * 1"   # 09:00 every Monday
skills: []
---
body
EOF
cat >"$T/r/beta.md" <<'EOF'
---
name: beta
description: b
schedule: ["15 8 * * 1-5", "0 18 * * *"]   # two times
skills: []
---
body
EOF
cat >"$T/r/project-daily.md" <<'EOF'
---
name: project-daily
schedule: "45 7 * * 1-5"   # a default
---
body
EOF
printf '# not a routine\n' >"$T/r/README.md"
P1='Read ~/.claude/routines/alpha.md and do exactly what it says.'
P2='Read ~/.claude/routines/beta.md and do exactly what it says.'
export ROUTINES_DIR="$T/r"
printf 'alpha\t0 9 * * 1\t%s\nbeta\t15 8 * * 1-5\t%s\nbeta-2\t0 18 * * *\t%s\ndaily-myproject\t0 8 * * 1-5\twhatever\n' "$P1" "$P2" "$P2" >"$T/all.tsv"
out=$(bash "$S" check "$T/all.tsv" | tr -d '\r'); rc=$?
chk "all ok: exit" "$rc" 0
chk "all ok: lines" "$out" "$(printf 'ok\talpha\nok\tbeta\nok\tbeta-2')"

printf 'alpha\n' >"$T/some.tsv"
out=$(bash "$S" check "$T/some.tsv" | tr -d '\r'); rc=$?
chk "missing: exit" "$rc" 1
chk "missing: lines" "$out" "$(printf 'ok\talpha\nmissing\tbeta\t15 8 * * 1-5\nmissing\tbeta-2\t0 18 * * *')"

printf 'alpha\t0 10 * * 1\t%s\nbeta\t15 8 * * 1-5\tpaste of the whole routine\nbeta-2\n' "$P1" >"$T/drift.tsv"
out=$(bash "$S" check "$T/drift.tsv" | tr -d '\r'); rc=$?
chk "drifted: exit" "$rc" 1
echo "$out" | grep -qxF "drifted${tab}alpha${tab}schedule is \"0 10 * * 1\", the routine says \"0 9 * * 1\"" || { echo "FAIL: alpha not drifted: $out"; fail=1; }
echo "$out" | grep -q "^drifted${tab}beta${tab}prompt is not the one line" || { echo "FAIL: beta not drifted: $out"; fail=1; }
echo "$out" | grep -q "^ok${tab}beta-2\$" || { echo "FAIL: a task with a name only is ok: $out"; fail=1; }

printf 'alpha\nbeta\nbeta-2\nstray-task\n' >"$T/extra.tsv"
out=$(bash "$S" check "$T/extra.tsv" | tr -d '\r'); rc=$?
chk "extra: exit (an extra task is not drift)" "$rc" 0
echo "$out" | grep -q "^extra${tab}stray-task${tab}" || { echo "FAIL: no extra line: $out"; fail=1; }

# A task that is not enabled is "paused": it is named, and the exit code does not change.
printf 'alpha\t0 9 * * 1\t%s\toff\nbeta\t15 8 * * 1-5\t%s\nbeta-2\t0 18 * * *\t%s\n' "$P1" "$P2" "$P2" >"$T/paused.tsv"
out=$(bash "$S" check "$T/paused.tsv" | tr -d '\r'); rc=$?
chk "paused: exit (a person can pause a task on purpose)" "$rc" 0
chk "paused: lines" "$out" "$(printf 'paused\talpha\tthe task is not enabled, so it does not run\nok\tbeta\nok\tbeta-2')"
printf 'alpha\t0 10 * * 1\t%s\toff\nbeta\nbeta-2\n' "$P1" >"$T/both.tsv"
out=$(bash "$S" check "$T/both.tsv" | tr -d '\r'); rc=$?
chk "paused and drifted: exit" "$rc" 1
echo "$out" | grep -q "^drifted${tab}alpha${tab}" || { echo "FAIL: paused and drifted: no drifted line: $out"; fail=1; }
echo "$out" | grep -q "^paused${tab}alpha${tab}" || { echo "FAIL: paused and drifted: no paused line: $out"; fail=1; }

# 3. Bad use and nothing created.
if bash "$S" >/dev/null 2>&1; then echo "FAIL: no command should fail"; fail=1; fi
if bash "$S" nonsense >/dev/null 2>&1; then echo "FAIL: unknown command should fail"; fail=1; fi
if bash "$S" check "$T/none.tsv" >/dev/null 2>&1; then echo "FAIL: a missing file should fail"; fail=1; fi
if ROUTINES_DIR="$T/no-such" bash "$S" list >/dev/null 2>&1; then echo "FAIL: a missing folder should fail"; fail=1; fi
chk "the routines folder is unchanged" "$(ls "$T/r" | tr '\n' ' ')" "README.md alpha.md beta.md project-daily.md "

[ "$fail" = 0 ] && echo "routines-sync: all tests passed"
exit "$fail"
