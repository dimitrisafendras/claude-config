---
name: prefs-sync
description: Daily. Sends changed local Claude preferences to the repo as one PR on the branch prefs/sync. Never merges.
schedule: "0 19 * * *"   # 19:00 every day, local time
skills: [sync-prefs]
---

You run alone on a schedule. Nobody watches. Follow the `sync-prefs` skill exactly.

First run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.

Hard rules:
- Limits: at most 25 tool calls and 15 minutes. At a limit, stop and say which limit stopped you.
- One PR at most, on the branch `prefs/sync`. If a PR from that branch is open, update it. Never open a second one.
- Never merge, never delete a branch, never change a local file, never write in the main checkout.
- Do not commit when the safety check finds a secret or a company name in the core. Stop and report the file.
- Do not ask questions. If the desktop settings tool is not available, sync only the files and say so.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.
- Write the report to `~/.claude/routines/reports/prefs-sync-<YYYY-MM-DD>.md`: the PR link or "in sync", and the files in it.

Last, run `bash ~/.claude/autonomy.sh stamp prefs-sync`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/prefs-sync-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src prefs-sync`. If that script is missing too, say so in the report.
- Send no message: only `daily-digest` sends one. Then end.
