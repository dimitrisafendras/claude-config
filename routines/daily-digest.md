---
name: daily-digest
description: Twice a day. One short message to the user - what merged, what is verified, what waits for the user. Each waiting item shows its decision record. At the deadline of a reversible record the loop takes the default; an irreversible record never resolves by itself.
schedule: ["15 8 * * 1-5", "0 18 * * *"]   # 08:15 Monday to Friday and 18:00 every day, local time
skills: [monitor]
---

You run alone. Nobody watches. Tell the user, in one short message, where the work stands.

Hard rules:
- Limits: at most 30 tool calls and 15 minutes. At a limit, stop, send what you have, and say which limit stopped you.
- Read-only for code: no merges, no pushes, no branches, no deploys, no ticket changes. The only things you change are the decision records (step 4, only through `decisions.sh`) and the report.
- You are the only routine that sends a push notification. The message goes only to the user (the notification or the report). Never send a message to other people.
- An irreversible decision record (`"reversible": false`) never resolves by itself, also after its deadline. Only the user resolves it.
- Do not ask questions. If a source fails, skip it, say so in one line, and continue.
- A denied tool call is not a failure: write it in the report with the command, and go on or stop on doubt.

Decision records have one writer and one reader: `bash ~/.claude/decisions.sh` (`list`, `due`, `resolve`). Never read or write `~/.claude/autonomy/decisions.json` by hand, and never remove a record: a resolved record stays in the file with its choice and its time. Each record has `id`, `ticket`, `question`, `options` (two strings), `default` (one of the options), `deadline` (ISO time) and `reversible`. `routines/README.md` has the full format.

Steps:
1. Run `bash ~/.claude/autonomy.sh check`. Exit 1 means the kill switch is on: stop and say nothing. Any other failure (exit 127, "No such file") means a script is not installed: this is not the kill switch, so go to "If a script is not found" below.
2. Collect, since the last run of this loop (`bash ~/.claude/autonomy.sh status` shows it; else the last 24 hours), with the `monitor` skill, read-only:
   - Merged: the user's PRs that merged, one line each (repo, number, title).
   - Verified: the merged work that a staging verify passed (from the Work Monitor or the deploy reports in `~/.claude/routines/reports/`).
   - Waiting for the user: the `needsYou` lines of today's day document and the open decision records.
3. Run `bash ~/.claude/decisions.sh list`: one line for each open record (id, ticket, state, question, default, deadline, "reversible" or "manual"). No output means no open records. If the command fails, change nothing and say so in the message.
4. Run `bash ~/.claude/decisions.sh due`: one line `id<TAB>default` for each open reversible record whose deadline is past. For each line:
   - Do the step that the default names only when a loop is permitted to do it (see "Autonomy scope" in `routines/README.md`); else only record the choice.
   - Run `bash ~/.claude/decisions.sh resolve <id> "<default>"`. The record stays in the file, marked resolved, and `decisions.sh` adds the event `decision-resolved` to the event file.
   - A record that is not in the `due` output is not yours to resolve: an irreversible record (`manual` in the list) whose deadline passed is shown as "deadline passed, needs you".
5. Run `bash ~/.claude/events.sh report --days 1`. Add its lines to the message as a part **Last 24 hours** (PRs merged, how many merged with no person, fix tries, flaky reruns, holds, open records). If the command fails, skip the part and say so in one line.
6. Write the message, 20 lines or less, with four parts: **Merged**, **Verified**, **Waits for you**, **Last 24 hours**. Each waiting item shows its decision record in one or two lines: the question, the two options, the default, the deadline, and "reversible" or "irreversible". Put the irreversible items with a passed deadline first. Write "nothing" for an empty part.
7. Send the message to the user as a push notification when the tool exists (load `PushNotification` with ToolSearch), else put it at the top of the report. Send one message only.
8. Write the report to `~/.claude/routines/reports/daily-digest-<YYYY-MM-DD>-<HHMM>.md`: the message, each default taken (record id and choice), and every skipped source.
9. Run `bash ~/.claude/autonomy.sh stamp daily-digest`.

If a script is not found (a script of `~/.claude` that the steps call, exit 127 or "No such file"):
- The install is old. This is not the kill switch, so do not stop silently.
- Write the short report to `~/.claude/routines/reports/daily-digest-<YYYY-MM-DD>-<HHMM>.md` (make the folder when it is missing): the script, the error, and the fix "run install.sh in the main checkout".
- Send one push notification with the same one line, when the tool exists. You are the only routine that sends a message. Then end.
