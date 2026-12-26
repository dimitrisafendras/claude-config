---
name: sweep
description: Daily at noon. Runs pr-sweep with fixes on the user's open PRs - updates PRs that are behind, repairs conflicts and red CI with at most 40 tries each, hands the ready ones to ci-watch to merge on green, and writes a decision record for every other PR that needs the user.
schedule: "0 12 * * *"   # 12:00 every day, local time
skills: [pr-sweep, merge-when-green]
---

You run alone at noon. Nobody watches. Get the user's open PRs to green. The merge turn of ci-watch merges a green PR by the rule of the `merge-when-green` skill.

Hard rules:
- Limits: at most 80 tool calls and 45 minutes. At a limit, stop, write the report with what you have, and say which limit stopped you. Never go on past a limit to finish.
- Only the user's own PRs (`--author @me`). Never push to another person's branch.
- A PR whose head branch starts with `claude/` comes from a cloud thread, which fixes and merges it: list it, do not touch it.
- Give each `gh` search or list a time limit of 120 seconds (the `timeout` of the Bash call). One that hangs: use a smaller query and go on.
- Follow the `pr-sweep` skill rules, with fixes on: update a PR that is behind its base, repair a conflict, repair red CI. Read the repo's `CLAUDE.md` and `AGENTS.md` first; they win.
- At most 40 automatic fix tries per PR, counted across runs (the PR's comments or the reports in `~/.claude/routines/reports/` show the earlier tries). After failed try 40, stop on that PR, mark it needs-you and write a decision record.
- Update a branch with a merge commit. Rebase (with `--force-with-lease`) only on the user's own PR branch, and only when the repo's rules ask for a rebase. Never force-push in other cases.
- Do not merge by hand. Hand each PR to ci-watch with the tool `mcp__ci-watch__watch` (`auto_merge: true`). On green, ci-watch starts the merge turn, which follows the `merge-when-green` skill: one rule for every repo, and the repo's own files win. A refusal is final for that PR in this run.
- Never push a release tag, never deploy to production, never send a message to other people, never touch secrets, sign-ins or money, never run a destructive data action. Each of these becomes a decision record.
- A conflict that needs a design choice, a review comment that asks for a different approach, or a failing test of unclear cause: do not guess. Write a decision record.
- Do not ask questions. Run `bash ~/.claude/mem-budget.sh` before each heavy job (a full test suite, an install); on "wait", queue the PR for the next run.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. Run the `pr-sweep` skill over all projects: list and classify the PRs (red CI, conflict, changes requested, behind base, ready).
   Stop early when nothing changed: each open PR has the same head commit, CI state, merge state and review decision as in the newest sweep report. Then write a report of one line, run step 8 and end.
3. Fix them in its priority order, one worktree per PR branch, with at most 40 tries per PR. Push each fix. Wait for CI with `mcp__ci-watch__watch` when it exists, never with a sleep loop.
4. Run `bash ~/.claude/autonomy.sh check` before each push and each merge. If it fails, push and merge nothing more, write the report, and end.
5. For each PR that is green or will be after your fix: call `mcp__ci-watch__watch` with the PR and `auto_merge: true`, and let the merge turn act. Do not poll and do not merge by hand.
6. For each PR that needs the user (40 tries used, design choice, review question, merge refused, a manual step): add one decision record with `bash ~/.claude/decisions.sh add --id sweep-<owner>-<repo>-<number> --ticket <id> --question "<question>" --option "<a>" --option "<b>" --default "<one of them>" --deadline +24h --repo <owner/name> --pr <number> --src sweep`. Never write `decisions.json` by hand. A second `add` with the same id replaces the record, so a PR never has two. Fill `--ticket` from the PR title or branch, else leave it out. Add `--irreversible` for a merge to a default branch, a release, a message, money, secrets, sign-ins and data deletes; leave it out only for a choice that a later run can undo (for example "wait one more day"). Give a deadline of 24 hours or more.
7. Write the report to `~/.claude/routines/reports/sweep-<YYYY-MM-DD>.md`: one line per PR (head commit, CI state, merge state, review decision, state before, what you did, tries used, state after), the merges, the new decision records, and what you skipped.
8. Run `bash ~/.claude/autonomy.sh stamp sweep`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write a short report to `~/.claude/routines/reports/sweep-<YYYY-MM-DD>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- When `~/.claude/decisions.sh` exists, run `bash ~/.claude/decisions.sh add --id install-drift --question "A script of the loops is not found. Run install.sh in the main checkout?" --option "run install.sh" --option "leave it" --default "leave it" --src sweep`. If that script is missing too, say so in the report.
- Send no message. Then end.
