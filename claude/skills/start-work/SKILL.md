---
name: start-work
description: Start the working day across all projects in ~/Projects with one command: fetch and update clean default branches, run cleanup and the setup drift checks, collect the inbox (open PRs with red CI, comments or conflicts, plus every extra source the profile adds), rank one plan, publish it to the Work Monitor, and start the work. Use for "/start-work", "start work", "start my day", "what's on my plate today", "pick up my tasks".
argument-hint: "[project folder | surface] (optional: one project such as `my-app`, or one surface such as `web`; default: all projects)"
model: opus
effort: medium
---

# Start work

One command for the whole day: housekeeping, inbox, one plan, start, and a live monitor page. No choice of environment or mode.

## Scope: all projects or one

- **No argument:** all projects. The day document id is `<date>`.
- **A project folder** (a first column of `list-projects.sh`): that project only. Run `morning.sh <folder>`, read only the extra sources of that project, and use the day document id `<date>_<folder>` (its `date` field holds the same text).
- **A surface** (`web`, `mobile`, `backend`, `infra`): all projects, and the plan keeps only the rows of that surface.

**Project skills.** A project can have its own skills. An extra source file names them in its coordinates (`Dispatcher`, `Cleanup`, `Environment skill`). For rows and housekeeping of that project, use the named skill in place of `paralel`, `cleanup` or the generic environment skill.

## Fixed coordinates

Read `references/coordinates.md` at the start: projects, scripts, the Work Monitor, extra sources, today.

## Stage 0 — Use a prepared day

Read today's day document of the scope. When its `phase` is `inbox` and its `updatedAt` is less than 4 hours old (a morning routine prepared it), do not collect again: run `morning.sh` for fresh PR states (stage 1, step 1 only), keep the rows of the extra sources from the document, say "prepared at <time>" in one line, and go to stage 3.

When its `phase` is `plan` or `running` and its `updatedAt` is of today, another session coordinates this scope now (a morning loop or an earlier manual run). Join it, do not start again: say "joined the day of <time>" in one line, keep its rows and their numbers, and go to stage 3 with the rules of "A second coordinator" in `references/monitor.md`.

On both paths, show the monitor at once ("Show the monitor" in `references/monitor.md`).

Else start at stage 1.

## Stage 1 — Housekeeping (no questions)

1. Run `bash ~/.claude/skills/start-work/morning.sh` (add the folder for a project run). It fetches every repo, fast-forwards the default branch only when the main checkout is on it and clean, and lists your open PRs with a CI verdict. Keep its JSON.
2. Start the cleanup skill (the project's own when a source names one) in a background agent (`general-purpose`, `sonnet`, never a smaller model: this step deletes): dry run, then apply, archive only what its rules allow. A row of the dry run that the rules do not clearly allow is kept and reported. Do not wait.
3. Check the Claude setup for drift: run `bash <setup repo>/install.sh --check` (`references/coordinates.md`). Also run `bash <profile>/sync.sh --check` when the active profile folder (named or pathed in `~/.claude/claude-config.profile`) has a `sync.sh`. Exit 0 means no drift. On exit 1, put each printed line in `housekeeping.setupDrift` and add one `needsYou` line ("Claude setup drift: N items, see monitor"). Do not fix drift: run neither script without `--check`. Check the loops too, when the `scheduled-tasks` tool is there: write `list_scheduled_tasks` to a scratch file (`name<TAB>cron<TAB>prompt`, a fourth column `off` for a disabled task) and run `bash ~/.claude/routines-sync.sh check <file>`. Put each `missing`, `drifted` or `paused` line in `housekeeping.setupDrift`, with one `needsYou` line ("Loops: N scheduled tasks are missing, drifted or paused"). Create or change no task.
4. Check the connections with one cheap call each: `gh` (the script's `github_login`) and the check that each extra source names. A failed one removes only its source. Add a `needsYou` line with the source and the fix (for example "sign in to <server>"), and continue.
5. Write the day document to the monitor (see "Work Monitor") with `phase: "housekeeping"` and a `housekeeping` object: repos fetched, repos updated, repos not updated with the script's `note`, worktrees, free memory, setup drift.

## Stage 2 — Inbox

Collect the sources in parallel:

- **PRs** (from the script): keep a PR when CI is `red`, `conflict` is true, or `review` is `CHANGES_REQUESTED`. A green, approved, non-draft PR becomes a "ready to merge" row (ci-watch merges it by the one rule of `merge-when-green`). Other PRs (waiting for review, CI pending) go into one summary line, not into rows.
- **Extra sources**: one per file of the scope in `~/.claude/start-work.d/`, as that file says. Merge a ticket and a PR into one row when the PR title, branch or link carries the ticket id. What a source file gives, for any board, is in the `ticket` skill (`references/board.md`).

Update the day document: `phase: "inbox"`.

## Stage 3 — One plan

Classify each item: surface, severity (1 to 4), difficulty (XS, S, M, L) and model. Use the extra source's own classification rules when its file has them. Add a **repo** for each row; a PR row has its repo already. A source file can say which repo its items belong to (`projects.conf` marks the board's project with `board`).

**Ready tickets only.** A ticket with no acceptance criteria, or with two readings, goes to "needs you": say what is missing, and offer the text with `/ticket check <id>`.

**One owner for each ticket.** Before ranking, run `bash ~/.claude/claims.sh list` once and match each ticket row to its key (`<board>:<ticket>`). A row that another session owns (a live claim of an owner that is not this session) is not dispatched. Print it in its own group "running elsewhere" with the owner and the time left, and go on with the other rows. A row with no claim, or an expired claim, is free. Run `bash ~/.claude/claims.sh prune` first.

**Zero dispatchable rows but unassigned open tickets:** `references/coordinates.md`, "Unassigned board".

Order:
1. Severity 4: production incidents, security, new errors that many users hit.
2. PR fixes (red CI, conflict, changes requested): they are almost done.
3. Tasks, easiest first (XS, S, M, L); same size: severity, then most overdue.
4. Not dispatched, in their own groups: ready to merge, needs you, blocked, in review.

Print the plan as one table (`#`, item link, repo, surface, severity, size · model, why, due). Then write the plan rows to the monitor (`phase: "plan"`) and show the monitor ("Show the monitor" in `references/monitor.md`).

**What starts without a question (the day loop):** severity 4 rows, PR fixes (groups 1 and 2) and tasks (group 3) that are not `blocked` and not `needs-you`. Check `bash ~/.claude/autonomy.sh check` first: with the kill switch on, print the plan and start nothing. A `blocked` or `needs-you` row starts nothing; an open choice becomes a decision record (`paralel`, "Decisions"). Where a person is still needed: a production release, a message to other people, money, secrets, sign-ins, destructive data actions.

**Today's cut.** The inbox can hold 50 or more items. Put at most 12 dispatchable rows in the plan (the top of the order), plus the not-dispatched groups. Name the others in the day document's `headline` ("and 30 more for later"). The heartbeat refills the lanes (`references/lanes.md`, "Heartbeat").

## Stage 4 — Start

Group the dispatchable rows into **lanes**: one lane per (repo, surface) pair that has rows. Backend and infra rows of the board repo form one lane.

- **One lane or more:** this session is the coordinator and stays free: it plans, reads and writes the monitor, and it never implements a row itself. Start one nested lane session per ticket with `start_session`, through the project's dispatcher when a source names one, else `paralel`. Do not pass `single` for a ticket row. When `start_session` is not in this session's tools (for example a session that a schedule started), this session stays the coordinator and runs each lane as a background agent, up to the memory room (`references/lanes.md`, "No session tool"). For a project other than the current one, run from that project's checkout.
  - **Lanes start without a click.** Never propose a lane as a card. The app starts a session only in a turn that the user's own message started, so do the plan in the foreground, not in a background agent. When `start_session` is refused, also for a queued lane, run the lane at once as a background agent (`references/lanes.md`, "Coordinate").
  - Not more sessions than the memory budget allows. Queue the other lanes and start each when one ends.

Then start the heartbeat (`references/lanes.md`) and set `phase: "running"`. Each lane then runs the lane loop of `paralel` with no person in it (`paralel/references/lane-loop.md`). The `morning-prep` routine runs this day loop each morning.

## Work Monitor

Only the coordinating session writes to the day's artifact (`ArtifactData`), and only when a state really changes. `references/monitor.md` has the data, the write rules and "Show the monitor".

## Closing the day

When every lane reports `done` or `needs-you`, or the user stops: do "Closing the day" in `references/monitor.md` (one summary, `cleanup`, then delete the day's artifact).

## Boundaries

- **Only your work.** The plan holds only items assigned to you and PRs you authored. Never dispatch, move, comment on or close an item that belongs only to someone else. An item with several assignees is yours, but say who else is on it in the row's note.
- Never push a release tag, never merge to a default branch outside the merge rules of the dispatcher skill, never force-push.
- `morning.sh` is the only thing that updates a main checkout, and only by fast-forward. Report a checkout that is behind and dirty or on another branch; do not fix it.
- Never change due dates, priorities or assignees in an extra source. Never post routine progress comments.
- Repo rules in each repo's `CLAUDE.md`, and the rules in the global `CLAUDE.md`, bind every agent and session. A row that would break a rule becomes `needs-you` with the rule ID; never work around it.
