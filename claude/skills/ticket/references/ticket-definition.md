# A ready ticket

The one definition. `ticket` writes to it, the dispatcher and the loops read it, and `ticket-check.sh` checks its form. A board's source file in `~/.claude/start-work.d/` adds the list, the fields and the status names.

## Ready

A ticket in the status `to do` is ready, and the loops work it. No tag and no other mark is necessary. Not ready stays in `backlog`.

Write a ticket so that an agent with only the ticket and the repository can finish it:

- Each acceptance criterion can pass or fail. "Works well" cannot.
- Two agents that read it write the same behaviour.
- It fits one pull request. A larger one is an epic.
- It has no open question and no empty part.
- Its blockers are dependencies on the board, not text.

## Task

The title starts with a verb and names the part: "Add an export button to the report page".

```markdown
## Goal
One or two sentences: what changes, for whom, and why.

## Context
What exists now. Links to the files, the tickets, the design and the decisions.

## Acceptance criteria
- [ ] When <action>, then <result that a person can see or a test can check>.

## Test plan
1. Where to run it (local, staging), the steps, and the result of each step.

Local test: needed | not needed (needed when a criterion needs a screen, a device, a sign-in or a local service)

## Out of scope
What this ticket does not change.
```

## Bug

A bug has the parts of a task, and these three:

```markdown
## Steps to reproduce
1. ...

## Expected
What must occur.

## Actual
What occurs, with the error text, the environment and the date.
```

## Epic

```markdown
## Goal
The result for the user, and how you know that it is there.

## Done when
- [ ] Checks for the whole epic, after all subtasks are merged.

## Subtasks
- One line for each, in order. Say which ones can run at the same time.

## Out of scope
What the epic does not include.
```

Each subtask is a real subtask on the board and a ready task or bug itself. Subtasks that run at the same time change different files. A subtask that needs a second one has a dependency on it.

## Fields

| Field | Rule |
|---|---|
| Type | Task, Bug or Epic |
| Priority | urgent, high, normal or low. Urgent only for a production problem, security or data loss |
| Size | XS, S, M or L, when the board has the field. XL is an epic |
| Surface | web, mobile, backend, infra or docs: the board's field, or the title |
| Assignee | Only the owner. No assignee when nobody owns it |
| Dependencies | "waiting on" links for each blocker |

## Old tickets

A ticket that has no such headings is not automatically refused. It stops only when it has no acceptance criteria, or when two readings give different code ("Stop or decide" in `~/.claude/CLAUDE.md`). Then name what is missing, and offer the text.
