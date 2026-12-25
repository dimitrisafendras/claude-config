#!/usr/bin/env bash
# setup-map.sh builds a page from the repo: it counts the real skills and names the real mods.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
fail=0
chk() { [ "$2" = "$3" ] || { echo "FAIL: $1: got '$2' expected '$3'"; fail=1; }; }
out=$(SETUP_MAP_CORE="$ROOT" SETUP_MAP_PROFILE="" bash "$ROOT/claude/scripts/setup-map.sh" "$T/map.html")
chk "prints the path" "$out" "$T/map.html"
[ -s "$T/map.html" ] || { echo "FAIL: no page"; exit 1; }
nsk=$(ls -d "$ROOT"/claude/skills/*/ | wc -l | tr -d ' ')
nmod=$(ls -d "$ROOT"/mods/*/ | wc -l | tr -d ' ')
chk "skill count" "$(grep -o '<div class="stat"><b>[0-9]*</b><span>skills' "$T/map.html" | grep -o '[0-9]*' | head -1)" "$nsk"
chk "mod count" "$(grep -o '<div class="stat"><b>[0-9]*</b><span>mods' "$T/map.html" | grep -o '[0-9]*' | head -1)" "$nmod"
grep -q 'id="kinds"' "$T/map.html" || { echo "FAIL: no What is what section"; fail=1; }
grep -q 'project-morning' "$T/map.html" || { echo "FAIL: routine project-morning missing"; fail=1; }
grep -q '<li class="log"[^>]*data-m="[0-9]*" data-d="[^"]*" data-n="project-morning"' "$T/map.html" || { echo "FAIL: no log line for project-morning"; fail=1; }
grep -q 'step</span>(<span class="str">"claim"</span>);' "$T/map.html" || { echo "FAIL: the flows are not code"; fail=1; }
# The call graph: one part at a time. The data has the calls, and the index has each part of the setup once.
graph() { python3 - "$T/map.html" "$1" <<'PY'
import json, re, sys
s = open(sys.argv[1], encoding='utf-8').read()
g = json.loads(re.search(r'id="gdata">(.*?)</script>', s, re.S).group(1))
ix = s[s.index('id="ix"'):s.index('id="trail"')]
print({'dispatch': ['start-work', 'paralel', 'c'] in g['e'],
       'script': any(x[1] == 'claims.sh' and x[2] == 'c' for x in g['e']),
       'scriptcall': ['decisions.sh', 'events.sh', 'c'] in g['e'],
       'layer': g['n']['paralel'][0] == 'l2',
       'index': sorted(re.findall(r'data-id="([^"]+)"', ix)) == sorted(g['n']),
       'scripts': len(re.findall(r'data-id=', ix[ix.index('data-g="script"'):])),
       'empty': sum(1 for r in ix.split('class="ixg')[1:] if 'data-id=' not in r)}[sys.argv[2]])
PY
}
nex=$(ls "$ROOT"/claude/scripts/*.sh "$ROOT"/claude/agents/*.md | wc -l | tr -d ' ')
chk "start-work calls paralel" "$(graph dispatch)" "True"
chk "a part calls claims.sh" "$(graph script)" "True"
chk "a script calls a script" "$(graph scriptcall)" "True"
chk "paralel is in layer 2" "$(graph layer)" "True"
chk "the index has each part of the graph" "$(graph index)" "True"
chk "the index has each script and agent" "$(graph scripts)" "$nex"
chk "the index has no empty group" "$(graph empty)" "0"
grep -q 'id="f2"' "$T/map.html" && grep -q 'id="fv"' "$T/map.html" || { echo "FAIL: the call graph has no search or no view"; fail=1; }
grep -q '<section id="tools">' "$T/map.html" && grep -q 'href="#tools"' "$T/map.html" || { echo "FAIL: no Tools section or header link"; fail=1; }
chk "tool count" "$(grep -o '<div class="stat"><b>[0-9]*</b><span>tools' "$T/map.html" | grep -o '[0-9]*' | head -1)" "$(awk '$1!="#" && $2==5' "$ROOT/claude/layers.conf" | wc -l | tr -d ' ')"
chk "skill groups add up to the skills" "$(grep -o '<li class="sg [^"]*"><b>[^<]*([0-9]*)' "$T/map.html" | sed 's/.*(//; s/)//' | awk '{t+=$1} END{print t}')" "$nsk"
if grep -q 'prefers-color-scheme' "$T/map.html"; then echo "FAIL: the page is not dark only"; fail=1; fi
if grep -q '<section id="computer">' "$T/map.html"; then echo "FAIL: the state of this computer is in a page without SETUP_MAP_LOCAL"; fail=1; fi
mkdir -p "$T/home/.claude"
echo '{"enabledPlugins":{"some-plugin@some-market":true}}' > "$T/home/.claude/settings.json"
HOME="$T/home" SETUP_MAP_LOCAL=1 SETUP_MAP_CORE="$ROOT" SETUP_MAP_PROFILE="" bash "$ROOT/claude/scripts/setup-map.sh" "$T/local.html" >/dev/null
grep -q '<section id="computer">' "$T/local.html" && grep -q 'some-plugin' "$T/local.html" || { echo "FAIL: no plugins with SETUP_MAP_LOCAL=1"; fail=1; }
grep -q '<section id="picture">' "$T/map.html" || { echo "FAIL: no picture of the whole setup"; fail=1; }
chk "the picture has each part once" "$(grep -o 'class="chip" data-id="[^"]*"' "$T/map.html" | wc -l | tr -d ' ')" "$(python3 -c 'import json,re,sys;print(len(json.loads(re.search(r"id=\"gdata\">(.*?)</script>",open(sys.argv[1]).read(),re.S).group(1))["n"]))' "$T/map.html")"
if grep -q '@@' "$T/map.html"; then echo "FAIL: a template token is left in the page"; fail=1; fi
if SETUP_MAP_CORE="$T/none" bash "$ROOT/claude/scripts/setup-map.sh" "$T/x.html" >/dev/null 2>&1; then echo "FAIL: should refuse a missing repo"; fail=1; fi
[ "$fail" = 0 ] && echo "setup-map: all tests passed"
exit "$fail"
