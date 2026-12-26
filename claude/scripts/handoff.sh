#!/usr/bin/env bash
# The drafts that wait for a test on this computer (paralel, cloud-project-flow.md).
# Reads GitHub only. One line for each: <pr url> <head sha> <branch>.
# A draft with a red or running check is left out. Exit 1 when gh fails.
set -uo pipefail
list=$(gh search prs --author @me --state open --draft --limit 100 --match body --json url -q '.[].url' Local test pending) || exit 1
for url in $list; do
  # the search matches words, so the line itself is read again here
  gh pr view "$url" --json url,body,headRefOid,headRefName,statusCheckRollup -q '
    select(.body | test("(^|\n)Local test: pending"))
    | select((.statusCheckRollup | length) > 0)
    | select([.statusCheckRollup[] | (.conclusion // .state) | select(. != "SUCCESS" and . != "SKIPPED" and . != "NEUTRAL")] | length == 0)
    | "\(.url) \(.headRefOid) \(.headRefName)"' || exit 1
done
