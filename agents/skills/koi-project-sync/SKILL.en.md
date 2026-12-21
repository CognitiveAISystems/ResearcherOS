---
name: koi-project-sync
description: >-
  Inspect research Git changes and propose synchronization in the corresponding
  tree chat. Commit, merge, pull or push only after an explicit human instruction
  for the reviewed state. Use when research files change or the user asks about
  Git status or synchronization.
---

# KOI: synchronization of research on behalf of a person

The research files are in the `tree/<repo>/koi-structure/`, usually
separate worktree branch `koi/research`; branch-line
`git_sync_branch` The code for the experiment lives in the next catalog.

## Notice does not authorize action

Presence dirty-files, lines push, new report or completed card
It allows you to check for changes and suggest actions. It doesn't allow
committee, pull, merge, push Or make a branch. Don't run the automatic
start-up/at the end of the session or after the conclusion.

Use one Git chat per tree across all workspaces. Check incoming commits every 10 minutes and outgoing commits hourly. Manual checks refresh both. Group changes by workspace and show uncommitted edits separately.

Notify separately in each direction for structural changes, conflict risks or changes to at least 10 distinct files. Include the incoming author. A single new report without other risks updates the summary silently. Highlight new entries until viewed.

Preview local card repairs before applying them. Require an explicit instruction to apply the reviewed repair, and review again if the state changes. Sending requires a separate instruction.

Group changes by area and propose separate commits by purpose. Show titles, descriptions and file counts without raw diffs. Include related conclusions by card_id for cards. Only commit selected changes. Explain that pushing also sends existing outgoing commits.

## Working arrangements

1. Check Git-status of the tree and diff Don't infer secrets from science.
2. Explain the changes to the person and suggest a specific action.
3. Wait for an explicit instruction for the state shown «yes» is the last of the only
   After a few options, ask for a sentence for the state shown
   task-finding.
4. Check the files and branches again before execution,
   Update the report and wait for a new order.
5. Perform only the selected action in the desired tree; report the result to that tree
   Keeping a commit by itself doesn't allow sending.
6. In a conflict, offer to open the differences and ask which text to leave
   content for a person, do not use force-push And don't lose your local edits.

The send unit accepts the selected changes, the receive unit receives all the inputs, the button confirms the picture shown, and the person can also write an order in text, for example, «preserve
send», «commit» or «integrate». One sentence is allowed
respond «yes». Before the action, the server checks the picture: new edits require
The agent explains the changes, Git-Operations performed by the server.
Code and aliens staged-files are not included in the commit
Shipments are available on direct order regardless of the offer threshold.

## CLI for explicit assignments outside chat

```bash
.venv/bin/python -m koi.projects.sync_cli status
.venv/bin/python -m koi.projects.sync_cli pending-push
.venv/bin/python -m koi.projects.sync_cli pull --project-id <id>
.venv/bin/python -m koi.projects.sync_cli push --project-id <id>
```

`status` receiver remote refs. `pull` Changes local files.
`push` CLI It combines the creation of a commit and sending: use it only when
Use a tree chat for separate activities.
After successful sending, you can clear the events of the queue of this project through
`complete-push --project-id <id>`. Don't clear the line of other trees.

Don't add secrets, `.env`, keys, `.run/`, `.venv/`, `__pycache__/`.
Don't transfer the data back to code-new branches, and worktree create
only on explicit instructions.

## Cursor hooks

`sessionStart` It tells the local status and reminds you of the reading mode.
`stop` does not start synchronization and does not create orders for the commit/sending.
Periodic inspection remote refs appendix does not merge changes.
