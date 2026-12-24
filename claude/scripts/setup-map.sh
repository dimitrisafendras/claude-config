#!/usr/bin/env bash
# setup-map.sh: build the Setup Map, one HTML page of the skills, mods, routines, scripts and flows.
# Usage: setup-map.sh [output.html]   prints the path of the file it wrote.
# The facts come from this repo and the recorded profile, so each run is current. It changes nothing else.
# The routine `weekly-setup` (part 4) runs this and publishes the page as an artifact.
# Environment: SETUP_MAP_CORE (the repo), SETUP_MAP_PROFILE (the profile folder; empty means the core alone), SETUP_MAP_OUT (default output).
set -euo pipefail
D="${HOME}/.claude"
self="${BASH_SOURCE[0]}"; while [ -L "$self" ]; do t="$(readlink "$self")"; case "$t" in /*) self="$t";; *) self="$(dirname "$self")/$t";; esac; done
here="$(cd "$(dirname "$self")" && pwd -P)"
core="${SETUP_MAP_CORE:-}"
if [ -z "$core" ]; then
  if [ -d "$here/../../routines" ]; then core="$(cd "$here/../.." && pwd -P)"
  elif [ -f "$D/claude-config.repo" ]; then core="$(head -1 "$D/claude-config.repo" | tr -d '\r')"; fi
fi
[ -n "$core" ] && [ -d "$core/claude/skills" ] || { echo "setup-map: no repo found (set SETUP_MAP_CORE)" >&2; exit 2; }
profile="${SETUP_MAP_PROFILE:-}"
if [ -z "${SETUP_MAP_PROFILE+x}" ] && [ -f "$D/claude-config.profile" ]; then profile="$(head -1 "$D/claude-config.profile" | tr -d '\r')"; fi
[ -d "$profile" ] || profile=""
out="${1:-${SETUP_MAP_OUT:-$D/setup-map.html}}"
mkdir -p "$(dirname "$out")"
command -v python3 >/dev/null || { echo "setup-map: python3 is needed" >&2; exit 2; }
SM_CORE="$core" SM_PROFILE="$profile" SM_OUT="$out" python3 -X utf8 -I - <<'PY_END'
import html, os
e = html.escape
OUT = os.environ['SM_OUT']

flows = [
 ("Start the day",[("07:30","morning-prep loop"),("config sync","pull + install when clean"),("inbox + plan","tickets, ranked"),("/paralel","starts the free tickets")]),
 ("Do the work",[("claim","one owner for each ticket, in all sessions"),("lane","one session for each ticket"),("agents","sub-branches, a reviewer each"),("ci-watch","fix red CI, up to 40 tries"),("merge","on green, by one rule"),("needs you","a decision record, never a wait")]),
 ("After the merge",[("deploy watch","the run of the merge commit"),("verify","staging, with evidence"),("ticket-closer","close the ticket"),("cleanup","worktree and branch, at once")]),
 ("Keep it clean",[("12:00","sweep: repair stale PRs"),("03:00","config-loop: pull, install, audit"),("02:30","nightly-cleanup"),("19:00","repo-sync: the repo to this computer"),("Monday","audit and releases digest")]),
 ("Change the setup",[("edit","main checkout, dev branch"),("/reload-plugins","look, repeat"),("one PR","CI must pass"),("merge on green","auto-merge"),("pull + install","install.sh --mods")]),
 ("Run it by hand",[("/autonomy status","loops, last run, kill switch"),("/autonomy run <loop>","one loop, now"),("/autonomy run lane <ticket>","one ticket, now"),("/start-work <project>","one board, now: its tickets and its dispatcher"),("/autonomy off","the kill switch")]),
]
rules = [
 ("kill switch","The file ~/.claude/autonomy.off stops every loop at its next step. /autonomy off and on set it."),
 ("40 tries","A red CI or a conflict is fixed at most 40 times for a PR, a failed deploy 3 times; then the ticket needs you, with a decision record."),
 ("manual gates","A production release, a message to other people, money, secrets and destructive data stay yours."),
 ("ticket claims","A ticket has one owner at a time, across all sessions. A claim ends after 4 hours with no heartbeat."),
 ("decision records","A question, two options, a default and a deadline. A reversible one takes its default at the deadline."),
 ("merge on green","One rule for every repo, no rule file: your PR, not a draft, all checks passed, CLEAN, no requested changes. The repo's own protection and files still win."),
 ("verify-gate","A lane cannot finish while its check command fails."),
 ("memory-governor","New agents and heavy jobs wait while free memory is low."),
 ("daily cap","At most 1000 automatic turns a day."),
 ("local first","A mod change is edited in place, reloaded, and sent in one PR after approval."),
 ("theme conflict check","The install check warns when a second theme mod is on."),
]

# ---- the facts come from the repos, so a rebuild is always current ----
import os, json, re, glob
CORE = os.environ['SM_CORE']
PROF = os.environ.get('SM_PROFILE', '')
def first_sentence(t, n=110):
    t = re.sub(r'\s+', ' ', t).strip()
    m = re.match(r'(.{20,%d}?[.:;])(\s|$)' % n, t)
    out = m.group(1) if m else t[:n]
    return out.rstrip(':;') if len(out) < len(t) else out
def front(path):
    txt = open(path, encoding='utf-8').read()
    m = re.match(r'---\n(.*?)\n---', txt, re.S)
    d = {}
    if m:
        for line in m.group(1).splitlines():
            k, _, v = line.partition(':')
            if _ and k.strip() and not k.startswith(' '):
                d[k.strip()] = v.strip().strip('"').split('   #')[0].strip().strip('"')
    return d
skills = []
for root, co in ((CORE + '/claude/skills', 0), (PROF + '/skills', 1)):
    for p in sorted(glob.glob(root + '/*/SKILL.md')):
        f = front(p)
        skills.append((os.path.basename(os.path.dirname(p)), first_sentence(f.get('description', '')), co))
skills.sort(key=lambda x: (x[2], x[0]))
mods = []
for root, co in ((CORE + '/mods', 0), (PROF + '/mods', 1)):
    for p in sorted(glob.glob(root + '/*/.claude-plugin/plugin.json')):
        j = json.load(open(p))
        mods.append((j['name'], j.get('version', ''), first_sentence(j.get('description', '')), co))
mods.sort(key=lambda x: (x[3], x[0]))
def cron_words(c):
    parts = c.split()
    if len(parts) != 5: return c
    mi, h, dom, mon, dow = parts
    days = {'*': 'daily', '1-5': 'Mon–Fri', '1': 'Monday'}.get(dow, 'on days ' + dow)
    times = ' and '.join('%s:%s' % (x.zfill(2), mi.zfill(2)) for x in h.split(','))
    return '%s %s' % (times, days)
def crons_of(raw):
    # One cron line, or a list of them: every run of five cron fields in the value.
    return [' '.join(c.split()) for c in re.findall(r'(?:[\d*,/-]+\s+){4}[\d*,/-]+', raw)]
routines = []   # (first minute of the day, cron lines, name, what it does)
for p in sorted(glob.glob(CORE + '/routines/*.md')):
    if p.endswith('README.md'): continue
    f = front(p)
    crons = crons_of(f.get('schedule', ''))
    mins = [int(x) * 60 + int(c.split()[0]) for c in crons for x in c.split()[1].split(',') if x.isdigit() and c.split()[0].isdigit()]
    routines.append((min(mins) if mins else 9999, crons, f.get('name', os.path.basename(p)[:-3]), first_sentence(f.get('description', ''), 130)))
routines.sort()
extras = []
for p in sorted(glob.glob(CORE + '/claude/scripts/*.sh')):
    line = ''
    for l in open(p, encoding='utf-8'):
        if l.startswith('#') and not l.startswith('#!'):
            line = l.lstrip('# ').strip(); break
    extras.append((os.path.basename(p), line or 'A helper script.'))
for p in sorted(glob.glob(CORE + '/claude/agents/*.md')):
    extras.append((os.path.basename(p)[:-3], first_sentence(front(p).get('description', 'An agent.'))))
N_SKILLS, N_MODS, N_ROUT, N_EXTRA = len(skills), len(mods), len(routines), len(extras)

# The page is a set of terminal panes: each section is a command and its output.
def item(n, d, k, v='', co=0):
    tag = '<span class="co">[company]</span>' if co else ''
    ver = f'<em>{e(v)}</em>' if v else ''
    return f'<li class="item{" is-co" if co else ""}" data-id="{e(n)}" role="button" tabindex="0" data-k="{e((n+" "+d).lower())}"><span class="nm">{e(n)}{ver}{tag}</span><span class="ds">{e(d)}</span></li>'

skills_html = "__SKILLS_LATER__"
mods_html = "\n".join(item(n,d,'m',v,c) for n,v,d,c in mods)
extras_html = "\n".join(item(n,d,'x') for n,d in extras)
rules_html = "\n".join('<li class="item"><span class="nm">%s</span><span class="ds">%s</span></li>' % (e(a.replace(' ', '_')), e(b)) for a,b in rules)

# ---- how it fits: the folder as a tree ----
tree_rows = [('skills/', N_SKILLS, 'k-skill', 'text files of steps, typed as a slash command'),
             ('mods/', N_MODS, 'k-mod', 'code inside the app: panes, themes, hooks'),
             ('routines/', N_ROUT, 'k-routine', 'prompts on a schedule, nobody watches'),
             ('*.sh  agents/', N_EXTRA, 'k-script', 'exact jobs: memory, merge, ticket claims')]
tree = ['<span class="dir">~/.claude</span>']
for nm, cnt, k, what in tree_rows:
    tree.append('├── <b class="kc %s">%s</b>%s<span class="num">%3d</span>   <span class="com"># %s</span>' % (k, e(nm), ' ' * (16 - len(nm)), cnt, e(what)))
tree.append('├── settings.json  profile.md   <span class="com"># the rules that all parts follow</span>')
tree.append('└── claims/  autonomy.off                          <span class="com"># one owner for a ticket, and the kill switch</span>')
tree.append('')
tree.append('<span class="com"># Claude Code reads this folder in the desktop app, the terminal CLI, the scheduled runs and the lane sessions.</span>')
tree_html = "\n".join(tree)

# ---- the flows: each loop as code. A program counter goes down the steps (--i is the step, --n the number of steps). ----
def flow_code(title, steps):
    slug = re.sub(r'[^a-z0-9]+', '_', title.lower()).strip('_')
    w = max(len('  step("%s");' % a) for a, _ in steps) + 2
    ln = ['<span class="ln"><span class="kw">while</span> (autonomy.<span class="fn">on</span>()) {</span>']
    for i, (a, b) in enumerate(steps):
        raw = '  step("%s");' % a
        ln.append('<span class="ln st" style="--i:%d">  <span class="fn">step</span>(<span class="str">"%s"</span>);%s<span class="com">// %s</span></span>' % (i, e(a), ' ' * (w - len(raw)), e(b)))
    ln.append('<span class="ln">}</span>')
    return '<div class="term flow" style="--n:%d"><div class="cmd"><span class="file">%s.loop</span><span class="hint">%s · %d steps</span></div><div class="scroll"><pre class="code">%s</pre></div></div>' % (len(steps), e(slug), e(title), len(steps), "".join(ln))
flows_html = "\n".join(flow_code(t, s) for t, s in flows)

# ---- the day of the loops: a log of the day, one line for each run. The script of the page adds the state on the real clock. ----
log_rows = []
for first, crons, name, what in routines:
    for c in crons:
        mi, h, dom, mon, dow = c.split()
        days = {'*': 'daily', '1-5': 'Mon–Fri', '1': 'Monday'}.get(dow, 'days ' + dow)
        for x in h.split(','):
            if not (x.isdigit() and mi.isdigit()): continue
            m0 = int(x) * 60 + int(mi)
            log_rows.append((m0, '<li class="log" role="button" tabindex="0" data-m="%d" data-d="%s" data-n="%s"><span class="lt">%02d:%02d</span><span class="cn">%s</span><span class="st">%s</span><span class="com">%s</span></li>' % (m0, e(dow), e(name), m0 // 60, m0 % 60, e(name), e(days), e(what))))
log_rows.sort(key=lambda r: r[0])
cron_html = "\n".join(r[1] for r in log_rows)

# ---- the call graph: which part names which other part in its own text ----
# A skill, a routine or a mod "calls" a part when its files name that part: /name or `name` for a skill,
# name.sh for a script, `name` or mcp__name__ for a mod. The graph is read from the files, so it stays current.
def read_all(paths):
    out = []
    for q in paths:
        try: out.append(open(q, encoding='utf-8', errors='replace').read())
        except OSError: pass
    return "\n".join(out)
def skill_ref(n): return re.compile(r'(?:(?<![\w./-])/|`/?)' + re.escape(n) + r'(?![\w-])(?!\.\w)')
def mod_ref(n): return re.compile(r'`' + re.escape(n) + r'`|mcp__' + re.escape(n) + r'__')
kind_of, about, co_of = {}, {}, {}
for n, d, c in skills: kind_of[n] = 'skill'; about[n] = d; co_of[n] = c
for n, v, d, c in mods:
    if n not in kind_of: kind_of[n] = 'mod'; about[n] = d; co_of[n] = c
for first, crons, n, d in routines:
    if n not in kind_of: kind_of[n] = 'routine'; about[n] = d
for n, d in extras:
    if n not in kind_of: kind_of[n] = 'script'; about[n] = d
# layers.conf (the core's and the profile's): the layer of each skill and the skills that it calls. The calls of a
# skill to a skill come from that file. A skill that only names another skill gives a hint, not a call.
LAYERS = [(1, 'intake', 'collect and rank the work'), (2, 'dispatch', 'decide the lanes, the surface and the environment'),
          (3, 'environment', 'make the app run and visible'), (4, 'finish', 'merge, deploy, verify, ship'),
          (5, 'tools', 'one exact job for all layers'), (9, 'view', 'read-only')]
layer_of, declared = {}, {}
for conf in (CORE + '/claude/layers.conf', PROF + '/layers.conf'):
    if not os.path.isfile(conf): continue
    for line in open(conf, encoding='utf-8'):
        w = line.split('#')[0].split()
        if len(w) >= 2 and w[1].isdigit(): layer_of[w[0]] = int(w[1]); declared[w[0]] = w[2:]
def group_of(n):
    k = kind_of[n]
    return ('l%d' % layer_of[n]) if k == 'skill' and n in layer_of else ('l0' if k == 'skill' else k)
def strip_hints(t):
    t = re.sub(r'\A---\r?\n.*?\r?\n---\r?\n', '', t, flags=re.S)
    return re.sub(r'(?ms)^## Next\b.*?(?=^## |\Z)', '', t)
sources = {}
for root in (CORE + '/claude/skills', PROF + '/skills'):
    for d in sorted(glob.glob(root + '/*/')):
        # normpath: on Windows the folder from glob ends with a backslash, and then basename gives an empty name.
        sources[os.path.basename(os.path.normpath(d))] = read_all(glob.glob(os.path.join(d, '**', '*.md'), recursive=True))
skill_text = dict(sources)
for q in glob.glob(CORE + '/routines/*.md'):
    f = front(q); n = f.get('name', os.path.basename(q)[:-3])
    if kind_of.get(n) == 'routine': sources[n] = read_all([q]) + "\n" + " ".join('`%s`' % x.strip() for x in f.get('skills', '').strip('[]').split(',') if x.strip())
edges = {}   # (from, to) -> 'c' for a call, 'h' for a hint
for src, text in sources.items():
    if src not in kind_of: continue
    for n, k in kind_of.items():
        if n == src: continue
        if k == 'skill' and kind_of[src] == 'skill':
            if n in declared.get(src, []): edges[(src, n)] = 'c'
            elif skill_ref(n).search(text): edges[(src, n)] = 'h'
            continue
        hit = (k == 'skill' and skill_ref(n).search(text)) or (k == 'script' and n.endswith('.sh') and n in text) or (k == 'mod' and mod_ref(n).search(text))
        if hit: edges[(src, n)] = 'c'
linked = {x for ed in edges for x in ed}
ORDER = ['routine'] + ['l%d' % l for l, _, _ in LAYERS] + ['l0', 'mod', 'script']
g_nodes = [n for g in ORDER for n in sorted(kind_of) if group_of(n) == g and (kind_of[n] == 'skill' or n in linked)]
# The picture is a UML component diagram. Each group is a package: the triggers, the layers of the skills from the
# top to the bottom, then the mods and the scripts. Each part is a component in its package. A call is an arrow.
# The layers go down the page, so a call between two layers goes down.
UW, PAD, BH, BG, RG = 1000, 22, 28, 14, 12   # width, side padding of a package, box height, box gap, row gap
packages = [('routine', '«trigger» routines')] + [('l%d' % l, '«layer %d» %s' % (l, name)) for l, name, _ in LAYERS] \
    + [('l0', '«skill» no layer'), ('mod', '«component» mods'), ('script', '«component» scripts and agents')]
gy, pk_boxes, y = {}, [], 8   # gy: part -> (x, y, width)
for g, label in packages:
    members = [n for n in g_nodes if group_of(n) == g]
    if not members: continue
    rows, used = [[]], 0
    for n in members:
        w = max(88, len(n) * 6.7 + 38)
        if rows[-1] and used + w > UW - 2 * PAD - 12: rows.append([]); used = 0
        rows[-1].append((n, w)); used += w + BG
    top = y; y += 32
    for r in rows:
        x = (UW - (sum(w for _, w in r) + BG * (len(r) - 1))) / 2.0
        for n, w in r: gy[n] = (x, y, w); x += w + BG
        y += BH + RG
    pk_boxes.append((g, label, top, y - top + 2))
    y += 40   # room for the arrows between two packages
UH = y - 30
gs = ['<svg class="graph uml" id="graph" viewBox="0 0 %d %d" role="img" aria-label="A UML component diagram: the triggers, the layers of the skills, the mods and the scripts as packages, and each call as an arrow. The calls between the layers go down.">' % (UW, UH),
      '<defs><marker id="uarr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M1 1L9 5L1 9" style="fill:none;stroke:var(--ink);stroke-width:1.4"/></marker></defs>']
for g, label, top, h in pk_boxes:
    tw = len(label) * 6.3 + 20
    gs.append('<g class="pk g-%s"><rect x="6" y="%d" width="%.0f" height="17"/><rect x="6" y="%d" width="%d" height="%d"/><text x="15" y="%d">%s</text></g>' % (g, top, tw, top + 17, UW - 12, h - 17, top + 12, e(label)))
for (a, b), t in sorted(edges.items()):
    if a not in gy or b not in gy: continue
    xa, ya, wa = gy[a]; xb, yb, wb = gy[b]; ca, cb = xa + wa / 2.0, xb + wb / 2.0
    if abs(ya - yb) < 1:      # the same row: a loop below the two boxes
        d = 'M%.1f %.1f C%.1f %.1f %.1f %.1f %.1f %.1f' % (ca, ya + BH, ca, ya + BH + 24, cb, yb + BH + 24, cb, yb + BH + 1)
    elif yb > ya:             # down: from the bottom of the caller to the top of the part that it calls
        k = max(22, (yb - ya - BH) * 0.45)
        d = 'M%.1f %.1f C%.1f %.1f %.1f %.1f %.1f %.1f' % (ca, ya + BH, ca, ya + BH + k, cb, yb - k, cb, yb - 1)
    else:                     # up
        k = max(22, (ya - yb - BH) * 0.45)
        d = 'M%.1f %.1f C%.1f %.1f %.1f %.1f %.1f %.1f' % (ca, ya, ca, ya - k, cb, yb + BH + k, cb, yb + BH + 1)
    kind = ' hint' if t == 'h' else (' use' if kind_of[a] in ('mod', 'script') or kind_of[b] in ('mod', 'script') else '')
    gs.append('<path class="ed%s s-%s" data-s="%s" data-t="%s" data-y="%s" marker-end="url(#uarr)" d="%s"/>' % (kind, group_of(a), e(a), e(b), t, d))
for n in g_nodes:
    x, y0, w = gy[n]
    gs.append('<g class="nd g-%s" data-id="%s" tabindex="0" role="button" aria-label="%s"><rect class="box" x="%.1f" y="%d" width="%.1f" height="%d" rx="3"/><rect class="lug" x="%.1f" y="%d" width="9" height="5"/><rect class="lug" x="%.1f" y="%d" width="9" height="5"/><text x="%.1f" y="%d" text-anchor="middle">%s</text></g>' % (group_of(n), e(n), e(n), x, y0, w, BH, x - 4, y0 + 6, x - 4, y0 + 17, x + w / 2.0 + 5, y0 + 18, e(n)))
gs.append('</svg>')
graph_html = "\n".join(gs)
in_graph = sorted([a, b, t] for (a, b), t in edges.items() if a in gy and b in gy)
graph_data = json.dumps({'n': {n: [group_of(n), about.get(n, ''), 1 if co_of.get(n) else 0] for n in g_nodes}, 'e': in_graph}).replace('</', '<\\/')
N_EDGES = sum(1 for x in in_graph if x[2] == 'c')
# The layers as a short listing, and one flag for each group of the graph.
lay_rows = ['<li class="item g-routine"><span class="nm">0 trigger</span><span class="ds">a routine, a slash command or an event starts something</span></li>']
for l, name, what in LAYERS:
    members = ' '.join(sorted(n for n in layer_of if layer_of[n] == l and n in kind_of))
    lay_rows.append('<li class="item g-l%d"><span class="nm">%d %s</span><span class="ds">%s: %s</span></li>' % (l, l, e(name), e(what), e(members)))
layers_html = "\n".join(lay_rows)
flag_names = [('routine', 'routines')] + [('l%d' % l, name) for l, name, _ in LAYERS] + [('mod', 'mods'), ('script', 'scripts')]
flags_html = "".join('<button type="button" class="g-%s" data-f="%s" aria-pressed="true">--%s</button>' % (g, g, e(nm)) for g, nm in flag_names)
group_names = json.dumps({'routine': 'routine, layer 0 trigger', 'mod': 'mod', 'script': 'script', 'l0': 'skill, no layer', **{'l%d' % l: 'skill, layer %d %s' % (l, name) for l, name, _ in LAYERS}})

# ---- the details: what a click on a part shows. Each fact comes from the files of the part. ----
def rel(q):
    return os.path.relpath(q, CORE) if q.startswith(CORE) else 'profile/' + os.path.relpath(q, PROF)
def headings(txt, n=16):
    txt = re.sub(r'\A---\r?\n.*?\r?\n---\r?\n', '', txt, flags=re.S)
    return [re.sub(r'\s+', ' ', m.group(1)).strip() for m in re.finditer(r'(?m)^##\s+(.+)$', txt)][:n]
def clip(s, n=260):
    s = re.sub(r'\s+', ' ', s).strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'
def header_comment(q, n=16):
    out = []
    for l in open(q, encoding='utf-8', errors='replace'):
        if l.startswith('#!'): continue
        if not l.startswith('#'): break
        out.append(l[1:].strip())
        if len(out) >= n: break
    return "\n".join(out).strip()
layer_name = {l: name for l, name, _ in LAYERS}
details = {}
def put(n, **kw):
    kw.setdefault('rows', []); kw.setdefault('secs', []); kw.setdefault('refs', [])
    kw['k'] = kind_of.get(n, 'part'); kw['g'] = group_of(n) if n in kind_of else 'script'
    kw['calls'] = sorted(b for (a, b), x in edges.items() if a == n and x == 'c' and b in kind_of)
    kw['hints'] = sorted(b for (a, b), x in edges.items() if a == n and x == 'h' and b in kind_of)
    kw['by'] = sorted(a for (a, b), x in edges.items() if b == n and x == 'c' and a in kind_of)
    details[n] = kw
for root, co in ((CORE + '/claude/skills', 0), (PROF + '/skills', 1)):
    for q in sorted(glob.glob(root + '/*/SKILL.md')):
        n = os.path.basename(os.path.dirname(q)); f = front(q); txt = open(q, encoding='utf-8', errors='replace').read()
        rows = []
        if n in layer_of: rows.append(['Layer', '%d %s' % (layer_of[n], layer_name.get(layer_of[n], ''))])
        for lab, key in (('Model', 'model'), ('Effort', 'effort'), ('Arguments', 'argument-hint')):
            if f.get(key): rows.append([lab, f[key]])
        rows.append(['Size', '%.1f KB' % (len(txt.encode('utf-8')) / 1024)])
        refs = sorted(os.path.basename(x) for x in glob.glob(os.path.dirname(q) + '/references/*.md'))
        put(n, rows=rows, text=f.get('description', ''), secs=headings(txt), refs=refs, path=rel(q), company=co)
for root, co in ((CORE + '/mods', 0), (PROF + '/mods', 1)):
    for q in sorted(glob.glob(root + '/*/.claude-plugin/plugin.json')):
        j = json.load(open(q)); d = os.path.dirname(os.path.dirname(q)); n = j['name']
        tests = sum(len(re.findall(r'(?m)^test\(', open(x, encoding='utf-8', errors='replace').read())) for x in glob.glob(d + '/tests/*.ts'))
        hooks = sorted(os.path.basename(x) for x in glob.glob(d + '/hooks/*.ts'))
        rows = [['Version', j.get('version', '')]]
        if tests: rows.append(['Tests', str(tests)])
        if hooks: rows.append(['Hook files', ', '.join(hooks)])
        put(n, rows=rows, text=j.get('description', ''), path=rel(d) + '/', company=co)
for q in sorted(glob.glob(CORE + '/routines/*.md')):
    if q.endswith('README.md'): continue
    f = front(q); n = f.get('name', os.path.basename(q)[:-3]); txt = open(q, encoding='utf-8', errors='replace').read()
    rules_txt = []
    m = re.search(r'(?m)^Hard rules:\s*\n((?:- .*\n(?:[ \t]+.*\n)*)+)', txt)
    if m: rules_txt = [clip(x[2:], 240) for x in re.findall(r'(?m)^- .*', m.group(1))][:10]
    crons = crons_of(f.get('schedule', ''))
    rows = [['Schedule', '; '.join(cron_words(c) for c in crons) or 'by hand']]
    sk = [x.strip() for x in f.get('skills', '').strip('[]').split(',') if x.strip()]
    if sk: rows.append(['Skills', ', '.join(sk)])
    put(n, rows=rows, text=f.get('description', ''), secs=rules_txt, secs_title='HARD RULES', path=rel(q))
for q in sorted(glob.glob(CORE + '/claude/scripts/*.sh')):
    n = os.path.basename(q)
    put(n, text=header_comment(q), rows=[['Lines', str(sum(1 for _ in open(q, encoding='utf-8', errors='replace')))]], path=rel(q))
for q in sorted(glob.glob(CORE + '/claude/agents/*.md')):
    n = os.path.basename(q)[:-3]; f = front(q)
    put(n, text=f.get('description', ''), rows=[[lab, f[key]] for lab, key in (('Model', 'model'), ('Tools', 'tools')) if f.get(key)], path=rel(q))
details_json = json.dumps(details, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

skills_html = "\n".join(item(n, d, 's', '', c).replace('<li class="item', '<li class="item g-%s' % group_of(n), 1) for n, d, c in skills)

# ---- the footer facts come from the settings of the repo, when they are there ----
foot = []
try:
    st = json.load(open(CORE + '/claude/settings.json', encoding='utf-8'))
    if st.get('model'): foot.append('model=%s' % e(str(st['model'])))
    if st.get('outputStyle'): foot.append('output_style=%s' % e(str(st['outputStyle'])))
    en = st.get('enabledPlugins')
    if isinstance(en, dict): foot.append('plugins_enabled=%d' % sum(1 for v in en.values() if v))
except Exception:
    pass
footer_html = '  '.join(foot)

page = r"""<meta charset="utf-8">
<title>Setup Map</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500;600&display=swap">
<style>
/* Layout: a night terminal. Each section is a pane: a command line, then its output. The folder is a tree, the flows
   are code with a program counter, the routines are a log of the day, the parts are listings.
   One color for each kind of part, the same in every pane. */
:root{--bg:#0a0d22;--panel:#0f1430;--raised:#182049;--ink:#eef1ff;--dim:#8f9ac6;--line:#283069;--dot:#1b2150;
--skill:#38d8f0;--mod:#b996ff;--routine:#ffc44d;--script:#45e3a4;--l1:#ff8fb1;--l2:#38d8f0;--l3:#7aa8ff;--l4:#ff7a5c;--l5:#d7e85a;--l9:#c3c9e6;--glow:.16;
--display:"Bricolage Grotesque",ui-sans-serif,system-ui,sans-serif;--body:"Geist",ui-sans-serif,system-ui,sans-serif;--mono:"Geist Mono",ui-monospace,"SF Mono",Menlo,monospace;color-scheme:dark}
@media (prefers-color-scheme:light){:root:not([data-theme="dark"]){--bg:#f2f3fb;--panel:#ffffff;--raised:#e9ebf8;--ink:#131a3d;--dim:#535d88;--line:#d3d7ee;--dot:#dfe2f3;--skill:#087a90;--mod:#6638d2;--routine:#8f5f06;--script:#12764e;--l1:#b92d62;--l2:#087a90;--l3:#2b55c4;--l4:#b8401f;--l5:#5f6d05;--l9:#5a6288;--glow:.10;color-scheme:light}}
:root[data-theme="light"]{--bg:#f2f3fb;--panel:#ffffff;--raised:#e9ebf8;--ink:#131a3d;--dim:#535d88;--line:#d3d7ee;--dot:#dfe2f3;--skill:#087a90;--mod:#6638d2;--routine:#8f5f06;--script:#12764e;--l1:#b92d62;--l2:#087a90;--l3:#2b55c4;--l4:#b8401f;--l5:#5f6d05;--l9:#5a6288;--glow:.10;color-scheme:light}
*{box-sizing:border-box}
body{background-color:var(--bg);background-image:radial-gradient(38rem 16rem at 22% 9rem,color-mix(in srgb,var(--mod) calc(var(--glow)*100%),transparent),transparent 70%),radial-gradient(34rem 15rem at 76% 6rem,color-mix(in srgb,var(--skill) calc(var(--glow)*100%),transparent),transparent 70%),radial-gradient(var(--dot) 1px,transparent 1.2px);background-repeat:no-repeat,no-repeat,repeat;background-size:100% 30rem,100% 30rem,22px 22px;color:var(--ink);font-family:var(--body);font-size:15px;line-height:1.55;padding-block:0 4rem;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--bg)}
.wrap{max-width:1080px;margin:0 auto}
code{font-family:var(--mono);font-size:.88em;color:var(--ink);background:var(--raised);border-radius:4px;padding:.05em .35em}

header{padding-block:3.2rem 1.6rem}
.eyebrow{font-family:var(--mono);font-size:.84rem;color:var(--dim);margin:0 0 1rem}
.eyebrow b,.cmd>b{color:var(--script);font-weight:600;margin-right:.6ch}
.cur{display:inline-block;width:.6em;height:1.05em;background:var(--ink);vertical-align:-.18em;margin-left:.3ch;animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
h1{font-family:var(--display);font-weight:800;font-size:clamp(3.4rem,13vw,8.5rem);line-height:.86;letter-spacing:-.045em;margin:0 0 1.4rem;text-wrap:balance}
.lede{color:var(--dim);max-width:60ch;margin:0;font-size:1.05rem}
.lede b{color:var(--ink);font-weight:600}
.stats{display:flex;flex-wrap:wrap;gap:.4rem 2.2rem;margin-top:2rem;border-top:1px solid var(--line);padding-top:1.2rem}
.stat{display:flex;flex-direction:column;min-width:5.5rem}
.stat b{font-family:var(--display);font-weight:700;font-size:clamp(2rem,5vw,2.9rem);line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.stat span{font-family:var(--mono);font-size:.72rem;letter-spacing:.07em;text-transform:uppercase;color:var(--dim);margin-top:.35rem}
.stat:nth-child(1) b{color:var(--skill)}.stat:nth-child(2) b{color:var(--mod)}.stat:nth-child(3) b{color:var(--routine)}.stat:nth-child(4) b{color:var(--script)}

nav{position:sticky;top:env(safe-area-inset-top,0px);z-index:5;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-block:1px solid var(--line);display:flex;gap:.15rem;flex-wrap:wrap;padding:.45rem 0;margin-top:1rem}
nav a{font-family:var(--mono);font-size:.78rem;color:var(--dim);text-decoration:none;padding:.35rem .7rem;border-radius:6px}
nav a::before{content:"./";opacity:.55}
nav a:hover{background:var(--raised);color:var(--ink)}
nav a:focus-visible,.find:focus-visible{outline:2px solid var(--skill);outline-offset:1px}

section{padding-block:3.4rem 0;scroll-margin-top:3rem}
.head{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:.4rem}
h2{font-family:var(--display);font-weight:700;font-size:clamp(1.7rem,4vw,2.4rem);line-height:1.05;letter-spacing:-.025em;margin:0;text-wrap:balance}
.head .n{font-family:var(--mono);font-size:.78rem;color:var(--dim)}
.head .n b{color:var(--skill);font-weight:600}
.sub{color:var(--dim);margin:0 0 1.2rem;max-width:68ch}

/* A pane: the command line, then the output. Wide output scrolls inside the pane. */
.term{background:var(--panel);border:1px solid var(--line);border-radius:10px;font-family:var(--mono);font-size:.8rem;line-height:1.7;min-width:0}
.cmd{display:flex;align-items:center;gap:.2ch;flex-wrap:wrap;padding:.5rem .9rem;border-bottom:1px solid var(--line);color:var(--ink)}
.cmd .hint{margin-left:auto;color:var(--dim)}
.cmd .file{color:var(--routine)}
.scroll{overflow-x:auto}
pre{margin:0;font:inherit}
.out{padding:.7rem .9rem;white-space:pre}
.com{color:var(--dim)}.kw{color:var(--mod)}.fn{color:var(--skill)}.str{color:var(--script)}.num{color:var(--routine)}.dir{color:var(--ink);font-weight:600}
.k-skill{--k:var(--skill)}.k-mod{--k:var(--mod)}.k-routine{--k:var(--routine)}.k-script{--k:var(--script)}
.kc{color:var(--k);font-weight:600}
/* The groups of the graph: a routine, the six layers of the skills, a mod, a script. A layer color wins over the kind color. */
.g-routine{--k:var(--routine)}.g-mod{--k:var(--mod)}.g-script{--k:var(--script)}.g-l0{--k:var(--dim)}.g-l1{--k:var(--l1)}.g-l2{--k:var(--l2)}.g-l3{--k:var(--l3)}.g-l4{--k:var(--l4)}.g-l5{--k:var(--l5)}.g-l9{--k:var(--l9)}

/* The flows as code. The line number is a CSS counter. The lit line is the program counter. */
.flows{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,470px),1fr));gap:.6rem}
.code{display:inline-block;min-width:100%;padding:.5rem 0;counter-reset:ln;white-space:pre}
.ln{display:block;padding-right:1rem;border-left:2px solid transparent}
.ln::before{counter-increment:ln;content:counter(ln);display:inline-block;width:2.2rem;margin-right:1rem;text-align:right;color:var(--dim);opacity:.55}
.ln.st{animation:pc calc(var(--n)*.8s) steps(1) infinite;animation-delay:calc(var(--i)*.8s)}
@keyframes pc{0%{background:color-mix(in srgb,var(--skill) 16%,transparent);border-left-color:var(--skill)}calc(100%/var(--n)),100%{background:transparent;border-left-color:transparent}}

/* The log of the day. With no script a line shows its days. The script adds: past, the next run with the time left, later, not today. */
ul.logs{list-style:none;margin:0;padding:.5rem 0}
.log{display:grid;grid-template-columns:6ch 23ch 14ch minmax(0,1fr);gap:0 2ch;padding:.1rem .9rem;border-left:2px solid transparent}
.lt{color:var(--routine);font-variant-numeric:tabular-nums}
.cn{color:var(--ink);font-weight:600;overflow-wrap:anywhere}
.st{color:var(--dim);white-space:nowrap}
.log.past{opacity:.5}
.log.off{opacity:.3}
.log.later .st{color:var(--ink)}
.log.next{background:color-mix(in srgb,var(--skill) 12%,transparent);border-left-color:var(--skill);animation:wait 2.4s ease-in-out infinite}
.log.next .cn,.log.next .st{color:var(--skill)}
.log.next .st{font-weight:600}
@keyframes wait{50%{background:color-mix(in srgb,var(--skill) 5%,transparent)}}
.tail{padding:0 .9rem .6rem;color:var(--dim)}
@media (max-width:700px){.log{grid-template-columns:6ch minmax(0,1fr) auto}.log .com{grid-column:2/-1}}

/* The filters of the graph: a flag for each kind of part. A flag that is off has a line through it. */
.flags{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem 1.8ch;padding:.45rem .9rem;border-bottom:1px solid var(--line)}
.flags button{font:inherit;font-weight:600;color:var(--k,var(--ink));background:none;border:0;padding:0;cursor:pointer}
.flags button[aria-pressed="false"]{color:var(--dim);font-weight:400;text-decoration:line-through}
.flags button:focus-visible{outline:2px solid var(--skill);outline-offset:2px}
.flags .com{margin-left:auto}
/* The call graph as a UML component diagram. At rest it shows the calls between the skills and from the routines.
   The arrows to the mods and the scripts, and the hints, show for the chosen part only. */
.deps{display:block}
.deps .scroll{padding:.7rem .5rem .4rem}
figure{margin:0}
.graph{display:block;width:100%;min-width:900px;height:auto}
.graph .pk rect{fill:color-mix(in srgb,var(--k) 5%,var(--panel));stroke:color-mix(in srgb,var(--k) 55%,var(--line));stroke-width:1}
.graph .pk text{font-family:var(--mono);font-size:10.5px;fill:var(--k)}
.graph .ed{fill:none;stroke-width:1.2;opacity:.42}
.graph .ed.use{stroke-dasharray:5 3;opacity:0}
.graph .ed.hint{stroke-dasharray:1 5;opacity:0}
.graph .nd{cursor:pointer;outline:none}
.graph .nd .box{fill:var(--bg);stroke:var(--k);stroke-width:1.1}
.graph .nd .lug{fill:var(--bg);stroke:var(--k);stroke-width:1}
.graph .nd text{font-family:var(--mono);font-size:11px;fill:var(--ink)}
.graph .nd:hover .box,.graph .nd:focus-visible .box{stroke-width:2.2}
.graph.sel .ed{opacity:.05}
.graph.sel .ed.use,.graph.sel .ed.hint{opacity:0}
.graph.sel .ed.on{opacity:1;stroke-width:1.9}
.graph.sel .ed.on:not(.use):not(.hint){stroke-dasharray:6 4;animation:run .9s linear infinite}
.graph.sel .ed.hint.on{opacity:.6;stroke-width:1.2}
.graph.sel .nd{opacity:.3}
.graph.sel .nd.on{opacity:1}
.graph.sel .nd.me .box{fill:color-mix(in srgb,var(--k) 26%,var(--bg));stroke-width:2.4}
figcaption{display:flex;flex-wrap:wrap;gap:.2rem 2.2ch;padding:.2rem .5rem .7rem;color:var(--dim)}
figcaption svg{width:34px;height:10px;vertical-align:middle;margin-right:.8ch}
figcaption line{stroke:var(--ink);stroke-width:1.4}
@keyframes run{to{stroke-dashoffset:-18}}
.s-routine{stroke:var(--routine)}.s-mod{stroke:var(--mod)}.s-script{stroke:var(--script)}.s-l0{stroke:var(--dim)}.s-l1{stroke:var(--l1)}.s-l2{stroke:var(--l2)}.s-l3{stroke:var(--l3)}.s-l4{stroke:var(--l4)}.s-l5{stroke:var(--l5)}.s-l9{stroke:var(--l9)}
.man{position:sticky;bottom:0;z-index:2;max-height:30vh;overflow:auto;padding:.8rem 1rem 1rem;display:flex;flex-direction:column;gap:.1rem;min-width:0;background:var(--raised);border-top:1px solid var(--line);border-radius:0 0 10px 10px}
.man h4{font:inherit;font-weight:600;color:var(--dim);margin:.7rem 0 .1rem;letter-spacing:.06em}
.man h4:first-child{margin-top:0}
.man p{margin:0 0 0 2ch;color:var(--ink);overflow-wrap:anywhere}
.man p .kc{font-size:1.05em}
.man .list{margin:0 0 0 2ch;display:flex;flex-wrap:wrap;gap:.1rem 1.6ch}
.man button{font:inherit;font-weight:600;color:var(--k);background:none;border:0;padding:0;cursor:pointer;text-align:left}
.man button:hover,.man button:focus-visible{text-decoration:underline;outline:none}
.man .nil{color:var(--dim)}


/* The listings: a name, then what it does as a comment. */
.find{flex:1 1 12ch;min-width:10ch;max-width:30ch;background:transparent;border:0;border-bottom:1px dashed var(--dim);color:var(--ink);font:inherit;padding:0 .3ch;margin:0 .6ch}
.find::placeholder{color:var(--dim)}
ul.rows{list-style:none;margin:0;padding:.4rem 0}
.item{display:grid;grid-template-columns:25ch minmax(0,1fr);gap:0 2ch;padding:.12rem .9rem}
.item:hover{background:var(--raised)}
.item[role="button"],.log[role="button"]{cursor:pointer}
.item[role="button"]:focus-visible,.log[role="button"]:focus-visible{outline:2px solid var(--skill);outline-offset:-2px;background:var(--raised)}
.hintline{margin:.2rem .9rem .5rem;color:var(--dim)}
.scrim{position:fixed;inset:0;z-index:30;background:rgba(5,8,25,.55)}
.dr{position:fixed;top:0;right:0;bottom:0;z-index:31;width:min(600px,100%);overflow:auto;background:var(--panel);border-left:1px solid var(--line);box-shadow:-18px 0 40px rgba(0,0,0,.35)}
.drin{padding:calc(env(safe-area-inset-top,0px) + 1rem) 1.2rem 2.5rem;display:flex;flex-direction:column;gap:.15rem;min-width:0}
.drin h3{font:inherit;font-size:1.25em;font-weight:700;margin:0;overflow-wrap:anywhere}
.drin h4{font:inherit;font-weight:600;color:var(--dim);margin:1rem 0 .2rem;letter-spacing:.06em}
.drin p,.drin pre{margin:0;color:var(--ink);overflow-wrap:anywhere;white-space:pre-wrap;font:inherit}
.drin .top{display:flex;justify-content:space-between;align-items:flex-start;gap:1ch}
.drin .x{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:6px;padding:.25rem .7rem;cursor:pointer}
.drin .x:focus-visible,.drin .nav button:focus-visible{outline:2px solid var(--skill);outline-offset:2px}
.drin dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.1rem 2ch;margin:0}
.drin dt{color:var(--dim)} .drin dd{margin:0;overflow-wrap:anywhere}
.drin ul{margin:0;padding-left:2ch}
.drin li{margin:.1rem 0}
.drin .nav{display:flex;flex-wrap:wrap;gap:.1rem 1.6ch}
.drin .nav button{font:inherit;font-weight:600;color:var(--k);background:none;border:0;padding:0;cursor:pointer}
.drin .nav button:hover{text-decoration:underline}
.drin code{background:var(--raised);padding:.05rem .4ch;border-radius:4px;overflow-wrap:anywhere}
.drin .nil{color:var(--dim)}
.nm{color:var(--k);font-weight:600;overflow-wrap:anywhere}
.k-skill .nm::before{content:"/";opacity:.6}
.k-skill .item[class*="g-l"] .nm{color:var(--k)}
.nm em{font-style:normal;font-weight:400;color:var(--dim)}
.nm em::before{content:"@"}
.co{color:var(--routine);font-weight:400;margin-left:1ch}
.ds{color:var(--dim)}
.ds::before{content:"# ";opacity:.6}
.none{color:var(--dim);margin:0;padding:.4rem .9rem}
@media (max-width:620px){.item{grid-template-columns:minmax(0,1fr);padding-block:.35rem}}
/* A listing comes in line by line when it scrolls into view. With no script, each line is there from the start. */
.grid.in .item,.grid.in .log{animation:rise .4s cubic-bezier(.2,.7,.2,1) backwards;animation-delay:calc(var(--i)*28ms)}
@keyframes rise{from{opacity:0;transform:translateX(-10px)}}

.tablewrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:640px;font-family:var(--body);font-size:.88rem;line-height:1.5}
td,th{text-align:left;padding:.6rem .9rem;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
th{font-family:var(--mono);font-size:.74rem;color:var(--dim);font-weight:500}
td{color:var(--dim)}
td.kind{font-family:var(--mono);font-weight:600;font-size:.84rem;color:var(--k,var(--ink));white-space:nowrap}
.rule{margin:1.2rem 0 0;font-family:var(--display);font-weight:500;font-size:clamp(1.15rem,2.6vw,1.5rem);line-height:1.3;letter-spacing:-.01em;max-width:32ch;text-wrap:balance}
.rule b:nth-of-type(1){color:var(--skill)}.rule b:nth-of-type(2){color:var(--mod)}.rule b:nth-of-type(3){color:var(--routine)}
footer{margin-top:3.4rem;color:var(--dim);font-family:var(--mono);font-size:.76rem}
@media (prefers-reduced-motion:reduce){.cur,.ln.st,.log.next,.grid.in .item,.grid.in .log,.graph.sel .ed.on:not(.use):not(.hint){animation:none}}
</style>
<div class="wrap">
<header>
<p class="eyebrow"><b>$</b>setup-map --state @@DATE@@<i class="cur"></i></p>
<h1>Setup Map</h1>
<p class="lede">Everything in the Claude Code config of this computer, and the <b>@@N_FLOWS@@ flows</b> that tie the parts together. Each section is a command and its output. The same color marks a kind of part in every section.</p>
<div class="stats">
<div class="stat"><b>@@N_SKILLS@@</b><span>skills</span></div>
<div class="stat"><b>@@N_MODS@@</b><span>mods</span></div>
<div class="stat"><b>@@N_ROUT@@</b><span>routines</span></div>
<div class="stat"><b>@@N_EXTRA@@</b><span>scripts and agents</span></div>
<div class="stat"><b>@@N_FLOWS@@</b><span>flows</span></div>
<div class="stat"><b>@@N_RULES@@</b><span>safeguards</span></div>
</div>
</header>
<nav aria-label="Sections"><a href="#fit">tree</a><a href="#kinds">kinds</a><a href="#flows">flows</a><a href="#routines">log</a><a href="#graph-s">graph</a><a href="#skills">skills</a><a href="#mods">mods</a><a href="#scripts">scripts</a><a href="#rules">guards</a></nav>

<section id="fit">
<div class="head"><h2>How it fits</h2></div>
<p class="sub">Four kinds of part sit in one folder. Parts marked <code>[company]</code> know one product. All others work in any project.</p>
<div class="term"><div class="cmd"><b>$</b>tree -L 1 ~/.claude</div><div class="scroll"><pre class="out">@@TREE@@</pre></div></div>
</section>

<section id="kinds">
<div class="head"><h2>What is what</h2></div>
<p class="sub">Six kinds of part. They differ in who starts them and in what they can force.</p>
<div class="term"><div class="cmd"><b>$</b>cat KINDS.md</div><div class="tablewrap"><table><thead><tr><th>kind</th><th>what it is</th><th>who starts it</th><th>can it force something?</th><th>example</th></tr></thead><tbody>
<tr><td class="kind k-skill">Skill</td><td>A text file of steps. Claude reads it and follows it.</td><td>You, with a slash command, or the skill router when your words match.</td><td>No. It is advice. Claude can skip a step.</td><td><code>/merge-when-green</code></td></tr>
<tr><td class="kind k-mod">Mod</td><td>Code that runs inside the app. It hooks events: a prompt, a tool call, a new session, the screen.</td><td>The app, at each event. Nobody asks Claude.</td><td>Yes. It can block a tool call, change a prompt, draw a pane, start a turn.</td><td><code>ci-watch</code> blocks polling loops</td></tr>
<tr><td class="kind k-routine">Routine</td><td>A prompt that runs on a schedule, with nobody watching. It is a scheduled task.</td><td>The clock, or a manual run with <code>/autonomy run</code>.</td><td>Only what its rules and the kill switch allow. It stops on doubt.</td><td><code>morning-prep</code> at 07:30</td></tr>
<tr><td class="kind k-script">Script</td><td>A shell file that does one exact job with no thinking.</td><td>A skill, a routine or you.</td><td>Yes, in its own job only.</td><td><code>claims.sh</code> (one owner for a ticket)</td></tr>
<tr><td class="kind">Agent</td><td>A helper session for one part of a task, with its own model and effort.</td><td>A skill or Claude, in the background.</td><td>No. It reports back. Claude checks the result.</td><td>A reviewer of a sub-branch</td></tr>
<tr><td class="kind">Profile</td><td>A private layer on top of the public core. It holds company and product rules.</td><td>The installer. It links the files into <code>~/.claude</code>.</td><td>Sets the rules that all other parts follow.</td><td>Product skills and rules</td></tr>
</tbody></table></div></div>
<p class="rule">Use a <b>skill</b> for a procedure, a <b>mod</b> for a rule that must always hold, and a <b>routine</b> for work that must happen without you.</p>
</section>

<section id="flows">
<div class="head"><h2>The flows</h2><span class="n">@@N_FLOWS@@ loops</span></div>
<p class="sub">Each flow is a loop. It runs while the kill switch is off, and a person is asked only at a gate. The lit line is the step that the loop is at.</p>
<div class="flows">
@@FLOWS@@
</div>
</section>

<section id="routines">
<div class="head"><h2>The day of the loops</h2><span class="n" id="nextrun">@@N_ROUT@@ routines</span></div>
<p class="sub">Each scheduled run of the day, in local time. A time that is past is dim. The log does not know if that run was successful: it reads only the schedule.</p>
<div class="term"><div class="cmd"><b>$</b>tail -f ~/.claude/loops.log<span class="hint" id="clock"></span></div>
<ul class="logs grid">
@@CRON@@
</ul>
<div class="tail"><i class="cur"></i></div></div>
</section>

<section id="graph-s">
<div class="head"><h2>How the parts connect</h2><span class="n">@@N_EDGES@@ calls</span></div>
<p class="sub">The skills are in layers, and a skill calls only a skill of its own layer or of a layer below it. Thus each call goes down the list. One color marks one layer.</p>
<div class="term" style="margin-bottom:.6rem"><div class="cmd"><b>$</b>cat ~/.claude/layers.conf</div>
<ul class="rows">
@@LAYERS@@
</ul></div>
<p class="sub">The diagram is a UML component diagram. A package is a layer, a box is a part, and an arrow is one call, in the color of the part that makes it. The layers go down the page, so a call between two layers points down. Select a part to see what it does, what it calls and what calls it. To remove parts, type a part of their name after <code>grep -v</code> (some words with a space between them remove more), or set a flag to off.</p>
<div class="term"><label class="cmd" for="f2"><b>$</b>deps --uml | grep -v<input class="find" id="f2" type="search" placeholder="text" aria-label="Hide the parts whose name has this text"></label>
<div class="flags" id="flags" role="group" aria-label="Kinds of part in the graph">
@@FLAGS@@<button type="button" data-f="company" aria-pressed="true">--company</button>
<span class="com" id="gcount"></span></div>
<div class="deps">
<figure><div class="scroll">
@@GRAPH@@
</div>
<figcaption><span><svg viewBox="0 0 34 10" aria-hidden="true"><line x1="0" y1="5" x2="34" y2="5"/></svg>calls</span><span><svg viewBox="0 0 34 10" aria-hidden="true"><line x1="0" y1="5" x2="34" y2="5" stroke-dasharray="5 3"/></svg>uses a mod or a script (shown for the chosen part)</span><span><svg viewBox="0 0 34 10" aria-hidden="true"><line x1="0" y1="5" x2="34" y2="5" stroke-dasharray="1 5"/></svg>names as a next step (shown for the chosen part)</span></figcaption></figure>
<div class="man" id="man" aria-live="polite"><h4>NAME</h4><p class="nil">Select a part in the graph.</p></div>
</div></div>
<script type="application/json" id="gdata">@@GDATA@@</script>
</section>

<section id="skills">
<div class="head"><h2>Skills</h2><span class="n">@@N_SKILLS@@ skills</span></div>
<p class="sub">Typed as a slash command, or picked by the skill router from your words. The search also reads the mods and the scripts.</p>
<p class="hintline"># Click a row for the full text, the file, and what it calls. Esc closes.</p>
<div class="term"><label class="cmd" for="f1"><b>$</b>ls ~/.claude/skills | grep -i<input class="find" id="f1" type="search" placeholder="text" aria-label="Find a skill, a mod or a script"></label>
<p class="none" id="none" hidden># no line has that text</p>
<ul class="rows grid k-skill">
@@SKILLS@@
</ul></div>
</section>

<section id="mods">
<div class="head"><h2>Mods</h2><span class="n">@@N_MODS@@ mods</span></div>
<p class="sub">Small plugins that change the app: panes, themes, hooks on tool calls. A change to one shows after <code>/reload-plugins</code>.</p>
<div class="term"><div class="cmd"><b>$</b>claude plugin list</div>
<ul class="rows grid k-mod">
@@MODS@@
</ul></div>
</section>

<section id="scripts">
<div class="head"><h2>Scripts and agents</h2><span class="n">@@N_EXTRA@@ helpers</span></div>
<p class="sub">Shell files that do one exact job, and the helper agents. Skills and routines call them.</p>
<div class="term"><div class="cmd"><b>$</b>ls ~/.claude/*.sh ~/.claude/agents</div>
<ul class="rows grid k-script">
@@EXTRAS@@
</ul></div>
</section>

<section id="rules">
<div class="head"><h2>Safeguards</h2><span class="n">@@N_RULES@@ rules</span></div>
<p class="sub">What keeps the config safe to change often.</p>
<div class="term"><div class="cmd"><b>$</b>cat ~/.claude/guards</div>
<ul class="rows k-script">
@@RULES@@
</ul></div>
</section>
<div class="scrim" id="scrim" hidden></div>
<aside class="dr" id="dr" role="dialog" aria-modal="true" aria-label="Details" hidden><div class="drin" id="drin"></div></aside>
<script type="application/json" id="ddata">@@DDATA@@</script>
<footer># @@FOOTER@@</footer>
</div>
<script>
(function(){
  var f=document.getElementById('f1'),none=document.getElementById('none');
  if(f)f.addEventListener('input',function(){
    var q=f.value.trim().toLowerCase(),n=0;
    document.querySelectorAll('ul.grid .item').forEach(function(el){var off=q!==''&&(el.getAttribute('data-k')||'').indexOf(q)<0;el.hidden=off;if(!off)n++});
    if(none)none.hidden=n>0;
  });
  // The log on the real clock: each line is past, next (with the time left), later, or not today.
  var runs=[].slice.call(document.querySelectorAll('.log')),nr=document.getElementById('nextrun'),clock=document.getElementById('clock');
  function runsOn(f,day){if(f==='*')return true;if(f==='1-5')return day>=1&&day<=5;if(/^[0-7]$/.test(f))return(+f%7)===day;return true}
  function left(min){var h=Math.floor(min/60),m=min%60;return 'in '+(h?h+'h ':'')+m+'m'}
  function two(n){return('0'+n).slice(-2)}
  function tick(){
    var d=new Date(),m=d.getHours()*60+d.getMinutes(),day=d.getDay(),best=null,off=0;
    for(;off<8&&!best;off++)runs.forEach(function(r){var rm=+r.getAttribute('data-m');
      if(runsOn(r.getAttribute('data-d'),(day+off)%7)&&(off>0||rm>m)&&(!best||rm<+best.getAttribute('data-m')))best=r});
    off--;
    runs.forEach(function(r){
      var rm=+r.getAttribute('data-m'),st=r.querySelector('.st'),today=runsOn(r.getAttribute('data-d'),day),state;
      if(r===best)state='next';else if(!today)state='off';else if(rm<=m)state='past';else state='later';
      r.className='log '+state;
      st.textContent=state==='off'?'not today':state==='past'?'past':state==='later'?'later':(off===0?left(rm-m):off===1?'tomorrow':'in '+off+' days');
    });
    if(clock)clock.textContent='now '+two(d.getHours())+':'+two(d.getMinutes());
    if(best&&nr){var bm=+best.getAttribute('data-m');nr.textContent='next: ';var b=document.createElement('b');b.textContent=best.getAttribute('data-n');nr.appendChild(b);
      nr.appendChild(document.createTextNode(' at '+two(Math.floor(bm/60))+':'+two(bm%60)+(off===0?'':off===1?' tomorrow':' in '+off+' days')))}
  }
  tick();setInterval(tick,30000);
  // The call graph: one part is chosen. Its arcs and the parts at the other end of them are lit, and the man page says what it does.
  var G=null,GN=@@GNAMES@@,svg=document.getElementById('graph'),man=document.getElementById('man');
  try{G=JSON.parse(document.getElementById('gdata').textContent)}catch(x){}
  function add(tag,cls,text,to){var el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;to.appendChild(el);return el}

  // The details: a click on a row, a log line or a part in the graph opens one panel with the facts of that part.
  var DD={},dr=document.getElementById('dr'),drin=document.getElementById('drin'),scrim=document.getElementById('scrim'),opener=null;
  try{DD=JSON.parse(document.getElementById('ddata').textContent)}catch(x){}
  function list(title,items,fn){if(!items||!items.length)return;add('h4','',title,drin);var u=add('ul','',null,drin);items.forEach(function(s){var li=add('li','',null,u);if(fn)fn(li,s);else li.textContent=s})}
  function links(title,ids){
    ids=(ids||[]).filter(function(i){return DD[i]});if(!ids.length)return;
    add('h4','',title,drin);var box=add('div','nav',null,drin);
    ids.forEach(function(i){var b=add('button','g-'+DD[i].g,i,box);b.type='button';b.addEventListener('click',function(){openD(i,true)})});
  }
  function openD(id,keep){
    var d=DD[id];if(!d||!dr)return;
    if(!keep)opener=document.activeElement;
    drin.textContent='';
    var top=add('div','top',null,drin),h=add('h3','',null,top);add('span','kc g-'+d.g,id,h);
    var x=add('button','x','Close',top);x.type='button';x.addEventListener('click',closeD);
    add('p','nil',(GN&&GN[d.g])||d.k,drin);
    if(d.text){add('h4','','WHAT IT DOES',drin);add('p','',d.text,drin)}
    if(d.rows.length){add('h4','','FACTS',drin);var dl=add('dl','',null,drin);d.rows.forEach(function(r){add('dt','',r[0],dl);add('dd','',r[1],dl)})}
    list(d.secs_title||'SECTIONS',d.secs);
    list('REFERENCE FILES',d.refs,function(li,s){add('code','',s,li)});
    links('CALLS',d.calls);links('CALLED BY',d.by);links('NAMES AS A NEXT STEP',d.hints);
    if(d.path){add('h4','','FILE',drin);var p=add('p','',null,drin);add('code','',d.path,p)}
    dr.hidden=false;scrim.hidden=false;dr.scrollTop=0;x.focus();
  }
  function closeD(){if(!dr||dr.hidden)return;dr.hidden=true;scrim.hidden=true;if(opener&&opener.focus)try{opener.focus()}catch(x){};opener=null}
  if(scrim)scrim.addEventListener('click',closeD);
  document.addEventListener('keydown',function(ev){if(ev.key==='Escape')closeD()});
  function bindRows(sel,key){[].forEach.call(document.querySelectorAll(sel),function(el){
    var id=el.getAttribute(key);if(!DD[id])return;
    el.addEventListener('click',function(){openD(id)});
    el.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();openD(id)}});
  })}
  bindRows('.item[data-id]','data-id');bindRows('.log[data-n]','data-n');
  function names(title,list){
    add('h4','',title,man);
    if(!list.length){add('p','nil','none',man);return}
    var box=add('div','list',null,man);
    list.forEach(function(id){var b=add('button','g-'+G.n[id][0],id,box);b.type='button';b.addEventListener('click',function(){pick(id)})});
  }
  var vis={},cur=null,off={},f2=document.getElementById('f2'),flags=document.getElementById('flags'),gcount=document.getElementById('gcount'),nds=[],eds=[];
  function pick(id){
    if(!G||!svg||!G.n[id]||!vis[id])return;
    cur=id;var out=[],inn=[];
    var hint=[];
    G.e.forEach(function(ed){if(!vis[ed[0]]||!vis[ed[1]])return;if(ed[2]==='h'){if(ed[0]===id)hint.push(ed[1]);return}if(ed[0]===id)out.push(ed[1]);if(ed[1]===id)inn.push(ed[0])});
    svg.classList.add('sel');
    eds.forEach(function(p){p.classList.toggle('on',p.getAttribute('data-s')===id||p.getAttribute('data-t')===id)});
    nds.forEach(function(n){var k=n.getAttribute('data-id');n.classList.toggle('me',k===id);n.classList.toggle('on',k===id||out.indexOf(k)>=0||inn.indexOf(k)>=0)});
    man.textContent='';
    add('h4','','NAME',man);var p=add('p','',null,man);add('b','kc g-'+G.n[id][0],id,p);add('span','com','  ('+(GN[G.n[id][0]]||G.n[id][0])+')',p);
    add('h4','','WHAT IT DOES',man);add('p','',G.n[id][1]||'No description.',man);
    if(DD[id]){var mb=add('button','',null,man);mb.type='button';mb.textContent='Full details →';mb.style.margin='.3rem 0 0 2ch';mb.addEventListener('click',function(){openD(id)})}
    names('CALLS',out);names('CALLED BY',inn);if(hint.length)names('NAMES AS A NEXT STEP',hint);
  }
  // The part with the most calls among the parts that stay: a skill first, else any part.
  function busiest(){
    var most={},top=null,any=null;
    G.e.forEach(function(ed){if(ed[2]==='c'&&vis[ed[0]]&&vis[ed[1]])most[ed[0]]=(most[ed[0]]||0)+1});
    Object.keys(most).forEach(function(k){if(!any||most[k]>most[any])any=k;if(G.n[k][0].charAt(0)==='l'&&(!top||most[k]>most[top]))top=k});
    return top||any||Object.keys(vis)[0]||null;
  }
  // Hide the parts that the filters remove, and each arrow that has lost an end. The other parts keep their places.
  function layout(){
    var terms=(f2?f2.value:'').toLowerCase().split(/[\s,]+/).filter(Boolean),calls=0,parts=0;
    vis={};
    nds.forEach(function(n){
      var id=n.getAttribute('data-id'),d=G.n[id],hide=!!off[d[0]]||(d[2]&&off.company)||terms.some(function(t){return id.toLowerCase().indexOf(t)>=0});
      n.style.display=hide?'none':'';
      if(!hide){vis[id]=1;parts++}
    });
    eds.forEach(function(p){
      var ok=vis[p.getAttribute('data-s')]&&vis[p.getAttribute('data-t')];
      p.style.display=ok?'':'none';if(ok&&p.getAttribute('data-y')==='c')calls++;
    });
    if(gcount)gcount.textContent='# '+parts+' parts, '+calls+' calls';
    if(cur&&vis[cur])pick(cur);else{var t=busiest();if(t)pick(t);else{svg.classList.remove('sel');man.textContent='';add('h4','','NAME',man);add('p','nil','No part is left. Remove a filter.',man)}}
    try{localStorage.setItem('setup-map-graph2',JSON.stringify({off:off,text:f2?f2.value:''}))}catch(x){}
  }
  if(G&&svg){
    nds=[].slice.call(svg.querySelectorAll('.nd'));eds=[].slice.call(svg.querySelectorAll('.ed'));
    nds.forEach(function(n){var id=n.getAttribute('data-id');
      n.addEventListener('click',function(){pick(id)});n.addEventListener('mouseenter',function(){pick(id)});
      n.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick(id)}})});
    try{var saved=JSON.parse(localStorage.getItem('setup-map-graph2')||'null');if(saved){off=saved.off||{};if(f2&&typeof saved.text==='string')f2.value=saved.text}}catch(x){off={}}
    if(flags)[].forEach.call(flags.querySelectorAll('button'),function(b){var k=b.getAttribute('data-f');
      b.setAttribute('aria-pressed',off[k]?'false':'true');
      b.addEventListener('click',function(){off[k]=!off[k];b.setAttribute('aria-pressed',off[k]?'false':'true');layout()})});
    if(f2)f2.addEventListener('input',layout);
    layout();
  }
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){en.target.classList.add('in');io.unobserve(en.target)}})},{rootMargin:'0px 0px -8% 0px'});
    document.querySelectorAll('ul.grid').forEach(function(g){[].forEach.call(g.children,function(el,i){el.style.setProperty('--i',i)});io.observe(g)});
  }
})();
</script>
"""
import datetime
for k, v in (('N_SKILLS', N_SKILLS), ('N_MODS', N_MODS), ('N_ROUT', N_ROUT), ('N_EXTRA', N_EXTRA), ('N_RULES', len(rules)), ('N_FLOWS', len(flows)),
             ('DATE', datetime.date.today().isoformat()), ('TREE', tree_html), ('GRAPH', graph_html), ('GDATA', graph_data), ('DDATA', details_json), ('N_EDGES', N_EDGES), ('LAYERS', layers_html), ('FLAGS', flags_html), ('GNAMES', group_names), ('FLOWS', flows_html), ('CRON', cron_html),
             ('SKILLS', skills_html), ('MODS', mods_html), ('EXTRAS', extras_html), ('RULES', rules_html), ('FOOTER', footer_html)):
    page = page.replace('@@%s@@' % k, str(v))
open(OUT, 'w', encoding='utf-8').write(page)
PY_END
echo "$out"
