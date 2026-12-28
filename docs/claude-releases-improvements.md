# Improvements to this setup

The updates that we made to this setup (skills, mods, routines, settings), each with the pull request and, where there is one, the item of the Claude releases digest that it came from. Months are newest first. The weekly routine adds the pull requests that were merged since its last run.

Last update: 2026-12-28 (pull requests 1 to 113; small ones on the same subject share one entry)

## December 2026

### A gate for the setup pull, and no release tags
2026-12-26 · PR #112 · Settings

`setup-pull.sh` pulls the setup repositories only when each new commit came from a pull request of this side. It holds a direct push, a `claude/` branch and a cloud thread. The core settings deny tag pushes, annotated and `v` tags and `gh release create`, and `install.sh` joins deny rules like allow rules. `project-morning` starts no ticket for a project that has a cloud project.

**Why here:** A change that nobody here reviewed does not install itself. Limit: a cloud change from a branch with another name and no marker passes the gate.

[Source](https://github.com/dimitrisafendras/claude-config/pull/112)

### Cloud projects read their rules from this repository
2026-12-26 · PR #103, #104, #109, #110 · Settings

The shared rules for cloud threads are in `.claude/rules/cloud-project.md`: decide or stop, the claim on the ticket, green CI, review, merge and the local test. A cloud project that has this repository in its list loads them from `main`. `cloud-sync.sh` tracks only the typed instructions. Each project keeps an hourly heartbeat while local tests wait.

**Why here:** A cloud thread gets no `~/.claude`, so the file stands in for the skills and mods.

[Source](https://github.com/dimitrisafendras/claude-config/pull/110)

### The cloud does the ticket work, this computer tests
2026-12-26 · PR #107 · Routines

`morning-prep` and `board-watch` start no session for a project that has a cloud project. `board-watch` runs at 10:00, 14:00 and 18:00, after the cloud runs. `sweep` leaves cloud branches alone. `config-loop` runs weekly. `nightly-cleanup` frees data that can be built again when the disk has less than 80 GB free.

**Why here:** The two sides do not do the same ticket, and this computer has less to do.

[Source](https://github.com/dimitrisafendras/claude-config/pull/107)

### Draft pull requests carry the work between the cloud and this computer
2026-12-26 · PR #97, #102, #106 · Skills

A cloud thread opens a draft with `Local test: pending` only when the ticket needs a test here. `handoff.sh` lists the drafts with green checks, and `board-watch` tests them. A failure, or a draft with `Cloud: continue`, goes back to the cloud on the pull request. The other tickets merge on green CI.

**Why here:** The pull request holds the state, so no session has to send a message.

[Source](https://github.com/dimitrisafendras/claude-config/pull/106)

### Work runs from the board
2026-12-25 · PR #98, #100 · Skills

Questions of the agents go on the ticket as comments, and `answer:` or `stop:` from the user controls the work. Each start first claims the ticket on the board, and the older claim wins.

**Why here:** Sessions on other computers and accounts see the claim. It is a convention: a board gives no atomic lock.

[Source](https://github.com/dimitrisafendras/claude-config/pull/100)

### memory-governor refuses Haiku agents
2026-12-25 · PR #96 · Mods

The mod refuses each agent with a Haiku model, also while the governor is off. `paralel` now has a model and an effort.

**Why here:** The rule "never use Haiku" was only text before. This closes an upkeep finding of 2026-12-24.

[Source](https://github.com/dimitrisafendras/claude-config/pull/96)

### Unused plugins are off, and sweep ends early
2026-12-25 · PR #95 · Settings

Five plugins with no recent use are off. `sweep` ends early when no open pull request changed. `start-work` is under the size limit again.

**Why here:** Less context in each session, and shorter daily runs. This closes an upkeep finding of 2026-12-24.

[Source](https://github.com/dimitrisafendras/claude-config/pull/95)

### The ticket skill and the board-watch routine
2026-12-25 · PR #94 · Skills

The `ticket` skill writes, checks and updates tasks, bugs and epics on any board. There is one definition of a ready ticket, and `ticket-check.sh` tests it. The new routine `board-watch` reads the boards.

**Why here:** An agent can finish a ready ticket with no question.

[Source](https://github.com/dimitrisafendras/claude-config/pull/94)

### Two simulator skills
2026-12-25 · PR #93 · Skills

`start-simulator` starts an iOS Simulator or an Android emulator and confirms it with a screenshot. `test-in-simulator` does a test plan on it and reports each step with evidence.

**Why here:** Mobile changes get the same start and test steps as web changes in Chrome.

[Source](https://github.com/dimitrisafendras/claude-config/pull/93)

### Setup Map: one picture of how the parts connect
2026-12-25 · PR #92, #93, #94, #99, #101, #105, #108, #111, #113 · Docs

The map has an index with a search, the callers and calls of each part, a Tools section, the flow from the board, and a comparison of this computer and the cloud. It shows the core only.

**Why here:** You can see which skill, mod or script starts another before you change it.

[Source](https://github.com/dimitrisafendras/claude-config/pull/113)

### paralel: scratch file names and a disk check
2026-12-24 · PR #91 · Skills

Each agent puts its ticket or sub-branch in its scratch file names. The skill reads the free disk space before more than 5 agents with their own worktree. `weekly-setup` asks for no action on a template that never ran.

**Why here:** Two agents with the same file name overwrote each other. This also closes the upkeep finding on the comment in `setup-map.sh`.

[Source](https://github.com/dimitrisafendras/claude-config/pull/91)

### One weekly-setup routine replaces five Monday routines
2026-12-24 · PR #89 · Routines

`routines/weekly-setup.md` runs loop health, the memory review, the setup audit, the Setup Map and this digest in one run, and writes one report. It replaces `weekly-setup-audit`, `weekly-claude-releases`, `loop-health`, `setup-map` and `memory-review`. A limit or a failure ends one part, not the run.

**Why here:** The digest uses the audit and the `/skill-doctor` table of the same run, so they run once. Each part writes its section at once, so a stalled run keeps the parts before it.

[Source](https://github.com/dimitrisafendras/claude-config/pull/89)

### The default model is the opus alias
2026-12-21 · PR #88 · Settings

`claude/settings.json` had a full model ID. It now has the `opus` alias, which follows the newest Opus that the installed Claude Code knows.

Digest item: [Claude Opus 5.6 and Claude Sonnet 5.6](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6).

**Why here:** A new model release needs no edit.

[Source](https://github.com/dimitrisafendras/claude-config/pull/88)

### Two rules: short answers, and Teams from Chrome
2026-12-21 · PR #87 · Settings

`claude/CLAUDE.md` says to keep answers short, and to send Teams messages from Teams in Chrome, not through the Microsoft 365 connector.

**Why here:** Each session loads the two rules.

[Source](https://github.com/dimitrisafendras/claude-config/pull/87)

### start-work: a heartbeat refills the lanes
2026-12-18 · PR #86 · Skills

The coordinator makes a session-only cron job, twice an hour. It nudges a failed or idle lane, gives free tickets to it or starts a new lane in the memory budget, and deletes itself when nothing is left. A board URL can be a one-run source, and an unassigned board is handled.

**Why here:** A manual run stopped after the first set of tickets, and the person had to ask for more.

[Source](https://github.com/dimitrisafendras/claude-config/pull/86)

### start-work: the Work Monitor shows at every run
2026-12-16 · PR #85 · Skills

The first line of the answer is the link to the monitor of the day, and the monitor opens beside the conversation. A session that joins a day does the same.

**Why here:** The monitor is in view with no search for its address.

[Source](https://github.com/dimitrisafendras/claude-config/pull/85)

### ci-watch: 40 fix tries; repo-sync replaces prefs-sync
2026-12-15 · PR #84 · Mods

`ci-watch` 0.10.0 starts up to 40 fix tries for red CI and conflicts, and 3 for a failed deploy. From the third time with the same red checks, the turn asks for another approach. The new routine `repo-sync` (19:00 each day) pulls the repo and installs it; the repo wins.

**Why here:** A lane does not stop early on red CI, and the computer follows the repo.

[Source](https://github.com/dimitrisafendras/claude-config/pull/84)

### Routines: daily-digest is removed
2026-12-15 · PR #83 · Routines

The `daily-digest` routine is gone. `nightly-cleanup` takes the default of a decision record that can be undone after its deadline. A record stays open when its default is work for a person.

**Why here:** No push notifications, and work for a person does not go out of the open list.

[Source](https://github.com/dimitrisafendras/claude-config/pull/83)

### start-work: lanes start with no card
2026-12-15 · PR #82 · Skills

The skill does not propose a lane as a card. When the app refuses a new session, the lane runs at once as a background agent.

**Why here:** Lanes start with no click.

[Source](https://github.com/dimitrisafendras/claude-config/pull/82)

### setup-map: the call graph is a UML component diagram
2026-12-14 · PR #81 · Docs

Each layer is a package, each part is a component, and each call is an arrow that goes down the layers. Filters hide parts and keep the places.

**Why here:** It is easier to see which part calls which.

[Source](https://github.com/dimitrisafendras/claude-config/pull/81)

### deploy: how to check focus in a hidden browser pane
2026-12-14 · PR #80 · Skills

The verify reference says to show the pane, or to wait 1.5 seconds, before a check of focus, animation or timing.

**Why here:** A hidden pane holds timers back, and a correct fix failed its check.

[Source](https://github.com/dimitrisafendras/claude-config/pull/80)

### paralel: who does what, and pr-gates.sh
2026-12-14 · PR #79 · Skills

A table splits the work between the main thread and agents, with a model and an effort for each. The new script `pr-gates.sh` shows the gates of all open pull requests in one read-only table.

**Why here:** The coordinator stays light, and one script replaces many `gh` calls.

[Source](https://github.com/dimitrisafendras/claude-config/pull/79)

### Lanes run as background agents when no session tool exists
2026-12-14 · PR #77, #78 · Skills

`start-work` and `paralel` run each lane as a background agent when `start_session` is missing. A table says what to do when something fails. The Work Monitor row changes in the same turn as the state. The `deploy` wait step gives the run to `ci-watch`.

**Why here:** A scheduled session can work on more than one ticket at a time.

[Source](https://github.com/dimitrisafendras/claude-config/pull/78)

### setup-map: a click opens the details of a part
2026-12-14 · PR #76 · Docs

Each skill, mod, routine and script opens a panel with its facts, its file path, and what it calls and what calls it.

**Why here:** The page answers questions that needed a read of the files.

[Source](https://github.com/dimitrisafendras/claude-config/pull/76)

### Mods with no Haiku
2026-12-14 · PR #74 · Mods

The classifier calls of `automodel` 0.1.2, `skill-router` 0.2.1 and `ship` 0.4.1 use Sonnet, and a mechanical subagent gets `sonnet`/`low`.

**Why here:** The mods follow the rule of the setup. Each classifier call uses a larger model.

[Source](https://github.com/dimitrisafendras/claude-config/pull/74)

### ci-watch 0.8.0: one owner for each pull request
2026-12-14 · PR #66 · Mods

One session gets the turns of a pull request. A cancelled run that a newer run replaced is not red in the merge rule. Only open pull requests are added.

**Why here:** Green pull requests were held for a cancelled run.

[Source](https://github.com/dimitrisafendras/claude-config/pull/66)

### A green pull request of the owner merges at once
2026-12-14 · PR #73 · Settings

The "Decide and record" table of `claude/CLAUDE.md` says so in plain words: merge in the same turn when the checks are green, and `ci-watch` merges when they still run. The merge rule does not change.

**Why here:** No question before a merge that is already permitted.

[Source](https://github.com/dimitrisafendras/claude-config/pull/73)

### Setup audit: standing rules and memory checks
2026-12-14 · PR #72 · Settings

`claude/CLAUDE.md` has the section "Standing rules". The skills use Sonnet as the smallest model. `audit.sh` also checks the memory files. A sign-in with one Microsoft OAuth click is a "decide" case.

**Why here:** Rules that were in the memory of single projects now apply in all projects.

[Source](https://github.com/dimitrisafendras/claude-config/pull/72)

### Daily cap of 1000 automatic turns
2026-12-14 · PR #68 · Mods

The cap in `memory-governor` 0.3.3 and `ci-watch` 0.8.1 goes from 60 to 1000.

**Why here:** The loops do not stop in the middle of a day.

[Source](https://github.com/dimitrisafendras/claude-config/pull/68)

### ci-watch: the merge rule of the repo for a blocked pull request
2026-12-14 · PR #71 · Mods

When only a branch rule blocks a green pull request, `ci-watch` starts one turn for each head commit. The turn reads the files of the repo and runs the merge command that they name, or it holds with a decision record. A session that a schedule starts does the lane work itself.

**Why here:** Repos with a review rule held each green pull request, and the morning loop started no lane.

[Source](https://github.com/dimitrisafendras/claude-config/pull/71)

### Loops: find missing, paused and stalled tasks
2026-12-14 · PR #70 · Routines

`routines-sync.sh check` finds paused tasks, `/start-work` runs the check each morning, and `loop-health` reports stalled runs. A lane takes its own claim with the `ops-board` mod.

**Why here:** Tasks were missing or stalled, and nothing said so.

[Source](https://github.com/dimitrisafendras/claude-config/pull/70)

### start-work: one Work Monitor for each day
2026-12-14 · PR #69 · Skills

Each day has its own artifact, and it is deleted when the day is done. The coordinator does not do a ticket itself.

**Why here:** One permanent monitor collected old days and stale rows.

[Source](https://github.com/dimitrisafendras/claude-config/pull/69)

### The flow-view mod is removed
2026-12-11 · PR #67 · Mods

The mod, its marketplace entry and its mentions in the skills and the docs are gone. It was built between 2026-11-25 and 2026-12-08 in many pull requests: ticket cards, a Sessions tab, a Steps tab, decisions and session time.

**Why here:** One mod less to keep. The Work Monitor shows the day.

[Source](https://github.com/dimitrisafendras/claude-config/pull/67)

### Four mods run their scripts with Git Bash on Windows
2026-12-10 · PR #65 · Mods

`memory-governor`, `verify-gate`, `flow-view` and `ops-board` find Git Bash and do not use the first `bash` on the path, which is WSL.

**Why here:** Claims, decision records and the turn counter did not work on Windows.

[Source](https://github.com/dimitrisafendras/claude-config/pull/65)

### pr-reviewer: a plain instruction
2026-12-10 · PR #64 · Skills

One sentence of the agent used capitals for emphasis. It is now a plain instruction.

**Why here:** Current models follow plain instructions, and capitals cause rigid behavior.

[Source](https://github.com/dimitrisafendras/claude-config/pull/64)

### A loop status command, and what the mods enforce
2026-12-10 · PR #62 · Skills

`loop-status.sh` shows the state of all loops on one screen, and `/autonomy status` runs it. `claude/CLAUDE.md` has a table of what each mod refuses or starts, and rules for memories.

**Why here:** A session knows why a call was refused, and does not work around it.

[Source](https://github.com/dimitrisafendras/claude-config/pull/62)

### memory-review, a weekly check of the memory files
2026-12-09 · PR #63 · Routines

A new routine on Monday at 12:30 marks memories that are stale, contradictory or duplicate, or that belong in the setup. It changes no memory.

**Why here:** A memory can contradict the setup, and no test finds that.

[Source](https://github.com/dimitrisafendras/claude-config/pull/63)

### repo-guard and the mod tests work on Windows
2026-12-09 · PR #61 · Mods

`repo-guard` 0.1.1 reads `C:\x` and `C:/x` as absolute paths. The mod tests pass on Windows. `ci-watch` goes to 0.7.1.

**Why here:** The branch and dirty-checkout warnings did not show on Windows.

[Source](https://github.com/dimitrisafendras/claude-config/pull/61)

### Install drift check, routines from the repo, one decision store
2026-12-09 · PR #59 · Routines

`connect-doctor` compares the repo with the installed files at the start of a session. Scheduled tasks hold one line that points to the routine file. All parts write decision records with `decisions.sh`, and events go to one file. `ops-board` 0.3.0 adds the `lane` tool.

**Why here:** An old install does not fail silently.

[Source](https://github.com/dimitrisafendras/claude-config/pull/59)

### ci-watch 0.7.0: the close step, a lease and flaky checks
2026-12-09 · PR #58 · Mods

The close step starts after the verify turn. A watch entry has a lease, so another session takes it when its session ends. The option `flakyChecks` runs a known flaky check again one time.

**Why here:** Merged tickets stayed open, and the watches of ended sessions stopped.

[Source](https://github.com/dimitrisafendras/claude-config/pull/58)

### browser-keeper 0.1.1: a version for an old change
2026-12-09 · PR #57 · Mods

The version goes up with no code change, so that the update copies the code of pull request 8.

**Why here:** The plugin update compares versions, so the installed copy stayed old.

[Source](https://github.com/dimitrisafendras/claude-config/pull/57)

### One definition of "ambiguous", and lanes that finish alone
2026-12-09 · PR #56 · Settings

`claude/CLAUDE.md` has the section "Stop or decide": a list of cases to ask about, and a table of cases to decide and record. The skills and loops use it.

**Why here:** A ticket can go to a merged pull request with no person.

[Source](https://github.com/dimitrisafendras/claude-config/pull/56)

### Merge on green: one rule for every repo
2026-12-09 · PR #55 · Skills

The rule is in the `merge-when-green` skill only, and there is no rule file.

**Why here:** One place to read and change the merge rule.

[Source](https://github.com/dimitrisafendras/claude-config/pull/55)

### Setup Map: the routine publishes the core only
2026-12-09 · PR #53 · Routines

The routine builds the page with an empty profile and reads the artifact address from `docs/setup-map-url`.

**Why here:** No private name gets on a published page.

[Source](https://github.com/dimitrisafendras/claude-config/pull/53)

### A ship loop rule
2026-12-09 · PR #52 · Settings

`claude/CLAUDE.md` has the section "Ship loop": after the go-ahead, Claude takes a change to production in one run and reports one time.

**Why here:** No questions between the go-ahead and the result.

[Source](https://github.com/dimitrisafendras/claude-config/pull/52)

### status-pane: one pane for the status lines
2026-12-02 · PR #50 · Mods

A new mod shows one block for each mod in a side pane. `ops-board`, `connect-doctor` and `ci-watch` write their line to a file that the pane reads.

**Why here:** Only the line of `automodel` stays under the input.

[Source](https://github.com/dimitrisafendras/claude-config/pull/50)

### cheatsheet 0.1.3: the default bar is the live bar
2026-12-01 · PR #48 · Mods

The script `cheat-buttons.sh` makes the three copies of the button row from one JSON file.

**Why here:** The repo and the computer show the same buttons.

[Source](https://github.com/dimitrisafendras/claude-config/pull/48)

### A human review on staging for complex UX tickets
2026-12-01 · PR #47 · Skills

A ticket of size M or larger, with a user journey of two or more screens, gets one human review after the staging verify.

**Why here:** The automatic checks do not judge a complex user journey.

[Source](https://github.com/dimitrisafendras/claude-config/pull/47)

## November 2026

### ci-watch 0.5: a lessons file and fresh fix tries
2026-11-26 · PR #44, #45 · Mods

Each fix try reads a lessons file of the repo first. The merge turn runs the merge as one plain command. The setup audit lists idle mods.

**Why here:** A fix try uses what earlier tries found.

[Source](https://github.com/dimitrisafendras/claude-config/pull/45)

### Skills call in one direction
2026-11-26 · PR #42 · Skills

`claude/layers.conf` gives each skill a layer and the skills that it calls. Only `paralel` decides how work is done.

**Why here:** No circles between the skills, and a test checks it.

[Source](https://github.com/dimitrisafendras/claude-config/pull/42)

### setup-map: a new design
2026-11-26 · PR #38, #41 · Docs

Each section is a terminal pane, the flows show as code, and there is a log of the day and a call graph. The map also shows the run of one board.

**Why here:** One page explains how the parts work together.

[Source](https://github.com/dimitrisafendras/claude-config/pull/41)

### Preferences: theme-examples is off
2026-11-26 · PR #40 · Settings

`claude/settings.json` has `theme-examples@claude-plugins-official` as `false`.

**Why here:** It takes turns with `custom-themes` when both are on.

[Source](https://github.com/dimitrisafendras/claude-config/pull/40)

### claims.sh: one owner for each ticket
2026-11-26 · PR #39 · Skills

A script locks a ticket for one session on the computer, and the skills use it.

**Why here:** Two sessions could start the same ticket.

[Source](https://github.com/dimitrisafendras/claude-config/pull/39)

### Memory: a 20% floor and mem-free.sh
2026-11-25 · PR #33, #34 · Mods

The default floor of `mem-budget.sh` goes from 30% to 20%. Below the floor, `memory-governor` runs `mem-free.sh`, which stops Docker projects that are not in use.

**Why here:** More lanes can run at the same time.

[Source](https://github.com/dimitrisafendras/claude-config/pull/34)

### Automatic merge, lane health and a shared cap
2026-11-25 · PR #30, #31, #32 · Mods

`ci-watch` 0.4.0 merges green pull requests. `ops-board` 0.2.0 checks silent and dead lanes. `memory-governor` 0.2.0 has one cap for all automatic turns. The `/land` skill merges, pulls and installs.

**Why here:** A lane that stops is found, and a loop cannot run without a limit.

[Source](https://github.com/dimitrisafendras/claude-config/pull/32)

### The autonomy loops
2026-11-25 · PR #24, #26, #27, #29 · Routines

The `/autonomy` skill, the script `autonomy.sh` with the kill switch, new scheduled loops, the lane loop of `ci-watch` 0.3.0 and the `project-morning` template.

**Why here:** The loops do the work of the day, and one switch stops them all.

[Source](https://github.com/dimitrisafendras/claude-config/pull/29)

### custom-themes: new scenes and one theme owner
2026-11-25 · PR #1, #2, #3, #4, #20, #23 · Mods

Christmas Night is a snowy village, and Pokémon Pixel is a new theme that shows the context as a battle bar. A saved theme applies to all projects. The mod takes the theme back when another mod replaces it.

Digest item: [Mods can set a backdrop and the color scheme](https://code.claude.com/docs/en/plugins/mods/interface#put-a-backdrop-behind-the-conversation).

**Why here:** The text stays easy to read, and two theme mods do not take turns.

[Source](https://github.com/dimitrisafendras/claude-config/pull/23)

### ci-watch: a replaced cancelled run is not a failure
2026-11-25 · PR #10 · Mods

A cancelled check does not count when a newer run of the same check is in progress or has a result.

**Why here:** A fix turn started with nothing to fix.

[Source](https://github.com/dimitrisafendras/claude-config/pull/10)

### Windows support for mods and scripts
2026-11-25 · PR #5, #6, #7 · Mods

The mods read the home folder from `USERPROFILE` when `HOME` is not set. `mem-budget.sh` works in Git Bash. CI runs in parallel.

**Why here:** The setup works on more than one operating system.

[Source](https://github.com/dimitrisafendras/claude-config/pull/7)

### browser-keeper: no sign-in stop on local hosts
2026-11-25 · PR #8 · Mods

The stop does not start on `localhost`, `127.0.0.1` and `*.localhost`. All other hosts still stop.

**Why here:** Local test accounts need no person.

[Source](https://github.com/dimitrisafendras/claude-config/pull/8)

### Proposals applied: routine prompts, a mod smoke test, /skill-doctor
2026-11-25 · PR #54 · Routines

Three proposals of the digest, applied. `routines/README.md` says to set the permission mode of each scheduled task in the app, and each routine writes a denied call in its report (`denyInsteadOfPrompting` stays off: it is a global setting). `ship-mod` step 4b smoke-tests a changed mod with `claude --plugin-dir mods/<mod> -p`. The weekly setup audit runs `/skill-doctor` and reports unused skills and plugins.

Digest items: [Deny instead of prompting](https://github.com/anthropics/claude-code/releases/tag/v2.1.319), [--plugin-dir loads a folder of plugins](https://github.com/anthropics/claude-code/releases/tag/v2.1.265), [/skill-doctor](https://github.com/anthropics/claude-code/releases/tag/v2.1.261).

**Why here:** A scheduled run no longer stalls on a prompt by design, a changed mod is tried live before a merge, and the weekly report names the skills that cost context for nothing.

[Source](https://github.com/dimitrisafendras/claude-config/pull/54)

### custom-themes: both themes on one card
2026-11-25 · PR #56 · Mods

The `pixel-blue` and `christmas-night` mods become one mod, `custom-themes`, with a card like the one of the `theme-examples` plugin: `/themes` lists the themes with Apply, This session and Preview buttons. A choice for the project is saved; a choice for the session is not. The band above the prompt and the spinner mark of `pixel-blue` go.

**Why here:** One place to pick a look, the same way as the official examples, and one mod to keep instead of two.

[Source](https://github.com/dimitrisafendras/claude-config/pull/56)

### christmas-night: a theme mod with a snow ground that follows the context
2026-11-25 · PR #55 · Mods

A new mod. Snowy pine trees with lights under a moon and stars, falling snow, and a snow ground that rises as the context window fills and falls after `/compact` or `/clear`. Frosted glass and cards under the messages keep the text easy to read. `/xmas on|off`.

Digest item: [Mods can set a backdrop and the color scheme](https://code.claude.com/docs/en/plugins/mods/interface#put-a-backdrop-behind-the-conversation).

**Why here:** The second mod on the backdrop API, and the first with glass and message cards for legibility.

[Source](https://github.com/dimitrisafendras/claude-config/pull/55)

### flow-view: ticket sorting, PR and CI marks, the /flow command
2026-11-25 · PR #51 · Mods

A set of 92 small changes to the Workflow pane. Tickets sort by need, show the PR and a CI mark, and filter by five count tiles. Running sessions come first and a toggle shows only those. Cards show the model, failed calls and the last tool. A failing store can no longer break a turn. `/flow` takes `tickets`, `sessions`, `status`, `clear` and `help`.

**Why here:** The pane is the one place that shows the day. It now says what needs you first.

[Source](https://github.com/dimitrisafendras/claude-config/pull/51)

### Mods and CI: a person approves, engines ranges, strict checks
2026-11-24 · PR #50 · Mods

Each mod has an `engines` range. `tests/mods.sh` runs `claude plugin validate` and the tests of every mod in CI. `ci-watch` has an option, `fix_turns`, that stops its fix turns.

Digest item: [Mods can require a person to approve](https://github.com/anthropics/claude-code/releases/tag/v2.1.304) (v2.1.304).

**Why here:** A merge that no rule allows cannot pass in auto mode, and a broken mod fails CI before a merge.

[Source](https://github.com/dimitrisafendras/claude-config/pull/50)

### pixel-blue: a theme mod with a night-sky backdrop
2026-11-24 · PR #49 · Mods

A new mod. It sets blue colors, draws a pixel night sky with Orion as the backdrop of the Desktop app (more stars as the context window fills, fewer after `/compact`), and adds the themes "Pixel Blue Dark" and "Pixel Blue Light" for the terminal.

Digest item: [Mods can set a backdrop and the color scheme](https://code.claude.com/docs/en/plugins/mods/interface#put-a-backdrop-behind-the-conversation).

**Why here:** The first mod that reads `$.session.usage()` to show the context window as a scene.

[Source](https://github.com/dimitrisafendras/claude-config/pull/49)

### paralel and automodel: an effort level for each agent
2026-11-24 · PR #48 · Skills

The sizing rubric of `paralel` has an effort next to each model, and the dispatcher passes `effort` on each `Agent` call. The `automodel` mod handles workflow agents like other subagents and sets the effort of a subagent on its steps.

Digest item: [Effort for each subagent](https://github.com/anthropics/claude-code/releases/tag/v2.1.292) (v2.1.292).

**Why here:** Small agents no longer run at the effort of the session.

[Source](https://github.com/dimitrisafendras/claude-config/pull/48)

### Weekly digest of Claude releases
2026-11-24 · PR #47 · Routines

A Monday routine that reads the changelog, the docs, the newsroom and the platform release notes, adds the big features and workflow changes to the digest, and republishes its page. It also writes proposals and an upkeep check. The 6-month backfill is in the digest.

**Why here:** New Claude features reach this setup within a week, without a manual search.

[Source](https://github.com/dimitrisafendras/claude-config/pull/47)

### /ship as a tool for skills and lanes
2026-11-24 · PR #46 · Mods

The `ship` mod registers the tool `mcp__ship__ship`, the same run as `/ship`, because a skill cannot type a slash command. It takes an optional PR title, body and draft flag. `paralel`, `ship-mod` and `merge-when-green` use it. The README has a section on the flow of a change.

Digest item: [/ship and /steward](https://code.claude.com/docs/en/ship-command).

**Why here:** A lane opens its PR in one call, and the repo rules on AI attribution still apply.

[Source](https://github.com/dimitrisafendras/claude-config/pull/46)
