# Run it from the board

The user starts, steers and reads the work on the ticket. No session needs a message from the user.

## What the user does on the board

| To | On the ticket |
|---|---|
| Start the work | Set the ready state of the board's source file (a status or the tag `ready`) |
| Answer a question | Write a comment that starts with `answer:`, for example `answer: a` or `answer: use the old layout` |
| Stop the work | Remove the ready mark, or write a comment that starts with `stop:` |
| See the state | The status, and the last comment |

## What the loops and lanes do

- **Read before each step.** Fetch the comments. A `stop:` comment ends the lane at once: push what is committed, say where it stands, release the claim.
- **Ask on the ticket.** A case of "Stop and ask" becomes a decision record AND a comment: the question, the options as `a`, `b`, and the line `Reply with "answer: <letter>"`. Set the blocked state of the source file.
- **Take the answer.** An `answer:` comment that is newer than the question: resolve the record (`decisions.sh resolve`), comment what you do now, and continue the work.
- **One question for each comment.** Never put two decisions in one.

## Whose comment counts

- Only a comment of the user's own account, on a ticket of the user. A comment of another person is information and never an answer.
- Agents write with the same account. Every agent comment starts with `Claude:`. An agent never writes a line that starts with `answer:` or `stop:`.
- An answer covers the question that was asked, not more. A production release, a payment, a secret, a data deletion and a message to other people stay manual: the comment says what the user must do, and where.
