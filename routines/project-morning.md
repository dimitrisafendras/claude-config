---
name: project-morning
description: Morning loop for one project. Prepares the day of that project (housekeeping and inbox of start-work), then starts its ready tickets with the dispatcher of the project, up to the memory room.
schedule: "30 8 * * 1-5"   # a default; each project's scheduled task sets its own time
skills: [start-work, paralel]
---

First run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.

This is a template. One scheduled task per project uses it. The scheduled task gives you the project folder (called PROJECT below). If it gives none, or the folder is not a line of `bash ~/.claude/list-projects.sh`, stop and write one line that says why.

You run alone. Nobody watches. Prepare the day of PROJECT, then start the work that is safe to start.

Hard rules:
- Limits: at most 60 tool calls and 45 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- The limits are for this session. They cover step 1 to the report. A lane has the limits of the dispatcher: a session that the dispatcher starts, and a row that this session does itself (step 5).
- Touch only PROJECT. Do not fetch, clean or read the inbox of another project.
- Run stage 1 (housekeeping) and stage 2 (inbox) of the `start-work` skill in the scope of PROJECT, then the dispatch of step 5. Do not run the stage 3 question: nobody answers it.
- Do not run the setup drift checks: the all-projects routine does them.
- The dispatcher is the skill that the `Dispatcher` line of a source file of PROJECT names, else `paralel`.
- The cleanup step uses the cleanup skill that a source file of PROJECT names, else `cleanup`, limited to PROJECT, and follows that skill's rules and nothing more.
- Start only tickets that are ready: assigned to the user, not marked `needs-you`, not `blocked`, not `in review`, not waiting for a person, and with no open decision record. Never start a needs-you or blocked ticket, also when its source says it is urgent.
- Start no more sessions than the memory room allows: run `bash ~/.claude/mem-budget.sh` before each start, and stop at its first "wait" (exit 1). Queue the rest.
- Do not merge, push to a default branch, delete, or close anything in the preparation. A lane (a started session, or this session in step 5 with no session tool) follows the dispatcher rules: merges on green by the one rule of `merge-when-green`, at most 40 automatic fix tries per PR, then needs-you with a decision record.
- A production release, a message to other people, money, secrets, sign-ins and destructive data actions are never done by a loop. Each one becomes a decision record (`bash ~/.claude/decisions.sh add`, never by hand; `routines/README.md` has the rules) and a `needsYou` line.
- Follow the ticket rules of the source files of PROJECT (ticket id, PR title, no AI attribution where a source says so).
- Do not ask questions. If a source fails (an extra source or `gh`), skip it, say so, and continue.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Stage 1: `bash ~/.claude/skills/start-work/morning.sh PROJECT`. If a source file of PROJECT has a rule "Done but not closed", apply the move that it names for each merged PR (the merge is the evidence), record it with `decisions.sh add` and `resolve`, and do not ask. Then cleanup in the background and the connection checks of the sources of PROJECT (the files in `~/.claude/start-work.d/` with the line `Project: PROJECT`, and the files with no `Project:` line).
2. Stage 2: collect the PRs of PROJECT and those sources as `start-work` describes.
3. Write the day document `<date>_PROJECT` to the Work Monitor with `phase: "inbox"`, a `headline` that says "prepared", and `needsYou` for items that need the user. Give a ticket row a `next` line (90 characters or less).
4. Rank the rows as stage 3 of `start-work` does and keep only the ready rows.
5. Start the work: run the dispatcher for the ready rows, one session per ticket, up to the memory room. A PROJECT that has a cloud project (a file with its address in `cloud-projects/` of the profile): start no ticket session for it, its threads work the tickets. PR fixes (red CI, conflict, changes requested) of the user's own PRs are ready too. Set `phase: "running"` and write which rows started, which wait for memory and which wait for the user. A scheduled session has no `start_session` tool. Then do steps 7 and 9 first, and after them run the ready rows as background agents of this session, up to the memory room, as `start-work` says (`references/lanes.md`, "No session tool"). Keep the Work Monitor current after each state change of a row. Add the end state of each row to the report.
6. Run `bash ~/.claude/autonomy.sh check` again before each session start and before each row that this session does. If it fails, start nothing more, write the report, and end.
7. Write a short report to `~/.claude/routines/reports/morning-PROJECT-<YYYY-MM-DD>.md`: the housekeeping result, the inbox counts, the rows started, queued and held (with the reason), the monitor link, and every skipped source.
8. On any doubt about a row, do not start it: put it in `needsYou` and go on with the next row.
9. Run `bash ~/.claude/autonomy.sh stamp project-morning`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/project-morning-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src project-morning`. If that script is missing too, say so in the report.
- Send no message. Then end.
