# Cloud writes, this computer proves

For work that runs in a Claude Project (cloud threads) and needs a test that the cloud cannot do: a simulator, the user's Chrome, the local app. The draft pull request is the handoff. A green draft never merges, so nothing lands before the proof.

## 1. Ticket

The ticket is ready (`ticket` skill) and its test plan says where it runs. No test plan, no cloud work.

## 2. Hand over

The user runs `/send-to-project` in a session in the repository. Cloud threads get no `~/.claude`: no skills, mods or scripts of this setup. Put the rules in the project instructions:

```text
- Work only on tickets that the message or the selection rule of this project names. Follow CLAUDE.md of the repository.
- Before any work, claim the ticket on the board. Read it again. Stop when its status is not ready, or a "Claude: claim" comment has no later "Claude: release" of the same name.
- Set the status to in progress and comment "Claude: claim <this thread> <UTC date and time>". Read the comments again. If an older open claim is there, comment "Claude: release <this thread>" and leave the ticket.
- Comment "Claude: release <this thread>" when the draft is open, when you ask a question and when you stop.
- Open the pull request as a DRAFT. Never mark it ready. Never merge.
- Put this line in the body, alone: Local test: pending
- Put the ticket id in the title, as the repository asks.
- In the body, copy the acceptance criteria and the test plan of the ticket.
- A question that permits two results: write it in the pull request and stop.
```

## 3. Pickup

`board-watch`, or the user, finds the drafts: `gh pr list --author @me --draft --search '"Local test: pending" in:body'`. Take one only when its CI is green.

## 4. Test here

1. Make a worktree of the head commit and note its SHA.
2. Run each step of the test plan: `test-in-chrome`, `test-in-simulator` or the local app of the repository.
3. Comment the result on the pull request: the SHA, pass or fail for each criterion, and the evidence.

## 5. Result

- **Pass:** the head is still the tested SHA. Change the line to `Local test: passed <sha>` and mark the pull request ready. The normal merge rule applies. In a repository where a merge is a production release, the merge is manual ("Stop or decide").
- **Fail:** keep the draft. Change the line to `Local test: failed <sha>`. Send the failures to the thread: the user posts them in the project, or a new `/send-to-project` names the pull request.
- **New commits after a pass:** the pass is void. Test again.
