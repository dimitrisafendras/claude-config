# Lanes: several independent pieces at once

The plan in `plan-the-fan-out.md` decides when lanes are needed; read this once it does. Read it when the work has several independent lanes (an epic, a list of tickets, a refactor plan). Each lane gets one nested session that finishes its work alone (`lane-loop.md`); this session is the coordinator, which plans and reads. Throughput comes from parallel lanes; safety comes from lanes that never touch the same files and a reviewer on every change.

Before every spawn, apply `memory-budget.md`. Why lanes are cut this way: `why-this-exists.md`.

Usage: `/paralel <epic or task id(s) or URL, or a short description of the work> [max-sessions=N]`.

## Phase 1: Gather the work (cheap, yourself)

1. Read the input: the epic with its description and subtasks, or each named ticket, through the board tools that the board's extra source file in `~/.claude/start-work.d/` names (ids, workspace and call shapes are there). Keep only open items (backlog / to do / in progress / blocked whose blocker is gone). Note anything marked done or Closed that the code contradicts. Report it, don't silently redo it.
2. Do not read the codebase here beyond one grep per item to learn which area it touches. Sizing and implementation are the lanes' job.

## Phase 2: Cut lanes

Default: one lane per ticket or unique task. Merge items into one lane only when they would edit the same files, so that **no two lanes edit the same files**:

| Signal | Put together in one lane |
|---|---|
| Same app area (web stores, mobile stores, one backend module) | yes |
| One item's output is another's input (lib extract → adoption) | yes, ordered inside the lane |
| Dependency / lockfile changes | one lane owns them; others merge `origin/main` and regenerate after it lands |
| Cross-cutting config (every lib's tsconfig, CI workflows) | its own lane, or last |
| Final audit / verification item | the coordinator or the longest-lived lane, last |

- One lane per ticket, capped by the memory budget (`memory-budget.md`). More sessions than independent file sets (or than RAM allows) just means conflicts or a crash. `max-sessions=N` caps it further.
- A trivial item (one or two tool calls' worth) stays with the coordinator.
- If an existing linked session already has context for an area, give it that lane via `SendMessage` instead of starting a new one, and tell it what is no longer its job.
- Respect repo caps. A repo can cap open PRs for one epic (a decision record or its `CLAUDE.md` says so). Lanes check the open PRs of that epic with `gh pr list --search "<epic> in:title is:open"` before opening one.

## Phase 3: Start the lanes

First check that `start_session` is in this session's tools (ToolSearch). If it is not, use the section "No session tool" at the end of this file in place of the steps below.

For each lane, in one message (call `mcp__ccd_session__mark_chapter` first when starting two or more), write a bold title line and a sentence, then `mcp__ccd_session__start_session` with:

- `initiation: "user_asked"` (running `/paralel` is the ask), `context: "fresh"`, `use_worktree: true`, a plain `branch_name`, a short `name`, and the `model` that the plan names for this lane (default `sonnet`; `plan-the-fan-out.md`, section 3).
- **`prompt`**, the brief:
  - The user manages only the coordinator. A lane puts no question to the user and never waits for the user. Decide by `~/.claude/CLAUDE.md`, "Stop or decide": a case of "Decide and record" is yours to take; a case of "Stop and ask" becomes a decision record and `needs-you`. A tool call that is refused or needs a prompt: do not retry it and do not wait; send the coordinator the exact action and the reason, then continue with what is not blocked.
  - Models: the `automodel` mod, when installed, picks the model and effort for each of your turns. Do not set a fixed `/model` and do not fight it. Your agents are different: each one gets the explicit model and effort from your sizing, and that choice wins over `automodel`.
  - Register the lane with the tool `mcp__ops-board__lane` (`claim`, then `update` at each state change, `release` at the end). If the tool is absent, use `bash ~/.claude/claims.sh` and the ledger file as before, and report each state change to the coordinator with `SendMessage`. Never poll CI or sleep to wait for it.
  - **Finish alone** (`lane-loop.md`): PR, CI fixes (at most 40 fix tries for each PR), merge turn, deploy check, staging verify, ticket close, cleanup. Do not wait for the coordinator, and do not merge by hand: the merge turn of `merge-when-green` merges the PR.
  - **Done criteria and the check** (from the coordinator's plan): before any edit, call the tool `mcp__verify-gate__set` with the check command and the one-line criteria. Never edit, skip or weaken the check. Report `review` only after the check passes, and put the command and its result in the PR body (`keep-it-running.md`, 6).
  - **Environment first** (only when the plan marked the lane `env`): invoke the lane's environment skill before any work: `start-web-dev` for web, `start-mobile-dev` for mobile. It boots the dev server or simulator from this lane's worktree, opens the app and returns. It starts nothing else: you are the dispatcher of this lane. A backend, docs or infra lane has no `env`: skip this.
  - First line: you are a **lane**. Invoke `/paralel`, skip step 0 (do not start sessions of your own) and work in dispatcher mode, with subagents on `<feature>--<sub>` sub-branches and a separate risk-sized reviewer before each merge.
  - The memory rules: agents as the coordinator's plan says for this lane (default one running subagent, at most 3 on disjoint paths), `mem-budget.sh` before every heavy job, targeted tests locally, dev servers stopped when done.
  - The lane's items with ticket ids, in order, and which can run in parallel inside the lane.
  - Done = each item is a main task with its own PR from a plain-named feature branch cut from `origin/main` (never a `claude/` branch). The lane's subagents work on sub-branches of it and never open PRs. The lane ends `done` or `needs-you` (`lane-loop.md`, "The end state").
- **`background`**: the repo and its rules (CLAUDE.md: no AI attribution, root installs, no `--legacy-peer-deps`, required checks unfiltered), who owns the lockfile, the PR cap, what the other lanes are doing (so they stay out), standing user rules (e.g. a designer's UI wins over ours; never touch a named repo, flag or release tag).

Then, in this session, dispatch any coordinator-owned item to a background subagent (`Agent`, `run_in_background: true`, explicit model and effort) under the dispatcher rules in `../SKILL.md`, so the coordinator is never idle-waiting.

Tell the user in a few lines: which lanes started, what each owns, what the coordinator kept.

## Phase 4: Coordinate until done

The coordinator reads; the lanes act. It does not merge, close a ticket or clean up for a lane.

- **Merge order:** when two lanes' PRs touch the same files after all (it happens: shared components, CI), the first green PR merges. Tell the other lane to merge `origin/main` and resolve, keeping the merged side's intent (a designer's UI always wins).
- **Shared contracts:** a lib or backend change another lane depends on lands first; message the dependent lane once it is on `main`.
- **Lane reports are claims:** verify a "merged" with `gh pr view <n> --json state,mergeCommit` before relaying.
- **Blocked lanes:** a lane blocked by a hook or permission it can't clear: take the piece over with a subagent here (check its saved WIP branch first) and tell the lane to drop it. Never run something a lane was refused by its permission check without the user's own go-ahead.
- **Relay** each merge to the user in one line with the PR link; keep a running table (lane, item, PR, state) and reprint it when asked "status?".
- **Metrics:** if the work promises a measurable gain, have one lane own measuring before/after and publish it (an Artifact page), updated after each merge.

## Phase 5: Close

When every item is merged: run (or have a lane run) the final audit item against the epic's "Done when", fix what it finds, move the epic to done, give the user one summary (PRs, what moved, what is left and why), then clean up:

1. **Check each lane's cleanup.** Each lane removed its own worktree and branch (`lane-loop.md`, stage 10). Run the wind-down sweep of `cleaning-up-worktrees.md` for leftovers: no orphan sub-branch worktrees, no unmerged sub-branch (never `--force`, never `-D`). Remove a merged leftover with the `cleanup` skill rules (clean, pushed, merged only; never delete a remote branch).
2. **Stop what you started:** dev servers, simulators, Metro, background shells.
3. **Archive the finished lane sessions** with the `cleanup` skill rules, and record it (decide and record). Never delete a session.
4. **Mark the ledger** `done, cleaned` per lane, and print it one last time.
5. **Propose rule updates.** List each mistake that a lane repeated or that you corrected twice, with one proposed line for the repo's `CLAUDE.md` (or a hook). Do not change a rule file yourself.

A lane that is not merged keeps its worktree and its session. Say so in the summary.

## Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Two lanes keep conflicting | Lanes cut by ticket, not by files | Re-cut: move one item to the other lane, or sequence them |
| Lockfile conflicts every merge | More than one lane changes deps | One lane owns deps; others regenerate at the root after merging main |
| A lane pushes from `claude/...` | Worktree default branch name | Lanes create plain feature branches from `origin/main`; never push the worktree branch |
| A lane's agent can't write files | Cross-worktree write hook | Agent enters its own worktree (`EnterWorktree`) or the coordinator takes the piece |
| PRs pile up unopened | Repo PR cap | Lanes queue; `ci-watch` merges green ones at once, which frees slots |
| The desktop app runs out of memory | Too many sessions or parallel test suites | Archive finished sessions, cap lanes and agents by `mem-budget.sh`, targeted tests locally; resume lanes from their pushed WIP |

## No session tool

A session that a schedule started has no `start_session` tool. A turn that an automatic event started can have the tool, and the app then refuses the start. In the two cases this session stays the coordinator and the day does not wait for a person. A lane then is a background agent of this session, not a nested session.

1. Run `bash ~/.claude/autonomy.sh check` and `bash ~/.claude/mem-budget.sh`; stop at a failure of one of them. The number of lanes is the smallest of: `room_for_heavy_jobs` of `mem-budget.sh`, 3, and the number of independent rows (rows with no shared files or contract).
2. With the `Agent` tool: for each lane, claim the row first (`mcp__ops-board__lane` with `claim`, else `claims.sh claim` with the lane name as owner). Then start the lane with `Agent` (it runs in the background and its report comes back as a message), with the model and effort that the dispatcher of the project names (`opus`/`high` for a lane of Nous), and the lane brief of the dispatcher. Add these lines to the brief: the lane works only in its own worktree, opens the PR when the check passes, reports the PR, the head SHA and the CI state, and never merges, never writes to the board and never waits for CI.
3. The coordinator does what a nested lane would do alone: it moves the ticket on the board, gives each PR to `mcp__ci-watch__watch` with `auto_merge: true`, and does the merge turn, the deploy check, the verify and the close when `ci-watch` starts a turn in this session. A report of an agent is a claim: check a PR with `gh pr view` before you write it.
4. When a lane agent ends, start the next queued row if memory allows. Never more lanes than step 1 allows.
5. Without the `Agent` tool, or with room for one lane: do the rows in this session, one ticket at a time, as `/autonomy run lane <ticket>` does (the claim, then the dispatcher of the project with `single`). Never two rows at the same time in one session without agents.
6. After each state change of a row (claimed, PR opened, CI red or green, merged, verified, closed, blocked) write the row to the Work Monitor in the same turn. The monitor is the truth of the day: write only what you checked (`gh pr view`, the board), never what a lane only said.

What to expect (seen in a real run):
- A lane that finds a ticket that is not ready (an open question, no acceptance criteria) stops before any edit and reports `needs-you` with one question. The definition of ready is in the `ticket` skill (`references/ticket-definition.md`). This is a "Stop and ask" case of `~/.claude/CLAUDE.md`, "Stop or decide". The coordinator moves the ticket to `blocked` with the question as a comment, releases the claim, and puts the question to the person (in a loop with no person: a decision record, then `needs-you`). After the answer it claims the ticket again and starts a new lane agent with the decision in its brief.
- A message "waiting on its own background work" is interim (the lane runs its reviewer). It is not a report: write nothing to the monitor for it.
- The repo's own reviewer agent types are not registered in the coordinator session. Tell the lane to run a general-purpose agent with the definition file of the reviewer as its brief.
- The agents stop when the coordinator session ends. Keep it open until the lanes report, or accept that the next session continues from the claims, the worktrees and the commits.
- When a lane ends, its memory is free: check `mem-budget.sh` and start the next row.

Start the lanes only after the plan and the report of the day are written, so a stop loses neither.

### When something fails

| Failure | Do this |
|---|---|
| `Agent` tool missing | Do the rows one by one in this session (step 5). |
| Memory below the floor | Queue the row. Start it when a lane ends. Never start a lane over the memory room. |
| Kill switch on (`autonomy.sh check` fails) | Start nothing. Write the state to the monitor and end. |
| A lane ends with no report | Read its worktree (`git log`, `git status`) and `gh pr list`. If there is a PR, go on from it. If there is only work, start a new agent in the same worktree with the old brief. If there is nothing, release the claim and queue the row. |
| The coordinator session ends | The agents stop. The next coordinator reads `claims.sh list`, the worktrees of the repo, the open PRs and the Work Monitor, and goes on from those. A claim expires after 4 hours without a heartbeat. |
| A lane report does not match the facts | Trust `gh pr view` and the board, not the report. Write the checked value to the monitor. |
| Two sessions claim one ticket | `claims.sh check` before each start. A held claim means: do not start. |
| `ci-watch` gives no turn (mod off, or the PR is watched by another session) | Read the PR once at the next turn. Never poll. To wait for an event use `gh event listen --resource <PR url> --timeout 30m`. |
| A required check is red | At most 40 fix tries for each PR, by a new lane agent in the same worktree. Then a decision record and `needs-you`. |
| The PR is blocked only by the review rule | Read the repo files. If they, or a standing yes of the user (`merge-when-green`, "The rule"), permit an admin merge and every gate holds (review done, exact-head checks green), run the merge command they name with the head SHA that you read. If not, a decision record. |
| The local smoke test cannot run (a missing profile or machine) | The PR body names it as an unverified failure class. After the merge, verify on staging. If staging cannot show it either, the ticket stays `on staging` and the monitor says what was not verified. |
| A write to the ticket board fails | Try once more. Then write a decision record, set the monitor row to `needs-you`, and go on with the other rows. |
| A monitor write fails with a version conflict | Read the document again and write the checked values again. |
| A sign-in page stops a staging check | A Microsoft OAuth button that one click completes: click it. A password, a code or a consent screen: `needs-you`. |
| The ticket changes while a lane works (status or assignee changed by a person) | Stop that lane, release the claim, and report. Never overwrite the work of another person. |

## Splitting: what the main thread keeps and what goes to agents

The main thread is the coordinator. It must stay light and free, so it can answer the person and read many reports. Split the work like this.

| Work | Who | Model and effort |
|---|---|---|
| Plan, sizing, the order of rows, claims, board moves, monitor writes, the merge command, questions to the person, checking a report against `gh` | Main thread | The session's own |
| A step of one or two tool calls (a `gh pr view`, one board move, one claim) | Main thread. An agent costs more than the step | none |
| The work of a ticket (code, tests, PR) | One lane agent for each ticket | `opus`/`high` for a lane, `sonnet` for its workers (Nous policy) |
| A domain review before a merge | One reviewer agent, never the author. Only for a change of behavior; a docs-only or mechanical change gets a self-review | `opus`/`high` |
| A fix try for a red check | The lane agent of that ticket, in its worktree. Use `SendMessage` to it when it is alive: it keeps its context | as its lane |
| A staging verify (a browser, the test plan, evidence on the ticket) | One verifier agent for each merged PR | `sonnet`/`medium` |
| Cleanup of merged tickets (`make wt-reset`, worktree, local branch) | One cleanup agent for all merged tickets of a pass | `sonnet`/`low` |
| Read-only research (a log, an error tracker, a long diff, what a hook does) | A research agent that answers in 15 lines or less | `sonnet`/`medium` |

Rules for a good split:
- **By independent files, then by ticket.** One lane for each ticket. Tickets that change the same files or the same screen run one after the other, not at the same time.
- **Inside a lane**, workers get disjoint paths (at most 2 or 3 at the same time) and a reviewer checks each piece. A small ticket needs no workers: the lane does it.
- **The main thread never reads a full diff, a full log or a long test output.** It asks the agent for a short report (the ticket, the PR, the head SHA, the gates and their results, what is unverified) and checks the facts with one cheap command.
- **A new agent only when it saves something.** A follow-up on the same ticket goes to the live agent with `SendMessage`, not to a new one. A task of five tool calls or more, or with heavy output, goes to an agent.
- **Memory and cost.** Start as many agents as `mem-budget.sh` allows, no more. Mechanical work uses the cheaper model. A test run is targeted, never the whole suite, unless CI cannot do it. Never Haiku.
- **Batch the cheap reads.** `bash ~/.claude/pr-gates.sh <owner/repo>` gives the gates of every open PR and the deploy state of the last merged PRs in one table. Use it in place of many `gh` calls. Independent tool calls go in one message.
- **Check a merge by the gates** (see `nous-paralel` for Nous): both required checks green on the exact head, the review verdict, no failed check. A `cancelled` deploy run that a newer run replaced is not a failure. Verify on the newest deploy that contains the merge commit.
- **If the `Agent` tool is missing** in a session, the main thread does the steps one by one (see "No session tool").
