---
name: setup-audit
description: Audit the claude-config repo itself, read-only. Runs install and sync drift checks, shellcheck, syntax and JSON checks, skill size and description limits, missing model/effort, stale text, uncloned repos, main-checkout state, open PRs and mod validation. Ranks findings by risk and proposes fixes. Use for "/setup-audit", "audit my setup", "check claude-config", "is my setup healthy".
model: sonnet
effort: medium
---

# Setup audit

Check the claude-config repo (its main checkout: the path in `~/.claude/claude-config.repo`) for drift and rot. Report, propose, and change nothing.

## Rules

- **Read-only.** Do not edit, commit, push, install, sync or fix anything unless the user says so in this turn. This includes the memory files. Run `install.sh` and `sync.sh` only with `--check`.
- Never switch branches or touch worktrees in the repo.
- Do not print secrets from `settings.json`. Name the key only.
- A memory is private. Give its path and one short line. Never copy its full text into the report.
- A finding the script cannot judge (a stale path that is only an example) is "unsure". Say so; do not call it a defect.

## Steps

1. Run `bash ~/.claude/skills/setup-audit/audit.sh` (add `--no-network` when offline). It prints one line per finding: `LEVEL<TAB>area<TAB>message`. Exit 1 means at least one ERROR.
   - It covers: `install.sh --check`, `sync.sh --check`, `shellcheck -S warning` and `bash -n` on every `*.sh`, `jq .` on `settings.json`, SKILL.md size (flag over 10 KB), description length (flag over 500 characters), missing `model` or `effort`, the calls between the skills (`tests/skill-graph.sh`: a call up the layers of `layers.conf` or a circle is an ERROR), removed plugin names, paths that do not exist, routine template drift (a hard rule in `routines/project-daily.md` or `routines/project-morning.md` that the other has not; the start-work rules may differ; `audit.sh --routine-drift` runs only this check), `projects.conf` entries for folders that do not exist, main checkout on `main` and current, open PRs, `claude plugin validate` for each mod, the mods that wrote nothing to their store in 30 days (INFO `mod-use`: propose to remove the mod, or say why it stays), and the memory files (`memory-orphan`: a folder whose project path does not exist, so no session loads it; `memory-index`; `memory-link`; `memory-stale`: a named part of `~/.claude` that does not exist).
2. Look at each ERROR and WARN. Open the file when the message is not enough to judge it.
3. Compare the memories with the setup. The script cannot judge this part.
   - Read the section "Memory review" of the newest `~/.claude/routines/reports/weekly-setup-*.md`. Then read the `description` line of each memory file that the report did not read, and open a file when its description names a rule.
   - Give each memory zero or one mark: `contradicts the setup` (name the line of `CLAUDE.md`, `profile.md`, a skill or a mod), `setup already says it`, `belongs in the setup` (a rule for all projects), `duplicate`, `stale`.
   - Compare values that two places hold: a limit or a name in a mod against the docs, the tests, an open PR and the uncommitted changes of the main checkout. Two different values are one finding.
   - Two instructions of the user that disagree are a decision for the user. Do not choose one.
4. Rank by risk:
   1. ERROR: broken scripts, invalid JSON, a skill without `SKILL.md`, main checkout not on `main`.
   2. Drift: `install.sh` or `sync.sh` differences, main behind `origin/main`.
   3. Quality: skill size, description length, shellcheck, stale text, routine template drift, memory marks.
   4. INFO: missing `model` or `effort`, open PRs.
5. For each finding give a fix in one line (the command or the edit). Do not run it.
6. Apply no fix: this skill is read-only. The user names the fixes to apply in a new turn.

## Report

- One line first: counts of ERROR, WARN and INFO.
- A table ranked by risk: level, area, finding, proposed fix.
- A table of the memory findings: mark, folder, file, the conflict in one line, proposed fix. Then the decisions that only the user can make.
- A short list of what could not be checked (no network, no `claude` CLI, no `gh`).
