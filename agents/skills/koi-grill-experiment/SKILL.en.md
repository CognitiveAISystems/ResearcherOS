---
name: koi-grill-experiment
description: >-
  Relentless one-question-at-a-time interview to design a new KOI experiment
  before any run: hypothesis, setup, implementation, plots/tables, and done
  criteria — with a recommended answer on every turn. Use when the user asks
  for a new experiment, Kanban card, hypothesis, experimental setting,
  or mentions «grill», «warm up the plan», «design an experiment».
---

# Plan an experiment through an interview

Read the shared tree/glossary.txt and project glossary.txt before drafting,
reviewing and saving. Give reviewers both, with tree rules taking precedence.
Respect terms in context without changing quotes, identifiers or facts.

Use this for new experiments, cards or hypotheses, incomplete setups, or an
explicit interview request. This is planning. For execution of an existing
running/done card use koi-execute-card.

Identify project_id from the workspace or ask once. Read project.md,
KNOWLEDGE.md, research.json, neighboring reports and relevant scripts. Summarize
what is known in two to four sentences. Confirm discoveries instead of asking
for information already available. Start with the directional claim or most
blocking uncertainty.

Ask **one question per turn**, recommend an answer and explain it in one
sentence. Wait for the user to accept, amend or propose another option.
Follow dependencies depth first. Challenge unfalsifiable claims, missing
controls and thresholds deferred until results are known.

```text
Q[i]/[~N]: <question>

Recommendation: <answer> — <brief reason>.
```

Follow [experiment-tree.en.md](experiment-tree.en.md). Cover A context, cause
and claim (§1), B primary metric and supported/refuted/open thresholds (§2),
C non-goals and card dependencies, D data, model, commands, budget and seeds
(§3), E rows, columns and protocols for named tables and plots (§4.1/§5.1),
F measurable tasks and completion checklist (§3.3) and G title, board, ID and
backlog column in project.md. Record any unresolved branch and reason.
Only skip a branch when the user explicitly declines it.

Once resolved, stop asking questions. Provide a decision/value table and draft
§1–§3 using [the report template](../koi-report-review/report-skeleton.en.md)
or [the hypothesis specification](../koi-execute-card/hypothesis-spec.en.md).
List plots and tables with protocol and decide thresholds before execution.
Save when requested. Check that every run has measurable subtasks with a linked
artifact or section, named tables, plot paths or metrics_dir, and dependencies.
Keep the card in backlog. Run koi-report-review critics 1–3 in parallel and
use koi-prose-style for titles and §1. Never start the run or move the card
to running during planning. Use koi-done-research only after completion.

Adapted from Matt Pocock's grill-me interview approach.
