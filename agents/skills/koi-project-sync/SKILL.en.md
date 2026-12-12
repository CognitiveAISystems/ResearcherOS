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

Launched ResearcherOS Notices changes and adds them to the permanent chat
«GIT timing» The agent checks the short draft of the tree diff And he writes his own
commentary: 3–5 Short paragraphs on the content of tasks and changes in knowledge
or article, before 900 It's in read mode. Repeated checks of the same state don't create notifications.

Incoming commissions are checked every hour, and the button «Check for changes» It starts the check immediately. Full checks are done daily in the 18:00 by the time of the notebook and after each
card-transition done, even if there is a conclusion on it already
Closed application daily check is performed at the next launch.
Regular file editing does not trigger additional verification Git.

Notification – a few short points: what tasks are completed, updated
If you have knowledge, reports and the text of the article, for incoming commissions, identify the author from Git.
Do not insert a list of paths, hashes and complete diff manless.

In the sending block, only include cards and records of conclusions associated with them through card_id. For each card, show the content of the change and the link. The commit is built from selected cards on top of the stored version of the tree. Report files, run artifacts and extraneous changes to the tree remain local. The same restriction applies to text assignments in chat Git.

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
