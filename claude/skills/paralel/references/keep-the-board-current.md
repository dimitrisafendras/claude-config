# Keep the board current

This is the canonical version of the board rules, for any board (`ticket` skill, `references/board.md`). Skills that touch tickets carry a short copy that points back here. The board's extra source file in `~/.claude/start-work.d/` adds what is specific to that board: the tool calls, the exact status names, the ids, and any release rule. Read it when a ticket is involved.

The board should show where each task really stands, so someone who only looks at the board knows what is happening without asking. The status says *where* the work is. A comment says *something the status can't*. The agent makes the moves that happen while it works; the dispatcher makes the ones that follow a merge or a release, one call each.

## The flow on the board

Work starts from a ticket and ends on it. Each step leaves its mark there:

| Step | On the ticket |
|---|---|
| Intake | A ready ticket (`ticket` skill, `references/ticket-definition.md`). Work with no ticket gets one first, when the user asks for it or a skill of the user says so |
| Plan | An epic gets its subtasks and dependencies |
| Start | **in progress** |
| Decision or blocker | A comment with the question or the decision record, and **blocked** when the work stops |
| PR | The PR points to the ticket. **in review** |
| Merge | **done** |
| Verify and release | The closing record, then **released** when there is evidence |

**Closing record.** One comment when the ticket reaches done: what changed, the PR, how it was verified (the result of each acceptance criterion), and what is left. A board whose source file forbids it keeps that rule.

Control from the board (start, questions, answers, stop) is in `board-control.md`. Every agent comment starts with `Claude:`.

## Who writes

One ticket has one writer at a time: the agent that holds its claim.

| Agent | On the ticket |
|---|---|
| Coordinator | Creates epics and subtasks. Moves the states that follow a merge or a release |
| Lane agent (holds the claim) | **in progress**, **blocked**, decision comments. In a lane loop, every later step to the close |
| Sub-agent | Writes nothing. It reports to its lane agent: what it did, each criterion met or not, and each difference from the ticket |
| Reviewer | Writes nothing. It reports to the agent that started it |
| Loop with no person | The same rules. A question becomes a decision record and a comment |

A source file that lets only the coordinator write wins. Read the ticket again after a write: a tool can report success and change nothing. Never write on the ticket of another person.

## Claim on the board

Sessions on other computers and accounts see only the board. A claim on one computer (`claims.sh`, `ops-board`) does not stop them. So each start is marked on the ticket, before the first edit:

1. Read the ticket and its comments again. It is free when its status is ready and no open claim is on it. A claim is open until a later `release` comment of the same name.
2. Set the status to **in progress** and comment `Claude: claim <name> <UTC date and time>`. The name is unique: the computer or thread, and the session.
3. Read the comments again. An older open claim wins: comment `Claude: release <name>` and leave the ticket, its status too.
4. Release when the work ends or stops, for example at the open draft, a question or a `stop:`.

A ticket that waits for an answer is free again when an `answer:` comment is newer than the question. Never take over an open claim of another session. An open claim with no new comment or commit for 24 hours is a case of "Stop and ask". The same claim covers a test of a draft on another computer.

## States

**Status, in order.** Statuses differ between boards: read the exact names once (the source file says how) and pass them in the agent's prompt.

| Status | Means | Who moves it |
|---|---|---|
| **in progress** | Work on it has started | agent, when it starts |
| **blocked** | Stopped on something outside the task; the comment names it | agent, when it stops |
| **in review** | The code is written, reviewed and merged into the feature branch, whose draft PR is open | dispatcher, after the merge |
| **done** | Merged to the default branch, unless the board's source file says otherwise | dispatcher, after the feature PR merges |
| **closed** | Released to production, with release evidence | dispatcher, once the evidence exists |

- **done means merged**, even when a deploy, a measurement or a flag switch is still pending. A ticket with more of its own work still in flight on another feature stays **in review** until that one merges too.
- **closed means released.** Close a ticket only when its merge commit is in a production release and that release went out. The source file says how to prove it. No release evidence, no **closed**. A `done` ticket that waits for a release is in the right state, not a stale one.

**Subtasks and their parent.** When a subtask changes status, move its parent (an epic) to the most advanced status that all its open children have reached, for example **scoping** or **in design** on a board with those statuses. Never move the parent past its least advanced open child, and never to **done** or **closed** before all children are there. A board view can hide subtasks: when the user sees no change, read the view settings and check how it shows subtasks (for example `settings.show_subtasks`). If it collapses or hides them, offer to show them as separate cards, and change it only on a yes.

**Comment only when the status can't say it.** A comment that repeats the status ("started", "merged", "in review now") is noise people learn to skip, and then they miss the one that mattered. Write one when:
- **The scope moved.** Part of the ticket was dropped, split off into a new ticket (link it), or more was done than it asked for. Say what changed and why.
- **The implementation diverged** from what the ticket or its design described. It took a different approach, layer, data model or API shape than written, or a stated assumption turned out wrong. Say what was built instead and why. A reviewer reading the ticket against the PR should not be surprised.
- **It's blocked.** Name the blocker and what unblocks it.
- **A decision is needed:** a case of "Stop and ask" in `~/.claude/CLAUDE.md`. Put the question in the comment. Don't guess.
- **Verification couldn't be done or failed** (see the dev skills' verify sections), or something is still outstanding after **done**: a deploy step, a migration to apply by hand, a flag to switch, a follow-up ticket.
- **A triage verdict with no code change.** The comment is the result. The status stays where it is for the user to decide.

When you do comment, include the evidence: links, commit SHAs, PR numbers, test counts, error-tracker facts. Never write "should be fixed". The PR link itself needs no comment when the ticket id is in the PR body (`Refs: <ticket id>`).

**Limits:**
- Only touch tickets the task covers. Never reassign, re-date or re-prioritise a ticket, and never set **done** or **closed** without the evidence above.
- Changing a status or posting a comment is outward-facing. Invoking this skill, or any skill that points here, authorises the transitions and comments above for the tasks in hand, and nothing beyond them.
