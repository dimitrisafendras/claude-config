# Keep the cloud projects current

A Claude Project gets its rules from its repositories: the setup repository and the profile repository are in the repository list of each project (Project settings, Environment). A new thread clones them, so a merged change needs no upload. Do not upload rule files as project context.

One thing stays in the project: the typed instructions. They only name the files to read, so they change rarely. The daily routine `repo-sync` does these steps after its pull, and so does a merge that pulls and installs (`merge-when-green`).

1. Run `bash ~/.claude/cloud-sync.sh status`. Exit 0: each project is current, stop here.
2. Each line names a project, its address, `instructions` and its source file.
3. Open the address with `claude-in-chrome`, in a new tab. A sign-in page: stop and report it.
4. Open the settings of the project. In Environment, the setup repository and the profile repository must be in the list. Add a missing one.
5. In General, compare the SHA-256 of the saved instructions, with no trailing newline, with `cloud-sync.sh recorded <name> instructions`. They differ, and the saved text is not the new text: somebody changed it in the project. Do not overwrite it. Report the difference; it goes into the profile first. Else set the text of `cloud-sync.sh block <name>` and save.
6. Read the page again. The text is there: `bash ~/.claude/cloud-sync.sh mark <name> instructions`. Never mark what you did not see.
