#!/usr/bin/env bash
# pr-gates.sh: one compact table of the gates of the open PRs of the user in one repo, and the deploy state of the
# last merged PRs. Read-only. One command in place of many `gh` calls, so a coordinator turn stays cheap.
#   pr-gates.sh <owner/repo> [merged-count]     default merged-count: 5
# Columns of the open table: PR, head (9 chars), merge state, ci-summary, closure-record, failing jobs, draft.
# A gate is `SUCCESS`, `FAILURE`, `PENDING` (the check is not there yet or still runs) or the raw state.
# Exit 0; exit 2 for wrong arguments or a missing gh. It never merges and never changes a PR.
set -uo pipefail

usage() { sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
case "${1:-}" in
  ""|-h|--help|help) usage; [ -z "${1:-}" ] && exit 2; exit 0 ;;
esac
REPO="$1"; MERGED="${2:-5}"
command -v gh >/dev/null || { echo "pr-gates: gh is needed" >&2; exit 2; }

echo "== open PRs of @me in $REPO"
gh pr list -R "$REPO" --author @me --state open --json number,headRefOid,mergeStateStatus,isDraft,statusCheckRollup,title 2>/dev/null |
python3 -c '
import json, sys
rows = json.load(sys.stdin)
def gate(checks, name):
    hit = [c for c in checks if c.get("name") == name]
    if not hit: return "PENDING"
    last = hit[-1]
    state = last.get("conclusion") or last.get("status") or "PENDING"
    if state in ("", "IN_PROGRESS", "QUEUED", "PENDING"): return "PENDING"
    return state
print("PR\thead\tmerge\tci-summary\tclosure\tfailing\tdraft\ttitle")
for r in sorted(rows, key=lambda x: x["number"]):
    checks = r.get("statusCheckRollup") or []
    bad = sorted({c["name"] for c in checks if (c.get("conclusion") or "") in ("FAILURE", "TIMED_OUT", "STARTUP_FAILURE") and c["name"] != "ci-summary"})
    print("\t".join([str(r["number"]), r["headRefOid"][:9], r["mergeStateStatus"], gate(checks, "ci-summary"), gate(checks, "closure-record"), ",".join(bad)[:60] or "-", "yes" if r["isDraft"] else "no", r["title"][:50]]))
' || echo "(could not read the open PRs)"

echo "== last $MERGED merged PRs of @me and their staging deploy"
gh pr list -R "$REPO" --author @me --state merged --limit "$MERGED" --json number,mergeCommit,mergedAt,title 2>/dev/null |
python3 -c '
import json, subprocess, sys
for r in json.load(sys.stdin):
    sha = (r.get("mergeCommit") or {}).get("oid", "")
    if not sha:
        print("#%s\t-\tno merge commit" % r["number"]); continue
    out = subprocess.run(["gh", "run", "list", "-R", sys.argv[1], "--commit", sha, "--json", "name,status,conclusion"], capture_output=True, text=True).stdout
    deploy = [x for x in json.loads(out or "[]") if "deploy-staging" in x["name"]]
    state = ("%s/%s" % (deploy[0]["status"], deploy[0]["conclusion"] or "-")) if deploy else "no deploy run yet"
    print("#%s\t%s\t%s\t%s\t%s" % (r["number"], sha[:9], r["mergedAt"][11:16], state, r["title"][:50]))
' "$REPO" || echo "(could not read the merged PRs)"
