---
name: repo-sync
description: Daily. Brings the Claude setup of this computer in line with the repo - pulls main (and the profile repo), then installs the settings, links and mods when something changed. The repo wins. Then pastes changed instructions into the cloud projects. Changes nothing in the repo.
schedule: "0 19 * * *"   # 19:00 every day, local time
skills: []
---

You run alone on a schedule. Nobody watches. One way only: the repo goes to this computer. `/sync-prefs` is the other way, and only a person starts it.

Hard rules:
- Limits: at most 60 tool calls and 30 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you.
- The main checkout is the folder in `~/.claude/claude-config.repo`. The profile is the line in `~/.claude/claude-config.profile`: a path is a folder that can be in a git repo of its own; a name is a folder of the main checkout and needs no pull.
- In a checkout, only `bash ~/.claude/setup-pull.sh <checkout>`, never `git pull`. Never commit, push, reset, stash, switch branches or force. Never open a pull request.
- Change the setup only with `./install.sh`. Never write `~/.claude/settings.json` by hand.
- Never change a setting of the desktop app: a person must approve each one. Only report a difference.
- Do not put the value of a secret in the report. Name the key only.
- Do not ask questions. A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. For the main checkout, and for the profile when its path is in another git repo: read `git status --porcelain` and `git branch --show-current`. If a checkout is not clean or not on `main`, do not pull it and do not install. Write the branch and the changed files in the report, then go to step 6.
3. Note the commit of each checkout. Run `bash ~/.claude/setup-pull.sh <checkout>` for each. Exit 1 or 2: change nothing, do not install, write its lines in the report, then go to step 6. A `held` line is a commit that did not come from a pull request of this computer: never pull it by hand in this run.
4. In the main checkout, run `./install.sh --check`. Keep its output for the report: a line `setting <key>: repo <a>, local <b>` gives the local value that the install replaces.
   - No commit changed and the check says "no drift": the computer is in sync. Go to step 6.
   - Else copy `~/.claude/settings.json` to `~/.claude/backups/settings-<YYYY-MM-DD>.json` (make the folder when it is missing), then run `./install.sh`. The repo values win. Local permissions stay.
   - A commit changed: also run `./install.sh --mods`.
   - Then run `./install.sh --check` again. If it still says drift, write the lines in the report, and do not try again. A line "plugin on locally, not in repo settings" or "permission not in local settings" can stay: the install removes no plugin.
5. Read the desktop app preferences with `mcp__ccd_settings__get_settings` when the tool exists (ToolSearch). Compare them with `settings` in `claude/desktop-settings.json`, and list the differences in the report.
Then run `bash ~/.claude/cloud-sync.sh status`. Exit 1: follow `claude/cloud/sync.md` of the main checkout. This is the only step that writes outside this computer: it writes the instructions, the repository list and the sharing switch of your own cloud projects, nothing else. An item that you cannot upload goes into the report.
6. Write the report to `~/.claude/routines/reports/repo-sync-<YYYY-MM-DD>.md`: "in sync" or what changed (the old and the new commit of each checkout, each local value that was replaced, the backup file), the drift that stays, and the desktop differences. New mods and settings work in sessions that start after the run.
7. Run `bash ~/.claude/autonomy.sh stamp repo-sync`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/repo-sync-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src repo-sync`. If that script is missing too, say so in the report.
- Send no message. Then end.
