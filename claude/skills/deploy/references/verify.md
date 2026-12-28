# Verify on staging

**The repository has a staging check of its own** (its `AGENTS.md` or the active profile names the command): run that command, with the steps of the test plan, and open staging in no other browser. It needs no permission for each page. Take its result as the evidence. A step that it refuses is "not checked": never work around its guard. When it says that a person must sign in, ask once. The rest of this page is for repositories without such a command.

Use a browser tab that the session controls (the steps of `start-browser`: Chrome bridge, then `tabs_context_mcp` with `createIfEmpty`, or `tabs_create_mcp`). Never reuse the user's own tabs.

1. **Checklist.** One item for each checkbox or step in the PR body's test plan. With no test plan, derive 3 to 5 items from the diff and say they are derived.
2. **Staging URL.** From the repo docs or the deploy run (environment URL), else the staging URL that the active profile names. With none, do not guess a host: record it (decide and record, `~/.claude/CLAUDE.md`), report "not verified: no staging URL" and go on with the next ticket.
3. **Each item.** Navigate, act, read the page and the console. Take a screenshot for each failed item. Keep each pass to one line.
4. **Sign-in needed.** Stop and ask the user to sign in, then continue. Exception: a Microsoft OAuth button that one click completes, with no password and no code (`CLAUDE.md`, "Stop or decide").
5. **Not checked.** Name each item that needs data, a role, or production.
6. **A hidden browser pane throws off timing.** In the built-in Browser pane, a hidden pane runs as a background page, and the browser holds zero-delay timers back by about a second. A focus read right after a close then shows the page body, though the page is right (a real incident: a verify of a focus fix failed for this reason, and the fix was right). Before a check of focus, animation or timing: call `tabs_context`; if it says the pane is hidden, show it first (`mcp__ccd_view__show_pane` with pane `preview`); else wait 1.5 seconds before the read, and say in the evidence that you waited. A check that fails only without the wait is not a failure of the page: re-run it once with the pane shown.
7. **A check of focus.** Read `document.activeElement` (and `:focus-visible` for a keyboard action) after each close route, one by one: Escape, Cancel, the header Close, a mouse close, a load of the page directly at the URL of the tab, and a load by client navigation. Name the route in each line of the evidence.

