# Work Monitor: data and write rules

Read this before the first write to the monitor.

The monitor is one artifact for each day document (`~/.claude/work-monitor/<day id>.url`), deleted when the day is done. Only the coordinating session writes to it, with the `ArtifactData` tool (load it with ToolSearch once). The page only reads.

| Collection | Doc id | Fields |
|---|---|---|
| `days` | `<YYYY-MM-DD>`, or `<YYYY-MM-DD>_<folder>` for a project run | `date` (the same text as the doc id), `phase` (housekeeping, inbox, plan, running, done), `headline` (one sentence), `needsYou` (array of strings), `housekeeping` (object), `report` (text, end of day), `updatedAt` (ISO time) |
| `days/<id>/rows` | `r01`, `r02`, … | `n`, `title`, `url`, `source` (`pr` or the name of an extra source), `repo`, `surface`, `sev`, `size`, `model`, `state`, `branch`, `pr` (URL), `prNumber`, `ci` (green, red, pending, none), `session`, `note`, `updatedAt` |
| `days/<id>/sessions` | session or agent name | `name`, `kind` (coordinator, session, agent), `title`, `surface`, `model`, `state` (running, idle, done, failed), `branch`, `updatedAt` |

Row `state` is one of: queued, running, review, merged, verified, blocked, needs-you, failed.

Rules:
- Write the plan in one `batch` (up to 50 entries per call). Keep the `version` that each write returns, and pass it as `if_version` on the next write to that document. If a pinned write fails, read the document and write again.
- Write when a state really changes: a row starts, goes to review, merges, is verified, blocks or fails; a session starts or ends; a PR's CI changes. Never write on a timer or for unchanged data.
- An extra source file can name a board to keep current. Then update its item at the same state changes, as that file says.
- With nested sessions, the sessions report to the coordinator, and the coordinator writes. Check a session's claim (PR, diff) before you mark a row merged or verified.
- **A second coordinator** (two sessions that run the same scope on the same day) shares the day document. It does not write the plan again and does not change `phase` back. It reads the rows first. It starts only a row that is `queued` and that it can claim (`bash ~/.claude/claims.sh claim`, see `lanes.md`). It writes only the rows that its own lanes hold, and puts its own name in their `session` field. A new item gets the next free row number after the last one. Each write is pinned with `if_version`: when it fails, read the document and write again, never overwrite. The day gets `phase: "done"` only when no row is `running` or `queued` with a live claim.
- When the day ends: `phase: "done"` and a `report` (what merged, the verdicts, what is left for tomorrow).

## Closing the day

When every lane reports `done` or `needs-you`, or the user stops: give one summary (PRs, verdicts, open decision records), write it to the monitor, and run `cleanup`. Then delete the day's artifact with `delete_artifact` (the user confirms the delete) and remove its `~/.claude/work-monitor/<day id>.url`. Keep the artifact when a row is still `running`, `review` or `queued` with a live claim, or when the user says to keep it. The summary in chat is the record that stays. Archive nested sessions only after the PR merged or closed.
