---
name: koi-knowledge-curator
description: >-
  Deep cross-experiment synthesis of the KOI knowledge base: review accumulated
  insights and run reports, then write curated knowledge documents (patterns,
  contradictions, applicability limits, open questions). Use when the user asks
  to summarize knowledge, when several cards reached done since the last
  curation, or when KNOWLEDGE_LOG.md grew noticeably.
---

# KOI: knowledge-base management (deep summarization)

Autogen layer (`KNOWLEDGE.md`, `knowledge/hypotheses.md`, `KNOWLEDGE_LOG.md`)
compiles rules from reports and research.json — It's accurate, but flat: list
The deep layer is the curated documents, the verdicts and the insights
`projects/<id>/knowledge/<topic>.md` — Agent writes. Autogen with hands/non-agent
rule (re-record), Curated files are picked up in the table of contents
automatically.

## When to launch

1. The user requests «summarise», prepares an article, report or report.
2. Since the last curation has accumulated ≥3 new done-card (visible
   `projects/<id>/KNOWLEDGE_LOG.md`).
3. After the series ingest'one-way/hypothetical.

## Workflow

### 1. Collect raw materials

- `projects/<id>/KNOWLEDGE_LOG.md` — what and when was added;
- `projects/<id>/research.json` — clue-in (question/answer/narrative,
  certainty, importance, card_id);
- substantiation: `projects/<id>/reports/<node>/<card>.run.md` by
  Affected cards - numbers, rules of decision, §4 «Threats and reservations».

### 2. Cross analysis (what the rules don't do)

- **Ligaments**: What insights from different experiments add up to one conclusion?
- **Contradictions**: where results differ when conditions change (seed, scale,
  range)? Do not flatten – fix clearly with both links.
- **Limits of applicability**: from §4 Reports - under what conditions the withdrawal ceases
  act.
- **Open questions**: It is logical to check the following? (candidate
  kanban).

### 3. Write a curated document

`projects/<id>/knowledge/<topic>.md`:

- `# Title:`, first paragraph after = table-book;
- each thesis - with reference to the report-basement (path `.run.md`) numerically;
- insight `certainty: tentative` mark up;
- section «Open questions» — lately.

### 4. Reassembly of contents

Locally, the project will be reassembled at the next `save_project` (preservation
UI/ingest). The project index updates `koi/knowledge` while maintaining the project.

## Quality rules

- Not a single thesis without reference to the original source (report) number.
- Contradiction is more valuable than a smooth picture: clearly «experiment A showed up X, but B upon
  condition — Y; boundary not fixed».
- Do not duplicate the autogen: the supervised document is about connections and meaning, not a retelling
  clue-list.
