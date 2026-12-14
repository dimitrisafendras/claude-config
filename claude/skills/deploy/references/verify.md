# Verify on staging

Use a browser tab that the session controls (the steps of `start-browser`: Chrome bridge, then `tabs_context_mcp` with `createIfEmpty`, or `tabs_create_mcp`). Never reuse the user's own tabs.

1. **Checklist.** One item for each checkbox or step in the PR body's test plan. With no test plan, derive 3 to 5 items from the diff and say they are derived.
2. **Staging URL.** From the repo docs or the deploy run (environment URL), else the staging URL that the active profile names. With none, do not guess a host: record it (decide and record, `~/.claude/CLAUDE.md`), report "not verified: no staging URL" and go on with the next ticket.
3. **Each item.** Navigate, act, read the page and the console. Take a screenshot for each failed item. Keep each pass to one line.
4. **Sign-in needed.** Stop and ask the user to sign in, then continue. Exception: a Microsoft OAuth button that one click completes, with no password and no code (`CLAUDE.md`, "Stop or decide").
5. **Not checked.** Name each item that needs data, a role, or production.
