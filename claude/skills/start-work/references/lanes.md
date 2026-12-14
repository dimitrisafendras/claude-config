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

## Coordinate

- Keep the monitor current from the session reports (see SKILL.md, "Work Monitor"). Check a claimed merge with `gh pr view` before you write it.
- Relay the user's reorders or drops to the session that owns the row, with `SendMessage` to its `local_…` id.
- A lane decides by `~/.claude/CLAUDE.md`, "Stop or decide". Show its open decision records to the user.
- A shared contract (`libs/`, an API used by two lanes): change it first in its own PR from the coordinator, then tell the lanes when it merges. No lane edits it.
- If `start_session` is refused, say so and do the rows as "No session tool" says.

## No session tool

A session that a schedule started has no `start_session` tool. A turn that an automatic event started can have the tool, and the app then refuses the start. In the two cases this session is the lane, so the day does not wait for a person:

1. Take the first dispatchable row. Run `bash ~/.claude/autonomy.sh check` and `bash ~/.claude/mem-budget.sh`; stop at a failure of one of them.
2. Run the lane loop for that one ticket in this session, as `/autonomy run lane <ticket>` does: the claim (`mcp__ops-board__lane` with `claim`, else `claims.sh claim` with this session as the owner), then the dispatcher of the project with `single` (work, PR, reviewer, CI fixes, merge turn, deploy check, staging verify, close, cleanup). `ci-watch` starts each later turn in this session.
3. Write the row states to the Work Monitor, because this session is also the coordinator.
4. When the row ends `done` or `needs-you`, take the next row. Never two rows at the same time: one session holds one checkout of work.

Start the lane loop only after the plan and the report of the day are written, so a stop in a row loses neither.
