# Fixed coordinates of start-work

Read this at the start of a run. "This folder" is the folder of the `start-work` skill.

| Thing | Value |
|---|---|
| Projects | every git repo in `~/Projects`, found by `list-projects.sh` (surfaces come from the files; optional `~/.claude/projects.conf` overrides a folder, hides one with `!folder`, or marks the project that owns the ticket board with `board`) |
| Inbox script | `morning.sh [folder ...]` in this folder. One JSON object on stdout. With folders, only those projects |
| Work Monitor | one artifact for each day document, made at the first write of the day: publish `monitor.html` of this folder with the Artifact tool (title `Work <day id>`, icon `dashboard`), declare the `db` capability, and save its URL in `~/.claude/work-monitor/<day id>.url`. Reuse the artifact when that file exists. It is deleted when the day is done ("Closing the day"). Collections, fields and write rules: `references/monitor.md` (read it before the first write) |
| Extra sources | each `~/.claude/start-work.d/*.md` is one source (a ticket board, an error tracker). Each says how to check its connection, how to collect rows, and how to classify them. A line `Project: <folder>` in its first 10 lines ties it to one project; a file without that line is for every run. Read the files of the scope at the start |
| Setup repo | the path in `~/.claude/claude-config.repo` (`install.sh` writes it). When the file is missing, the folder that the link `~/.claude/skills/start-work` points to, without `/claude/skills/start-work` at the end. When that is not a link, `~/Projects/claude-config` |
| Board URL argument | the URL of a board list given to `/start-work` is a one-run source: take the workspace id and the list id from the URL, use assignee "me", and use the rules of any source file for the same board tool. No file in `start-work.d/` is needed for a manual run, and the run makes none |
| Today | the date in the session context |

## Unassigned board

On a personal board the tickets often have no assignee, so the plan has zero dispatchable rows. When the plan has zero dispatchable rows and the board has unassigned open tickets, ask the user one time: "Is this board yours? Assign its N unassigned open tickets to you?" On yes, assign them to the user in one bulk call of the board tool (for example a bulk task update that adds an assignee), then classify again and continue. On no, report the plan as empty. In a run with no person, write a decision record that waits for the user (`needs-you`) and assign nothing. Never assign a ticket that has another person on it.

## Ready tickets

A ticket in the ready status of its board (`to do`) is ready. With no acceptance criteria, or with two readings, it goes to "needs you": say what is missing, and offer the text with `/ticket check <id>`. What a source file gives, for any board, is in the `ticket` skill (`../ticket/references/board.md`).
