# Flows

The setup runs four flows. Each is a loop with no person in it. A person is needed only at the manual gates. Each flow has a trigger: a routine (time), an event (for example `ci-watch` sees a merge) or a manual run with `/autonomy run <loop>`.

## Kill switch and limits

- **Kill switch:** the file `~/.claude/autonomy.off`. While it exists, every loop stops at its next check. `/autonomy off [reason]` creates it. `/autonomy on` removes it. `/autonomy status` shows it with each loop, its last run and its next run.
- **Manual trigger:** `/autonomy run <loop>` runs one loop once, in the session. `/autonomy run lane <ticket>` runs the lane loop for one ticket. A manual run ignores the schedule, not the kill switch and not the limits.
- **Fix limit:** at most 40 automatic fix tries for each PR (red CI and conflicts), and 3 for a failed deploy, then `needs-you` with a decision record. Each try reads the lessons file of the repo (`~/.claude/ci-lessons/<repo>.md`) first and adds one entry after it. Each try after the first runs in a fresh subagent. The same red checks again do not stop the tries: the turn asks for another approach. The ci-watch option `autoMergeSkip` names the repos that auto-merge leaves alone (default: none).
- **Automatic in every repo:** merge on green (the one rule of `merge-when-green`; the repo's own protection and files can still stop it), staging deploy, staging verify.
- **Manual gates:** a production release (a release tag), messages to other people, money, secrets, sign-ins, destructive data actions, and the human review of a complex UX ticket (size M or larger, two or more steps) on staging before it closes. They appear only as decision records.

## Decision records

A loop that cannot go on writes one record and ends `needs-you`:

```json
{"id": "d-0001", "ticket": "SN-123", "question": "...", "options": ["a", "b"], "default": "b", "deadline": "2026-11-26T09:00:00Z", "reversible": true}
```

A reversible record takes its `default` at the `deadline`. An irreversible one never does. A ticket row can carry `next` (up to 90 characters): what the system does next and when.

There is one writer: `bash ~/.claude/decisions.sh add ...`. Loops, routines and mods call it; none writes `decisions.json` by hand. `nightly-cleanup` takes the default of each reversible record past its deadline (`due`, then `resolve`; the record stays in the file), but leaves a record open when the default is work for a person. `/autonomy status` shows the open records. No routine sends a push notification.

## Events: "no person was needed" as a number

Every loop adds one line to `~/.claude/autonomy/events.jsonl` for what it decides (`bash ~/.claude/events.sh add <src> <event> ...`); `decisions.sh` adds `decision-added` and `decision-resolved` itself. `bash ~/.claude/events.sh report --days 1` prints the PRs merged, the PRs merged with no decision record and no fix try, the fix tries, the flaky reruns, the holds by reason, the median hours from watch to merge, and the open decision records.

## The install is part of the flow

Every routine starts with `autonomy.sh check`. Exit 1 is the kill switch: the routine stops and says nothing. A missing script (exit 127) is an old install: the routine writes a report and a decision record (`install-drift`), and `/autonomy status` shows the open decision records. At the start of each session the `connect-doctor` mod compares the repo with `~/.claude` and says the same, with the fix: run `install.sh` in the main checkout. The scheduled tasks hold one line each (`Read ~/.claude/routines/<name>.md and do exactly what it says.`); `routines-sync.sh list` prints them, and `weekly-setup` reports a task that is missing or drifted.

A lane calls the tool `mcp__ops-board__lane` (`claim`, `update`, `release`): it runs `claims.sh` and writes the lane row in the paralel ledger in one call, so `ops-board` finds a silent or dead lane from facts that code wrote.

## 1. Start the day

Skill `start-work`. Trigger: `/start-work`, by hand. The scheduled work on tickets runs in the cloud projects, not on this computer.

Loop: housekeeping → inbox → one plan → start the work for each ticket that is not `blocked` and not `needs-you` → lanes (flow 2). Routines in this flow: `board-watch` (the boards and the drafts that wait for a local test), `sweep` (open PRs of the person).

Person needed: a row that is `needs-you`; any manual gate.

## 2. Do the work

Skill `paralel` (lane loop), with `ci-watch` and `merge-when-green`. Trigger: a plan row starts a lane; `ci-watch` wakes the lane at each CI event; `/autonomy run lane <ticket>` runs one lane now.

Loop: work → PR → reviewer → fix red CI and conflicts (at most 40 tries) → merge on green (`merge-when-green`) → deploy check → verify on staging → close the ticket → cleanup. Each lane ends `done` or `needs-you` with a decision record. Each lane writes the `next` field of its ticket row.

Person needed: CI that is red after 40 fix tries, a refused merge rule, any manual gate.

## 3. After the merge

Skills `deploy` and `cleanup`. Trigger: event. `ci-watch` sees the merge and starts `deploy`; `cleanup` runs right after for that lane. The routine `nightly-cleanup` is the net for all lanes.

Loop: wait for the staging deploy → test the PR test plan on staging → attach the evidence to the ticket → close the ticket → remove the worktree and branch.

Person needed: a failed deploy or failed verify (decision record), a sign-in page, and the production release. This flow never sets a release tag. A standing release yes in the profile can permit one outside of it.

## 4. Change the setup

Skills `ship-mod`, `setup-audit`, `sync-prefs`. Trigger: routines `weekly-setup`, `config-loop`, `repo-sync`; or `/ship-mod`. `weekly-setup` finds the loops that never ran or are late, reviews the memories, audits the repo, republishes the Setup Map page and updates the Claude releases digest.

**Local-first rule for a mod change:** edit the mod in the main checkout, run `/reload-plugins`, and use it. Open one PR only after the person approves the result. Then `ship-mod` commits, opens the PR and hands it to ci-watch, which merges it on green. On the merge turn `ship-mod` pulls main and installs.

Person needed: the approval of a mod change. The loops open PRs for the setup; they do not install mods by themselves.

## Loops and their routines

| Loop | Flow | Trigger |
|---|---|---|
| `board-watch` | Start the day | routine |
| `sweep` | Start the day | routine |
| lane loop | Do the work | event (`ci-watch`), `/autonomy run lane <ticket>` |
| `nightly-cleanup` | After the merge | routine |
| `config-loop` | Change the setup | routine |
| `weekly-setup` | Change the setup | routine |
| `repo-sync` | Change the setup | routine |

Every loop runs by hand with `/autonomy run <loop>`.
