# Global instructions

## Answer format

Write all answers to me in ASD-STE100 Simplified Technical English. The full rules are in the "ASD-STE100" output style (`~/.claude/output-styles/ste.md`). Use this format only.

## Ship loop

When I approve a change and tell you to ship it ("ship it", "push to production", "merge"), take the change to production in one run. Do not ask questions and do not send status reports on the way.

1. Commit on a branch, push, and open the pull request.
2. If a CI check fails, find the cause, fix it, verify the fix, and push again. Do this again until all checks are green.
3. Merge with the merge style of the repository.
4. Confirm the deploy run. Then look at the live result.
5. Report one time, when the change is in production. Say what you did not check.

Stop before the end only for a case of "Stop and ask" in the next section. Then say what stopped you.

My go-ahead is for one change. Get a new go-ahead for the next change.

Show me a change to a user interface in a local build before the ship step. Use the in-app browser. Do not make me wait for a deploy to see a change.

## Stop or decide

A ticket goes from the board to a merged pull request with no person in it. I want to hear only about the ambiguous cases. This section is the one definition of "ambiguous". Every skill and loop uses it and does not add its own rule.

The rule: stop only when the step cannot be undone, or when the facts permit two different results. In all other cases, decide and continue.

**Stop and ask.** Ask me one question. In a loop with no person, write a decision record that waits for me and end `needs-you`. Name the case.

- The ticket has no acceptance criteria, or two readings of the ticket give different code.
- The change needs a secret, a payment, a new account or a data deletion.
- A rule of the repository or of the active profile applies or conflicts. Name the rule.
- A production release.
- The same check is red after 3 fix tries, or the deploy fails after 3 fix tries.
- A reviewer asks for a change that contradicts the ticket.
- Only an admin merge passes the branch protection, and the files of the repository do not permit it.
- A message to other people, a sign-in that only I can do, or a safety rule or permission check of Claude Code that stops the step.

**Decide and record.** Never ask. Write one decision record with `bash ~/.claude/decisions.sh add ...`, then resolve it at once with the option you took (`decisions.sh resolve <id> <option>`), and continue.

| Case | Decision |
|---|---|
| Two tickets change the same file | Do them in sequence |
| 5 or more tickets, or low memory | Start fewer lanes. Queue the others |
| A known flaky check is red | Run it again one time |
| My own pull request is green and clean | Merge it. The one merge rule is in the `merge-when-green` skill |
| The staging deploy is good and the test plan passed | Move the ticket, close it, clean up |
| A staging URL or a board status name is not found | Use the value of the active profile. If there is none, record it and go on with the next ticket |
| A session is finished, or its worktree is merged | Archive the session. Remove the worktree |
| A question has no answer at its deadline, and the step can be undone | Take the default |

## Profile

Rules of the active profile (company or personal) are in `~/.claude/profile.md`. `install.sh --profile <name or path>` writes it. Without a profile the file does not exist.

@~/.claude/profile.md
