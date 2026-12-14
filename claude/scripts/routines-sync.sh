#!/usr/bin/env bash
# routines-sync.sh: the repo is the source of the scheduled tasks. The desktop app keeps its own copy of each task,
# so a task can be missing, or hold an old prompt. This script lists what each task must be and compares it with
# what is installed. It creates, changes and deletes no task: only the scheduled-tasks tool of the desktop app can.
#   routines-sync.sh list              one line for each task that the routines/*.md files ask for:
#                                      name<TAB>cron<TAB>prompt
#                                      The prompt is always the one line "Read ~/.claude/routines/<name>.md and do exactly what it says."
#                                      A routine with two times gives two tasks: <name> and <name>-2.
#                                      A template (project-daily, project-morning) gives no task: one task for each project
#                                      uses it (routines/README.md, "One routine per project").
#   routines-sync.sh check <file>      compare the tasks in <file> with the list. <file> has one task for each line:
#                                      name[<TAB>cron[<TAB>prompt[<TAB>off]]]   (what list_scheduled_tasks returns; cron and prompt may be
#                                      left out; the fourth column is "off" for a task that is not enabled)
#                                      Prints "ok", "missing", "drifted", "paused" or "extra" with the name, and the reason for
#                                      "drifted" and "extra". A paused task does not run, but a person can pause one on purpose,
#                                      so "paused" does not change the exit code.
#                                      A task of a project (daily-<folder>, morning-<folder>) is not "extra".
#                                      Exit 0 when no task is missing or drifted, else 1.
# ROUTINES_DIR replaces the routines folder (default: routines/ of the repo that holds this script, else ~/.claude/routines).
set -uo pipefail
die() { echo "routines-sync: $*" >&2; exit 2; }
command -v python3 >/dev/null || die "python3 is needed"

self="${BASH_SOURCE[0]}"
here="$(cd "$(dirname "$(readlink -f "$self" 2>/dev/null || echo "$self")")" && pwd)"
dir="${ROUTINES_DIR:-}"
if [ -z "$dir" ]; then
  if [ -d "$here/../../routines" ]; then dir="$here/../../routines"
  elif [ -d "$HOME/.claude/routines" ]; then dir="$HOME/.claude/routines"
  else die "no routines folder found (set ROUTINES_DIR)"; fi
fi
[ -d "$dir" ] || die "no such folder: $dir"
[ $# -ge 1 ] || die "usage: routines-sync.sh list | check <file>"
cmd="$1"; shift
file=""
case "$cmd" in
  list) ;;
  check) [ $# -eq 1 ] || die "usage: routines-sync.sh check <file>"; file="$1"; [ -f "$file" ] || die "no such file: $file";;
  *) die "unknown command $cmd";;
esac

ROUTINES_DIR="$dir" SYNC_CMD="$cmd" SYNC_FILE="$file" python3 -X utf8 -I - <<'PY_END'
import os, re, sys, glob
d = os.environ['ROUTINES_DIR']; cmd = os.environ['SYNC_CMD']; f = os.environ['SYNC_FILE']
TEMPLATES = ('project-daily', 'project-morning')
def one_line(name): return 'Read ~/.claude/routines/%s.md and do exactly what it says.' % name
def schedules(path):
    # The frontmatter line "schedule: "<cron>"   # comment" or "schedule: ["<cron>", "<cron>"]   # comment".
    head = open(path, encoding='utf-8', errors='replace').read().split('\n---', 2)[0]
    for ln in head.split('\n'):
        m = re.match(r'^schedule:\s*(.*)$', ln)
        if m: return re.findall(r'"([^"]+)"', m.group(1).split('#')[0]) or re.findall(r"'([^']+)'", m.group(1).split('#')[0])
    return []
want = []   # (name, cron, prompt)
for p in sorted(glob.glob(os.path.join(d, '*.md'))):
    n = os.path.basename(p)[:-3]
    if n == 'README' or n in TEMPLATES: continue
    s = schedules(p)
    if not s:
        sys.stderr.write('routines-sync: %s has no schedule in its frontmatter; skipped\n' % n); continue
    for i, cron in enumerate(s):
        want.append((n if i == 0 else '%s-%d' % (n, i + 1), ' '.join(cron.split()), one_line(n)))
if cmd == 'list':
    for n, c, pr in want: print('%s\t%s\t%s' % (n, c, pr))
    sys.exit(0)
have = {}
for ln in open(f, encoding='utf-8', errors='replace'):
    ln = ln.rstrip('\r\n')
    if not ln.strip() or ln.lstrip().startswith('#'): continue
    c = ln.split('\t')
    have[c[0].strip()] = (' '.join(c[1].split()) if len(c) > 1 else None, ' '.join(c[2].split()) if len(c) > 2 else None,
                          len(c) > 3 and c[3].strip().lower() == 'off')
bad = 0
for n, cron, pr in want:
    if n not in have:
        print('missing\t%s\t%s' % (n, cron)); bad = 1; continue
    hc, hp, off = have[n]
    why = []
    if hc is not None and hc != cron: why.append('schedule is "%s", the routine says "%s"' % (hc, cron))
    if hp is not None and hp != pr: why.append('prompt is not the one line "%s"' % pr)
    if why: print('drifted\t%s\t%s' % (n, '; '.join(why))); bad = 1
    if off: print('paused\t%s\tthe task is not enabled, so it does not run' % n)
    elif not why: print('ok\t%s' % n)
names = {n for n, _, _ in want}
for n in sorted(have):
    if n in names or n.startswith(('daily-', 'morning-')): continue
    print('extra\t%s\tno routine file of this name' % n)
sys.exit(bad)
PY_END
