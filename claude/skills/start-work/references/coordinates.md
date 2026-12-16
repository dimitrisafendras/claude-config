# Fixed coordinates of start-work

Read this at the start of a run. "This folder" is the folder of the `start-work` skill.

| Thing | Value |
|---|---|
| Projects | every git repo in `~/Projects`, found by `list-projects.sh` (surfaces come from the files; optional `~/.claude/projects.conf` overrides a folder, hides one with `!folder`, or marks the project that owns the ticket board with `board`) |
| Inbox script | `morning.sh [folder ...]` in this folder. One JSON object on stdout. With folders, only those projects |
| Work Monitor | one artifact for each day document, made at the first write of the day: publish `monitor.html` of this folder with the Artifact tool (title `Work <day id>`, icon `dashboard`), declare the `db` capability, and save its URL in `~/.claude/work-monitor/<day id>.url`. Reuse the artifact when that file exists. It is deleted when the day is done ("Closing the day"). Collections, fields and write rules: `references/monitor.md` (read it before the first write) |
| Extra sources | each `~/.claude/start-work.d/*.md` is one source (a ticket board, an error tracker). Each says how to check its connection, how to collect rows, and how to classify them. A line `Project: <folder>` in its first 10 lines ties it to one project; a file without that line is for every run. Read the files of the scope at the start |
| Setup repo | the path in `~/.claude/claude-config.repo` (`install.sh` writes it). When the file is missing, the folder that the link `~/.claude/skills/start-work` points to, without `/claude/skills/start-work` at the end. When that is not a link, `~/Projects/claude-config` |
| Today | the date in the session context |
