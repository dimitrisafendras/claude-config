# Lanes in nested sessions

Read this when stage 4 has two or more lanes.

## Memory budget

`morning.sh` reports `memory.room_for_heavy_jobs`. Before each new session, run `bash ~/.claude/mem-budget.sh` again:
- exit 0: start the next lane;
- exit 1: wait. Start the lane when a session ends and the budget has room.

A web lane (dev server) and a mobile lane (simulator, Metro) are heavy. A backend, library or docs lane without a dev server is light: two light lanes count as one heavy lane.

## Claim before you start

The lane takes the claim, not the coordinator. The tool `mcp__ops-board__lane` claims with the id of the lane session as the owner, so a claim that the coordinator took under another name makes the tool refuse the lane, and the lane then has no ledger row.

- With the `ops-board` mod: for each row of the lane, run `bash ~/.claude/claims.sh check <board>:<ticket>` before `start_session`. The key is the board name of the extra source file and the ticket id. Exit 1 means another session owns the row: it is not in the lane. Name that owner in the plan and start the lane with the other rows. Take no claim and name no owner in the brief. The first step of the lane is `mcp__ops-board__lane` with `claim` (`paralel`, `lane-loop.md`, "Register the lane").
- Without the mod: run `bash ~/.claude/claims.sh claim <board>:<ticket> --owner <lane name> --note "<title>"` before `start_session`, and give the lane that owner name in the brief. If `start_session` fails, release the claims of that lane at once. The lane renews each claim and releases it at the end.

## Start each lane

Use `mcp__ccd_session__start_session` with:
- `initiation: "user_asked"` (running `/start-work` is the ask), `context: "fresh"`, `use_worktree: true`;
- `cwd` set to the lane's repo folder when it is not this session's repo;
- title `<Surface>: <repo> <date>`, and a short `name` such as `web-shop`.

The brief holds:
1. The first instruction: invoke the dispatcher skill as a lane (the project's dispatcher when a source names one, else `paralel`) and dispatch the rows below. The dispatcher decides the environment of the lane and runs it first when the work must be seen running.
2. The lane's plan rows with links, sizes, models and the "why" column, so the session does not fetch or rank again.
3. The board owner, and the rules of the extra source's file in `~/.claude/start-work.d/` about keeping its items current.
4. The cap: at most two work agents at once in that session.
5. What done means: the lane finishes each row alone, to `done` or `needs-you` (`paralel`, `lane-loop.md`), with a closing report with a state for each row.
6. Register the lane with the tool `mcp__ops-board__lane` and update it at each row state change. Without the tool, report each change to the coordinator in one line (row number, state, PR, CI). Do not write to the Work Monitor.
7. Keep going: when a row ends, take the next row of the lane at once. Do not stop for a progress report. Report only at the end of the lane or on a real blocker (a case of "Stop and ask").

## Coordinate

- Keep the monitor current from the session reports (see SKILL.md, "Work Monitor"). Check a claimed merge with `gh pr view` before you write it.
- Relay the user's reorders or drops to the session that owns the row, with `SendMessage` to its `local_…` id.
- A lane decides by `~/.claude/CLAUDE.md`, "Stop or decide". Show its open decision records to the user.
- A shared contract (`libs/`, an API used by two lanes): change it first in its own PR from the coordinator, then tell the lanes when it merges. No lane edits it.
- If `start_session` is refused, do the rows at once as "No session tool" says, and say so in one line. Never propose the lane as a card for the user to start: the user does not start lanes. A refusal comes in every turn that the user's message did not start, for example the turn after a lane note, so a queued lane that starts when another lane ends is usually a background agent.

## Heartbeat

A lane note starts a coordinator turn only some of the time. After a long run of automated side-session notes with no user message, the app holds further notes until the user writes. So the coordinator must not wait for notes to refill the lanes. The heartbeat is the fallback.

At stage 4, after the first lanes start, load `CronCreate` with ToolSearch and create one recurring, session-only job (not durable). Use the cron `17,47 * * * *` (twice an hour, off the :00 and :30 marks). Check the kill switch first (`bash ~/.claude/autonomy.sh check`): with the switch on, create no job. Use this prompt, a tested template. Fill in `<project>`, `<board list>` and `<needs-you tickets>`:

```
<project> lane heartbeat (coordinator check, read-mostly). Board list: <board list>. Needs-you tickets: <needs-you tickets>.
0) Run `bash ~/.claude/autonomy.sh check`. Non-zero: delete this job with CronDelete and stop.
1) Call mcp__ccd_session_mgmt__list_sessions {"linked": true}.
2) For each lane session:
   - "working": do nothing. An "idle" lane whose last report says its own background agents still run also counts as working.
   - "needs_input": tell the user in one line which lane waits and why (read its last event with list_events).
   - "failed", or "idle"/"unread" while its ticket list still has open tickets on the board that are not in review or done:
     send it one SendMessage: "Continue with your next ticket; report only when the list is done or a real blocker appears."
   - Finished, and other dispatchable tickets remain that no live claim holds (bash ~/.claude/claims.sh list): give them to an
     idle lane by SendMessage, or start one new lane if memory allows (bash ~/.claude/mem-budget.sh exit 0) and at most 3 lanes run.
     A refused start_session: run the lane as a background agent.
3) Never message a working lane, never duplicate a claim, never touch needs-you tickets.
4) If all lanes are done and nothing dispatchable is left, delete this job with CronDelete, do "Closing the day", and report the final state once.
Keep the reply to one or two lines unless something changed.
```

Write each state change that a heartbeat finds to the Work Monitor. When the needs-you list changes, delete the job and create it again with the new list.

A job lives only while this session runs, so the heartbeat stops when the user closes it. Without `CronCreate`, say so in one line in the plan report.

## No session tool

A session that a schedule started has no `start_session` tool, and some other sessions have none. Check with ToolSearch for `start_session` before the first lane. Without it, this session stays the coordinator and runs each lane as a background agent. The rules are in the `paralel` skill, `references/lanes.md`, section "No session tool". They apply the same way here: the number of lanes, the claim, the brief lines, the work of the coordinator, and the one-by-one fallback without the `Agent` tool. Write each state change of a row to the Work Monitor in the same turn, from what you checked.
