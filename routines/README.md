# Routines

A routine is a prompt that runs on a schedule with no one watching. Each file has frontmatter (`name`, `description`, `schedule`, `skills`) and the prompt the scheduled agent gets.

Routines are registered as scheduled tasks (the `scheduled-tasks` tool, or `/schedule`). The file in this repo is the source of the prompt and of the schedule. A task holds only one line, `Read ~/.claude/routines/<name>.md and do exactly what it says.`, so the task has no copy of the prompt that can drift. To change a routine, edit the file in the main checkout: the task reads the new text at its next run. Change the task only when the schedule changes. See "Create the scheduled tasks" below.

Rules for every routine:
- The first step is `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: the routine stops and says nothing. Any other failure (exit 127, "No such file") means that a script is not installed, which is an old install and not the kill switch: the routine does not stop silently. It writes a short report and one decision record (`decisions.sh add --id install-drift`), and `/autonomy status` shows the open decision records. The fix is `run install.sh in the main checkout`. The last step is `bash ~/.claude/autonomy.sh stamp <name>`.
- No routine sends a push notification. Each routine writes a report, a decision record or an event. `/autonomy status` shows the open records and the events of the last 24 hours.
- Safe when unattended: no deletes beyond what `/cleanup` allows. Merges and pushes only inside the autonomy scope below.
- It writes a report to `~/.claude/routines/reports/<name>-<date>.md` at the end.
- It stops on any doubt.
- Times are cron lines in local time.
- A denied tool call is not a failure: the routine writes it in its report and goes on, or stops on doubt.

## Permission prompts in a run

Nobody answers a prompt in a scheduled run, so a prompt stalls the run. In the desktop app each scheduled task has its own permission mode: set it when you create or edit the task, then press **Run now** once and choose "always allow" for the prompts that the routine needs. Later runs skip them.

The sign of a stalled run: the task's Runs pane shows the run as "stopped", the loop has no stamp in `autonomy.sh status` ("never", or an old time), and no report file exists. The usual cause is a task in the permission mode "Default" with no folder: it runs in a folder that the app made, so its first `bash ~/.claude/...` call asks, and waits until the app stops the run. A task that a session in Auto mode creates is saved in Auto mode. A task made in another mode needs **Edit** on its page: only a person can change the mode and the folder of a task.

`loop-health` reports each task that is missing, drifted, paused or stalled, one time each week. `/start-work` does the task check each morning (its stage 1, step 3), so a task that is gone is found on the same day.

Do not set `permissions.denyInsteadOfPrompting` for this. The setting is read only from `~/.claude/settings.json` or `--settings`, so it would also deny the prompts of your own sessions. A routine that runs with `claude -p` can use `--permission-prompts none` instead.

| Routine | Schedule | Skills | What it does |
|---|---|---|---|
| `nightly-cleanup` | 02:30 every day | `cleanup` | Removes dead worktrees and archives finished sessions. Takes the default of a reversible decision record at its deadline, but leaves a record open when the default is work for a person; never resolves an irreversible one |
| `config-loop` | 03:00 every day | `setup-audit`, `merge-when-green` | In the main checkout, only when it is clean and on `main`: pulls, `./install.sh --mods`, `./install.sh --check`, `setup-audit` read-only; sends the safe fixes as one PR on `config/nightly` that merges on green. Else it only reports the state |
| `morning-prep` | 07:30 Monday to Friday | `start-work` (stages 1 and 2), `paralel` | Housekeeping and inbox; writes the day document to the Work Monitor; then starts the ready tickets (not blocked, not needs-you, not waiting for a person) with `/paralel`, up to the memory room |
| `sweep` | 12:00 every day | `pr-sweep`, `merge-when-green` | `pr-sweep` with fixes: updates PRs that are behind, repairs conflicts and red CI (40 tries at most per PR); hands the ready PRs to ci-watch to merge on green; writes a decision record for each other PR |
| `weekly-setup-audit` | 09:15 every Monday | `setup-audit` | Audits this repo and reports; changes nothing |
| `weekly-claude-releases` | 10:00 every Monday | `setup-audit` | Adds the big Claude features and workflow changes of the last 7 days to `docs/claude-releases.md`, logs the merged improvements to `docs/claude-releases-improvements.md`, republishes its artifact (three tabs), writes update proposals and upkeep findings (old skills, retired names, old models) to `docs/claude-releases-proposals.md`, and opens one PR on `docs/claude-releases`; never merges |
| `loop-health` | 11:00 every Monday | `autonomy` | Reads `autonomy.sh status` and lists each loop that never ran or did not run within twice its period; writes a decision record or a needs-you line for each; reports each scheduled task that is missing, paused or stalled, or that differs from the repo (`routines-sync.sh check`); changes nothing else |
| `setup-map` | 11:30 every Monday | none | Runs the generator `claude/scripts/setup-map.sh` with an empty profile when it exists and republishes the Setup Map artifact (URL in `docs/setup-map-url`), so the page holds the core only; else stops with one line |
| `memory-review` | 12:30 every Monday | none | Reads each memory file under `~/.claude/projects` and reports the entries that are stale, duplicate, contradictory or that belong in the setup; writes one decision record when a correction is necessary; changes no memory file |
| `repo-sync` | 19:00 every day | none | Brings this computer in line with the repo, only when the checkouts are clean and on `main`: pulls, then `./install.sh` (the repo wins; a backup of the settings first) and `--mods` when a commit changed; reports the desktop app differences. Never writes to the repo. `/sync-prefs` sends local preferences to the repo, by hand |
| `project-morning` (template) | set per project | `start-work` (stages 1 and 2, one project), the project dispatcher | Prepares the day of one project, then starts its ready tickets up to the memory room |
| `project-daily` (template) | set per project | `start-work` (stages 1 and 2, one project) | Housekeeping and inbox of one project; writes the day document `<date>_<folder>`; starts no work |

Monday has five routines in the first half of the day: `morning-prep` 07:30, `weekly-setup-audit` 09:15, `weekly-claude-releases` 10:00, `loop-health` 11:00 and `setup-map` 11:30, then `sweep` at 12:00 and `memory-review` at 12:30. Before, five of them ran between 08:00 and 08:50, so they fought for memory and for the turn cap of the day (1000 automatic turns, `memory-governor`). The order is the one the flows need: the day is prepared first; the audit comes before the releases digest, which uses its findings; `loop-health` comes after them, so it sees their runs; `setup-map` is last because it only republishes a page.

## Create the scheduled tasks

Only the scheduled-tasks tool of the desktop app can create a task. `claude/scripts/routines-sync.sh` creates nothing: it says what must exist. One time, and again after a routine is added or its schedule changes:

1. Run `bash ~/.claude/routines-sync.sh list`. Each line is `name<TAB>cron<TAB>prompt`. A routine with two times gives two lines, `<name>` and `<name>-2`. The templates (`project-daily`, `project-morning`) give none: they need one task for each project (next section).
2. For each line, create one scheduled task with the `scheduled-tasks` tool (`create_scheduled_task`): the name, the cron line, and the prompt exactly as printed. Do not paste the routine text into the task.
3. Press **Run now** once for each task and choose "always allow" for the prompts that it needs (see "Permission prompts in a run").
4. Check: write the installed tasks to a file, one line each, `name<TAB>cron<TAB>prompt` (what `list_scheduled_tasks` returns), and run `bash ~/.claude/routines-sync.sh check <file>`. Add a fourth column `off` for a task that is not enabled. It prints `ok`, `missing`, `drifted`, `paused` or `extra` for each task and exits 1 when a task is missing or drifted. The `loop-health` routine does the same check every Monday and puts each missing or drifted task in its report.

## One routine per project

`project-daily.md` is a template, not a task. To add a daily routine for a project:

1. Make sure the project is a line of `bash ~/.claude/list-projects.sh`.
2. Tie the project's extra sources to it: add the line `Project: <folder>` to each of its files in `start-work.d/`.
3. Create one scheduled task with the id `daily-<folder>`. Its prompt says: read `routines/project-daily.md` from the main checkout of this repo, follow it, and PROJECT is `<folder>`. Give it its own cron line.
4. In the morning, `/start-work <folder>` uses the prepared day document and goes to the plan.

`morning-prep` does the same for all projects in one run. Use one or the other for a project, not the two.

To make the loop start work too, use `project-morning.md` in step 3 and name the task `morning-<folder>`. Turn off `daily-<folder>` for that project.

## Kill switch and manual run

`claude/scripts/autonomy.sh` (installed as `~/.claude/autonomy.sh`) controls all loops. The `/autonomy` skill wraps it.

| Command | What it does |
|---|---|
| `autonomy.sh check` | Exit 0 when loops may run. Exit 1, with the reason, when `~/.claude/autonomy.off` exists |
| `autonomy.sh off [reason]` | Makes `~/.claude/autonomy.off` with the reason and the time: all loops stop at their first step |
| `autonomy.sh on` | Removes `~/.claude/autonomy.off` |
| `autonomy.sh status` | The kill switch state, then each loop with its schedule, last run and next run |
| `autonomy.sh stamp <loop>` | Records a run in `~/.claude/autonomy/last-run.json` |
| `autonomy.sh run <loop>` | Manual run: prints the path of `routines/<loop>.md` and its prompt with no frontmatter, so a session can run it once now, then stamps it. Refuses (exit 1) when the kill switch is on |

To run a loop once now, run `bash ~/.claude/autonomy.sh run <loop>` in a session and follow the prompt that it prints. A routine can have two times, as a list: `schedule: ["15 8 * * 1-5", "0 18 * * *"]`. Register one scheduled task for each time.

## Autonomy scope

- At most 40 automatic fix tries per PR (3 for a failed deploy). Then the PR is needs-you, with a decision record.
- With no approval from the routine: merges on green by the one rule of the `merge-when-green` skill, a staging deploy and a staging verify. The permission check of `gh pr merge` is the person's own settings.
- Always manual, and shown only as decision records: a production release (a release tag), a message to other people, money, secrets, sign-ins and destructive data actions.
- A ticket marked needs-you or blocked is never started by a loop.
- A complex UX ticket (size M or larger, a user journey of two or more screens or steps) gets a human review on staging as its last audit. The loop merges and verifies it, then writes a decision record that never resolves by itself. The ticket closes only after the person's "pass".

## Decision records

A loop that needs the user adds a decision record with `bash ~/.claude/decisions.sh add` and does not wait. `decisions.sh` is the one writer and the one reader: no routine, mod or skill writes `~/.claude/autonomy/decisions.json` by hand. It keeps the file a JSON array, writes it under a lock, replaces a record with the same id, and adds one event to the event file. The command:

```
bash ~/.claude/decisions.sh add --id sweep-owner-repo-42 --ticket ABC-123 --question "CI is red after 40 tries. Close the PR or keep it?" --option "keep open" --option close --default "keep open" --deadline +24h [--irreversible] [--repo owner/name --pr 42 --src sweep]
```

`list` shows the open records, `due` the reversible ones past their deadline, `resolve <id> <option>` marks one resolved (the record stays in the file), `remove <id>` deletes one. The record in the file looks like this:

```json
{"id": "sweep-owner-repo-42", "ticket": "ABC-123", "question": "CI is red after 40 tries. Close the PR or keep it?", "options": ["keep open", "close"], "default": "keep open", "deadline": "2026-01-02T09:00:00Z", "reversible": true}
```

- `ticket` is a ticket id or `null`. `options` has two strings; `default` is one of them. `deadline` is an ISO time.
- `/autonomy status` shows each open record (`decisions.sh list`). After the deadline of a record with `"reversible": true` (`decisions.sh due`), `nightly-cleanup` takes the default with `decisions.sh resolve`. It leaves the record open when the default is work for a person. A record with `"reversible": false` never resolves by itself.
- A ticket row of the Work Monitor can carry `next`: its next step, 90 characters or less.

## Events

`~/.claude/autonomy/events.jsonl` is one file of one JSON object on each line, so that "no person was needed" is a number: `{"ts":"<ISO 8601 UTC>","src":"<writer>","event":"<kebab-name>","repo":"owner/name","pr":123,"ticket":"...","session":"<id>","detail":{...}}`. Only `ts`, `src` and `event` are required. Write it only with `bash ~/.claude/events.sh add <src> <event> [--repo R] [--pr N] [--ticket T] [--session S] [--detail JSON]`. `decisions.sh add` and `resolve` write their own event; ci-watch, ops-board and memory-governor write theirs.

`bash ~/.claude/events.sh report [--since ISO | --days N]` prints: PRs merged; PRs merged with no decision record and no fix try ("no person"); fix tries; flaky reruns; holds by reason; median hours from watch to merge; open decision records. The report counts the events `watch-added`, `merged`, `fix-try`, `flaky-rerun`, `hold` (with `detail.reason`), `decision-added` and `decision-resolved`; other names are kept and not counted.
