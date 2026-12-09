#!/usr/bin/env bash
# events.sh: the one event file of the loops, and the report that counts "no person was needed".
# File: ~/.claude/autonomy/events.jsonl, one JSON object on each line. Set EVENTS_FILE to use another file.
#   {"ts":"2026-01-02T09:00:00Z","src":"ci-watch","event":"merged","repo":"owner/name","pr":123,"ticket":"ABC-1","session":"s1","detail":{}}
# Only ts, src and event are always there. repo, pr, ticket, session and detail are there when the writer knows them.
# Usage:
#   events.sh add <src> <event> [--repo R] [--pr N] [--ticket T] [--session S] [--detail JSON]
#   events.sh report [--since ISO | --days N]     default: the last 7 days
# Event names (kebab-case) that the report counts:
#   watch-added      ci-watch took a PR (starts the clock)
#   merged           a PR merged
#   fix-try          one automatic fix try for a PR
#   flaky-rerun      a failed check was run again and it was a flaky one
#   hold             a PR waits for a person; detail.reason says why
#   decision-added   decisions.sh add (it writes this event itself)
#   decision-resolved  decisions.sh resolve (it writes this event itself)
# Other names are written and kept; the report ignores them. A short alias is read too:
#   fix-try-started for fix-try (ci-watch writes this name), pr-merged for merged, watch-start for watch-added, fix-tried for fix-try, rerun for flaky-rerun, held for hold.
# The append is atomic (lock folder, one write of one line). A bad line in the file is skipped by the report.
# Open decision records are read from DECISIONS_FILE (default ~/.claude/autonomy/decisions.json).
set -euo pipefail
F="${EVENTS_FILE:-$HOME/.claude/autonomy/events.jsonl}"
die() { echo "events: $*" >&2; exit 1; }
command -v python3 >/dev/null || die "python3 is needed"
[ $# -ge 1 ] || die "usage: events.sh add|report (see the file header)"
cmd="$1"; shift
LOCK="$F.lock"
lock() {
  local i=0
  until mkdir "$LOCK" 2>/dev/null; do
    if [ -d "$LOCK" ] && [ -n "$(find "$LOCK" -maxdepth 0 -mmin +1 2>/dev/null)" ]; then rmdir "$LOCK" 2>/dev/null || true; fi
    i=$((i+1)); [ "$i" -le 50 ] || die "the lock $LOCK is held"; sleep 0.1
  done
  trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT
}
if [ "$cmd" = add ]; then mkdir -p "$(dirname "$F")"; lock; fi
EVENTS_FILE="$F" EVENTS_CMD="$cmd" DECISIONS_FILE="${DECISIONS_FILE:-$HOME/.claude/autonomy/decisions.json}" \
  python3 -X utf8 -I - "$@" <<'PY_END' || exit $?
import json, os, re, sys, datetime
F = os.environ['EVENTS_FILE']; cmd = os.environ['EVENTS_CMD']; args = sys.argv[1:]
def die(m): sys.stderr.write('events: ' + m + '\n'); sys.exit(1)
now = datetime.datetime.now(datetime.timezone.utc)
def parse(t):
    try:
        d = datetime.datetime.fromisoformat(str(t).replace('Z', '+00:00'))
    except Exception:
        return None
    return d if d.tzinfo else d.replace(tzinfo=datetime.timezone.utc)
NAME = re.compile(r'^[a-z0-9][a-z0-9._-]*$')
ALIAS = {'fix-try-started': 'fix-try', 'pr-merged': 'merged', 'watch-start': 'watch-added', 'fix-tried': 'fix-try', 'rerun': 'flaky-rerun', 'held': 'hold'}

if cmd == 'add':
    if len(args) < 2: die('usage: events.sh add <src> <event> [--repo R] [--pr N] [--ticket T] [--session S] [--detail JSON]')
    src, event = args[0], args[1]
    if not NAME.match(src): die('src must be kebab-case (letters, digits, . _ -)')
    if not NAME.match(event): die('event must be kebab-case (letters, digits, . _ -)')
    rec = {'ts': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'src': src, 'event': event}
    i = 2
    while i < len(args):
        k = args[i]
        if k not in ('--repo', '--pr', '--ticket', '--session', '--detail') or i + 1 >= len(args): die('bad option %s' % k)
        v = args[i + 1]; i += 2
        if k == '--pr':
            if not re.match(r'^[0-9]+$', v): die('--pr must be a number')
            rec['pr'] = int(v)
        elif k == '--detail':
            try: d = json.loads(v)
            except Exception: die('--detail must be JSON')
            if not isinstance(d, dict): die('--detail must be a JSON object')
            rec['detail'] = d
        elif v != '':
            rec[k[2:]] = v
    line = json.dumps(rec, separators=(',', ':'), ensure_ascii=False) + '\n'
    fd = os.open(F, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
    try: os.write(fd, line.encode('utf-8'))
    finally: os.close(fd)
elif cmd == 'report':
    since = now - datetime.timedelta(days=7)
    i = 0
    while i < len(args):
        if args[i] == '--days' and i + 1 < len(args):
            if not re.match(r'^[0-9]+$', args[i + 1]): die('--days must be a number')
            since = now - datetime.timedelta(days=int(args[i + 1])); i += 2
        elif args[i] == '--since' and i + 1 < len(args):
            since = parse(args[i + 1])
            if since is None: die('--since must be an ISO time')
            i += 2
        else: die('bad option %s' % args[i])
    events = []
    if os.path.exists(F):
        for ln in open(F, encoding='utf-8', errors='replace'):
            try: e = json.loads(ln)
            except Exception: continue
            if not isinstance(e, dict) or not e.get('event'): continue
            t = parse(e.get('ts'))
            if t is None: continue
            e['_t'] = t; e['event'] = ALIAS.get(e['event'], e['event'])
            events.append(e)
    events.sort(key=lambda e: e['_t'])
    def key(e):
        if e.get('pr') is None: return None
        return '%s#%s' % (e.get('repo') or '', e['pr'])
    inwin = [e for e in events if e['_t'] >= since]
    merged = {}
    for e in inwin:
        if e['event'] == 'merged' and key(e): merged.setdefault(key(e), e)
    def count(name, k=None, tk=None):
        n = 0
        for e in inwin:
            if e['event'] != name: continue
            if k is None: n += 1
            elif key(e) == k or (tk and e.get('ticket') == tk): n += 1
        return n
    quiet = 0
    for k, e in merged.items():
        tk = e.get('ticket') or None
        if count('decision-added', k, tk) == 0 and count('fix-try', k, tk) == 0: quiet += 1
    holds = {}
    for e in inwin:
        if e['event'] == 'hold':
            d = e.get('detail') if isinstance(e.get('detail'), dict) else {}
            # ci-watch gives a list `reasons`; other writers give one `reason`.
            rs = d.get('reasons') if isinstance(d.get('reasons'), list) and d.get('reasons') else [d.get('reason')]
            for r in rs:
                r = str(r) if r else 'no reason given'
                holds[r] = holds.get(r, 0) + 1
    hours = []
    for k, e in merged.items():
        starts = [x['_t'] for x in events if x['event'] == 'watch-added' and key(x) == k and x['_t'] <= e['_t']]
        if starts: hours.append((e['_t'] - max(starts)).total_seconds() / 3600.0)
    hours.sort()
    med = None
    if hours:
        m = len(hours) // 2
        med = hours[m] if len(hours) % 2 else (hours[m - 1] + hours[m]) / 2
    openn = 0
    try:
        dd = json.load(open(os.environ['DECISIONS_FILE'], encoding='utf-8'))
        if isinstance(dd, list): openn = len([r for r in dd if isinstance(r, dict) and not r.get('resolved')])
    except Exception:
        pass
    print('events since %s: %d' % (since.strftime('%Y-%m-%dT%H:%M:%SZ'), len(inwin)))
    print('PRs merged: %d' % len(merged))
    print('PRs merged with no person (no decision record, no fix try): %d' % quiet)
    print('Fix tries: %d' % count('fix-try'))
    print('Flaky reruns: %d' % count('flaky-rerun'))
    print('Holds: %d%s' % (sum(holds.values()), ' (' + ', '.join('%s %d' % (r, n) for r, n in sorted(holds.items())) + ')' if holds else ''))
    print('Median hours from watch to merge: %s' % ('%.1f (%d PRs)' % (med, len(hours)) if med is not None else '- (no PR with both events)'))
    print('Open decision records: %d' % openn)
else:
    die('unknown command %s' % cmd)
PY_END
