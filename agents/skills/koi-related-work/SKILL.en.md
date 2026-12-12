---
name: koi-related-work
description: >-
  Generate Related Works markdown from the ResearchOS RelatedWork page queue.
  Use when related-work-queue.json has pending items or `koi.related_work.cli pending`
  lists tasks.
---

# KOI: Related Work from UI → reply RelatedWork

User pressed **Related Work** page RelatedWork (localhost:8080/literature.html). The task hit the ground `.run/related-work-queue.json`.

## When to launch

1. There's a line pending Related Work (`python -m koi.related_work.cli pending`).
2. Literature Inbox received `RELATED_WORK_WAKE` in `.run/logs/related-work-watch.log`.
3. The user inserted a message «ResearchOS Literature Inbox — Related Work `rw-…`».

```bash
ReseachOS/.venv/bin/python -m koi.related_work.cli pending
```

Or status Literature Inbox:

```bash
ReseachOS/.venv/bin/python -m koi.related_work.inbox_cli pending
```

## The algorithm

0. **Right away** mark out — UI show «Agent's working» timer:

```bash
ReseachOS/.venv/bin/python -m koi.related_work.cli claim <queue_id>
```

1. `context <queue_id>` — JSON full-prompt and cluster metadata.
2. Write a section **Related Works** in markdown:
   - heading `## Related Works`
   - 2–5 paragraphs, synthesis of selected clusters
   - only facts from the Prompt, without fictional articles
3. **I'm sure** save the answer UI:

```bash
ReseachOS/.venv/bin/python -m koi.related_work.cli answer <queue_id> -f related-work.md
```

No `claim` page will remain «waiter». No `answer` draft won't appear.

## Literature Inbox (recommended)

Separate Permanent Chat **ResearchOS Literature Inbox** in Cursor — only Related Work (forget Chat Inbox questioning).

1. Once: `python -m koi.related_work.inbox_cli bootstrap` → chat **ResearchOS Literature Inbox**.
2. In bootstrap — background `tail -f` log `notify_on_output` by `^RELATED_WORK_WAKE` **and** fallback loop (`AGENT_LOOP_TICK_RELATED_WORK`, every 3 with) + `python -m koi.related_work.inbox_cli pending`.
3. Watcher: `koi-serve.sh start` background-lift watcher (~1–3 down wake logged).
4. Button **Related Work** → line → Literature Inbox upon wake → **claim → context → answer**.

Copy the message manually **don't**, if Literature Inbox moody.

For the first set-up, the button «Copy the message» on literature.html (The text is not shown, only the instruction).
