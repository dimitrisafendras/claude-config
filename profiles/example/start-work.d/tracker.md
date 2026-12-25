# Tracker: <your ticket board>

Extra source for /start-work. Installed by the profile as `~/.claude/start-work.d/tracker.md`. Replace each `<...>` with your own values, and delete what you do not use.

The contract for any board is in the `ticket` skill, `references/board.md`.

## Ids and tool

- Tool: `<connector, MCP server or command>`.
- List or project: `<id>`. Ticket id in branches and PR titles: `<PREFIX-123>`.
- States: backlog=`<name>`, ready=`<name>`, in progress=`<name>`, blocked=`<name>`, in review=`<name>`, done=`<name>`, released=`<name>`.
- Fields: type, priority, size, surface, dependencies: `<the board's names>`.

## New tickets

`/ticket` writes them. Put here what the board needs more: `<required fields, default list>`.

## Connection check

One cheap call that proves the tracker answers, for example the tool that returns the current user. A failed check removes only this source from the inbox; say so in one line.

## Collect

- The open tickets assigned to you, due today or overdue, newest first. Name the tool and the filter.
- For each ticket, one row: `title`, `url`, `repo` (from the ticket's project or labels), `surface` (web, mobile, backend, infra, docs), `sev` (1 to 4), `size` (XS to L).

## Classify

- `needs-you`: the ticket waits for an answer of yours.
- `blocked`: a dependency is open.
- `queued`: ready to start.

## Keep the board current

Follow `paralel`, `references/keep-the-board-current.md`: who writes, the states, and the closing record. Name here only what differs: `<for example: only the coordinator writes>`.
