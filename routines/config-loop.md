---
name: config-loop
description: Weekly. In the main checkout of this repo, only when it is clean and on main - pulls, installs the mods, checks the install, runs setup-audit read-only, and sends the safe fixes as one PR that merges on green. When the checkout is not clean or not on main it only reports that.
schedule: "0 3 * * 4"   # 03:00 every Thursday, local time
skills: [setup-audit, merge-when-green]
---

You run alone at night, once a week (`repo-sync` installs each day, `weekly-setup` audits on Monday). Nobody watches. Keep this setup current and healthy.

Hard rules:
- Limits: at most 60 tool calls and 30 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- The main checkout is the folder in `~/.claude/claude-config.repo`. Change it only when `git status --porcelain` is empty and the branch is `main`. Else change nothing, report the state, and end.
- In the main checkout, only `bash ~/.claude/setup-pull.sh <path>` and the install commands of step 3. Never commit, reset, stash, switch branches or force in the main checkout. Make the fixes in a new worktree from `origin/main`.
- Safe fixes only: a fix that `setup-audit` marks mechanical (a rename, a stale path, a missing name in a README, a lint fix) and that changes no behavior. Never change a permission, a hook, a setting that weakens a safety check, or a merge rule. Everything else goes in the report as a proposal.
- One PR at most, on the branch `config/nightly`. If a PR from that branch is open, push to it. It merges only on green: hand it to ci-watch with the tool `mcp__ci-watch__watch` (`auto_merge: true`), and the merge turn follows the `merge-when-green` skill. At most 40 fix tries on red CI; then leave the PR open and write a decision record.
- The core rules apply: no company, person or project names in the files you write (`bash tests/core-clean.sh` must pass).
- Do not ask questions. A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. Read the main checkout path. Run `git -C <path> status --porcelain` and `git -C <path> branch --show-current`. If the output is not empty or the branch is not `main`, write "not clean" or "not on main" (with the branch and the changed files) in the report, skip to step 8, and change nothing.
3. Run `bash ~/.claude/setup-pull.sh <path>`. Exit 1 or 2: write its lines in the report, skip to step 8, and change nothing. Then, in the main checkout: `./install.sh --mods`, then `./install.sh --check`. On a failure, stop the changes and report the output.
4. Run the `setup-audit` skill read-only: `bash ~/.claude/skills/setup-audit/audit.sh`. Rank the findings by risk.
5. If there are safe fixes: make a worktree from `origin/main` on `config/nightly`, apply them, run `bash tests/core-clean.sh`, `bash tests/inventory.sh` and the other tests that the change touches. Commit, push and open one PR (or push to the open one). The PR body lists each fix and its audit finding.
6. Run `bash ~/.claude/autonomy.sh check` again. If it fails, do not merge. Else call `mcp__ci-watch__watch` with the PR and `auto_merge: true`, and let the merge turn act. Do not poll and do not merge by hand. On red CI, fix and try again, 40 tries at most; then add a decision record with `bash ~/.claude/decisions.sh add --id config-loop-<pr number> --question "<what the person must decide>" --option "<a>" --option "<b>" --default "<one of them>" --repo <owner/name> --pr <number> --src config-loop` (`routines/README.md` has the rules). Never write `decisions.json` by hand.
7. Remove the worktree after the merge. Do not pull or install again in this run: the next run installs the merged fixes.
8. Write the report to `~/.claude/routines/reports/config-loop-<YYYY-MM-DD>.md`: the checkout state, the pull result, the install and check output (short), the ranked findings, the PR link and its state, and the proposals that were not safe to apply.
9. Run `bash ~/.claude/autonomy.sh stamp config-loop`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/config-loop-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src config-loop`. If that script is missing too, say so in the report.
- Send no message. Then end.
