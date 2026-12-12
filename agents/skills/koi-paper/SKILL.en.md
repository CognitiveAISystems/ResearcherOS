---
name: koi-paper
description: >-
  Generate NeurIPS paper (LaTeX → PDF) from ResearchOS paper queue.
  Use when paper-queue.json has pending items or `koi.paper.cli pending` lists tasks.
---

# KOI: article UI → PDF draft

User pressed **«Generate an article»** modal «Article» (index.html). The task hit the ground `.run/paper-queue.json`.

## When to launch

1. There's a line pending Paper (`python -m koi.paper.cli pending`).
2. Paper Inbox received `PAPER_WAKE` in `.run/logs/paper-watch.log`.
3. The user inserted a message «ResearchOS Paper Inbox — article `paper-…`».

```bash
ReseachOS/.venv/bin/python -m koi.paper.cli pending
```

Or status Paper Inbox:

```bash
ReseachOS/.venv/bin/python -m koi.paper.inbox_cli pending
```

## The algorithm

0. **Right away** mark out — UI show «Agent's working»:

```bash
ReseachOS/.venv/bin/python -m koi.paper.cli claim <queue_id>
```

1. `context <queue_id>` — JSON full-scale and project data (hypothetical, research.json, report, figures).
2. Write an article **english** in LaTeX. Format of response **mandatory**:

```
TITLE: <concise scientific paper title in English>
===LATEX===
<LaTeX body only — abstract through bibliography, no \documentclass or \begin{document}>
```

Rules LaTeX — field `prompt` from context. Use only the paths to figures prompt.

3. **I'm sure** send the result to the system (collect main.tex and PDF):

```bash
ReseachOS/.venv/bin/python -m koi.paper.cli answer <queue_id> -f paper-body.txt
```

No `claim` UI remain «waiter». No `answer` PDF will not appear.

If a compilation error is made, the script will return the error – correct it LaTeX and repeat `answer` (or inform the user).

## Paper Inbox (recommended)

Separate Permanent Chat **ResearchOS Paper Inbox** in Cursor — article-generation.

1. Once: `python -m koi.paper.inbox_cli bootstrap` → chat **ResearchOS Paper Inbox**.
2. In bootstrap — background `tail -f` log `notify_on_output` by `^PAPER_WAKE` **and** fallback loop (`AGENT_LOOP_TICK_PAPER`, every 5 with).
3. Watcher: `koi-serve.sh start` background-lift watcher (~1–3 down wake logged).
4. Button «Generate an article» → line → Paper Inbox upon wake → **claim → context → answer**.

Copy the message manually **don't**, if Paper Inbox moody.

For the first set-up - button in the modal «Article» (copy bootstrap → «Inbox ready»).
