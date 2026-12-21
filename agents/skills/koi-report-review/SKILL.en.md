---
name: koi-report-review
description: >-
  Review KOI experiment reports with four readonly subagent critics before
  saving: (1) prose style, (2) setup clarity and dependencies, (3) SMART
  subtasks in §3, (4) results completeness and human-language conclusions.
  Use when drafting or editing public reports (report-skeleton), experiment
  setup §1–§3, or results §4+; also .run.md after a run. Always sync kanban
  in project.md: backlog → running when starting a card, running → done when
  the report is complete.
---

# Review experiment reports

Read tree/glossary.txt and the local glossary.txt beside project.md before
writing, reviewing and saving. Pass both to every writer and critic. The tree
takes precedence. Use terms in context. Preserve quotations, identifiers and
facts. Flag glossary violations without objecting to approved terms on style
grounds. Continue checking facts independently.

Use [the template](report-skeleton.en.md) and [formatting rules](report-rules.en.md)
for reports/<node>/<card>.md and [the working template](experiment-report.en.md)
for .run.md. Review new reports, edits to setup or results, pre-ingest reports
and explicit review requests. Use koi-prose-style for card and UI text alone.


For every run follow [the journal procedure](../koi-execute-card/SKILL.en.md#card-report-and-run-journal). Keep technical history in the run journal, current status in Monitor and scientific results in the card report.

## Live setup drafts

When asked to prepare or edit a card setup, including ordinary requests outside
/grill-me, save a meaningful first draft after reading the card and nearby
context. Update the same report under research_root after studying materials,
clarifying decisions and responding to reviewers. Reread before every write
and preserve concurrent edits, confirmed details and previous results.
Label the draft “Working experiment setup”, list open questions and separate
proposals from decisions. Never invent answers, parameters or results.

These intermediate drafts are the exception to the final review gate. Post
each milestone in chat immediately in a separate fenced setup-progress block.

```setup-progress
Saved experiment setup draft — 1
```

Number subsequent saves within this task. Announce a save only after it succeeds.
Before clarification and review say “Checking details and revising the wording”.
After all required reviews pass, save without the draft label and say “Setup
reviewed and saved”. Do not repeat unchanged milestones or batch updates.
If review fails or an answer is pending, leave the latest labeled draft.
Planning alone never launches experiments or changes the board.

## Execution and board status

For actual execution follow koi-execute-card. Move backlog → running before
the first report edit using the koi-execute-card CLI or API PATCH
`{"column_id":"running"}`. Immediately check and save each completed task.
After all checks, completed §4/§5 and required PASS verdicts, move running →
done before replying or running koi-done-research. Never leave the board
inconsistent with the report.

## Reviews

Prepare only relevant excerpts, removing HOW-TODO guidance. Include report
path, phase (setup, results or both), card ID and file type. Use the detailed
[prompts](reviewers.en.md) with independent generalPurpose subagents,
readonly=true and run_in_background=false.

- Setup: dispatch critics 1, 2 and 3 together. Critic 1 checks style in the
  header, §1, §2 and headings. Critic 2 checks clarity, dependencies and
  reproducibility. Critic 3 checks measurable, concise subtasks in each §3.x.
- Results: give critic 4 each §3.x promise together with the corresponding
  §N.1 evidence and §N.2 conclusions. When conclusions or §5.2 narratives
  change, also run critic 1 in parallel.
- For Type: run, critic 2 checks §1 reproducibility, skip critic 3 and ask
  critic 4 to check §2–§5. Validate §0 identifiers, §5.1 verdict and §5.2
  JSON per AGENTS.md before ingest.

Require PASS or FAIL on line one. On FAIL request a Location | Problem |
Suggested fix table. Combine findings, revise and repeat only failed reviews
unless revisions affect the whole phase. Stop after three rounds per phase.
After a third failure show the combined table and do not save a final version
without consent. Otherwise save only after all required reviewers pass.
Report phase, reviewers passed and iteration count.

## Final checks

Verify a measurable goal, motivation and limits, one primary metric and clear
protocol. Each setup includes data, model, parameters, differences, status,
subtasks and collection. Use public names in prose. Check that table A
implements §2, interpretations are confined to §N.2, conclusions explain
each table and the overall result, and the §3.3 completion check is filled.
