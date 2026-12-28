#!/usr/bin/env bash
# Test install.sh --check in a temporary HOME: it must find each planted difference and exit 1.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/.claude"
fail=0
expect() { echo "$out" | grep -q -- "$1" || { echo "FAIL: no line matches: $1"; fail=1; }; }

# Git Bash copies on "ln -s" unless it is told to make native Windows links (install.sh does the same).
case "$(uname -s)" in
  MINGW*|MSYS*) export MSYS="${MSYS:+$MSYS }winsymlinks:nativestrict";;
  CYGWIN*) export CYGWIN="${CYGWIN:+$CYGWIN }winsymlinks:nativestrict";;
esac
LINKS=1
if ! { ln -s "$ROOT/install.sh" "$T/link-probe" 2>/dev/null && [ -L "$T/link-probe" ]; }; then
  LINKS=""
  case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*)
      if [ -n "${CI:-}" ]; then echo "FAIL: no symbolic links here, and CI is set"; fail=1
      else echo "skipped: no symbolic links here (tests 6, 9 and 10)"; fi;;
    *) echo "FAIL: cannot make a symbolic link in $T"; fail=1;;
  esac
fi
rm -f "$T/link-probe"

# 1. A flag that is false in the repo and true locally, a changed scalar, an extra plugin, no permissions.
jq '.enabledPlugins["superpowers@claude-plugins-official"]=true | .effortLevel="high"
    | .enabledPlugins["foo@bar"]=true | .permissions.allow=[]' "$ROOT/claude/settings.json" > "$T/.claude/settings.json"
out=$(HOME="$T" bash "$ROOT/install.sh" --check); rc=$?
[ "$rc" = 1 ] || { echo "FAIL: exit $rc, want 1"; fail=1; }
expect 'enabledPlugins.superpowers@claude-plugins-official: repo false, local true'
expect 'effortLevel: repo "medium", local "high"'
expect 'plugin on locally, not in repo settings: foo@bar'
expect 'permission not in local settings: mcp__ccd_session_mgmt__archive_session'
expect 'link: .*CLAUDE.md does not point to'

# 2. The same settings as the repo: no setting, permission or plugin line.
cp "$ROOT/claude/settings.json" "$T/.claude/settings.json"
out=$(HOME="$T" bash "$ROOT/install.sh" --check)
if echo "$out" | grep -E '^(setting|permission|plugin) ' ; then echo "FAIL: drift reported for equal settings"; fail=1; fi

# 3. The permission merge joins the lists.
# Files, not <(...): jq.exe on Windows cannot open the /proc/<pid>/fd paths of bash process substitution.
# The jq program is the one of install.sh, so the test fails when the install drops a list.
for k in allow ask deny; do jq -n --arg k "$k" '{permissions: {($k): ["\($k)-local"]}}'; done | jq -s 'reduce .[] as $x ({}; . * $x)' > "$T/local.json"
for k in allow ask deny; do jq -n --arg k "$k" '{permissions: {($k): ["\($k)-repo"]}}'; done | jq -s 'reduce .[] as $x ({}; . * $x)' > "$T/repo.json"
JOIN=$(tr -d '\r' < "$ROOT/install.sh" | sed -n "/^  jq -s '(\.\[0\] \* \.\[1\])/,/' \\\\$/p" | sed "1s/^  jq -s '//; \$s/' \\\\$//")
[ -n "$JOIN" ] || { echo "FAIL: no permission merge found in install.sh"; fail=1; }
n=$(jq -s "$JOIN" "$T/local.json" "$T/repo.json" | jq '.permissions == {allow: ["allow-local", "allow-repo"], ask: ["ask-local", "ask-repo"], deny: ["deny-local", "deny-repo"]}')
[ "$n" = true ] || { echo "FAIL: merge dropped a local permission"; fail=1; }

# 4. A profile (the first one in profiles/): its links and permissions are checked; an unknown profile is refused.
PROF=$(ls "$ROOT/profiles" | head -1)
PSKILL=$(ls "$ROOT/profiles/$PROF/skills" | head -1)
PSRC=$(ls "$ROOT/profiles/$PROF/start-work.d" | head -1)
out=$(HOME="$T" bash "$ROOT/install.sh" --check --profile "$PROF")
expect 'link: .*profile.md does not point to'
expect "link: .*skills/$PSKILL does not point to"
expect "link: .*start-work.d/$PSRC does not point to"
expect 'permission not in local settings: Bash(gh pr merge'
out=$(HOME="$T" bash "$ROOT/install.sh" --check --profile nope 2>&1); rc=$?
[ "$rc" = 2 ] || { echo "FAIL: unknown profile gave exit $rc, want 2"; fail=1; }
# 5. Without a profile, no profile link is expected.
out=$(HOME="$T" bash "$ROOT/install.sh" --check --no-profile)
echo "$out" | grep -q "does not point to.*skills/$PSKILL" && { echo "FAIL: core check expects a profile skill"; fail=1; }

# 6. A link into the repo that is not wanted (a profile that is off) is drift.
if [ -n "$LINKS" ]; then
  mkdir -p "$T/.claude/skills"; ln -sfn "$ROOT/profiles/$PROF/skills/$PSKILL" "$T/.claude/skills/$PSKILL"
  out=$(HOME="$T" bash "$ROOT/install.sh" --check --no-profile)
  expect "link: .*skills/$PSKILL is not wanted"
  rm -f "$T/.claude/skills/$PSKILL"
fi

# 7. A profile by path, outside the repo: its links are checked, and the record holds the path.
PP="$T/my-profile"; cp -R "$ROOT/profiles/example" "$PP"
jq '.permissions.ask = ["Bash(ask-test *)"]' "$PP/settings.json" > "$T/ask.json" && mv "$T/ask.json" "$PP/settings.json"
out=$(HOME="$T" bash "$ROOT/install.sh" --check --profile "$PP")
expect 'link: .*profile.md does not point to '"$PP"
expect "link: .*skills/release-notes does not point to $PP"
expect 'ask rule not in local settings: Bash(ask-test'
echo "$PP" > "$T/.claude/claude-config.profile"
out=$(HOME="$T" bash "$ROOT/install.sh" --check)
expect "link: .*start-work.d/tracker.md does not point to $PP"
rm "$T/.claude/claude-config.profile"

# 8. The repo record (~/.claude/claude-config.repo): missing or another path is drift; this checkout is not.
rm -f "$T/.claude/claude-config.repo"
out=$(HOME="$T" bash "$ROOT/install.sh" --check)
expect 'repo: .*claude-config.repo is missing'
echo "$T/elsewhere" > "$T/.claude/claude-config.repo"
out=$(HOME="$T" bash "$ROOT/install.sh" --check)
expect "repo: .*claude-config.repo points to '$T/elsewhere'"
echo "$ROOT" > "$T/.claude/claude-config.repo"
out=$(HOME="$T" bash "$ROOT/install.sh" --check)
if echo "$out" | grep 'claude-config.repo'; then echo "FAIL: drift reported for a correct repo record"; fail=1; fi

# 9. A real install into an empty HOME, from a copy of the repo (a main checkout, not a worktree).
# A stub "claude" on PATH takes the plugin commands, so nothing outside the temporary folder changes.
# The install must record the repo, make the folders and the links that the loops need, and a check right after it must find no drift.
if [ -n "$LINKS" ]; then
  R="$T/repo"; H="$T/home9"; mkdir -p "$R" "$H/.claude" "$T/bin"
  cp -R "$ROOT/install.sh" "$ROOT/claude" "$ROOT/routines" "$R/"
  git -C "$R" init -q -b main
  R="$(cd "$R" && pwd)"
  printf '#!/bin/sh\nexit 0\n' > "$T/bin/claude"; chmod +x "$T/bin/claude"
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" 2>&1); rc=$?
  [ "$rc" = 0 ] || { echo "FAIL: install gave exit $rc"; echo "$out" | tail -5; fail=1; }
  got=$( [ -f "$H/.claude/claude-config.repo" ] && cat "$H/.claude/claude-config.repo" || echo none)
  [ "$got" = "$R" ] || { echo "FAIL: install recorded the repo '$got', want '$R'"; fail=1; }
  # The folders that the loops write to.
  for dd in autonomy claims routines/reports; do
    [ -d "$H/.claude/$dd" ] || { echo "FAIL: install made no folder $dd"; fail=1; }
  done
  # The routines folder is a real folder with one link for each routine, so the reports stay out of the repo.
  [ ! -L "$H/.claude/routines" ] || { echo "FAIL: ~/.claude/routines is a link"; fail=1; }
  for f in "$R"/routines/*.md; do
    [ "$(readlink "$H/.claude/routines/$(basename "$f")")" = "$f" ] || { echo "FAIL: no link for routine $(basename "$f")"; fail=1; }
  done
  # Each script of the repo is linked (autonomy.sh, decisions.sh, claims.sh, events.sh, routines-sync.sh ...), and layers.conf.
  for f in "$R"/claude/scripts/*; do
    [ "$(readlink "$H/.claude/$(basename "$f")")" = "$f" ] || { echo "FAIL: no link for script $(basename "$f")"; fail=1; }
  done
  [ "$(readlink "$H/.claude/layers.conf")" = "$R/claude/layers.conf" ] || { echo "FAIL: no link for layers.conf"; fail=1; }
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" --check 2>&1); rc=$?
  [ "$rc" = 0 ] || { echo "FAIL: check after install gave exit $rc, want 0:"; echo "$out" | head -10; fail=1; }

  # 10. An old install: the folders and links of the loops are gone. --check must say each one, and exit 1.
  rm -rf "$H/.claude/autonomy" "$H/.claude/claims" "$H/.claude/routines/reports" "$H/.claude/autonomy.sh" "$H/.claude/decisions.sh" "$H/.claude/routines/sweep.md"
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" --check 2>&1); rc=$?
  [ "$rc" = 1 ] || { echo "FAIL: check of an old install gave exit $rc, want 1"; fail=1; }
  expect 'folder: .*/autonomy is missing'
  expect 'folder: .*/claims is missing'
  expect 'folder: .*/routines/reports is missing'
  expect 'link: .*/autonomy.sh does not point to'
  expect 'link: .*/decisions.sh does not point to'
  expect 'link: .*/routines/sweep.md does not point to'
  # An install makes them again, and the check is clean.
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" 2>&1); rc=$?
  [ "$rc" = 0 ] || { echo "FAIL: second install gave exit $rc"; fail=1; }
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" --check 2>&1); rc=$?
  [ "$rc" = 0 ] || { echo "FAIL: check after the second install gave exit $rc, want 0:"; echo "$out" | head -10; fail=1; }

  # 11. A deny rule that the repo retired is drift, and the install removes it. A local deny rule stays.
  jq '.permissions.deny=["Bash(git tag -s *)","Bash(git push*refs/tags/*)","Bash(local-only *)"]' "$H/.claude/settings.json" > "$T/deny.json"
  cp "$T/deny.json" "$H/.claude/settings.json"
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" --check 2>&1); rc=$?
  [ "$rc" = 1 ] || { echo "FAIL: check with a retired deny rule gave exit $rc, want 1"; fail=1; }
  expect 'retired deny rule in local settings: Bash(git tag -s '
  if echo "$out" | grep -q 'local-only'; then echo "FAIL: a local deny rule is reported"; fail=1; fi
  HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" >/dev/null 2>&1
  got=$(jq -c .permissions.deny "$H/.claude/settings.json" | tr -d '\r')
  [ "$got" = '["Bash(local-only *)"]' ] || { echo "FAIL: deny rules after the install: $got"; fail=1; }

  # 12. ~/.claude/routines as a link into the repo would put the reports in the repo: drift.
  rm -rf "$H/.claude/routines"; ln -s "$R/routines" "$H/.claude/routines"
  out=$(HOME="$H" USERPROFILE="$H" PATH="$T/bin:$PATH" bash "$R/install.sh" --check 2>&1)
  expect 'folder: .*/routines is a link'
fi

[ "$fail" = 0 ] && echo "install-check: all tests passed"
exit "$fail"
