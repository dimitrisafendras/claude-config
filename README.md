# claude-config

A Claude Code setup in two layers, two repos:

- **Core** (this repo, public): `claude/`, `mods/`, `routines/`, `install.sh`. Generic and white-labeled: it has no company, person or project names, and `tests/core-clean.sh` enforces this in CI. Use it as it is in every project, or fork it.
- **Profile** (your private repo): what is yours or your company's: rules, extra skills, ticket sources, mods, permissions, the URLs of your pages. `profiles/example/` in this repo shows the layout. Install yours by path: `./install.sh --profile ~/Projects/my-profile`.

## How the two repos connect

```
~/Projects/claude-config        public core      ──install.sh──▶  ~/.claude/  (links and merged settings)
~/Projects/my-profile           private profile  ──install.sh --profile <path>──▶  ~/.claude/  (profile.md, skills, start-work.d, settings)
```

- `install.sh` records the profile (a name under `profiles/`, or a path) in `~/.claude/claude-config.profile`. Later runs, `/start-work`, `/setup-audit` and `prefs-sync` read that file, so the profile can live in any repo.
- `install.sh` also records the path of the main checkout in `~/.claude/claude-config.repo`. `/start-work` and `/setup-audit` find the repo there, so the repo can be in any folder.
- The profile's mods come from its own `.claude-plugin/marketplace.json`; `./install.sh --mods` installs the core's and the profile's.
- A profile with a `sync.sh` can copy skills from a source repo of yours; the audit runs `sync.sh --check`.
- Nothing in the core points at a private repo. The link is only the recorded profile path on each computer.

## Flows

The setup runs four flows as loops with no person in them. Details: `docs/flows.md`.

| Flow | Skills | Trigger | Loop |
|---|---|---|---|
| Start the day | `start-work` | routine `morning-prep`, `/start-work`, `/autonomy run morning-prep` | housekeeping, inbox, plan, start the work for tickets that are not blocked and not needs-you |
| Do the work | `paralel`, `merge-when-green` | `ci-watch` event, `/autonomy run lane <ticket>` | work, PR, reviewer, fix red CI (40 tries), merge on green, deploy check, verify on staging, close, cleanup. Ends `done` or `needs-you` |
| After the merge | `deploy`, `cleanup` | event after a merge; routine `nightly-cleanup` | staging deploy, verify, evidence on the ticket, remove the worktree |
| Change the setup | `ship-mod`, `setup-audit`, `sync-prefs` | routines, `/ship-mod` | local-first: edit the mod in the main checkout, `/reload-plugins`, one PR after approval |

- **Kill switch:** the file `~/.claude/autonomy.off` stops all loops. `/autonomy off` and `/autonomy on` set it. `/autonomy status` shows it.
- **Manual trigger:** `/autonomy run <loop>` runs one loop once.
- **Calls go one way:** `claude/layers.conf` gives each skill a layer (1 intake, 2 dispatch, 3 environment, 4 finish, 5 tools, 9 view) and the skills that it calls. A skill calls only a skill of its own layer or of a layer below it. `paralel` (dispatch) is the only skill that decides the lanes, the surface and the environment. An environment skill makes the app run and returns. `tests/skill-graph.sh` fails on a call up the layers, on a circle, and on a call that the skill text does not name. `SKILL_GRAPH_PROFILE=<profile folder>` adds the skills of a profile. The Setup Map draws the layers in color.
- **One owner for each ticket:** a lane, a manual run and a morning loop all take a claim (`claims.sh claim <board>:<ticket> --owner <name>`) before they work on a ticket. A second session that asks for a held ticket is refused and names the holder. A claim ends after 4 hours with no heartbeat, so a dead session frees its ticket. Claims are local to this computer.
- **Limits:** at most 40 automatic fix tries for each PR (red CI and conflicts), and 3 for a failed deploy, then `needs-you` with a decision record. Each try reads the lessons file of the repo (`~/.claude/ci-lessons/<repo>.md`) first and adds one entry after it. Each try after the first runs in a fresh subagent. The same red checks again do not stop the tries: the turn asks for another approach. The ci-watch option `autoMergeSkip` names the repos that auto-merge leaves alone (default: none).
- **Automatic in every repo:** merge on green (the one rule of `merge-when-green`; the repo's own protection and files can still stop it), staging deploy, staging verify.
- **Manual gates:** a production release (a release tag), messages to other people, money, secrets, sign-ins, destructive data actions, and the human review of a complex UX ticket (size M or larger, two or more steps) on staging before it closes. They appear only as decision records.

## Overview

| Part | Where | What |
|---|---|---|
| Answer format | `claude/CLAUDE.md`, `claude/output-styles/ste.md` | All answers in ASD-STE100 Simplified Technical English |
| Ship loop | `claude/CLAUDE.md` | After your go-ahead to ship a change: PR, fix red CI, merge on green, confirm the deploy, then one report |
| Profile rules | `profiles/<name>/profile.md` | Linked to `~/.claude/profile.md`; the core `CLAUDE.md` imports it |
| Settings | `claude/settings.json` (+ the profile's `settings.json`) | Plugins, output style, effort, permissions; merged on install |
| Start the day | `claude/skills/start-work` | `/start-work`: housekeeping of every project in `~/Projects`, inbox (PRs, plus extra sources from the profile), one plan, then starts the work for tickets that are not blocked and not needs-you, Work Monitor |
| Watch and ship | `claude/skills/monitor`, `deploy`, `pr-sweep` | `/monitor`: sessions, PRs with CI, deploys. `/deploy`: wait for staging, test, report how far it got; starts by itself after a merge. `/pr-sweep`: fix comments, conflicts, red CI |
| Merge | `claude/skills/merge-when-green` | `/merge-when-green [PR numbers]`: the one merge rule for every repo, with no rule file. Merges your own PR when it is not a draft, all checks passed, `mergeStateStatus` is `CLEAN` and no changes are requested (squash, branch deleted); waits with ci-watch, stops on red CI, a conflict, a draft or a rule in the repo's own files. With several PRs it pulls the main checkout and installs when all are merged |
| Ship | `claude/skills/ship-mod` | `/ship-mod`: commit, push, PR, hand the wait to ci-watch (it merges on green), then pull main and install the mods |
| Browser | `claude/skills/start-browser`, `test-in-chrome` | `/start-browser`: check the Chrome bridge, open one tab for this session. `/test-in-chrome`: run a test plan in the real Chrome and report pass or fail per step with evidence |
| Tickets | `claude/skills/ticket` | `/ticket`: write, check and update tasks, bugs and epics on any board (Jira, Trello, GitHub or another). `references/ticket-definition.md` is the one definition of a ready ticket, `references/board.md` what a board must give. `claude/scripts/ticket-check.sh` checks the form of a description |
| Simulator | `claude/skills/start-simulator`, `test-in-simulator` | `/start-simulator`: boot an iOS Simulator (with the live panel) or an Android emulator. `/test-in-simulator`: run a test plan on it and report pass or fail per step with evidence |
| Clean | `claude/skills/cleanup` | Remove dead worktrees, archive finished sessions; runs right after a merge for that lane, and nightly |
| Autonomy | `claude/skills/autonomy` | `/autonomy status`: loops, last and next run, the kill switch. `/autonomy off [reason]` and `/autonomy on`: the kill switch `~/.claude/autonomy.off`. `/autonomy run <loop>`: the manual trigger, runs one loop once. `/autonomy run lane <ticket>`: the lane loop for one ticket. Needs `claude/scripts/autonomy.sh` |
| Repo care | `claude/skills/setup-audit` | `/setup-audit`: read-only audit of this repo |
| Preferences sync | `claude/skills/sync-prefs`, `claude/scripts/prefs-sync.sh`, `routines/repo-sync.md` | The routine `repo-sync` brings this computer in line with the repo each day: it pulls, then runs `install.sh`, and the repo wins. `/sync-prefs` is the other way, by hand: local to repo. Your `settings.json` keys, the button row, the project files and the desktop app preferences go to one PR on `prefs/sync`. Never merges, never changes local files |
| Desktop app settings | `claude/desktop-settings.json` | A snapshot of the Claude desktop app preferences (auto-archive, branch prefix, notifications, keep-awake). The installer does not apply it: ask Claude to apply it with the app's settings tool |
| Flows | `docs/flows.md` | The four flows as loops: triggers, kill switch, limits, manual gates. See "Flows" below |
| Cheat sheet | `mods/cheatsheet` | `/cheat` and a button row above the prompt |
| Routines | `routines/` | Prompts for scheduled tasks: nightly-cleanup, morning-prep, board-watch, weekly-setup, repo-sync, project-daily, project-morning, sweep, config-loop. `autonomy.sh` is the kill switch and the manual run. A scheduled task holds one line, `Read ~/.claude/routines/<name>.md and do exactly what it says.`, so the repo is the source of the prompt; `routines-sync.sh list` prints the tasks to create, and `weekly-setup` reports a task that is missing or drifted. No routine sends a push notification |
| Claude releases | `docs/claude-releases.md`, `docs/claude-releases-improvements.md`, `docs/claude-releases-proposals.md`, `routines/weekly-setup.md` | A digest page with three tabs: **Releases** (the big Claude features and workflow changes, by month, newest first), **Improvements** (the updates that were merged to this setup) and **Proposals** (changes that the releases suggest, with the gain and the risk). The weekly routine updates all three, republishes the artifact (URL in `docs/claude-releases-url`) and opens one PR |
| CI | `.github/workflows/ci.yml`, `tests/` | Three jobs run: `checks` and `mods` in parallel, then the gate `check`. `checks` runs on Linux and on Windows: shell syntax, JSON, skill frontmatter, and every `tests/*.sh` except `mods.sh` (shellcheck runs on Linux only). A new test file runs with no change to the workflow. The tests are `install-check`, `audit-link`, `list-projects`, `prefs-sync`, `morning-project`, `core-clean`, `mem-budget`, `mem-free`, `autonomy`, `routine-drift`, `decisions`, `events`, `routines-sync`, `setup-map`, `claims`, `loop-status`, `skill-graph`, `ask-rule`, `mod-version`, `ticket-check`, `cloud-sync`, `handoff`, `setup-pull` and `inventory`. `mod-version` fails when a commit changed the hooks of a mod after the last change of its version, because `claude plugin update` installs only a new version; it skips a shallow clone, so it runs on a full clone only. `ask-rule` fails when a skill holds an ask phrase that is not a case of "Stop and ask" in `claude/CLAUDE.md` (its allowlist names the row of each kept ask). `inventory` fails when a skill, mod, routine, script or test file is not named here. `mods` runs on Linux: it runs `tests/mods.sh`. `check` is the one gate that `main` requires: it fails unless `checks` and `mods` both succeed. A new push cancels the old run of a pull request |
| Cloud projects | `.claude/rules/cloud-project.md`, `claude/cloud/sync.md`, `claude/scripts/cloud-sync.sh` | Each cloud project has this repository and the profile repository in its repository list, so a new thread loads the shared rules from `main`. The profile holds one file per project in `cloud-projects/`, with the rules of that project and the short instructions to paste. `cloud-sync.sh status` names a project with old instructions; the routine `repo-sync` pastes them |
| Setup pull | `claude/scripts/setup-pull.sh` | The unattended pull of the setup repositories: it holds a commit that was pushed direct or came from a `claude/` branch or a cloud thread, because a pull changes what runs on this computer |
| Cloud handoff | `claude/scripts/handoff.sh` | The drafts that wait for a test on this computer. `board-watch` starts one test session for each; a failure goes back to the cloud on the pull request (`paralel`, `cloud-project-flow.md`) |
| Agents | `claude/agents/pr-reviewer.md` | The one custom subagent |

## The flow of a change

1. `/start-work` picks the work. `/paralel` (or a profile dispatcher) runs it in lanes.
2. `/ship` commits, pushes, opens the PR and hands it to ci-watch. In a lane or a skill, the tool `mcp__ship__ship` does the same.
3. ci-watch starts a turn on red CI or a conflict. `/pr-sweep` fixes the PRs that need work.
4. `/merge-when-green` merges the PR (ci-watch starts it on green). `/deploy` checks the release.
5. `/cleanup` removes the worktree and archives the session.

`/ship-mod` does steps 2 and 4 for a change to this repo, then installs it.

## New computer

1. Clone this repo to `~/Projects/claude-config`. Clone your profile repo next to it, for example `~/Projects/my-profile`. Another folder also works, because `install.sh` records the path.
2. Run `./install.sh --profile ~/Projects/my-profile` from the main checkout (it stops in a worktree). With no profile, run `./install.sh`. The profile is recorded in `~/.claude/claude-config.profile`, so later runs reuse it. `--no-profile` goes back to the core only.
3. Restart Claude Code, then run `./install.sh --check`.
4. Sign in to the MCP servers that you need with `/mcp`.
5. Run `/start-work`.

## Projects

Nothing lists your projects. `claude/scripts/list-projects.sh` finds every git repo in `$PROJECTS_DIR` (default `~/Projects`) and reads its surfaces (web, mobile, backend, infra, docs) from the files. A new clone shows up at once. `~/.claude/projects.conf` is optional: `<folder> <surfaces> [board]` overrides a folder, `!folder` hides one, and `board` marks the project that owns the ticket board.

## Extra sources for /start-work

Each file in `~/.claude/start-work.d/` is one source (a ticket board, an error tracker): how to check its connection, how to collect rows, how to classify them. The core ships none. A profile ships its own in `start-work.d/` and `install.sh` links them. `profiles/example/start-work.d/tracker.md` is a template.

## Make your own profile

1. Make a private repo, for example `my-profile`, and copy `profiles/example/` into its root. Remove what is not yours. Its README says what goes in a profile and what stays in the core.
2. Keep the same layout: `profile.md` (rules for `CLAUDE.md`), `settings.json` (extra permissions and plugins), `projects.conf`, `skills/`, `start-work.d/` (extra sources), `mods/` with its own `.claude-plugin/marketplace.json` (give it a name of its own), optional `sync.sh` and `docs/`.
3. `./install.sh --profile ~/Projects/my-profile`. Files you edit later (`projects.conf`, `cheat-sheet-url`, `cheat-buttons.json`) are copied once and never overwritten.
4. `--no-profile` returns to the core and removes the profile's links. It leaves the copied files in `~/.claude/`, like `projects.conf`.
5. A profile inside this repo also works (`profiles/<yours>/`, installed by name), for a private fork.

## Plugins

Only plugins from `claude-plugins-official`. A plugin that must stay off is `false` in `settings.json` (not left out), so the merge turns it off.

## Mods

`mods/` holds sixteen function-hook mods. `.claude-plugin/marketplace.json` lists them, so this repo is a local marketplace.
A plain `./install.sh` does not install them. `./install.sh --mods` does. Each mod has tests: `claude plugin test mods/<name>`.
`bash tests/mods.sh` runs `claude plugin validate --strict` and `claude plugin test` on each mod, and CI runs it too. Each `plugin.json` states the lowest Claude Code version that the mod needs in `engines["claude-code"]`.

| Mod | What it does | Commands |
|---|---|---|
| automodel | Sets the model and effort for each turn, and for each subagent and workflow agent that has no model. Plain rules place most prompts at 0 tokens; a small Sonnet call is made only when the rules are unsure, and never in a long conversation. A cache guard limits model changes | `/automodel on\|off\|status\|map` |
| verify-gate | A session may not finish while its check command fails: after a turn that edited files it runs the check, and a failure starts another turn with the output (3 tries, then it stops and reports). Inert until a check is set. A repo's `.claude/verify.sh` runs only after you approve it with `/verify-gate set file`, and never after its text changes | `/verify-gate status\|set\|run\|on\|off\|clear` |
| ci-watch | Watches the checks of each pushed PR; red starts a turn (the option `fix_turns` = `off` keeps only the notification, for use with the desktop app Auto-fix); green starts the merge turn (`merge-when-green` steps, squash, delete the branch) for your own PR only when the kill switch is off, it is not a draft, all checks passed, mergeStateStatus is CLEAN, no changes are requested, it is no production release and the repo allows a merge method (there is no rule file), else a toast and the status line say why it holds, one time for each head commit; when only a branch rule blocks the merge (mergeStateStatus BLOCKED), one turn applies the merge rule of the repo's own `CLAUDE.md` and `AGENTS.md`, or holds when they have none (the option `autoMerge` = false keeps this to PRs with auto-merge on); refuses sleep-poll loops. After the merge: deploy watch, verify turn, close turn (no end of the verify turn in 30 minutes: the close turn starts, not verified, with a decision record). One PR gives its turns to one session: the first watch owns the PR, and a watch that another session adds is a standby (no poll, no turn). Each watch has a lease: when its session ends, a standby of the PR or a session in the same working folder adopts it with its fix-try count and phase; a session that is only in the same repo does not. Only an open PR gets a watch: a PR that is merged or closed at its first sight starts no deploy watch and no turn. The option `flakyChecks` names known flaky checks: when only these are red, ci-watch runs them again one time for each commit, with no turn and no fix try. Decision records go through `decisions.sh`; each step adds one line to `~/.claude/autonomy/events.jsonl`. The tool `mcp__ci-watch__watch` takes `auto_merge` | `/ci-watch list\|add\|remove\|auto-merge\|allow-poll\|check\|reset-cap` |
| status-pane | Sidebar pane with the status lines of ops-board, connect-doctor and ci-watch. These three mods write their line to `~/.claude/status-lines/<mod>.txt` and no longer draw it under the prompt, so only automodel stays under the input | `/status-pane` |
| ops-board | Pane and summary of agents, tasks and open PRs with CI state, and the health of the paralel lanes. It writes a decision record only through `decisions.sh` and an event for each lane step. The tool `mcp__ops-board__lane` (`claim`, `update`, `release`) runs `claims.sh` and writes the lane's row in the ledger `~/.claude/paralel/<repo>-<date>.json` in one call, so the ledger no longer depends on the model following prose. Only a ticket that another owner holds is refused; when `claims.sh` fails or does not run, the tool still writes the row and says that the ticket is not claimed | `/ops`, `/ops-status` |
| context-keeper | Keeps the task state through a compaction | `/keep show\|add\|clear` |
| repo-guard | Warns about a stale branch; refuses a commit on the default branch | `/repo-guard status\|on\|off` |
| fail-hints | Adds the known fix to a failed tool result | `/fail-hints stats` |
| memory-governor | Refuses heavy agents and jobs when `mem-budget.sh` says no room. Always refuses a Haiku agent. Below the floor it runs `mem-free.sh --apply --apps` once. It keeps the daily cap of 1000 automatic turns in `~/.claude/autonomy/turns.json` (it makes the folder when it is missing, and says once when the counter cannot be used); at the cap it adds one decision record (`decisions.sh`) and the events `prompt-dropped` and `cap-reached` | `/memgov on\|off\|status\|free` |
| ship | Commit, push, PR and hand-off to ci-watch; obeys repo attribution rules; never merges itself. `--auto-merge` (or the mod option `auto_merge: on`, set with `/plugin configure ship@claude-config`) asks ci-watch to merge the PR on green, by the rule of `merge-when-green`. The tool `mcp__ship__ship` does the same run for skills and lanes, with an optional PR `title`, `body`, `draft` and `auto_merge` | `/ship [--dry-run] [--auto-merge] [hint]` |
| connect-doctor | Checks MCP servers and `gh auth` at session start. Also compares what the repo provides (`claude/scripts/*`, skills, routines, the folders of the loops) with what is linked in `~/.claude`, read only, and names the count and the fix when an old install lacks something | `/mcp-doctor` |
| skill-router | Matches a prompt to one of your skills and tells the model to load it. An intent gate keeps `setup-audit` to audit-like requests (audit, check, health, drift, verify) | `/skill-router status\|on\|off\|reload\|why` |
| browser-keeper | Adds the fix to a failed browser call; reports a sign-in page; stops retry loops | `/browser-keeper status\|on\|off` |
| session-relay | Reports a message that did not arrive and a hook call that timed out | `/relay-status` |
| cheatsheet | `/cheat` lists your skills from the live skill files, with the cheat sheet link. A row of buttons above the prompt fills (or, with `"send": true`, runs) your main commands. An optional `"hint"` shows under a button while the pointer is over it. Edit `~/.claude/cheat-buttons.json` (example in the mod folder). `/sync-prefs` copies your row to the repo defaults (the example file, `profiles/example` and `DEFAULT_BUTTONS`), and `tests/cheat-buttons.sh` checks that they agree | `/cheat [word\|show\|hide\|reload]` |
| custom-themes | The custom themes of this setup on one card, like the `theme-examples` plugin: **Christmas Night** (a snowy village under a moon and a faint aurora, with a decorated tree, pines, an A-frame cabin, small houses, a robin on a sign that shows the context fill, and snow on the ground, the trees and the roofs that rises as the context window fills and falls after `/compact` or `/clear`; frosted glass and cards under the messages keep the text easy to read) **Pixel Blue** (a pixel night sky with Orion, more stars as the context fills; blue colors for dark and light mode; two terminal themes for `/theme`) and **Pokémon Pixel** (a sunny pixel route of a handheld monster game, in original art: a battle box shows the context as HP, and wild creatures come out of the tall grass as it fills). A theme applies to all projects (saved) or to this session; a preview lasts 20 seconds. While a theme is applied it wins: if another mod replaces or clears it (the official `theme-examples` plugin does at each prompt), the mod puts it back, and `/themes off` lets go. Keep only one theme mod on: `./install.sh --check` warns about a second one | `/themes [<name> [session]\|list\|off\|preview <name>]` |

There is no merge rule file and no mod that answers the permission check of `gh pr merge`. A session asks the person before `gh pr merge`, unless the person's own settings allow the command (for example `Bash(gh pr merge:*)` in `~/.claude/settings.json`). This setup adds no such permission.

Known limits: ci-watch refuses sleep-poll loops (use `/ci-watch auto-merge`, or `/ci-watch allow-poll on`). `ship` runs git with repo hooks off.
automodel and memory-governor have no fixed hook sequence on `agent.spawn`.

## Install

```bash
./install.sh
```

`install.sh` does these steps:

1. It adds each marketplace in `claude/settings.json` (`extraKnownMarketplaces`).
2. It installs or switches on each plugin that is `true` in `enabledPlugins`.
3. It merges `claude/settings.json` (and the profile's `settings.json`) into `~/.claude/settings.json`. The repo values win, but the permission
   allow lists are joined, so local permissions stay. The old file goes to `settings.json.bak-install`.
4. It links these files from the repo into `~/.claude`: `CLAUDE.md`, the ASD-STE100 output style,
   every skill folder in `claude/skills/` and in the profile, `profile.md`, the profile's `start-work.d` files, the agent `pr-reviewer`, the scripts in `claude/scripts/`
   and one link for each routine file in `routines/` (in `~/.claude/routines/`; the folder itself is a real folder, so the reports that the routines write there stay out of the repo).
   A real file at a target goes to `~/.claude/backups/install-<date>/` first.
5. It makes the folders that the loops write to: `~/.claude/autonomy/` (kill switch state, decision records, events, turn counter), `~/.claude/claims/` and `~/.claude/routines/reports/`.
6. It writes the path of the main checkout to `~/.claude/claude-config.repo`.

Because of the links, a change in this repo applies at once, and the links serve the branch of the main checkout. Keep it on `main`.

`./install.sh --check` changes nothing. It lists each setting, permission, plugin and link where `~/.claude`
is different from the repo, a missing folder of the loops, a checkout that is not on `main`, and a missing or wrong `~/.claude/claude-config.repo`. Exit 1 means drift. `/start-work` runs it each morning.
An old install shows itself at the start of each session: the `connect-doctor` mod compares what the repo provides with what is linked in `~/.claude` and, when something is missing, puts the count and the fix (`run install.sh in the main checkout`) in a toast and in the status line. A routine that finds a script missing does not stop silently: it writes a report and a decision record (see `routines/README.md`).

## Answer format: ASD-STE100

`claude/CLAUDE.md` and the output style `claude/output-styles/ste.md` tell Claude to write all answers
in ASD-STE100 Simplified Technical English. `settings.json` sets `"outputStyle": "ASD-STE100"`.
The caveman plugin and its marketplace are not in the settings, because caveman mode removes articles and STE needs them.

## Layout

| Path | Content |
|---|---|
| `claude/skills/` | Generic skills. `~/.claude/skills` links to these folders; a new folder needs no list. |
| `claude/agents/` | `pr-reviewer`, the one user-level subagent |
| `claude/scripts/` | statusline-command.sh, mem-budget.sh, pr-gates.sh (one table of the gates of the open PRs of the user in a repo, and the staging deploy of the last merged PRs; read-only), mem-free.sh (stops idle Docker Compose projects with `--apply`; with `--apps` quits the apps in `~/.claude/mem-free.apps`; removes nothing), list-projects.sh, decisions.sh (`add`, `list`, `due`, `resolve`, `remove`: one format of decision records, and the one writer: loops and mods call it, and it adds an event), events.sh (`add`, `report`: the one event file `~/.claude/autonomy/events.jsonl`, and the report that counts the PRs that merged with no person), routines-sync.sh (`list`, `check`: the scheduled tasks that the routines ask for, and what is missing or drifted; it creates no task), setup-map.sh (builds the Setup Map page), ticket-check.sh (names what a ticket description lacks; prints `ready` or exits 1), autonomy.sh (`check`, `off`, `on`, `status`, `stamp`, `run <loop>`), claims.sh (`claim`, `heartbeat`, `release`, `check`, `list`, `prune`: one owner for each ticket across all sessions), loop-status.sh (one read-only screen for the loops: kill switch, install, decisions, claims, lanes, events, routines; `tests/loop-status.sh` tests it) |
| `claude/settings.json` | Settings that `install.sh` merges into `~/.claude/settings.json` |
| `profiles/example/` | The layout of a profile: `profile.md`, `settings.json`, `projects.conf`, `skills/`, `start-work.d/`, `mods/`, optional `sync.sh` and `docs/`. Your real profile is a private repo with this layout |

