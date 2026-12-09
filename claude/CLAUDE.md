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

Stop before the end only for a real blocker: a rule of the repository or of the active profile forbids the step, a safety rule applies, only I can sign in, or the same check stays red after 3 fixes. Then say what stopped you.

My go-ahead is for one change. Get a new go-ahead for the next change.

Show me a change to a user interface in a local build before the ship step. Use the in-app browser. Do not make me wait for a deploy to see a change.

## Profile

Rules of the active profile (company or personal) are in `~/.claude/profile.md`. `install.sh --profile <name or path>` writes it. Without a profile the file does not exist.

@~/.claude/profile.md
