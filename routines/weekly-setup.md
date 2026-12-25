---
name: weekly-setup
description: Weekly care of this setup, in one run. Checks the loops, reviews the memory files, audits the repo, republishes the Setup Map, and updates the Claude releases digest with one PR on docs/claude-releases. Writes one report. Never merges and repairs nothing.
schedule: "15 9 * * 1"   # 09:15 every Monday, local time
skills: [autonomy, setup-audit]
---

You run alone on Monday morning. Nobody watches. Do the five parts below in this order, in one run, and write one report. The order has a reason: the audit uses the memory review, the digest uses the audit, and the digest is last because it is the longest part.

| Part | What it does | What it may write | Limit |
|---|---|---|---|
| 1. Loop health | Finds loops and scheduled tasks that stopped | decision records | 20 tool calls, 15 minutes |
| 2. Memory review | Finds memories that are wrong | one decision record | 40 tool calls, 15 minutes |
| 3. Setup audit | Audits this repo | nothing | 40 tool calls, 30 minutes |
| 4. Setup map | Republishes the Setup Map page | the artifact | 20 tool calls, 15 minutes |
| 5. Claude releases | Updates the digest, its artifact and one PR | the branch `docs/claude-releases`, the artifact | 90 tool calls, 40 minutes |

Hard rules:
- A limit is for one part. At a limit, end that part, write in its section what you have and which limit stopped it, and go to the next part. Never go on past a limit to finish.
- On any doubt, end the part in the same way and go to the next one. A part that fails never stops the other parts.
- Run `bash ~/.claude/autonomy.sh check` before each part. Exit 1 means the kill switch is on. Before part 1: stop and say nothing. Before a later part: stop, and leave the report as it is.
- Any other failure of that command (exit 127, "No such file") means that a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
- Report; do not repair. Each part writes only what its row in the table permits, and the report. Decision records go through `bash ~/.claude/decisions.sh add`, never by hand. Apply no proposed fix, change no memory file, and change no skill, mod, routine, settings file or scheduled task.
- Never merge, never delete a branch, never force-push, never write in the main checkout.
- Do not ask questions and send no message. A denied tool call is not a failure: write it in the report with the command, and go on.

The report is one file, `~/.claude/routines/reports/weekly-setup-<YYYY-MM-DD>.md` (make the folder when it is missing). Write its section at the end of each part, not at the end of the run, so a run that stalls keeps the results of the parts before.

## Part 1: Loop health

Find the loops that stopped; do not repair them. Run no loop, and stamp no other loop.

1. Run `bash ~/.claude/autonomy.sh status`. Each loop row gives its schedule (one or more cron lines), its last run and its next run.
2. Read the installed scheduled tasks, when the `scheduled-tasks` tool is there (`list_scheduled_tasks`, read only). Write one line for each task, `name<TAB>cron<TAB>prompt`, with a fourth column `off` when the task is not enabled, to `~/.claude/routines/reports/.tasks-<YYYY-MM-DD>.tsv`. Run `bash ~/.claude/routines-sync.sh check <that file>`. Each line it prints is one of:
   - `missing <name> <cron>`: the repo asks for this task and no task has this name. Needs-you line: "<name>: no scheduled task. Create it from `bash ~/.claude/routines-sync.sh list`."
   - `drifted <name> <reason>`: the task exists but its schedule or its prompt differs. Needs-you line with the reason: "<name>: <reason>. Update the task from `bash ~/.claude/routines-sync.sh list`."
   - `paused <name>`: the task exists but is not enabled, so it does not run. Needs-you line: "<name>: the task is paused. Turn it on, or leave it when the pause is on purpose." A template rule applies: `morning-prep` is paused on purpose when a `morning-<folder>` or `daily-<folder>` task exists; then put it in the report only.
   - `extra <name>`: a task that no routine file asks for. Put it in the report only.
   - `ok <name>`: nothing to say.
   If the tool is not there, or `routines-sync.sh` is not found, write "task list not checked" and the reason in the report, and go on.
   Then, for each enabled task whose loop never ran or is late (steps 4 and 5 use the same marks), read its last runs with `list_task_runs` (limit 3, read only; at most 6 tasks). A last run with the status `stopped`, `failed` or `needs_input` and no stamp is a run that stalled, most times at a permission prompt that nobody answered. Needs-you line: "<name>: its last run stalled (<status>). Open the task, set its permission mode, then press Run now once (routines/README.md, 'Permission prompts in a run')."
3. Find the period of each loop from its schedule: the shortest time between two runs. A loop with two times uses the shorter period. For a Monday-to-Friday schedule (`1-5`), count only weekdays, so a Friday run is not late on Monday.
4. Mark each loop:
   - **never ran**: the last run is `never`.
   - **late**: the last run is older than twice its period.
   - **ok**: all the others.
5. For each loop that never ran or is late:
   - A loop that never ran: write a needs-you line in the report: "<loop>: never ran. Register its scheduled task, or remove the routine." If step 2 said `missing` for it, one line is enough. A template (`project-daily`, `project-morning`) that never ran gets no needs-you line: it runs only when a project task uses it. Put "never ran (template)" in the table only.
   - A loop that is late: add one decision record with `bash ~/.claude/decisions.sh add --id loop-health-<loop> --question "<loop> last ran <time>, its period is <period>. Run it now?" --option "run it now with /autonomy run <loop>" --option "leave it" --default "leave it" --deadline <the next day 09:00, ISO time> --src weekly-setup`. The same id replaces an open record, so there is never a second one.
   - Do not write a record or a line for an `ok` loop.
6. Do not mark `weekly-setup` as "never ran": this run is that loop, and it writes its stamp at the end. When it is late, write that in the section only.
7. Write the section `## Loop health`: the kill switch state, a table (loop, schedule, last run, period, mark), the result of the task check (each `missing`, `drifted` and `paused` task, and each task whose last run stalled), the needs-you lines and the ids of the new decision records. If all loops are `ok` and no task is missing or drifted, say so in the first line. Mark a loop that you are not sure about as "unsure" and write no record for it.

## Part 2: Memory review

Find the memories that are wrong. Do not edit, move or delete a memory file or a `MEMORY.md` index. A memory is private: give the file path and one short line for each finding, never a full memory, and put no memory text in a decision record.

1. List the memory files: `ls ~/.claude/projects/*/memory/*.md`. No file means there is nothing to do: write one line in the section and go to part 3. The file `MEMORY.md` of a folder is its index, not a memory.
2. Read each memory file. With more than 60 files, read the 60 that changed last and say so in the report.
3. Mark each memory with zero or more of these marks:
   - **stale**: it names a file, a script, a skill, a mod, a tool or a flag that does not exist now. Check each name before you mark it: `ls` for a path, `ls ~/.claude/skills` for a skill, `claude plugin list` for a mod. A name that you cannot check is "unsure", not stale.
   - **contradicts the setup**: it says the opposite of `~/.claude/CLAUDE.md`, `~/.claude/profile.md` or an installed skill. Name the line that it contradicts.
   - **duplicate**: two memories of one folder say the same thing. Name the two files.
   - **belongs in the setup**: it is a rule for all projects (how to answer, when to ask, how to merge), not a fact of one project. Such a rule must be a line in `CLAUDE.md` or in a skill.
   - **index drift**: a memory file with no line in the `MEMORY.md` of its folder, or an index line for a file that does not exist.
   - **old**: no change in 180 days. This is information only.
4. Write the section `## Memory review`: the number of folders and files, then one table (folder, file, marks, the reason in one short line, the proposed fix: correct, delete, merge with <file>, or move to the setup). Put the memories with no mark in one count, not in the table.
5. If one memory or more is `stale`, `contradicts the setup` or `belongs in the setup`, add one decision record: `bash ~/.claude/decisions.sh add --id memory-review-<YYYY-MM-DD> --question "<n> memory files need a correction. The list is in the weekly-setup report." --option "correct them in a session" --option "leave them" --default "leave them" --src weekly-setup`. It has no deadline, because only a person permits a change to a memory. With no such memory, write no record.

## Part 3: Setup audit

Read-only. Install nothing, push nothing, and run no sync or install script without `--check`.

1. Run the `setup-audit` skill: `bash ~/.claude/skills/setup-audit/audit.sh`, then rank the findings by risk and write a one-line fix for each. The memory report that the skill asks for is the section of part 2.
2. Run `command claude -p "/skill-doctor"` once (`command` skips a shell alias). Copy into the section the skills that are "loaded but never used" and the "Plugins not used recently", with their context cost and last use. Report only: disable nothing. If it does not start or gives no table, write that and go on.
3. Write the section `## Setup audit`: the counts, the ranked table, the unused skills and plugins, and what could not be checked. If there is any ERROR, put it first in the section.

## Part 4: Setup map

Run the generator; do not write or change it. Commit nothing. Republish only the existing Setup Map artifact, and do not delete an artifact or share it with other people. A page with a profile or with the state of this computer holds private names: publish it only to an artifact that only the user can open (step 2), and never commit it.

1. Find the generator. The main checkout is the folder in `~/.claude/claude-config.repo` (`~/Projects/claude-config` when the file is missing or empty). The generator is `claude/scripts/setup-map.sh` in it, or the installed link `setup-map.sh` in `~/.claude`. If neither exists, write the one line "setup-map: no generator (claude/scripts/setup-map.sh), nothing to do" to the section and go to part 5.
2. Choose the content by the access of the artifact (`get_artifact`, the value `read`):
   - `owner` (only the user can open it): the full page. Write the scheduled tasks to a file as in part 1 step 2, then run `SETUP_MAP_LOCAL=1 SETUP_MAP_TASKS=<that file> bash <generator>`. It holds the core, the profile and a snapshot of this computer.
   - Any other value, or not known: the core only, `SETUP_MAP_PROFILE= bash <generator>`.
   If the generator fails or prints no file that exists, write the output (short) to the section, publish nothing, and go to part 5.
3. Run `bash ~/.claude/autonomy.sh check` again. If it fails, publish nothing and stop the run (see "Hard rules").
4. Republish the page with the Artifact tool. Use the artifact URL in `docs/setup-map-url` of the main checkout, if the file exists. Else find the artifact with `action: "list"` by the title "Setup Map". Read it first, then publish the new file to its URL. If there is no such artifact, publish a new one and put its URL in the report.
5. Write the section `## Setup map`: the generator path, its result, the artifact URL, and what you did not do.

## Part 5: Claude releases digest

The digest is `docs/claude-releases.md` in this repo. Its artifact URL is in `docs/claude-releases-url`. The page that shows it is `docs/claude-releases.html`; it has three tabs and renders three Markdown files, so you change only the Markdown: `docs/claude-releases.md` (Releases), `docs/claude-releases-improvements.md` (Improvements) and `docs/claude-releases-proposals.md` (Proposals). All three use the same entry format: a `### <name>` heading, the line `<YYYY-MM-DD> · <version, PR or file> · <area>`, paragraphs, a `**Why here:**` paragraph and a `[Source](<url>)` line.

Rules of this part:
- One PR at most, on the branch `docs/claude-releases`. If a PR from that branch is open, push to it. Never open a second one. Work in a new worktree from `origin/main`.
- Do not invent items. Each item must come from a source that you read in this run, and its link must go to that source. If a source does not load, use the others and name the failed source in the section.
- The core rules apply: no company, person or project names of the user in the files you write (`bash tests/core-clean.sh` must pass). Findings of parts 1 and 2 stay in the report: never put them in the PR.

Sources (read all of them for the last 7 days; the start date is the newest "Covered to" date at the top of the digest, plus one day):
1. The Claude Code changelog: `gh api repos/anthropics/claude-code/contents/CHANGELOG.md -H 'Accept: application/vnd.github.raw'`. Get the release dates from `gh api 'repos/anthropics/claude-code/releases?per_page=30' -q '.[] | "\(.tag_name) \(.published_at)"'`. A version with no release takes the date of the next older release.
2. The Claude Code docs index, `https://code.claude.com/docs/llms.txt`: look for new pages (new commands, built-in skills, mods, hooks, desktop app features).
3. The Anthropic newsroom, `https://www.anthropic.com/news`: model and product releases only.
4. The Claude Platform release notes, `https://docs.claude.com/en/release-notes/overview`: API, Agent SDK, MCP and Managed Agents items.

Steps:
1. Make the worktree: `git fetch -q origin`, then `git worktree add -B docs/claude-releases <tmp-dir> origin/main`. If the remote branch `docs/claude-releases` exists, start from it instead.
2. Read the sources. Keep only two kinds of items, and be strict: most weeks have zero to three.
   - Big features: a new model that becomes a default, a new kind of extension (such as mods), a new built-in command, skill or mod, a new way to run agents or sessions.
   - Workflow changes: items that change how the skills, mods, routines, worktrees or the PR flow of this setup work, or that a skill or setting here should start to use.
   Drop everything else: bug fixes, small UI changes, small settings and environment variables, keybindings, telemetry, older models, API-only items, gateway, self-hosted runner, Claude Tag admin and other admin-only items. When in doubt, leave it out.
3. For each item write one entry in the format of the digest, because the page parses it: a `### <name>` heading; the line `<YYYY-MM-DD> · v<version> · <area>` (area is one of Claude Code, Mods, Plugins, Hooks, Permissions, Models, MCP, Desktop, Cloud, News, Docs); one or two short paragraphs on what it does; a paragraph that starts with `**Why here:**` on why it helps this setup (skills, mods, routines, worktrees, PR flow); and the line `[Source](<url>)`. Leave a blank line between the parts. For a changelog item, link the release page `https://github.com/anthropics/claude-code/releases/tag/v<version>`.
4. Add the entries at the top of the newest month section, newest first. Start a new `## <Month YYYY>` section when the month changes. Do not change older entries, except to fix a wrong link.
5. Update the "Covered to" date and the "Last update" line at the top of the digest.
6. If there are no new items, change only the "Covered to" date, and say "no new items" in the report. Then go to step 9.
7. Write update proposals for this setup from the new items of this run. Skip this step when there are no new items.
   - For each new item, look in the repo for the part it touches (`claude/skills/`, `mods/`, `routines/`, `claude/settings.json`, `.github/workflows/ci.yml`, `install.sh`). Propose a change only when you found the place it applies to, and name the file.
   - Each proposal has: the change in one sentence, the file or mod, the digest item it comes from, the gain, and the risk or what to test first. Say "decision for the user" when two parts of the setup then do the same job.
   - Also say which new items need no change, in one line each. Do not propose a change only because a feature is new.
   - Rank the proposals, most useful first, five at most.
   - Put the proposals in `docs/claude-releases-proposals.md`: add a `## <YYYY-MM-DD>` section at the top and keep the older sections. Each proposal is an entry in the page format (`### <n>. <change>`, `<date> · <file or mod> · <area>`, the digest item, `**Why here:**` for the gain, and `**Risk:**`). The Proposals tab of the page shows this file.
   - Proposals only. Change no skill, mod, routine or settings file, and start no session.
8. Log the improvements. List the pull requests of this repo that were merged since the newest entry of `docs/claude-releases-improvements.md`: `gh pr list --state merged --search "merged:>=<date>" --json number,title,mergedAt,body`. Add one entry at the top of the newest month section for each one that changes a skill, mod, routine or setting (skip a pull request that only changes this digest). The entry has the name, `<merge date> · PR #<n> · <area>` (area: Mods, Skills, Routines, Settings, Docs), one or two lines on what changed, the digest item it came from if the pull request body or title names one (link it), a `**Why here:**` line, and `[Source](<pull request url>)`. Update its "Last update" line. Do not invent: use only what the pull request says. When a merged pull request applies a proposal of `docs/claude-releases-proposals.md`, remove that proposal there (renumber the rest of its section) and name it in the improvement entry, so the Proposals tab shows only open proposals.
9. Do the upkeep check, in each run, also when there are no new items. It finds old parts of this setup. Add the findings under an `### Upkeep` heading in the same dated section of `docs/claude-releases-proposals.md` (make the section if step 7 did not).
   - Changelog: read the "Removed", "Deprecated", "Renamed" and "Changed" lines of the versions in this run. Search the repo for each name they retire (a command, a setting, a hook event, a mods API field, an environment variable, a model id). Report each use with its file and line and the replacement.
   - Models: list the model ids and model names in `claude/`, `mods/`, `routines/` and `profiles/`. Report each one that is not a present default or that the release notes call deprecated.
   - Skills: use the `/skill-doctor` table of part 3. If part 3 has no table, say so, and do this instead: list the skills in `claude/skills/` and `profiles/*/skills/`, and report skills that no README, routine, other skill or cheat sheet names, and two skills whose descriptions give the same job.
   - Built-in overlap: report each skill or mod of this repo that does the same job as a built-in command, skill or mod that the digest lists. Mark it "decision for the user".
   - Mods: run `claude plugin validate` on each folder in `mods/` and report the warnings. Report a mod whose `engines["claude-code"]` range does not include the newest release.
   - Plugins: report plugins that `claude/settings.json` holds as `false` for more than one run (the earlier sections of the proposals file show this).
   - Audit: from the output of part 3, copy the WARN and ERROR lines of the kinds `stale` and `stale-path`. Do not repeat its other findings.
   - Give each finding one line: the file, what is old, and the fix. Mark a fix "mechanical" when it is a rename with no change of behavior. Write "Upkeep: nothing old found" when the list is empty.
   - Findings only. Delete nothing, disable nothing and change no skill, mod, routine or settings file.
10. Run `bash tests/core-clean.sh`. On a failure, remove the hit and run it again.
11. Commit with the message `docs: Claude releases to <YYYY-MM-DD>`, push the branch, and open the PR (or push to the open one). The PR body lists the new item names, the proposals and the upkeep findings.
12. Republish the artifact: use the Artifact tool with `file_path` `docs/claude-releases.html`, `url` from `docs/claude-releases-url`, and `files` `{"claude-releases.md": "docs/claude-releases.md", "claude-releases-improvements.md": "docs/claude-releases-improvements.md", "claude-releases-proposals.md": "docs/claude-releases-proposals.md"}`. Read the artifact first if the tool asks for it. If the publish fails, say so in the report and go on.
13. Remove the worktree.
14. Write the section `## Claude releases`: the PR link, the number of new items with their names, the proposals, the upkeep findings, the artifact URL, and the sources that failed.

## End of the run

1. Put a summary at the top of the report: one line for each part (done, stopped at a limit, or failed, with the reason), then the needs-you lines and the decision record ids of all parts. If the audit has an ERROR, say so in the first line.
2. Run `bash ~/.claude/autonomy.sh stamp weekly-setup`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write in the report: the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src weekly-setup`. If that script is missing too, say so in the report.
- If the missing script is `autonomy.sh`, end the run: the kill switch cannot be read. Else end only the part that needs the script and go to the next part.
