#!/usr/bin/env bash
# handoff.sh lists only the pending drafts with green checks. No network: gh is a stub.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
command -v jq >/dev/null || { echo "handoff: no jq, skipped"; exit 0; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/gh" <<'S'
#!/usr/bin/env bash
if [ "$1" = search ]; then printf 'u1\nu2\nu3\n'; exit; fi
case "$3" in
  u1) j='{"url":"u1","body":"Local test: pending","headRefOid":"a1","headRefName":"b1","statusCheckRollup":[{"conclusion":"SUCCESS"}]}' ;;
  u2) j='{"url":"u2","body":"Local test: pending","headRefOid":"a2","headRefName":"b2","statusCheckRollup":[{"conclusion":"FAILURE"}]}' ;;
  u3) j='{"url":"u3","body":"we talk about Local test: pending","headRefOid":"a3","headRefName":"b3","statusCheckRollup":[{"conclusion":"SUCCESS"}]}' ;;
esac
while [ "$1" != -q ]; do shift; done
printf '%s' "$j" | jq -r "$2"
S
chmod +x "$T/gh"
out=$(PATH="$T:$PATH" bash "$ROOT/claude/scripts/handoff.sh")
[ "$out" = "u1 a1 b1" ] || { echo "FAIL: want 'u1 a1 b1', got '$out'"; exit 1; }
