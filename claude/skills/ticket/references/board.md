# The board, any tool

The setup starts from a board and records its work there. The board can be Jira, Trello, GitHub Projects or another tool. No skill holds the words of one tool: each board has one source file in `~/.claude/start-work.d/`, which a profile installs.

## What the source file gives

| Part | Content |
|---|---|
| Project | `Project: <folder>` when the board belongs to one repository |
| Check | One cheap call that shows that the connection works |
| Tool | The connector, MCP server or command that reads and writes the board |
| Ids | The list or project id, and the ticket id that goes in branches and PR titles |
| Fetch | How to get the open tickets of the user |
| States | The board's name for each state of the table below |
| Fields | Type, priority, size, surface, assignee, dependencies |
| Operations | Read, create, set status, comment, add a subtask, add a dependency |
| Link | How a PR points to its ticket |
| Release | How to prove that a ticket is in production |

## States

| State | Meaning | Jira (example) | Trello (example) |
|---|---|---|---|
| backlog | Not ready | Backlog | list "Backlog" |
| ready | Meets the definition | Selected for Development | list "To do" |
| in progress | An agent has it | In Progress | list "Doing" |
| blocked | Waits for something outside | a flag, or Blocked | list "Blocked" |
| in review | Reviewed, the PR is open | In Review | list "Review" |
| done | Merged | Done | list "Done" |
| released | In production | Released, or the fix version | list "Released" |

A board with fewer states maps two rows to one name, and the source file says so. Never add a state, a field or a list to a board.

## Tools

| Board | Epic and subtask | Dependency | Update through |
|---|---|---|---|
| Jira | Epic, stories and sub-tasks | "is blocked by" link | the Jira connector or CLI |
| Trello | A card with a checklist of linked cards | a link in the card | the Trello connector or API tool |
| GitHub | An issue with sub-issues | "blocked by" | `gh` |

The connector must be installed and signed in. When it is not, the source is skipped and the report says so.

## A new board

Copy `profiles/example/start-work.d/tracker.md` into your profile, fill in each part, and install the profile with `install.sh --profile <folder>`.

A board with no source file also works one time: its URL is enough for the inbox. The rules are in `references/coordinates.md` of the inbox skill.
