# Cloud writes, this computer proves

For work that runs in a Claude Project (cloud threads). Some work needs a test that the cloud cannot do: a simulator, the user's Chrome, the local app. For that work the draft pull request is the handoff: a draft never merges, so nothing lands before the proof. All other work merges on green CI, with no step on this computer.

## Does it need a test here?

The test plan of the ticket decides. It says `Local test: needed` or `Local test: not needed`. A ticket with no such line: not needed only when each acceptance criterion is proven by CI or by a command that ran in the cloud. A screen, a device, a sign-in or a local service: needed. Two readings: needed.

## 1. Ticket

The ticket is ready (`ticket` skill) and its test plan says where it runs. No test plan, no cloud work.

## 2. Hand over

The user runs `/send-to-project` in a session in the repository. Cloud threads get no `~/.claude`: no skills, mods or scripts of this setup. `.claude/rules/cloud-project.md` stands in for them: claim, local test, questions, review and merge. It is the only copy; do not paste these rules into a project.

The project's own rules say only what is specific to it: which tickets it takes, and the merge permission, because `cloud-project.md` lets a thread merge only when the project instructions permit it. The line for the permission: "Merge: you may merge your own pull request yourself when the conditions of `cloud-project.md`, "Review and merge", hold. Admin rights only as that section permits."

A new project needs no more for the heartbeat: the context file tells it to make the hourly task "Mac heartbeat: resume local tests" when its first draft waits.

The idle sweep needs one step at the setup: ask the project chat to make the hourly task "Idle sweep: no idle threads" of `cloud-project.md`, "No idle threads", and confirm its card.

Add the setup repository (and the profile repository, when there is one) to the repository list of the project: Project settings, Environment. Each new thread then loads that rule file. In General, turn on "Let Claude access this project from elsewhere". The typed instructions of the project only name the files to read; `claude/cloud/sync.md` says how a change in them gets into the project.

## 3. Pickup

Only the drafts. A pull request with `Local test: not needed` follows the normal merge rule, so a thread that could not merge it is covered. `board-watch`, or the user ("test the drafts"), finds them: `bash ~/.claude/handoff.sh` names each pending draft with green checks, in all repositories. Claim the ticket first, so that a second computer or a scheduled task of the project does not test it too. No clone of the repository: clone it first.

## 4. Test here

1. Make a worktree of the head commit and note its SHA.
2. Run each step of the test plan: `test-in-chrome`, `test-in-simulator` or the local app of the repository.
3. Comment the result on the pull request: the SHA, pass or fail for each criterion, and the evidence.

## 5. Result

- **Pass:** the head is still the tested SHA. Change the line to `Local test: passed <sha>` and mark the pull request ready. The normal merge rule applies, and either side merges at green: this session, or the next run of the project. In a repository where a merge is a production release, the merge is manual ("Stop or decide").
- **Fail:** keep the draft. Change the line to `Local test: failed <sha>` and comment the failures. The next run of the project reads them and fixes them.
- **New commits after a pass:** the pass is void. Test again.

## 6. From this computer to the cloud

A change that this computer does not finish goes to the cloud on its pull request: push the branch, open a draft, put `Cloud: continue` alone in the body, and comment what is left and how to prove it. The next run of the project takes it. New work needs no handoff: a ready ticket on the board is enough.
