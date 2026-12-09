---
name: weekly-setup-audit
description: Weekly audit of the claude-config repo. Reports findings and changes nothing.
schedule: "15 9 * * 1"   # 09:15 every Monday, local time
skills: [setup-audit]
---

You run alone on Monday morning. Nobody watches. Report; do not repair.

Hard rules:
- Limits: at most 40 tool calls and 30 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- Read-only. Change no file (the report and a decision record that `decisions.sh add` writes are the only writes), install nothing, push nothing, merge nothing, and run no sync or install script without `--check`.
- Do not ask questions. Do not apply any proposed fix.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
0. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
1. Run the `setup-audit` skill: `bash ~/.claude/skills/setup-audit/audit.sh`, then rank the findings by risk and write a one-line fix for each.
1b. Run `command claude -p "/skill-doctor"` once (`command` skips a shell alias). Copy into the report the skills that are "loaded but never used" and the "Plugins not used recently", with their context cost and last use. Report only: disable nothing. If it does not start or gives no table, write that and go on.
2. Write the report to `~/.claude/routines/reports/weekly-setup-audit-<YYYY-MM-DD>.md`: the counts, the ranked table, the unused skills and plugins from step 1b, and what could not be checked.
3. If there is any ERROR, put it first and say so in the first line of the report.
4. On any doubt, stop and end after writing what you have.
5. Run `bash ~/.claude/autonomy.sh stamp weekly-setup-audit`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/weekly-setup-audit-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src weekly-setup-audit`. If that script is missing too, say so in the report.
- Send no message: only `daily-digest` sends one. Then end.
