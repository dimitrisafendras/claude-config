# Proposals for this setup

Changes that the items of the Claude releases digest suggest for this setup. Each one names the file, the digest item it comes from, the gain and the risk. These are proposals only: nothing changes until you say so. The weekly routine adds a dated section each Monday, with the upkeep findings.

Last update: 2026-12-28 (no new proposals; the second upkeep list)

## 2026-12-28

No new digest items, so no new proposals. The proposals of the older sections are still open.

### Upkeep
2026-12-28 · v2.1.358 · Note

- **Closed since the last list:** `memory-governor` refuses Haiku agents (PR #96), the comment in `setup-map.sh` names the present routine (PR #91), and the plugins with no recent use are `false` (PR #95).

- **Changelog:** no version after v2.1.358, so no new retired names.

- **Models:** no old model id outside test data. Sample ids of older models are in `mods/automodel/tests/automodel.test.ts` (33 uses) and `mods/memory-governor/tests/memory-governor.test.ts` (1 use). No fix is necessary.

- **mods/automodel/hooks/register.ts:72, 142 and 341:** the counter for prompts that a model call placed has the name `haiku`, but that call uses Sonnet since version 0.1.2. Fix: rename it, for example to `byModel`. Mechanical.

- **mods/ship/.claude-plugin/plugin.json:** it has no `engines` range and no `author`, and `claude plugin validate` warns about the author. Fix: add both, as in the other mods.

- **Engines ranges:** the other 15 ranges include v2.1.358.

- **claude/settings.json, plugins that are `false` for a second run:** `superpowers`, `context7`, `github`, `figma`, `vercel`, `clangd-lsp`, `theme-examples` and `cc-plugin-you-should-know`. Fix: remove the lines of the first six. For the last two, `false` can be a choice. Decision for the user.

- **claude/settings.json, plugins that are `false` for the first run:** `code-review`, `code-simplifier`, `claude-md-management`, `claude-code-setup` and `rust-analyzer-lsp`.

- **Skills:** `/skill-doctor` shows no use of `start-simulator`, `test-in-simulator` and the skill of the `feature-dev` plugin. The first two are three days old. Turn off `feature-dev`, or keep it: decision for the user.

- **Built-in overlap:** no change. `ship` and `ship-mod` with `/ship`, `ci-watch` and `pr-sweep` with `/steward`, and `pr-reviewer` with `/code-review`. Decision for the user.

- **docs/claude-releases-improvements.md:** the links of the older entries "PR #46" to "PR #56" of 2026-11-24 and 2026-11-25 still open other pull requests. Fix: remove the links and the numbers of these entries.

- **Audit:** no `stale` and no `stale-path` lines.

## 2026-12-24

From the items of v2.1.332 to v2.1.358. Ranked, most useful first.

### 1. Move a watch with compare-and-set in ci-watch
2026-12-24 · mods/ci-watch/hooks/register.ts · Mods

When a session ends, another session takes its watch in two steps: write a claim, then read it again at least one minute later (lines 670 to 730). Read the entry with its version and write it with `ifVersion`, so the move is one step.

Digest item: [A large addition to the mods API](https://github.com/anthropics/claude-code/releases/tag/v2.1.333) (v2.1.333).

**Why here:** The move is immediate, one step cannot have two winners, and the settle time and its code can go.

**Risk:** The `engines` range of the mod must go up to `>=2.1.333`. Test two sessions that take the same entry at the same time.

### 2. Set a lower limit for subagents
2026-12-24 · claude/settings.json · Settings

Add `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` to an `env` block, with a value such as 8.

Digest item: [Up to 64 subagents at once](https://github.com/anthropics/claude-code/releases/tag/v2.1.349) (v2.1.349).

**Why here:** `paralel` allows a few agents in a lane, but only `memory-governor` enforces it, and it reads the memory before the new agents use it. A fixed limit also stops a fast burst.

**Risk:** Large workflow runs can take longer. Check first whether the limit also applies to workflow agents. `install.sh` merges the block into the local settings, but `sync-prefs` does not sync `env`: check that it keeps the block in the repo.

### 3. Add a REVIEW.md and let the reviewer read it
2026-12-24 · REVIEW.md, claude/agents/pr-reviewer.md · Skills

Write the review rules of this repo in a root `REVIEW.md`: no private names in the core, a version change for each mod change, a `.catch` on hooks that can refuse a call. Add one line to `pr-reviewer` to read the `REVIEW.md` of the repo.

Digest item: [/code-review reads REVIEW.md, reviews a stack and can be tested](https://code.claude.com/docs/en/code-review-local) (v2.1.333).

**Why here:** The reviewer of `paralel` and the built-in `/code-review` then use the same rules, in each repo that has the file.

**Risk:** Two reviewers with one rule set is more overlap: decision for the user. Keep the file short, and use `/eval-builder` to see if a rule helps.

### 4. Test the effort levels on the 5.6 models
2026-12-24 · claude/skills/paralel/SKILL.md · Skills

The sizing step (line 44) gives `opus`/`high` to hard work. The 5.6 models start at medium. Run a few finished tickets again at `opus`/`medium` and compare the results.

Digest item: [Claude Opus 5.6 and Claude Sonnet 5.6](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6) (v2.1.354).

**Why here:** If medium is good enough, each hard lane costs less and ends sooner.

**Risk:** A lower effort can miss problems. Change the table only after a comparison.

### No change needed
2026-12-24 · digest items · Note

- **Skills from MCP servers:** they load with no setting. Look at the `/` menu for skills of servers that you do not want.

- **Auto mode checks more:** no file of the repo depends on an approval that auto mode now ignores. If a browser step of `test-in-chrome` or `deploy` is blocked, a person can allow it at the prompt.

- **Claude Opus 5.6 and Claude Sonnet 5.6, model names:** the setup uses aliases, so no name changes.

### Upkeep
2026-12-24 · v2.1.332 to v2.1.358 · Note

- **Changelog:** no use found in the repo of the names that these versions removed or renamed.

- **Models:** no old model id outside test data. Sample ids of older models are in `mods/automodel/tests/automodel.test.ts` (33 uses) and `mods/memory-governor/tests/memory-governor.test.ts` (1 use). No fix is necessary.

- **mods/memory-governor/hooks/register.ts:399:** it still lets an agent with a Haiku model start when the memory is low, but the setup does not permit Haiku. Fix: remove the test for `haiku`.

- **mods/ship/.claude-plugin/plugin.json:** it has no `engines` range and no `author`, and `claude plugin validate` warns about the author. Fix: add both, as in the other mods.

- **All mods:** `claude plugin validate` says that no mod has a license. This matters only if a mod goes to the plugin directory.

- **claude/scripts/setup-map.sh:5:** the comment says that the routine `setup-map` runs the script. That routine is now part 4 of `weekly-setup` (PR #89). Fix: change the name in the comment. Mechanical.

- **Engines ranges:** all 15 ranges in the mods include v2.1.358.

- **claude/settings.json, plugins with no recent use:** `/skill-doctor` found no use of `code-review`, `code-simplifier`, `claude-md-management` and `claude-code-setup` in 201 days, and of `rust-analyzer-lsp` in 167 days. The one skill of `feature-dev` was never used. Fix: set them to `false`. Decision for the user.

- **claude/settings.json, plugins that are `false`:** `superpowers`, `context7`, `github`, `figma`, `vercel`, `clangd-lsp`, `theme-examples` and `cc-plugin-you-should-know`. This is the first run that records them. If they are still `false` at the next run, remove the lines, but keep `theme-examples` and `cc-plugin-you-should-know`: there, `false` can be a choice.

- **Skills:** each skill has at least one mention in a README, a routine or another skill. No two skills have the same job.

- **Built-in overlap, `code-review` plugin:** the built-in `/code-review` does the same job with the same name. Decision for the user.

- **Built-in overlap, `ship` mod and `ship-mod` skill:** `/ship` also commits, pushes, opens a pull request and watches it, but it never merges. Decision for the user.

- **Built-in overlap, `ci-watch` and `pr-sweep`:** `/steward` also fixes red CI and conflicts on an open pull request. It watches one branch and never merges. Decision for the user.

- **Built-in overlap, `pr-reviewer` agent:** `/code-review` reviews the same diff. See proposal 3. Decision for the user.

- **docs/claude-releases-improvements.md:** the older entries "PR #46" to "PR #56" of 2026-11-24 and 2026-11-25 have numbers from before this repo was made. Their links now open other pull requests. Fix: remove the links and the numbers of these entries.

- **Audit:** `audit.sh` has no `stale` and no `stale-path` lines.

## 2026-11-25

First set, written from the digest and a search of the repo. Ranked, most useful first. Three of the five (deny instead of prompting, `--plugin-dir` in `ship-mod`, `/skill-doctor` in the weekly audit) were applied in PR #54 and moved to the Improvements tab.

### 1. Ask before an Opus subagent starts
2026-11-25 · claude/settings.json · Permissions

Add the rule `Agent(model:opus)` to the `ask` list, so a person approves each Opus subagent.

Digest item: [Permission rules on tool parameters](https://github.com/anthropics/claude-code/releases/tag/v2.1.178) (v2.1.178).

**Why here:** The model policy of `paralel` keeps Opus for hard work, and a rule can now enforce it.

**Risk:** Decision for the user. Lanes that size an agent as Opus will wait for approval, so use `ask`, not `deny`.

### 2. Test that skills trigger with claude plugin eval
2026-11-25 · claude/skills/ · Skills

Write an eval for the two skills with the most overlap in their trigger words, for example `merge-when-green` and `deploy`, and run `claude plugin eval` on them.

Digest item: [claude plugin eval](https://code.claude.com/docs/en/plugin-evals) (v2.1.269).

**Why here:** The `skill-router` mod and the descriptions decide which skill runs, and nothing tests this now.

**Risk:** It calls the model, so it costs tokens. Start with one skill and read the cost first.

### No change needed
2026-11-25 · digest items · Note

- **Code Mode (experimental):** off by default and can change. Try it on a branch when a change repeats across all mods.
- **Idle compaction, continue at usage limit reset:** they work with no setting.
- **Claude Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5:** the skills and the mod code use the model aliases (`haiku`, `sonnet`, `opus`) and no old model id. Old ids (`claude-sonnet-4-6`, `claude-opus-4-7`, `claude-haiku-4-5`) are only in test data: 33 uses in `mods/automodel/tests/automodel.test.ts` and 1 in `mods/memory-governor/tests/memory-governor.test.ts`. They are sample strings, so no fix is needed; the weekly upkeep check will keep looking.
