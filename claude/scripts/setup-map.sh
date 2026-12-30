#!/usr/bin/env bash
# setup-map.sh: build the Setup Map, one HTML page of the skills, mods, routines, scripts and flows.
# Usage: setup-map.sh [output.html]   prints the path of the file it wrote.
# The facts come from this repo and the recorded profile, so each run is current. It changes nothing else.
# The routine `weekly-setup` (part 4) runs this and publishes the page as an artifact.
# Environment: SETUP_MAP_CORE (the repo), SETUP_MAP_PROFILE (the profile folder; the default is none, so the page holds the core alone), SETUP_MAP_OUT (default output).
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
[ -d "$profile" ] || profile=""
out="${1:-${SETUP_MAP_OUT:-$D/setup-map.html}}"
mkdir -p "$(dirname "$out")"
command -v python3 >/dev/null || { echo "setup-map: python3 is needed" >&2; exit 2; }
SM_CORE="$core" SM_PROFILE="$profile" SM_OUT="$out" python3 -X utf8 -I - <<'PY_END'
import html, os
e = html.escape
OUT = os.environ['SM_OUT']

flows = [
 ("From the board",[("tag ready","you, on the ticket"),("cloud project","one thread for each ticket, one PR"),("local test","only if the ticket needs it"),("merge","on green CI"),("done","the result and the evidence on the ticket"),("answer:","you reply to a question on the ticket")]),
 ("Start the day",[("/start-work","you, by hand"),("config sync","pull + install when clean"),("inbox + plan","tickets, ranked"),("/paralel","starts the free tickets")]),
 ("Do the work",[("claim","one owner for each ticket, in all sessions"),("lane","one session for each ticket"),("agents","sub-branches, a reviewer each"),("ci-watch","fix red CI, up to 40 tries"),("merge","on green, by one rule"),("needs you","a decision record, never a wait")]),
 ("After the merge",[("deploy watch","the run of the merge commit"),("verify","staging, with evidence"),("ticket-closer","close the ticket"),("cleanup","worktree and branch, at once")]),
 ("Keep it clean",[("12:00","sweep: repair stale PRs"),("Thu 03:00","config-loop: pull, install, audit"),("02:30","nightly-cleanup"),("19:00","repo-sync: the repo to this computer"),("Monday","audit and releases digest")]),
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
    days = {'*': 'daily', '1-5': 'Mon–Fri', '1': 'Monday', '2': 'Tuesday', '3': 'Wednesday', '4': 'Thursday', '5': 'Friday', '6': 'Saturday', '0': 'Sunday'}.get(dow, 'on days ' + dow)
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
    what = first_sentence(f.get('description', ''), 130)
    if os.path.basename(p).startswith('project-'):
        what = 'Template, one task for each project. ' + what
    routines.append((min(mins) if mins else 9999, crons, f.get('name', os.path.basename(p)[:-3]), what))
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
# Only what is really in ~/.claude. Mods are not a folder there: they install as plugins.
N_SCRIPTS = len(glob.glob(CORE + '/claude/scripts/*.sh'))
N_AGENTS = len(glob.glob(CORE + '/claude/agents/*.md'))
def row(branch, label, css, count, what):
    name = '<b class="kc %s">%s</b>' % (css, e(label)) if css else e(label)
    num = '<span class="num">%3d</span>' % count if count is not None else '   '
    return '%s %s%s%s   <span class="com"># %s</span>' % (branch, name, ' ' * (16 - len(label)), num, e(what))
tree = ['<span class="dir">~/.claude</span>',
        row('├──', 'CLAUDE.md', '', None, 'the rules that all parts follow'),
        row('├──', 'settings.json', '', None, 'permissions, plugins, model'),
        row('├──', 'skills/', 'k-skill', N_SKILLS, 'text files of steps, typed as a slash command'),
        row('├──', 'routines/', 'k-routine', N_ROUT, 'prompts on a schedule, nobody watches'),
        row('├──', '*.sh', 'k-script', N_SCRIPTS, 'exact jobs: memory, merge, ticket claims'),
        row('├──', 'agents/', 'k-script', N_AGENTS, 'a session with one job, for reviews'),
        row('├──', 'plugins/', 'k-mod', N_MODS, 'mods: code inside the app (panes, themes, hooks)'),
        row('├──', 'output-styles/', '', None, 'the format of each answer'),
        row('└──', 'claims/', '', None, 'one owner for a ticket')]
tree.append('')
tree.append('<span class="com"># A profile adds profile.md and its own skills. autonomy.off is there only while the kill switch is on.</span>')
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
# A script or a mod calls a script when its code names it. A comment line is not code.
def code_of(paths): return "\n".join(l for l in read_all(paths).split("\n") if not re.match(r'\s*(#|//|\*|/\*)', l))
for q in glob.glob(CORE + '/claude/scripts/*.sh'):
    if os.path.basename(q) != 'setup-map.sh': sources[os.path.basename(q)] = code_of([q])   # this script names parts in the text of the page
for root in (CORE + '/mods', PROF + '/mods'):
    for q in glob.glob(root + '/*/.claude-plugin/plugin.json'):
        d = os.path.dirname(os.path.dirname(q))
        sources.setdefault(json.load(open(q))['name'], code_of(sorted(glob.glob(d + '/hooks/*.ts*'))))
def script_ref(n): return re.compile(r'(?<![\w-])' + re.escape(n) + r'(?![\w-])') if n.endswith('.sh') else mod_ref(n)
edges = {}   # (from, to) -> 'c' for a call, 'h' for a hint
for src, text in sources.items():
    if src not in kind_of: continue
    for n, k in kind_of.items():
        if n == src or (kind_of[src] in ('mod', 'script') and k != 'script'): continue
        if k == 'skill' and kind_of[src] == 'skill':
            if n in declared.get(src, []): edges[(src, n)] = 'c'
            elif skill_ref(n).search(text): edges[(src, n)] = 'h'
            continue
        hit = (k == 'skill' and skill_ref(n).search(text)) or (k == 'script' and script_ref(n).search(text)) or (k == 'mod' and mod_ref(n).search(text))
        if hit: edges[(src, n)] = 'c'
ORDER = ['routine'] + ['l%d' % l for l, _, _ in LAYERS] + ['l0', 'mod', 'script']
g_nodes = [n for g in ORDER for n in sorted(kind_of) if group_of(n) == g]
# The picture shows one part at a time: the parts that call it, the part, and the parts that it calls. The script of
# the page draws it. Above it is the index: each part of the setup, one row for each group. A group with no part has no row.
groups = [('routine', 'routines', 'a schedule starts them')] + [('l%d' % l, '%d %s' % (l, name), what) for l, name, what in LAYERS] \
    + [('l0', 'skills', 'in no layer'), ('mod', 'mods', 'code that hooks events of the app'), ('script', 'scripts, agents', 'one exact job for the other parts')]
ix = []
for g, label, what in groups:
    members = [n for n in g_nodes if group_of(n) == g]
    if not members: continue
    pts = ''.join('<button type="button" class="pt" data-id="%s" aria-pressed="false">%s</button>' % (e(n), e(n)) for n in members)
    ix.append('<div class="ixg g-%s" data-g="%s"><b class="ixl" title="%s">%s</b><div class="ixp">%s</div></div>' % (g, g, e(what), e(label), pts))
index_html = "\n".join(ix)
in_graph = sorted([a, b, t] for (a, b), t in edges.items() if a in kind_of and b in kind_of)
graph_data = json.dumps({'n': {n: [group_of(n), about.get(n, ''), 1 if co_of.get(n) else 0] for n in g_nodes}, 'e': in_graph}).replace('</', '<\\/')
N_EDGES = sum(1 for x in in_graph if x[2] == 'c')
group_names = json.dumps({g: ('skill, layer ' + label if g[1:].isdigit() and g != 'l0' else {'routine': 'routine', 'mod': 'mod', 'script': 'script or agent', 'l0': 'skill'}[g]) + ' (%s)' % what for g, label, what in groups})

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

# The skills, in the groups of the graph: one heading for each layer, with its count.
rows_html = []
for lay, name, what in LAYERS + [(None, 'no layer', 'in no layer of layers.conf')]:
    members = [x for x in skills if layer_of.get(x[0]) == lay]
    if not members: continue
    g = 'l%d' % (lay or 0)
    label = name if lay is None else '%s · layer %d' % (name, lay)
    rows_html.append('<li class="sg g-%s"><b>%s (%d)</b><span class="com">%s</span></li>' % (g, e(label), len(members), e(what)))
    rows_html += [item(n, d, 's', '', c).replace('<li class="item', '<li class="item g-%s' % g, 1) for n, d, c in members]
skills_html = "\n".join(rows_html)
# The tools are the skills of layer 5 of layers.conf: one exact job that all layers can use.
tools = [x for x in skills if layer_of.get(x[0]) == 5]
N_TOOLS = len(tools)
tools_html = "\n".join(item(n, d, 's', '', c).replace('<li class="item', '<li class="item g-l5', 1) for n, d, c in tools)

# ---- the picture: every part in a box of its group, top to bottom in the order of a piece of work. Under each box are the
# groups that it calls, with the number of calls. The boxes are links to the details.
PIC = [('routine', 'Routines', 'Prompts that a schedule starts. Nobody watches.'),
       ('l1', 'Intake skills', 'Collect the work and put it in order.'),
       ('l2', 'Dispatch skills', 'Decide which agents do the work, and where.'),
       ('l3', 'Environment skills', 'Make the app run, so that it can be seen.'),
       ('l4', 'Finish skills', 'Merge, deploy, check and ship.'),
       ('l5', 'Tools', 'One exact job, such as a browser or a simulator.'),
       ('l9', 'View skills', 'Show the state. They change nothing.'),
       ('l0', 'Other skills', 'Skills in no layer.'),
       ('script', 'Scripts and agents', 'Shell files and helpers that do the exact work.'),
       ('mod', 'Mods', 'Code inside the app. The app starts it at an event, and it can refuse a call.')]
pic_name = {g: t for g, t, _ in PIC}
def picture():
    kids = []
    for g, title, what in PIC:
        members = [n for n in g_nodes if group_of(n) == g]
        if not members: continue
        to = {}
        for (a, b), t in edges.items():
            if t == 'c' and a in kind_of and b in kind_of and group_of(a) == g and group_of(b) != g: to[group_of(b)] = to.get(group_of(b), 0) + 1
        calls = ''.join('<a class="to g-%s" href="#pic-%s">%s <b>%d</b></a>' % (h, h, e(pic_name[h].lower()), to[h]) for h, _, _ in PIC if h in to)
        chips = ''.join('<button type="button" class="chip" data-id="%s" title="%s">%s</button>' % (e(n), e(about.get(n, '')), e(n)) for n in members)
        kids.append('<div class="box g-%s" id="pic-%s"><div class="bh"><b>%s (%d)</b><span>%s</span></div><div class="bc">%s</div>%s</div>'
                    % (g, g, e(title), len(members), e(what), chips, '<div class="bt"><span>calls →</span>%s</div>' % calls if calls else ''))
    return ''.join(kids)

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

page = r"""<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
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

/* The index of the parts: one row for each group. The chosen part is solid, the parts that it touches keep their color. */
.ixg[hidden],.trail[hidden]{display:none}
.all{font:inherit;font-weight:600;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:6px;padding:.1rem .8rem;margin-left:1ch;cursor:pointer}
.all:hover{border-color:var(--skill)}
.all:focus-visible{outline:2px solid var(--skill);outline-offset:2px}
.all[aria-pressed="true"]{border-color:var(--skill);color:var(--skill)}
.fv.every{display:block;min-height:0;padding:0}
.say{position:sticky;top:44px;z-index:3;margin:0;box-sizing:border-box;height:calc(4.8em + 1.2rem);line-height:1.6;overflow:hidden;padding:.6rem .9rem;color:var(--ink);background:var(--panel);border-bottom:1px solid var(--line)}
.fv>svg.col{position:static;display:block;width:100%;height:auto;max-width:1040px;margin:0 auto;pointer-events:auto}
.col .row{display:block;cursor:pointer;outline:none;border:0;padding:0}
.col .row circle{fill:var(--k);stroke:var(--panel);stroke-width:2}
.col .row .d{fill:var(--dim);font-size:11px}
.col .guide{stroke:none}
.col .row text{font-family:var(--mono);font-size:12px;fill:var(--ink)}
.col .row .g{fill:var(--k);font-weight:600}
.col .row rect{fill:transparent}
.col .row:focus-visible rect{stroke:var(--skill);stroke-width:1.5}
.col .arc{fill:none;stroke-width:1.8}
.col .arc{stroke:var(--k);stroke-width:2;stroke-linecap:round}
.col .arc.in{stroke-dasharray:5 3}
.col .tip{fill:var(--k);stroke:none}
.col.sel .row{opacity:.28}
.col.sel .row.near,.col.sel .row.me{opacity:1}
.col.sel .row.me text{font-weight:700;fill:var(--k)}
.trail .bk{color:var(--ink);font-weight:600;background:var(--raised);border:1px solid var(--line);border-radius:6px;padding:.15rem .8rem;margin-right:1ch}
.trail .bk:hover{border-color:var(--skill);text-decoration:none}
.flowx{grid-column:1/-1;margin-top:1.2rem;border-top:1px solid var(--line);overflow-x:auto}
.flowx h4{font:inherit;font-weight:600;color:var(--ink);margin:.8rem 0 .6rem}
.node{display:flex;align-items:flex-start}
.node>.pt{flex:none;font-weight:600;color:var(--k);border-color:color-mix(in srgb,var(--k) 55%,var(--line));background:var(--bg);line-height:1.5}
.kids{list-style:none;margin:0;padding:0;min-width:0}
.node>.kids{position:relative;margin-left:1.4rem}
.node>.kids::before{content:"";position:absolute;left:-1.4rem;top:.85rem;width:.7rem;border-top:1px solid var(--dim)}
.kids>li{position:relative;padding:0 0 .25rem .7rem}
.kids>li::before{content:"";position:absolute;left:-.7rem;top:.85rem;width:1.4rem;border-top:1px solid var(--dim)}
.kids>li::after{content:"";position:absolute;left:-.7rem;top:0;bottom:0;border-left:1px solid var(--dim)}
.kids>li:first-child::after{top:.85rem}
.kids>li:last-child::after{bottom:auto;height:.85rem}
.kids>li:only-child::after{display:none}
.uses{display:flex;flex-wrap:wrap;align-items:center;gap:0 .2ch;max-width:62ch;color:var(--dim);line-height:1.6}
.uses .pt{color:var(--k)}
.again{color:var(--dim);margin-left:1ch;white-space:nowrap;line-height:1.7}
.ix{padding:.35rem 0 .5rem;border-bottom:1px solid var(--line)}
.ixg{display:grid;grid-template-columns:25ch minmax(0,1fr);gap:0 2ch;padding:.08rem .9rem}
.ixl{color:var(--k);font-weight:600;padding:.05rem 0;border-top:1px solid transparent}
.ixp{display:flex;flex-wrap:wrap;gap:.15rem .5ch;align-content:flex-start}
.pt{font:inherit;color:var(--ink);background:none;border:1px solid transparent;border-radius:5px;padding:.05rem .8ch;cursor:pointer;white-space:nowrap}
.pt:hover{background:color-mix(in srgb,var(--k) 16%,transparent)}
.pt:focus-visible{outline:2px solid var(--skill);outline-offset:1px}
.pt.no{color:var(--dim)}
.pt.near{color:var(--k);border-color:color-mix(in srgb,var(--k) 55%,transparent)}
.pt[aria-pressed="true"]{background:var(--k);border-color:var(--k);color:var(--bg);font-weight:600}
/* One part and its calls. The columns are callers, the part, calls. The wires are drawn by the script of the page. */
.trail{display:flex;flex-wrap:wrap;gap:.1rem 1ch;padding:.55rem .9rem 0;color:var(--dim)}
.trail button{font:inherit;color:var(--k);background:none;border:0;padding:0;cursor:pointer}
.trail button:hover,.trail button:focus-visible{text-decoration:underline;outline:none}
.fv{position:relative;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.1fr);gap:0 clamp(2.6rem,6vw,4.6rem);padding:.8rem .9rem 1.1rem;min-height:25rem}
.fv>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.fc{display:flex;flex-direction:column;justify-content:center;min-width:0}
.fc h4,.fm h4{font:inherit;font-weight:600;color:var(--ink);margin:0 0 .3rem}
.fc.in{align-items:flex-end}
.fc.out{align-items:flex-start}
.fc{gap:.5rem}
.fc h4{margin:0}
.grp{border:1px solid color-mix(in srgb,var(--k) 55%,var(--line));border-radius:8px;background:color-mix(in srgb,var(--k) 5%,var(--panel));padding:.3rem .5rem .4rem;max-width:100%}
.grp h5{font:inherit;font-size:.86em;color:var(--k);margin:0 .8ch .1rem}
.grp div{display:flex;flex-wrap:wrap;gap:.05rem .2ch}
.grp.next{border-style:dashed;background:none}
.grp .pt{white-space:normal;overflow-wrap:anywhere;text-align:left}
.fc p{margin:0;color:var(--dim);max-width:26ch}
.fm{display:flex;flex-direction:column;justify-content:center;min-width:0}
.card{position:relative;z-index:1;border:2px solid var(--k);border-radius:9px;background:color-mix(in srgb,var(--k) 9%,var(--panel));padding:.9rem 1rem 1rem}
.card .big{font-size:1.4em;font-weight:700;color:var(--k);overflow-wrap:anywhere;line-height:1.2}
.card p{margin:.35rem 0 0;color:var(--ink);overflow-wrap:anywhere}
.card p.com{color:var(--dim)}
.card button{font:inherit;font-weight:600;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:6px;padding:.25rem .8rem;margin-top:.7rem;cursor:pointer}
.card button:hover{border-color:var(--k)}
.card button:focus-visible{outline:2px solid var(--skill);outline-offset:2px}
.wire{fill:none;stroke:var(--k);stroke-width:1.8;opacity:.8}
.wire.dash{stroke-dasharray:4 4;opacity:.45}
.tip{fill:var(--k)}
@media (max-width:760px){.say{height:calc(9.6em + 1.2rem)}.fv>svg.col{display:block}.ixg{grid-template-columns:minmax(0,1fr);padding-block:.4rem}.fv{grid-template-columns:minmax(0,1fr);gap:1.1rem;min-height:0}.fv>svg{display:none}.fc.in{align-items:flex-start}.fv .pt{min-height:36px}}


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
.box{border:1px solid color-mix(in srgb,var(--k) 55%,var(--line));border-radius:10px;background:var(--panel);margin:.6rem 0;scroll-margin-top:60px}
.box:target{border-color:var(--k);border-width:2px}
.bh{display:flex;flex-wrap:wrap;gap:0 2ch;padding:.55rem .9rem .35rem}
.bh b{color:var(--k);font-size:1.05rem}.bh span{color:var(--dim)}
.bc{display:flex;flex-wrap:wrap;gap:.3rem;padding:0 .9rem .6rem}
.chip{font:inherit;color:var(--ink);background:var(--raised);border:1px solid var(--line);border-radius:6px;padding:.1rem .8ch;cursor:pointer}
.chip:hover{border-color:var(--k)}
.chip:focus-visible,.to:focus-visible{outline:2px solid var(--skill);outline-offset:2px}
.bt{display:flex;flex-wrap:wrap;gap:.2rem 2ch;padding:.4rem .9rem .5rem;border-top:1px solid var(--line);color:var(--dim)}
.to{color:var(--k);text-decoration:none}.to:hover{text-decoration:underline}
.sub2{margin-top:1.4rem}.sub2 h3{margin:0;font:inherit;font-weight:700;font-size:1.15rem}
.sg{display:flex;flex-wrap:wrap;gap:0 2ch;padding:.8rem .9rem .2rem;color:var(--k)}
.sg:first-child{padding-top:.3rem}
.sg[hidden]{display:none}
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
@media (prefers-reduced-motion:reduce){.cur,.ln.st,.log.next,.grid.in .item,.grid.in .log{animation:none}}
</style>
<div class="wrap">
<header>
<p class="eyebrow"><b>$</b>setup-map --state @@DATE@@<i class="cur"></i></p>
<h1>Setup Map</h1>
<p class="lede">Everything in the Claude Code config of this computer, and the <b>@@N_FLOWS@@ flows</b> that tie the parts together. Each section is a command and its output. The same color marks a kind of part in every section.</p>
<div class="stats">
<div class="stat"><b>@@N_SKILLS@@</b><span>skills</span></div>
<div class="stat"><b>@@N_TOOLS@@</b><span>tools</span></div>
<div class="stat"><b>@@N_MODS@@</b><span>mods</span></div>
<div class="stat"><b>@@N_ROUT@@</b><span>routines</span></div>
<div class="stat"><b>@@N_EXTRA@@</b><span>scripts and agents</span></div>
<div class="stat"><b>@@N_FLOWS@@</b><span>flows</span></div>
<div class="stat"><b>@@N_RULES@@</b><span>safeguards</span></div>
</div>
</header>
<nav aria-label="Sections"><a href="#picture">picture</a><a href="#fit">tree</a><a href="#kinds">kinds</a><a href="#where">where</a><a href="#flows">flows</a><a href="#routines">log</a><a href="#graph-s">graph</a><a href="#tools">tools</a><a href="#skills">skills</a><a href="#mods">mods</a><a href="#scripts">scripts</a><a href="#rules">guards</a></nav>

<section id="picture">
<div class="head"><h2>The whole setup</h2><span class="n">@@N_EDGES@@ calls</span></div>
<p class="sub">Work starts from a ticket on a board and ends on it. A schedule or you start it. Read from top to bottom. Each box lists its parts, and under it the boxes that it calls, with the number of calls. Select a name to see what it is.</p>
@@PICTURE@@
</section>

<section id="fit">
<div class="head"><h2>How it fits</h2></div>
<p class="sub">The setup installs into one folder. The number is the count of each kind of part.</p>
<div class="term"><div class="cmd"><b>$</b>tree -L 1 ~/.claude</div><div class="scroll"><pre class="out">@@TREE@@</pre></div></div>
</section>

<section id="kinds">
<div class="head"><h2>What is what</h2></div>
<p class="sub">Six kinds of part. They differ in who starts them and in what they can force.</p>
<div class="term"><div class="cmd"><b>$</b>cat KINDS.md</div><div class="tablewrap"><table><thead><tr><th>kind</th><th>what it is</th><th>who starts it</th><th>can it force something?</th><th>example</th></tr></thead><tbody>
<tr><td class="kind k-skill">Skill</td><td>A text file of steps. Claude reads it and follows it.</td><td>You, with a slash command, or the skill router when your words match.</td><td>No. It is advice. Claude can skip a step.</td><td><code>/merge-when-green</code></td></tr>
<tr><td class="kind k-mod">Mod</td><td>Code that runs inside the app. It hooks events: a prompt, a tool call, a new session, the screen.</td><td>The app, at each event. Nobody asks Claude.</td><td>Yes. It can block a tool call, change a prompt, draw a pane, start a turn.</td><td><code>ci-watch</code> blocks polling loops</td></tr>
<tr><td class="kind k-routine">Routine</td><td>A prompt that runs on a schedule, with nobody watching. It is a scheduled task.</td><td>The clock, or a manual run with <code>/autonomy run</code>.</td><td>Only what its rules and the kill switch allow. It stops on doubt.</td><td><code>board-watch</code> at 10:00</td></tr>
<tr><td class="kind k-script">Script</td><td>A shell file that does one exact job with no thinking.</td><td>A skill, a routine or you.</td><td>Yes, in its own job only.</td><td><code>claims.sh</code> (one owner for a ticket)</td></tr>
<tr><td class="kind">Agent</td><td>A helper session for one part of a task, with its own model and effort.</td><td>A skill or Claude, in the background.</td><td>No. It reports back. Claude checks the result.</td><td>A reviewer of a sub-branch</td></tr>
<tr><td class="kind">Profile</td><td>A private layer on top of the public core. It holds company and product rules.</td><td>The installer. It links the files into <code>~/.claude</code>.</td><td>Sets the rules that all other parts follow.</td><td>Product skills and rules</td></tr>
</tbody></table></div></div>
<p class="rule">Use a <b>skill</b> for a procedure, a <b>mod</b> for a rule that must always hold, and a <b>routine</b> for work that must happen without you.</p>
</section>

<section id="where">
<div class="head"><h2>Local and cloud</h2></div>
<p class="sub">The board joins the two sides. A ticket is taken on the board before the first edit, so two sides cannot work on the same ticket.</p>
<div class="term"><div class="cmd"><b>$</b>cat WHERE.md</div><div class="tablewrap"><table><thead><tr><th></th><th>this computer</th><th>cloud</th></tr></thead><tbody>
<tr><td class="kind">What runs</td><td>Sessions, agents, skills, mods, scripts and routines.</td><td>Threads of a Claude Code Project, and its schedule.</td></tr>
<tr><td class="kind">Gets from this setup</td><td>All of <code>~/.claude</code>.</td><td>The shared rules, from <code>.claude/rules/</code> of the setup repo and the profile repo, which are in the repository list of each project. Also the <code>CLAUDE.md</code> and skills of the work repo. No hooks or mods.</td></tr>
<tr><td class="kind">Writes code</td><td>Yes.</td><td>Yes, as a pull request. It is a draft when the ticket needs a test here.</td></tr>
<tr><td class="kind">Tests</td><td>CI, the local app, Chrome and the simulators.</td><td>CI only. This computer proves a ticket that needs a screen, a device or a sign-in.</td></tr>
<tr><td class="kind">Merges</td><td>Yes, with <code>merge-when-green</code>.</td><td>On green CI, when no test here is needed or the test here passed. Never a production release.</td></tr>
<tr><td class="kind">Takes a ticket</td><td>A claim on the board, and <code>claims.sh</code> on the computer.</td><td>A claim on the board.</td></tr>
<tr><td class="kind">Needs this computer</td><td>Yes, it must be on.</td><td>No.</td></tr>
<tr><td class="kind">More accounts</td><td>Each computer installs the setup repo.</td><td>Each account makes its own project. A project cannot be shared.</td></tr>
</tbody></table></div></div>
<p class="rule">The <b>cloud</b> writes. <b>This computer</b> proves only what the cloud cannot.</p>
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
<p class="sub">Choose a part. On its left are the parts that call it, on its right the parts that it calls. Select a part on either side to go to it. The skills are in layers, from 1 to 9: a skill calls only its own layer or a layer below it.</p>
<div class="term"><label class="cmd" for="f2"><b>$</b>deps | grep -i<input class="find" id="f2" type="search" placeholder="text" aria-label="Show only the parts whose name has this text"><button type="button" class="all" id="all" aria-pressed="false">show all</button><span class="hint" id="gcount"></span></label>
<div class="ix" id="ix">
@@INDEX@@
</div>
<div class="trail" id="trail" role="group" aria-label="The parts that you looked at" hidden></div>
<div class="fv" id="fv" aria-live="polite"><p class="com">This view needs JavaScript.</p></div>
</div>
<script type="application/json" id="gdata">@@GDATA@@</script>
</section>

<section id="tools">
<div class="head"><h2>Tools</h2><span class="n">@@N_TOOLS@@ tools</span></div>
<p class="sub">Skills that do one exact job, such as a browser or a phone simulator. You type them, and other skills can call them.</p>
<div class="term"><div class="cmd"><b>$</b>grep -w 5 ~/.claude/layers.conf</div>
<ul class="rows grid k-skill">
@@TOOLS@@
</ul></div>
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
    // A group heading with no line under it goes too.
    document.querySelectorAll('.sg').forEach(function(h){var x=h.nextElementSibling,any=false;while(x&&!x.classList.contains('sg')){if(!x.hidden)any=true;x=x.nextElementSibling}h.hidden=!any});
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
  // The call graph: one part is chosen, and the view shows the parts that call it and the parts that it calls.
  var G=null,GN=@@GNAMES@@,fv=document.getElementById('fv'),ix=document.getElementById('ix');
  try{G=JSON.parse(document.getElementById('gdata').textContent)}catch(x){}
  function add(tag,cls,text,to){var el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;to.appendChild(el);return el}

  // The details: a click on a row, a log line or the button of the chosen part opens one panel with the facts of that part.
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
  bindRows('.item[data-id]','data-id');bindRows('.chip[data-id]','data-id');bindRows('.log[data-n]','data-n');
  var cur=null,seen=[],wires=[],f2=document.getElementById('f2'),trail=document.getElementById('trail'),gcount=document.getElementById('gcount'),NS='http://www.w3.org/2000/svg';
  // A group label says the layer in words, so that its number is not read as a count. The index adds the count.
  var GL={};if(ix)[].forEach.call(ix.querySelectorAll('.ixg'),function(r){var g=r.getAttribute('data-g'),b=r.querySelector('b');GL[g]=b.textContent.replace(/^(\d+) (.+)$/,'$2 · layer $1');b.textContent=GL[g]+' ('+r.querySelectorAll('.pt').length+')'});
  var GO=Object.keys(GL),reads=/^(mod|script)$/;
  function partButton(id,to){var b=add('button','pt g-'+G.n[id][0],id,to);b.type='button';b.title=G.n[id][1]||'';b.addEventListener('click',function(){pick(id,true)});return b}
  // One column: a box for each group of parts, in the order of the index. Each box has one wire to the card.
  function box(c,side,title,g,ids,next){
    var b=add('div','grp g-'+g+(next?' next':''),null,c);add('h5','',title,b);var d=add('div','',null,b);
    ids.forEach(function(i){partButton(i,d)});wires.push({b:b,side:side,g:g,dash:next});
  }
  function column(cls,title,ids,none){
    var c=add('div','fc '+cls,null,fv);add('h4','',title+(ids.length?' '+ids.length:''),c);
    if(!ids.length)add('p','',none,c);
    GO.forEach(function(g){var m=ids.filter(function(i){return G.n[i][0]===g});if(m.length)box(c,cls,GL[g],g,m)});
    return c;
  }
  // Everything: no part is chosen and no search is set. All parts are dots in one column, top to bottom. The pointer
  // or the focus on a dot draws curved arrows: to the right, the parts that it calls; to the left, its callers.
  var every=document.getElementById('all');
  function tag(name,attrs,to){var el=document.createElementNS(NS,name);for(var k in attrs)el.setAttribute(k,attrs[k]);if(to)to.appendChild(el);return el}
  function showAll(){
    if(!G||!fv)return;
    [f2,document.getElementById('f1')].forEach(function(f){if(f&&f.value){f.value='';f.dispatchEvent(new Event('input'))}});
    cur=null;seen=[];wires=[];trail.textContent='';trail.hidden=true;fv.textContent='';fv.classList.add('every');every.setAttribute('aria-pressed','true');
    var ids=[];GO.forEach(function(g){[].forEach.call(ix.querySelectorAll('.ixg[data-g="'+g+'"] .pt'),function(b){ids.push(b.getAttribute('data-id'));b.setAttribute('aria-pressed','false');b.classList.remove('near')})});
    var usage='Each row is one part of the setup. Point at a row: solid lines go to the parts that it calls, dashed lines come from the parts that call it. A line has the color of the section of the caller. Press a row to open its flow.';
    var say=add('p','say',usage,fv),Y={},y=14,last=null;
    ids.forEach(function(i){var g=G.n[i][0];if(g!==last)y+=last===null?18:30;last=g;Y[i]=y;y+=22});
    var narrow=fv.clientWidth<640,W=narrow?420:1040,X=100,NW=190,H=y+6;
    var svg=tag('svg',{'class':'col',viewBox:'0 0 '+W+' '+H,role:'group','aria-label':'All parts in one column'},fv),arcs=tag('g',{},svg),rows={},group=null;
    function clip(t,n){return t.length<=n?t:t.slice(0,n-1).replace(/[\s,.:;(-]+$/,'')+'…'}
    // Straight lines left of the dots: each direction has one vertical line, with a short branch to each dot.
    function lines(id,list,side){
      var t=side==='out'?X-46:X-76,e=X-10;
      // The chosen part has two rows of line ends, so that the two directions do not cover each other.
      var me=Y[id]+(side==='out'?-5:5);
      // An arrow points out of the dot of the caller, and in to the dot of the called part.
      function head(x,y,g){tag('path',{'class':'tip '+side+' g-'+g,d:'M'+(x+3)+' '+y+'l-9 -4.5v9z'},arcs)}
      function tail(y,g){tag('path',{'class':'tip '+side+' g-'+g,d:'M'+(e-17)+' '+y+'l9 -4.5v9z'},arcs)}
      // One line for each part, in the color of the section of the caller. The longest comes first, so that each
      // nearer line stays visible on top of the shared vertical part.
      list.slice().sort(function(a,b){return Math.abs(Y[b]-Y[id])-Math.abs(Y[a]-Y[id])}).forEach(function(j){
        var g=G.n[side==='out'?id:j][0];
        var d=Y[j]<me?-1:1,c=Math.min(7,Math.abs(Y[j]-me)/2);
        tag('path',{'class':'arc '+side+' g-'+g,d:'M'+e+' '+me+'H'+(t+c)+'Q'+t+' '+me+' '+t+' '+(me+d*c)+'V'+(Y[j]-d*c)+'Q'+t+' '+Y[j]+' '+(t+c)+' '+Y[j]+'H'+e},arcs);
        if(side==='out'){head(e,Y[j],g);tail(me,g)}else{head(e,me,g);tail(Y[j],g)}
      });
    }
    function light(id){
      arcs.textContent='';svg.classList.toggle('sel',!!id);var near={},out=[],inn=[];
      if(id)G.e.forEach(function(x){if(x[2]!=='c')return;if(x[0]===id)out.push(x[1]);else if(x[1]===id)inn.push(x[0])});
      out.concat(inn).forEach(function(j){near[j]=1});lines(id,out,'out');lines(id,inn,'in');
      ids.forEach(function(i){rows[i].classList.toggle('me',i===id);rows[i].classList.toggle('near',!!near[i])});
      say.textContent=id?id+' calls '+out.length+(out.length===1?' part, and ':' parts, and ')+inn.length+(inn.length===1?' part calls it. ':' parts call it. ')+(G.n[id][1]||''):usage;
    }
    ids.forEach(function(i){
      var g=G.n[i][0],r=rows[i]=tag('g',{'class':'row g-'+g,tabindex:'0',role:'button','aria-label':i+'. '+(G.n[i][1]||''),'data-id':i},svg);
      tag('rect',{x:X-10,y:Y[i]-11,width:W-X+6,height:22,rx:5},r);
      tag('circle',{cx:X,cy:Y[i],r:6},r);
      tag('text',{x:X+14,y:Y[i]+4},r).textContent=i;
      if(!narrow)tag('text',{'class':'d',x:X+14+NW,y:Y[i]+4},r).textContent=clip(G.n[i][1]||'',108);
      if(g!==group){group=g;tag('text',{'class':'g',x:X-6,y:Y[i]-18},r).textContent=GL[g]+' ('+ids.filter(function(j){return G.n[j][0]===g}).length+')'}
      r.addEventListener('pointerenter',function(){light(i)});r.addEventListener('focus',function(){light(i)});
      r.addEventListener('click',function(){pick(i,true)});
      r.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick(i,true)}});
    });
    svg.addEventListener('pointerleave',function(){light(null)});
  }
  var back=null;
  function goBack(){var y=back;back=null;showAll();if(y!==null)scrollTo(0,y)}
  // The flow of one part: all that runs after it, read from left to right.
  function flowTree(id){
    var out={},done={};G.e.forEach(function(x){if(x[2]==='c')(out[x[0]]=out[x[0]]||[]).push(x[1])});
    var deep=(out[id]||[]).some(function(j){return out[j]&&!reads.test(G.n[j][0])});if(!deep)return;
    var box=add('div','flowx',null,fv);add('h4','','The full flow of '+id,box);
    (function node(i,to){
      var n=add('div','node g-'+G.n[i][0],null,to);partButton(i,n);
      if(!out[i])return;if(done[i]){add('span','again','↑ calls shown above',n);return}done[i]=1;
      var ul=add('ul','kids',null,n),sk=out[i].filter(function(j){return !reads.test(G.n[j][0])}),rest=out[i].filter(function(j){return reads.test(G.n[j][0])});
      sk.forEach(function(j){node(j,add('li','',null,ul))});
      if(rest.length){var u=add('div','uses',null,add('li','',null,ul));add('span','','uses ',u);rest.forEach(function(j){partButton(j,u)})}
    })(id,box);
  }
  function pick(id,go){
    if(!G||!fv||!G.n[id])return;
    var fromAll=fv.classList.contains('every');if(fromAll)back=scrollY;
    fv.classList.remove('every');every.setAttribute('aria-pressed','false');
    var out=[],inn=[],hint=[],d=G.n[id];
    G.e.forEach(function(x){if(x[0]===id)(x[2]==='h'?hint:out).push(x[1]);else if(x[1]===id&&x[2]==='c')inn.push(x[0])});
    if(cur&&cur!==id){seen=seen.filter(function(i){return i!==id&&i!==cur});seen.push(cur);seen=seen.slice(-6)}
    cur=id;wires=[];fv.textContent='';
    var svg=document.createElementNS(NS,'svg');svg.setAttribute('aria-hidden','true');fv.appendChild(svg);
    column('in','Called by',inn,d[0]==='routine'?'The schedule starts it, or you do with /autonomy run.':d[0]==='mod'?'No skill names it. The app starts it at an event.':d[0]==='script'?'No other part names it.':'No other part. You start it with /'+id+'.');
    var mid=add('div','fm g-'+d[0],null,fv),card=add('div','card',null,mid);
    add('div','big',id,card);add('p','com',((GN&&GN[d[0]])||d[0])+(d[2]?' · company':''),card);add('p','',d[1]||'No description.',card);
    if(DD[id]){var mb=add('button','','Full details',card);mb.type='button';mb.addEventListener('click',function(){openD(id)})}
    var c=column('out','Calls',out,reads.test(d[0])?'It calls no script of this setup.':'It calls no other part.');
    if(hint.length)box(c,'out','names as a next step','l0',hint,true);
    wires.forEach(function(w){
      w.p=document.createElementNS(NS,'path');w.p.setAttribute('class','wire g-'+w.g+(w.dash?' dash':''));svg.appendChild(w.p);
      w.t=document.createElementNS(NS,'path');w.t.setAttribute('class','tip g-'+w.g);svg.appendChild(w.t);
    });
    [].forEach.call(ix.querySelectorAll('.pt'),function(b){var i=b.getAttribute('data-id');b.setAttribute('aria-pressed',i===id?'true':'false');b.classList.toggle('near',inn.indexOf(i)>=0||out.indexOf(i)>=0)});
    trail.textContent='';trail.hidden=!seen.length&&back===null;
    if(back!==null){var bk=add('button','bk','← back to all parts',trail);bk.type='button';bk.addEventListener('click',goBack)}
    if(seen.length){add('span','','back to',trail);seen.slice().reverse().forEach(function(i){var b=add('button','g-'+G.n[i][0],i,trail);b.type='button';b.addEventListener('click',function(){pick(i,true)})})}
    flowTree(id);
    draw();
    if(go){var bb=fv.getBoundingClientRect();if(document.activeElement===document.body){card.tabIndex=-1;card.focus({preventScroll:true})}if(fromAll)trail.scrollIntoView({block:'start'}),scrollBy(0,-60);else if(bb.top<0||bb.top>innerHeight*.7)fv.scrollIntoView({block:'start'})}
  }
  // The wires: from each group of callers to the left side of the card, and from its right side to each group that it calls.
  // The ends on the card are spread along its side, in the order of the column, so that no two wires cross.
  function draw(){
    var card=fv.querySelector('.card');if(!card)return;
    var o=fv.getBoundingClientRect(),k=card.getBoundingClientRect();
    ['in','out'].forEach(function(side){
      var m=wires.filter(function(w){return w.side===side}),span=Math.min(k.height-28,m.length*20);
      m.forEach(function(w,i){
        var r=w.b.getBoundingClientRect(),cy=k.top-o.top+k.height/2+(m.length>1?(i/(m.length-1)-.5)*span:0),by=r.top-o.top+r.height/2;
        var x1=side==='in'?r.right-o.left:k.right-o.left,y1=side==='in'?by:cy,x2=side==='in'?k.left-o.left:r.left-o.left,y2=side==='in'?cy:by,h=(x2-x1)*.5;
        w.p.setAttribute('d','M'+x1+' '+y1+'C'+(x1+h)+' '+y1+' '+(x2-h-6)+' '+y2+' '+(x2-6)+' '+y2);
        w.t.setAttribute('d','M'+(x2-7)+' '+(y2-3.5)+'L'+x2+' '+y2+'L'+(x2-7)+' '+(y2+3.5)+'Z');
      });
    });
  }
  // The search removes the parts with no match from the index, and each group with no part left. It is not saved.
  function sift(){
    var t=(f2.value||'').trim().toLowerCase(),n=0,all=0;
    [].forEach.call(ix.querySelectorAll('.ixg'),function(r){var left=0;
      [].forEach.call(r.querySelectorAll('.pt'),function(b){var ok=b.getAttribute('data-id').toLowerCase().indexOf(t)>=0;b.hidden=!ok;all++;if(ok)left++});
      r.hidden=!left;n+=left});
    gcount.textContent=t?n+' of '+all+' parts':all+' parts';
  }
  if(G&&fv&&ix){
    var many={};G.e.forEach(function(x){many[x[0]]=(many[x[0]]||0)+1;many[x[1]]=(many[x[1]]||0)+1});
    [].forEach.call(ix.querySelectorAll('.pt'),function(b){var i=b.getAttribute('data-id');b.classList.toggle('no',!many[i]);b.title=G.n[i][1]||'';b.addEventListener('click',function(){pick(i,true)})});
    f2.addEventListener('input',sift);
    every.addEventListener('click',function(ev){ev.preventDefault();back=null;showAll()});
    f2.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&f2.value){f2.value='';sift()}});
    f2.addEventListener('keydown',function(ev){if(ev.key==='Enter'){var b=ix.querySelector('.ixg:not([hidden]) .pt:not([hidden])');if(b){ev.preventDefault();pick(b.getAttribute('data-id'))}}});
    sift();
    // The first part is the skill with the most calls to other parts.
    var first=null,most=0;Object.keys(G.n).forEach(function(i){var c=G.n[i][0].charAt(0)==='l'?G.e.filter(function(x){return x[0]===i&&x[2]==='c'}).length:0;if(c>most){most=c;first=i}});
    pick(first||Object.keys(G.n)[0]);
    if('ResizeObserver' in window){var ro=new ResizeObserver(draw);ro.observe(fv)}
    addEventListener('resize',draw);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(draw);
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
             ('DATE', datetime.date.today().isoformat()), ('TREE', tree_html), ('INDEX', index_html), ('GDATA', graph_data), ('DDATA', details_json), ('N_EDGES', N_EDGES), ('GNAMES', group_names), ('FLOWS', flows_html), ('CRON', cron_html),
             ('SKILLS', skills_html), ('TOOLS', tools_html), ('N_TOOLS', N_TOOLS), ('PICTURE', picture()), ('MODS', mods_html), ('EXTRAS', extras_html), ('RULES', rules_html), ('FOOTER', footer_html)):
    page = page.replace('@@%s@@' % k, str(v))
open(OUT, 'w', encoding='utf-8').write(page)
PY_END
echo "$out"
