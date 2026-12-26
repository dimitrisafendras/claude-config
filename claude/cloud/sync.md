# Keep the cloud projects current

A Claude Project reads no repository for its instructions and context files. This is how a change in the setup repository or the profile gets into each project. The daily routine `repo-sync` does these steps after its pull, and so does a merge that pulls and installs (`merge-when-green`).

1. Run `bash ~/.claude/cloud-sync.sh status`. Exit 0: each project is current, stop here.
2. Each line names a project, its address, one item and its source file.
3. Open the address with `claude-in-chrome`, in a new tab. A sign-in page: stop and report it.
4. **A context file** (`*-context.md`): in the Context tab, give the source file to the hidden input "Upload files" with `file_upload`. When the list then shows two files of that name, remove the older one.
5. **The instructions:** open Instructions. Compare the SHA-256 of the saved text, with no trailing newline, with `cloud-sync.sh recorded <name> instructions`. They differ, and the saved text is not the new text: somebody changed it in the project. Do not overwrite it. Report the difference; it goes into the profile first. Else set the text of `cloud-sync.sh block <name>` and save.
6. Read the page again. The item is there: `bash ~/.claude/cloud-sync.sh mark <name> <item>`. Never mark an item that you did not see.

Running threads keep the old rules. New threads read the new ones.
