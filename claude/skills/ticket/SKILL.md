---
name: ticket
description: Write, check and update tickets on any board (Jira, Trello, GitHub or another). A task, bug or epic that an agent can do with no questions, and a record on it of what was done. Use for "/ticket", "create a task", "file a bug", "write an epic", "split this into tickets", "is this ticket ready", "refine the backlog", "update the ticket".
argument-hint: "[task|bug|epic] <what to do> | check <id> | update <id>"
model: opus
effort: medium
---

# Ticket

A ticket goes from the board to a merged pull request with no person in it. That works only when the ticket says what "done" is. The one definition of a ready ticket is `references/ticket-definition.md`. What a board must give, for any tool, is `references/board.md`. Read the two first.

## Create

1. Read the board's source file in `~/.claude/start-work.d/`. It names the list, the fields and the statuses. Use the file of the repository that you are in. No file: ask which board.
2. Get the facts from the request, the code and the linked tickets. Search the list for an open ticket with the same subject. If one exists, show it and stop.
3. Write the description with the template of the definition. An epic also gets its subtasks, each one a ready ticket.
4. Write it to a file in the scratch folder and run `bash ~/.claude/ticket-check.sh --type <type> <file>`. Correct each line that it reports.
5. A missing fact that permits two different results is a question to the user ("Stop or decide" in `~/.claude/CLAUDE.md`). Ask it. With no answer, keep it under `## Open questions` and set the status `backlog`.
6. Create the ticket: title, description, type, priority and the fields of the source file. Ready: status `to do`. Not ready: `backlog`. For an epic, create the epic first, then the subtasks under it, then the dependencies.
7. Read it back. Report the link, the status and what is still open.

## Check a ticket that exists

1. Fetch the description. Write it to a file and run `ticket-check.sh`.
2. Read it against the definition. The script sees only the form. You judge if each criterion can pass or fail, and if two readings give different code.
3. Report what is missing and propose the text. Change the ticket only when the user asks. Never change the ticket of another person.

## Update

The flow on the board, who writes, and what goes on the ticket are in the `paralel` skill, `../paralel/references/keep-the-board-current.md`. Follow it. One owner writes: the agent that holds the claim.

## Limits

- Create tickets only when the user asks, or when a skill that the user started says so.
- Never add a list, a field, a status or a template to the board. Those belong to the whole team.
