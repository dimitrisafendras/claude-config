---
name: loop-health
description: Weekly check of the loops. Reads autonomy.sh status, lists each loop that never ran or is late (no run within twice its period), and writes a decision record or a needs-you line for each, and reports each scheduled task that is missing or differs from the repo. Changes nothing else.
schedule: "0 11 * * 1"   # 11:00 every Monday, local time
skills: [autonomy]
---

You run alone on Monday morning. Nobody watches. Find the loops that stopped; do not repair them.

Hard rules:
- Limits: at most 20 tool calls and 15 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- Read-only. The only things you write are decision records (with `bash ~/.claude/decisions.sh add`, never by hand) and the report. Run no loop, register or change no scheduled task, and do not stamp another loop.
- Do not ask questions. A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. Run `bash ~/.claude/autonomy.sh status`. Each loop row gives its schedule (one or more cron lines), its last run and its next run.
3. Read the installed scheduled tasks, when the `scheduled-tasks` tool is there (`list_scheduled_tasks`, read only). Write one line for each task, `name<TAB>cron<TAB>prompt`, with a fourth column `off` when the task is not enabled, to `~/.claude/routines/reports/.tasks-<YYYY-MM-DD>.tsv`. Run `bash ~/.claude/routines-sync.sh check <that file>`. Each line it prints is one of:
   - `missing <name> <cron>`: the repo asks for this task and no task has this name. Needs-you line: "<name>: no scheduled task. Create it from `bash ~/.claude/routines-sync.sh list`."
   - `drifted <name> <reason>`: the task exists but its schedule or its prompt differs. Needs-you line with the reason: "<name>: <reason>. Update the task from `bash ~/.claude/routines-sync.sh list`."
   - `paused <name>`: the task exists but is not enabled, so it does not run. Needs-you line: "<name>: the task is paused. Turn it on, or leave it when the pause is on purpose." A template rule applies: `morning-prep` is paused on purpose when a `morning-<folder>` or `daily-<folder>` task exists; then put it in the report only.
   - `extra <name>`: a task that no routine file asks for. Put it in the report only.
   - `ok <name>`: nothing to say.
   If the tool is not there, or `routines-sync.sh` is not found, write "task list not checked" and the reason in the report, and go on.
   Then, for each enabled task whose loop never ran or is late (steps 5 and 6 use the same marks), read its last runs with `list_task_runs` (limit 3, read only; at most 6 tasks). A last run with the status `stopped`, `failed` or `needs_input` and no stamp is a run that stalled, most times at a permission prompt that nobody answered. Needs-you line: "<name>: its last run stalled (<status>). Open the task, set its permission mode, then press Run now once (routines/README.md, 'Permission prompts in a run')."
4. Find the period of each loop from its schedule: the shortest time between two runs. A loop with two times uses the shorter period. For a Monday-to-Friday schedule (`1-5`), count only weekdays, so a Friday run is not late on Monday.
5. Mark each loop:
   - **never ran**: the last run is `never`.
   - **late**: the last run is older than twice its period.
   - **ok**: all the others.
6. For each loop that never ran or is late:
   - A loop that never ran: write a needs-you line in the report: "<loop>: never ran. Register its scheduled task, or remove the routine." If step 3 said `missing` for it, one line is enough. For a template (`project-daily`, `project-morning`) add: "a template runs only when a project task uses it".
   - A loop that is late: add one decision record with `bash ~/.claude/decisions.sh add --id loop-health-<loop> --question "<loop> last ran <time>, its period is <period>. Run it now?" --option "run it now with /autonomy run <loop>" --option "leave it" --default "leave it" --deadline <the next day 09:00, ISO time> --src loop-health`. The same id replaces an open record, so there is never a second one.
   - Do not write a record or a line for an `ok` loop.
7. Write the report to `~/.claude/routines/reports/loop-health-<YYYY-MM-DD>.md`: the kill switch state, a table (loop, schedule, last run, period, mark), the result of the task check (each `missing`, `drifted` and `paused` task, and each task whose last run stalled), the needs-you lines and the ids of the new decision records. If all loops are `ok` and no task is missing or drifted, say so in the first line.
8. On any doubt about a loop, mark it in the report as unsure and write no record for it.
9. Run `bash ~/.claude/autonomy.sh stamp loop-health`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/loop-health-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src loop-health`. If that script is missing too, say so in the report.
- Send no message: only `daily-digest` sends one. Then end.
