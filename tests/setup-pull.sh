#!/usr/bin/env bash
# setup-pull.sh holds a direct push and a cloud pull request, and pulls the rest. No network: gh is a stub.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
command -v jq >/dev/null || { echo "setup-pull: no jq, skipped"; exit 0; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
g() { git -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false "$@"; }
g init -q -b main "$T/up"
g -C "$T/up" commit -q --allow-empty -m first
g clone -q "$T/up" "$T/co"
git -C "$T/co" config remote.origin.url https://github.com/o/r.git
git -C "$T/co" config "url.$T/up.insteadOf" https://github.com/o/r.git
cat > "$T/gh" <<'S'
#!/usr/bin/env bash
j=$(cat "$GH_ANSWER") || exit 1
while [ "$1" != --jq ]; do shift; done
printf '%s' "$j" | jq -r "$2"
S
chmod +x "$T/gh"
export GH_ANSWER="$T/answer.json"
s() { PATH="$T:$PATH" bash "$ROOT/claude/scripts/setup-pull.sh" "$T/co"; }
fail=0
check() { [ "$2" = "$3" ] || { echo "FAIL: $1: want $3, got $2"; fail=1; }; }
pr() { printf '[{"merged_at":"x","base":{"ref":"main"},"head":{"ref":"%s"},"body":"%s"}]' "$1" "$2" > "$GH_ANSWER"; }

check "nothing new" "$(s)" current
g -C "$T/up" commit -q --allow-empty -m second
before=$(git -C "$T/co" rev-parse HEAD)
echo '[]' > "$GH_ANSWER"; s >/dev/null 2>&1; check "a direct push is held" "$?" 1
pr claude/project-thread-1 ""; s >/dev/null 2>&1; check "a claude/ branch is held" "$?" 1
pr my-change "claude-projects-attribution"; s >/dev/null 2>&1; check "a cloud body is held" "$?" 1
rm "$GH_ANSWER"; s >/dev/null 2>&1; check "no answer is held" "$?" 1
check "a held pull changes nothing" "$(git -C "$T/co" rev-parse HEAD)" "$before"
pr my-change "text"; s >/dev/null 2>&1; check "a local pull request is pulled" "$?" 0
check "the checkout moved" "$(git -C "$T/co" rev-parse HEAD)" "$(git -C "$T/up" rev-parse HEAD)"
exit $fail
