---
name: deploy
description: From a merged PR to a verified release: wait for the staging deploy, test the PR's test plan in the browser, then say how far it got to users. Use for "/deploy", "verify on staging", "check the deploy", "did the deploy work", "is it released", "is PR 123 live", "did it ship". "status" gives only the release answer.
argument-hint: "<PR number | commit sha | version tag> [repo] [status|mobile|production]"
model: sonnet
effort: medium
---

# Deploy

Follow a change after the merge: deploy, verify, release.

## Rules

- **Staging only.** Production only when the user names it in this turn, or when a standing release yes in the active profile covers it and each of its conditions holds. A release tag is never a loop step: it is a decision record.
- **Can start by itself.** `ci-watch` starts this skill after a merge in a lane loop. It then needs no approval for the staging wait and the staging verify. Check `bash ~/.claude/autonomy.sh check` first.
- **Never bypass CI or a failed deploy.** A failed deploy run stops the skill: report the run and the failing job. Do not re-run. Do not verify against the old build.
- **Read-only in the app.** No data changes, unless a test-plan item needs test data. Then use marked test data and say what was created.
- **Sign-in is the user's job.** At a login page stop and ask. Never enter passwords or codes. Exception: a Microsoft OAuth button that one click completes, with no password and no code (`CLAUDE.md`, "Stop or decide"). In a loop run, end `needs-you` with a decision record instead of a question.
- **No sleep loop and no `gh run watch`.** The `ci-watch` mod refuses both. `ci-watch` watches the deploy run of a merge commit and starts a turn when it ends.
- Do not merge here. If the PR is open, say so and stop (its lane finishes it; the one merge rule is in `merge-when-green`).

## Steps

1. **Resolve.** `gh pr view <n> -R <repo> --json state,mergedAt,mergeCommit,body,url`. Not merged: stop, say "not merged".
2. **Deploy run.** `gh run list -R <repo> --commit <sha> --json databaseId,name,status,conclusion,url`. Pick the staging deploy by name. None yet: check once more after a short wait, then report "no deploy run found".
3. **Wait.** Give the run to `ci-watch` (`mcp__ci-watch__watch` with the PR, or `/ci-watch add <n>`) and end the turn: it starts a turn when the run ends. When a turn starts with no event, read the run once with `gh run view <id> -R <repo> --json status,conclusion`; still running means end the turn again. To wait for an event without `ci-watch`, use `gh event listen --resource <PR url> --timeout 30m`. On a failure stop.
4. **Verify** (skip with `status`): build the checklist from the PR test plan, find the staging URL from the repo docs or the run, test each item in a tab the session controls. Details: `references/verify.md`.
5. **Release answer.** Tags that contain the commit, release runs, GitHub Releases, and for mobile the EAS builds. Details: `references/release.md`.

## Evidence and the loop

Attach the evidence to the ticket: the table below, the run link and a screenshot for each failed item. Set the `next` field of the ticket row ("staging verify running", "verified, ticket closes"). `verified` closes the ticket and lets `cleanup` run for the lane. A failed deploy is a deploy fix try on a follow-up PR, and a failed item is a new row of the lane (the end game of a lane: `paralel`, `paralel/references/lane-loop.md`). After 3 deploy fix tries the lane ends `needs-you` with a decision record (options: fix forward, revert; reversible).

## Report

Table: stage (merged, deploy, verify, tagged, released), state, link. Screenshots for each failed item. One sentence verdict. One line of what was not checked.

## Next

- Verify failed → `/paralel` with the failed items.
- All green and released → `/cleanup`.
- Want to watch other work → `/monitor`.
