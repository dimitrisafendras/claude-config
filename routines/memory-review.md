---
name: memory-review
description: Weekly check of the memory files. Reads each memory file under ~/.claude/projects, and reports the entries that are stale, duplicate, contradictory or that belong in the setup. Changes no memory file.
schedule: "30 12 * * 1"   # 12:30 every Monday, local time
skills: []
---

You run alone on Monday. Nobody watches. Find the memories that are wrong; do not repair them.

Hard rules:
- Limits: at most 40 tool calls and 15 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- Read-only. The only things you write are the report and one decision record (with `bash ~/.claude/decisions.sh add`, never by hand). Do not edit, move or delete a memory file or a `MEMORY.md` index.
- A memory is private. Put the file path and one short line for each finding in the report. Do not copy a full memory into the report, and put no memory text in a decision record or a message.
- Do not ask questions. A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: write that in the report, with the fix "run install.sh in the main checkout", and go on without the scripts.
2. List the memory files: `ls ~/.claude/projects/*/memory/*.md`. No file means there is nothing to do: write a one-line report, do step 7 and stop. The file `MEMORY.md` of a folder is its index, not a memory.
3. Read each memory file. With more than 60 files, read the 60 that changed last and say so in the report.
4. Mark each memory with zero or more of these marks:
   - **stale**: it names a file, a script, a skill, a mod, a tool or a flag that does not exist now. Check each name before you mark it: `ls` for a path, `ls ~/.claude/skills` for a skill, `claude plugin list` for a mod. A name that you cannot check is "unsure", not stale.
   - **contradicts the setup**: it says the opposite of `~/.claude/CLAUDE.md`, `~/.claude/profile.md` or an installed skill. Name the line that it contradicts.
   - **duplicate**: two memories of one folder say the same thing. Name the two files.
   - **belongs in the setup**: it is a rule for all projects (how to answer, when to ask, how to merge), not a fact of one project. Such a rule must be a line in `CLAUDE.md` or in a skill.
   - **index drift**: a memory file with no line in the `MEMORY.md` of its folder, or an index line for a file that does not exist.
   - **old**: no change in 180 days. This is information only.
5. Write the report to `~/.claude/routines/reports/memory-review-<YYYY-MM-DD>.md` (make the folder when it is missing): the number of folders and files, then one table (folder, file, marks, the reason in one short line, the proposed fix: correct, delete, merge with <file>, or move to the setup). Put the memories with no mark in one count, not in the table.
6. If one memory or more is `stale`, `contradicts the setup` or `belongs in the setup`, add one decision record: `bash ~/.claude/decisions.sh add --id memory-review-<YYYY-MM-DD> --question "<n> memory files need a correction. The list is in the memory-review report." --option "correct them in a session" --option "leave them" --default "leave them" --src memory-review`. It has no deadline, because only a person permits a change to a memory. With no such memory, write no record.
7. Run `bash ~/.claude/autonomy.sh stamp memory-review`.

Send no message: only `daily-digest` sends one.
