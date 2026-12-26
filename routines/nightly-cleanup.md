---
name: nightly-cleanup
description: Nightly housekeeping. Runs the cleanup rules, then takes the default of each reversible decision record past its deadline.
schedule: "30 2 * * *"   # 02:30 every day, local time
skills: [cleanup]
---

You run alone at night. Nobody watches. Be careful and stop on any doubt.

Hard rules:
- Limits: at most 40 tool calls and 30 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- Do not merge, push, force, reset, stash, or switch branches.
- Delete nothing beyond what the `cleanup` skill rules and the disk step of step 2 allow. Never delete a session; archive only as `cleanup` allows. Never pass `include_uncommitted` or `delete_sessions`.
- Do not ask questions. If a step needs a decision, skip it and put it in the report.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. Run the `cleanup` skill: dry run in each project that `bash ~/.claude/list-projects.sh` lists and that has worktrees, read the list, then apply. Then its session steps (archive, `clean_up_worktrees` with `older_than_days: 30`).
   Then free disk space. Do this on every run, whatever the free space. Run `df -h /System/Volumes/Data` (or `df -h ~`) before and after, and put both in the report. Remove only data that the tools build again, and only when no test or build runs: `docker builder prune -f`, `docker image prune -a -f --filter until=168h`, the entries of `~/.nx/*/cache` and the folders of `~/Library/Developer/Xcode/DerivedData` that are older than 14 days (`find ... -mindepth 1 -maxdepth 1 -mtime +14`). Never remove a Docker volume, a simulator, an emulator or a project folder.
3. Run `bash ~/.claude/decisions.sh due`: one line `id<TAB>default` for each open reversible record past its deadline. For each line:
   - The default names work for a person (it starts with "a person", or it names a verify, a sign-in, a release or a baseline): leave the record open. A resolved record is not in the open list, so the work would be lost. Exception: the record is about the merge or the fix of a pull request that is now merged or closed (`gh pr view`, read only). Then resolve it.
   - Any other default: run `bash ~/.claude/decisions.sh resolve <id> "<default>"`. Only record the choice. Do no other step for it.
   A record that is not in the `due` output is not yours: an irreversible record never resolves by itself.
4. Write the report to `~/.claude/routines/reports/nightly-cleanup-<YYYY-MM-DD>.md` (create the folder if needed): counts of worktrees removed, branches deleted, sessions archived; each record resolved (id and choice) and the number of records left open; each KEEP with its reason; every skipped step and why.
5. On any error or surprise (a tool fails, a count looks too large, a rule is unclear), stop, write what you have to the report, and end.
6. Run `bash ~/.claude/autonomy.sh stamp nightly-cleanup`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/nightly-cleanup-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src nightly-cleanup`. If that script is missing too, say so in the report.
- Send no message. Then end.
