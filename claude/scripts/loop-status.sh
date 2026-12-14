#!/usr/bin/env bash
# loop-status.sh: one short screen for the loops. Read-only: it changes nothing.
#   loop-status.sh        kill switch, install, decisions, claims, lanes, events of the last 24 hours, routines
# A missing script or file gives one line "not installed: <name>" and the run goes on. Exit 0, or 2 for wrong arguments.
# It calls the sibling scripts in LOOP_STATUS_SCRIPTS (default ~/.claude). It uses HOME, so tests can use a temp home.
# LOOP_STATUS_NOW (epoch seconds) replaces the clock, for tests. Needs python3 only for the lanes and the routine stamps.
set -uo pipefail

D="$HOME/.claude"
S="${LOOP_STATUS_SCRIPTS:-$D}"

usage() { sed -n '2,5p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
case "${1:-}" in
  "") ;;
  -h|--help|help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

now() { if [ -n "${LOOP_STATUS_NOW:-}" ]; then echo "$LOOP_STATUS_NOW"; else date +%s; fi; }
head_() { echo "== $1"; }
# have <name>: the script is there. Else print the one line and return 1.
have() { [ -f "$S/$1" ] && return 0; echo "not installed: $1"; return 1; }
# run_ <name> <args>: run a sibling script; its exit code never matters here.
run_() { local n="$1"; shift; bash "$S/$n" "$@" 2>&1 || true; }

head_ "kill switch"
if have autonomy.sh; then run_ autonomy.sh check | head -3; fi

head_ "install"
if [ ! -f "$D/claude-config.repo" ]; then
  echo "not installed: claude-config.repo (run install.sh once)"
else
  repo=$(head -1 "$D/claude-config.repo" | tr -d '\r')
  if [ ! -d "$repo" ]; then
    echo "repo record points to a folder that is gone: $repo"
  else
    ms=0; mk=0; mr=0; ns=0; nk=0; nr=0
    for f in "$repo"/claude/scripts/*; do
      [ -f "$f" ] || continue
      ns=$((ns + 1)); [ -e "$D/$(basename "$f")" ] || ms=$((ms + 1))
    done
    for f in "$repo"/claude/skills/*/; do
      [ -d "$f" ] || continue
      nk=$((nk + 1)); [ -e "$D/skills/$(basename "$f")" ] || mk=$((mk + 1))
    done
    for f in "$repo"/routines/*.md; do
      [ -f "$f" ] || continue
      nr=$((nr + 1)); [ -e "$D/routines/$(basename "$f")" ] || mr=$((mr + 1))
    done
    echo "repo: $repo"
    echo "missing links: scripts $ms of $ns, skills $mk of $nk, routines $mr of $nr"
    [ $((ms + mk + mr)) -eq 0 ] || echo "run ./install.sh from the main checkout"
  fi
fi

head_ "open decisions"
if have decisions.sh; then
  out=$(run_ decisions.sh list)
  if [ -z "$out" ]; then n=0; else n=$(printf '%s\n' "$out" | grep -c .); fi
  echo "count: $n"
  [ "$n" -eq 0 ] || printf '%s\n' "$out" | head -5
fi

head_ "claims"
if have claims.sh; then
  out=$(run_ claims.sh list)
  if [ -z "$out" ]; then n=0; else n=$(printf '%s\n' "$out" | grep -c .); fi
  echo "count: $n"
fi

head_ "lanes"
if command -v python3 >/dev/null; then
  python3 - "$D/paralel" "$(now)" <<'PY'
import glob, json, os, sys
from datetime import datetime, timezone
d, now = sys.argv[1], int(sys.argv[2])
def age(ts):
    try:
        # ops-board writes milliseconds ("...:29.375Z"); the scripts do not.
        t = datetime.strptime(ts.split(".")[0].rstrip("Z"), "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    except Exception:
        return "unknown"
    s = max(0, now - int(t))
    return f"{s // 86400}d" if s >= 86400 else f"{s // 3600}h" if s >= 3600 else f"{s // 60}m"
files = sorted(glob.glob(os.path.join(d, "*.json")), key=os.path.getmtime, reverse=True)[:3]
if not files:
    print("no ledger")
for f in files:
    try:
        data = json.load(open(f, encoding="utf-8"))
        lanes = data.get("lanes") or []
    except Exception:
        print(os.path.basename(f) + ": cannot read")
        continue
    print(os.path.basename(f) + f" ({len(lanes)} lanes)")
    for l in lanes:
        items = ",".join(str(i) for i in l.get("items") or []) or "-"
        pr = "#%s" % l["pr"] if l.get("pr") else "-"
        print(f"  {l.get('lane', '?')}  {items}  {l.get('state', '?')}  PR {pr}  updated {age(l.get('lastReport') or data.get('updated') or '')} ago")
PY
else
  echo "not installed: python3"
fi

head_ "events, last 24 hours"
if have events.sh; then run_ events.sh report --days 1; fi

head_ "routines"
if have routines-sync.sh; then
  names=$(run_ routines-sync.sh list | cut -f1 | grep -v '^$' || true)
  if [ -z "$names" ]; then
    echo "none"
  elif command -v python3 >/dev/null; then
    printf '%s\n' "$names" | python3 -c '
import json, sys
try:
    last = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    last = {}
for line in sys.stdin:
    n = line.strip()
    if n:
        base = n[:-2] if n.endswith("-2") else n
        print("%-24s %s" % (n, last.get(n) or last.get(base) or "never"))
' "$D/autonomy/last-run.json"
  else
    echo "not installed: python3"
  fi
fi
exit 0
