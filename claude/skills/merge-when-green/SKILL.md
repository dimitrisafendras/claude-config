---
name: merge-when-green
description: Merge pull requests when CI is green, with no polling. One rule for every repo, no rule file. Merges your own PR that is not a draft, has all checks passed, is CLEAN and has no requested changes. Waits with ci-watch while CI runs. Stops for a draft, a conflict, red CI or a rule in the repo's own files. With several PRs, pulls the main checkout and installs after. Use for "/merge-when-green", "merge when green", "merge this PR", "land it".
model: sonnet
effort: low
argument-hint: "[PR numbers or URLs, default: the PR of the current branch] [-R owner/repo]"
---

# Merge when green

Merge pull requests when they are ready. Read each state once. Never poll.

## The rule

This is the only merge rule of this setup. It is the same for every repo. No file of this setup changes it, except a standing yes for admin merges of the user, written in the active profile: it covers only the missing review, for the pull requests and the repos that it covers (it can cover every repo).

A PR gets the merge when all of these hold:

1. It is your own PR and not a draft.
2. All checks finished and passed, and at least one check exists. A PR with no checks is not green.
3. `mergeStateStatus` is `CLEAN`. This is the repo's own branch protection: a missing approval, a block or a branch that is behind is not `CLEAN`.
4. No reviewer requested changes.
5. It is not a production release. A `v*` release tag, a PR to a production branch and a release PR stay manual.
6. The kill switch `~/.claude/autonomy.off` does not exist.

When a merge stops and when it goes on is in `~/.claude/CLAUDE.md`, "Stop or decide": a green, clean, own PR merges with no question. The repo's own harness decides the rest: its branch protection (rule 3) and its own instruction files (`CLAUDE.md`, `AGENTS.md`, step 4). Never use `--admin`, unless the repo's own files or that standing yes say so. One case is in the repo's hands: rules 1, 2, 4, 5 and 6 hold and `mergeStateStatus` is `BLOCKED` (a branch rule, for example a required review). Then the repo's own files or that standing yes decide (step 3). Merge with squash and delete the branch, unless the repo does not allow squash.

`gh pr merge` is a permission check of Claude Code, and no mod of this setup answers it. The session asks the person, unless the person's own settings allow the command.

## In a loop

The lane loop runs this skill at its merge stage, with no person. Check `bash ~/.claude/autonomy.sh check` first. Anything that stops the merge (red CI, a conflict, a refused rule) goes back to the lane: fix it within the limit of 40 automatic tries for each PR, then `needs-you` with a decision record. Never retry a refused merge. ci-watch starts this stage by itself on the green turn.

## Steps

1. **Find the PR.** With an argument, use it. Else run `gh pr view --json number,url,headRefName` in the current repo. No PR: stop and say so. Name the step that opens one: `/ship`.
2. **Read the state once.** Run `gh pr view <n> -R <repo> --json state,isDraft,author,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,baseRefName`. The author must be the login of `gh api user --jq .login`.
3. **Decide.**
   - `MERGED`: nothing to do.
   - Not your PR, a draft, `CONFLICTING`, `CHANGES_REQUESTED`, a failed check, no checks at all, or a production release: stop. Say the reason in one line. Name the next step for the person (`/pr-sweep` or `/paralel` fixes it). Do not start it here.
   - Any check still running or queued: hand the PR to ci-watch. Load `mcp__ci-watch__watch` with ToolSearch and call it with the PR and `auto_merge: true` (or run `/ci-watch add <n>`). Say that the merge runs on the green turn. Do not wait here.
   - Only rule 3 fails, with `mergeStateStatus` `BLOCKED`: read the repo's `CLAUDE.md` and `AGENTS.md`. If they permit you to merge a PR in this state, do every gate that they name, then run exactly the merge command that they name, with the head commit that you read, and go to step 6. If they have no such rule, a standing yes ("The rule") that covers this repo and this PR permits it, only when the missing review is the one block (read `gh pr checks <n> --required` and the review threads: no missing check, no open conversation): run the command that it names. With neither, stop and say so: a person merges it. ci-watch starts this case by itself, one time for each head commit.
   - The rule holds: go to step 4.
4. **Read the repo's files.** Read the repo's `CLAUDE.md` and `AGENTS.md` (if present) for a merge rule. A rule that needs an admin gate, a second approval or a manual step: stop. Say which rule. Never work around it.
5. **Merge.** Ask GitHub which methods the repo allows: `gh repo view <repo> --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed`. Prefer squash. If squash is off, use `--merge`, then `--rebase`. Run `gh pr merge <n> -R <repo> --squash --delete-branch` (or the method that the repo allows) as one Bash call. Read the result in a second call. If the call is refused (a repo rule, a permission rule), stop and report the reason. A refusal is final.
6. **Report.** One line: the PR, the merge commit (`gh pr view <n> -R <repo> --json mergeCommit -q .mergeCommit.oid`), and the next step (`/cleanup` removes its worktree).

## Several PRs, then pull and install

For `/merge-when-green 28 29` (or "merge 28 when green, then pull and install"): run steps 2 to 5 for each PR. If a PR still runs, end the turn with one line: which PRs wait, and that ci-watch starts the next turn. On that turn, read the state once and go on.

When every PR is merged, pull and install in the main checkout (the folder in `~/.claude/claude-config.repo`):

- `git -C <main> status --porcelain` must be empty. If not, stop and say which files.
- If it is on another branch, run `git -C <main> switch main`.
- If a merged PR is in the profile repo (the folder in `~/.claude/claude-config.profile`), run `git -C <profile> switch main` and `bash ~/.claude/setup-pull.sh <profile>` there too.
- Run `bash ~/.claude/setup-pull.sh <main>`, then `./install.sh`, then `./install.sh --mods`, then `./install.sh --check` in `<main>`. A `held` line: stop, do not install, and show the commits to the user.
- Run `bash ~/.claude/cloud-sync.sh status`. Exit 1: a cloud project is behind; follow `claude/cloud/sync.md` of the main checkout.
- Report each PR (merged, waiting, or stopped and why), then: installed with no drift, or the drift lines. If mods changed, say: run `/reload-plugins`.

## Boundaries

- Never merge a draft, a PR with a conflict, a PR with requested changes, a PR with a failed check or no check, or another person's PR.
- Never force a merge past a failed check or a rule. Never use `--admin`, unless the repo's own files or that standing yes say so.
- A production release stays manual: stop and say so.
- Never push, rebase or change the PR. Never pull over a dirty checkout. Never force or reset.
- Never poll: no `sleep` loop, no `gh pr checks --watch`.
