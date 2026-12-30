---
name: koi-done-research
description: >-
  When a KOI/ResearchOS kanban card moves to done, generate a method research
  question and answer with certainty (precise/faulty) and importance (1–5).
  Use when the user moves experiments to done, mentions done cards, or when
  the done-research queue has pending items.
---

# KOI: done → conclusion

## When to launch

1. The user transferred the experiment card to the column **done** (in UI or via API).
2. There are raw cards in line (see below).
3. The user asks to formulate a conclusion on the completed experiment.

At the start of the session with KOI/ResearchOS **Check the queue first**:

```bash
KOI/.venv/bin/python -m koi.projects.done_research_cli pending
```

If the list is not empty – process each entry by workflow below.

## Workflow (single-card)

### 1. Gather context

```bash
KOI/.venv/bin/python -m koi.projects.done_research_cli context \
  <project_id> <board_id> <card_id>
```

In JSON: method, parental hypothesis, card, report (`report_markdown`), already existing `research_questions` (max. 3 methodically).

### 2. Conclusion

Based on the report, card description and context of the method:

| Field | Where? | Rules |
|------|------|---------|
| `question` | researcher | One clear question; **Understandable to a person without the context of the project** — without SFT/RL/PPO/diversity/SR and the names of metrics; instead of them — «modelling», «simulation», «success rate», «variety» |
| `narrative` | human-language | Shown in a modal «Conclusions»; 2–4 the same principle – the external reader must understand the essence without a glossary |
| `answer` | note-book | Raw metrics, steps, abbreviations — **only here**, off-site question/narrative |
| `certainty` | `definite` or `tentative` | **Accurate answer** → `definite`; **faulty / preliminary** → `tentative` |
| `importance` | wholesome 1–5 | Relative importance to the method: 1 — side-fact, 3 — moderate, 5 — keynote |
| `card_id` | id kanban | **I'm sure** post- done-cards — `card_id` contextually (`context` JSON) |

**Assessment certainty**

- `definite`: the report has a criterion done, Reproducible result, clear answer yes/No or quantitative comparison.
- `tentative`: little data, contradictions, only intermediate metrics, the hypothesis is not tested to the end.

**Assessment importance (1–5)**

- **5** — directly responds to the main question of the method or changes the decision «keep going / no».
- **4** — strongman/hypothetical.
- **3** — usefulness (default).
- **2** — weak signal, clarifying detail.
- **1** — almost does not affect the conclusion of the method.

If the appropriate question is already — **refresh** his (same `id`), Don't create a duplicate if there are no slots (already 3 question) — update the least important (`importance` minimal) or inform the user.

### 3. Save in ResearchOS

API (dev-server 8010):

```bash
printf 'Authorization: Bearer %s\n' "$(cat .run/local-api-token)" | \
  curl -fsS -H @- -X PATCH "http://127.0.0.1:8010/projects/<project_id>/nodes/<method_id>" \
  -H "Content-Type: application/json" \
  -d '{"research_questions": [ ...all questions of the method, including the new/renewed... ]}'
```

Save it **full-fledged** list `research_questions` The method node, not just the new record. On the disk, the questions get into the `projects/<project_id>/research.json` (off-site `project.md`).

### 4. Close the queue

```bash
KOI/.venv/bin/python -m koi.projects.done_research_cli complete \
  <project_id> <board_id> <card_id>
```

If the conclusion cannot be formulated (empty report, not a card in done) — `complete` Please briefly explain to the user why.

## Example of the body research question

```json
{
  "id": "rq-new-001",
  "question": "Does the agent become more diverse in the choice of actions after training on examples of trajectories?",
  "narrative": "Yeah. In one situation, the model used to go through about one and a half options, after training, about two.",
  "answer": "mean diversity 2.02 vs 1.46 base (step 77)",
  "certainty": "definite",
  "importance": 5,
  "card_id": "kb-sft"
}
```

**Verification of wording:** beforehand PATCH run away `question` and `narrative` skill **koi-prose-style** (subagent-pre-review PASS). Read aloud – if without knowledge of kanban and the report it is not clear what I mean, rewrite.

## queue

Transfer of the card to `done` replenish `.run/done-research-queue.json`:

| Method | How he gets in line |
|--------|------------------------|
| UI drag-and-drop / API `PATCH column_id=done` | `save_project` → `sync_done_research_on_save` |
| Editing `project.md` disk | `load_project` → `reconcile_done_research_queue` (next reading of the draft) |
| `report_ingest` with §5.2 | **do not** queue — RQ already written down from the report |

Passage: if the method already has `research_questions` with `card_id` this card.

### Cursor hooks

Scripts: `agents/skills/koi-done-research/hooks/`. In IDE: `.cursor/hooks.json`
patterned `agents/cursor-hooks.json`.

| Hook | Script | Conduct |
|------|--------|-----------|
| `sessionStart` | `koi-done-research-session.sh` | If the queue isn't empty — `additional_context` card-list |
| `stop` | `koi-done-research-stop.sh` | If the line isn't empty yet — `followup_message` process (until 10 iteration) |

Verification: **Hooks** output channel in Cursor afterward Agent-chat.

## Related skills

- Card execution (TODO + kanban): **koi-execute-card**
- Style question/narrative: **koi-prose-style**
- Reports: **koi-report-review**
- Dev-server: `koi-dev-server` (8010 + 8080)
- Visual verification of findings: `koi-visual-qa`
- After retaining the withdrawal: **koi-project-sync** — offer synchronization; commit and send only on behalf of the person
