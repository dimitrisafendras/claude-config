# Cloud writes, this computer proves

For work that runs in a Claude Project (cloud threads). Some work needs a test that the cloud cannot do: a simulator, the user's Chrome, the local app. For that work the draft pull request is the handoff: a draft never merges, so nothing lands before the proof. All other work merges on green CI, with no step on this computer.

## Does it need a test here?

The test plan of the ticket decides. It says `Local test: needed` or `Local test: not needed`. A ticket with no such line: not needed only when each acceptance criterion is proven by CI or by a command that ran in the cloud. A screen, a device, a sign-in or a local service: needed. Two readings: needed.

## 1. Ticket

The ticket is ready (`ticket` skill) and its test plan says where it runs. No test plan, no cloud work.

## 2. Hand over

The user runs `/send-to-project` in a session in the repository. Cloud threads get no `~/.claude`: no skills, mods or scripts of this setup. Put the rules in the project instructions:

```text
- Work only on tickets that the message or the selection rule of this project names. Follow CLAUDE.md of the repository.
- Before any work, claim the ticket on the board. Read it again. Stop when its status is not ready, or a "Claude: claim" comment has no later "Claude: release" of the same name.
- Set the status to in progress and comment "Claude: claim <this thread> <UTC date and time>". Read the comments again. If an older open claim is there, comment "Claude: release <this thread>" and leave the ticket.
- Comment "Claude: release <this thread>" when the draft is open, when you ask a question and when you stop.
- Decide if the ticket needs a test on a developer computer (the line in its test plan, else: needed when a criterion needs a screen, a device, a sign-in or a local service).
- Needed: open the pull request as a DRAFT with this line alone in the body: Local test: pending. Never mark it ready. Never merge.
- Not needed: open it ready, with the line: Local test: not needed. When all checks are green, squash merge it, never with admin rights, then write the closing record on the ticket. Leave it open when a rule of the repository needs a person or the merge is a production release.
- Put the ticket id in the title, as the repository asks.
- In the body, copy the acceptance criteria and the test plan of the ticket.
- A question that permits two results: write it in the pull request and stop.
```

A new project needs no more for the heartbeat: the context file tells it to make the hourly task "Mac heartbeat: resume local tests" when its first draft waits.

Also add the setup repository (and the profile repository, when there is one) to the repository list of the project: Project settings, Environment. Each new thread then loads `.claude/rules/` of the setup repository, which carries the rules that the skills and mods hold on this computer. The typed instructions of the project only name the files to read; `claude/cloud/sync.md` says how a change in them gets into the project.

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
