---
name: board-watch
description: Three times a day on weekdays. Reads the boards, brings ticket states in line with the merged PRs, tests the drafts that wait for this computer, and starts the ready tickets of projects that have no cloud project.
schedule: "0 10,14,18 * * 1-5"   # 10:00, 14:00 and 18:00, Monday to Friday, local time
skills: [start-work, paralel, ticket]
---

You run alone. Nobody watches. The cloud projects do the tickets; this run keeps the boards current and tests the drafts that wait for this computer.

Hard rules:
- Limits: at most 60 tool calls and 30 minutes, not counting the lanes that you start. At a limit, write the report and stop.
- Only tickets of the user. Never reassign, re-date or change a priority.
- Start only a ticket that is ready (`ticket` skill, `references/ticket-definition.md`), not blocked, with no open decision record no open claim on the ticket (`paralel` `references/keep-the-board-current.md`, "Claim on the board") and no claim (`bash ~/.claude/claims.sh list`).
- Never push a release tag, never send a message to other people, never touch secrets, sign-ins or money.
- A denied tool call is not a failure: write it in the report, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing.
2. Read each source file in `~/.claude/start-work.d/` and fetch its open tickets. No source file: write that in the report and end.
3. Bring states in line: a merged PR of the user whose ticket is not done moves to done, with the closing record (`paralel`, `references/keep-the-board-current.md`).
4. A ticket with no acceptance criteria, or with two readings: add one decision record with `bash ~/.claude/decisions.sh add --id ticket-<id> --ticket <id> --question "<what is missing>" --option "write the text" --option "leave it" --default "leave it"`. Do not change the ticket.
5. Board control (`paralel`, `references/board-control.md`): for each ticket with an open question, look for an `answer:` comment of the user and continue its work; for each running ticket, obey a `stop:` comment. Each new question goes to the ticket as a comment too.
6. Drafts from cloud threads: for each line of `bash ~/.claude/handoff.sh`, start one session that follows `paralel`, `references/cloud-project-flow.md`, steps 4 and 5.
7. A project that has a cloud project (a file with its address in `cloud-projects/` of the profile; the threads there work its tickets): start no ticket or PR session for it here. Its drafts that wait for a test are the only work for this computer. For the other projects: run `bash ~/.claude/mem-budget.sh`. Start the ready tickets with the dispatcher of their project, one session for each, up to the memory room.
8. Write the report to `~/.claude/routines/reports/board-watch-<YYYY-MM-DD-HHMM>.md`: the states that changed, the tickets that started, and the tickets that wait and why.
9. Run `bash ~/.claude/autonomy.sh stamp board-watch`.
