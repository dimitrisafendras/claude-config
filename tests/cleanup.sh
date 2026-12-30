#!/usr/bin/env bash
# cleanup.sh keeps a worktree that a process uses, and a detached worktree whose commit is the head of an open PR.
# gh and lsof are stubs, so the test needs no network and no real process.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
T="$(mktemp -d)"; T="$(cd "$T" && pwd -P)"; trap 'rm -rf "$T"' EXIT
fail=0
bad() { echo "FAIL: $1"; fail=1; }
mkdir -p "$T/bin"
printf '#!/usr/bin/env bash\ncat "%s/prs"\n' "$T" >"$T/bin/gh"
# Many lines after the match: a reader that stops at the match breaks the pipe.
printf '#!/usr/bin/env bash\ncat "%s/cwds"\nseq 1 200000 | sed "s#^#n/other/#"\n' "$T" >"$T/bin/lsof"
chmod +x "$T/bin/gh" "$T/bin/lsof"
export PATH="$T/bin:$PATH" GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
: >"$T/prs"; : >"$T/cwds"
git init -q --bare "$T/origin.git"
git init -q "$T/main"; cd "$T/main" || exit 1
git checkout -q -b main; git commit -q --allow-empty -m one
git remote add origin "$T/origin.git"; git push -q origin main
for w in used below free; do git worktree add -q -b "$w" "$T/$w" main; done
git worktree add -q -b topic "$T/topic" main
git -C "$T/topic" commit -q --allow-empty -m two; git -C "$T/topic" push -q origin topic
git worktree add -q --detach "$T/detached" topic
sha=$(git rev-parse topic)
real() { git worktree list --porcelain | sed -n "s#^worktree \(.*/$1\)\$#\1#p"; }   # the path as git prints it
printf 'n%s\nn%s/sub\nn%s-two\n' "$(real used)" "$(real below)" "$(real free)" >"$T/cwds"
printf 'topic\tOPEN\t%s\n' "$sha" >"$T/prs"
out=$(bash "$ROOT/claude/skills/cleanup/cleanup.sh" 2>&1)
line() { printf '%s\n' "$out" | grep -E "/$1 "; }
line used | grep -q '^KEEP .*a process is running inside it' || bad "a worktree in use is not kept: $(line used)"
line below | grep -q '^KEEP .*a process is running inside it' || bad "a process in a subfolder does not keep the worktree: $(line below)"
line free | grep -q '^REMOVE' || bad "a free worktree is not removable (a process in a folder with a longer name): $(line free)"
line topic | grep -q '^KEEP .*PR open' || bad "a branch with an open PR is not kept: $(line topic)"
line detached | grep -q '^KEEP .*PR open' || bad "a detached head of an open PR is not kept: $(line detached)"
[ "$fail" = 0 ] && echo "cleanup: all tests passed"
exit "$fail"
