---
name: koi-execute-card
description: >-
  Execute a KOI/ResearchOS kanban card in strict order: (1) move to running
  immediately before any other work, (2) mark §3 «Subtasks» [x] as each item
  completes, (3) move to done when finished. Use when the user asks to run,
  execute, or check out a kanban card or experiment card; also with
  `koi.projects.report_ingest.cli` or «fill out the card».
---

# Execute one kanban card

Read tree/glossary.txt and the local glossary.txt beside project.md before
writing, reviewing and saving. Pass both to every writer and critic. The tree
takes precedence. Use terms in context. Preserve quotations, identifiers and
facts. Flag glossary violations without objecting to approved terms on style
grounds. Continue checking facts independently.

Use for a request to execute or check a specific card or method experiment,
including report_ingest.cli and unfinished running cards. Planning alone belongs
to koi-grill-experiment. Follow the three steps below in order.

## 1. Start immediately

Find the card and board in the mounted koi-structure/project.md kanban table
(`<!-- koi:kanban … -->`) or the API. Immediately move backlog → running and save
before reading the report, editing files or starting experiments. If already
running, continue from the actual checklist. Never reset completed work.

```bash
curl -s -X PATCH "http://127.0.0.1:8010/projects/<project_id>/boards/<board_id>/cards/<card_id>" \
  -H "Content-Type: application/json" -d '{"column_id": "running"}'
curl -s "http://127.0.0.1:8010/projects/<project_id>/boards/<board_id>/cards/<card_id>/report-path"
```

Without the API, run `python -m koi.projects.structure_cli PROJECT_ID move_card '{"board_id":"BOARD","card_id":"CARD","column_id":"running"}'` from the engine root. Use `update_card` in the embedded chat. Never write project.md, reports/index.json or *.card.json directly. Edit report prose normally. Resolve reports/<method>/<card>.md via
reports/index.json. Read the entire report and description, including §1 goal,
§2 metric, §3 subtasks and any existing results. For an empty report use
[the template](../koi-report-review/report-skeleton.en.md) and review §1–§3
with koi-report-review critics 1–3 before continuing.

## 2. Execute and record each subtask

Keep subtasks only in §3. Each specifies the action, object, measurable
acceptance criterion and artifact or report section. Immediately after meeting
the criterion replace `- [ ]` with `- [x]` and save. Never batch checks at the
end or mark future work complete. For unmet criteria leave the box open and
briefly state what result is missing. Keep diagnostics in Monitor.

Save directly to the mounted report or PUT the entire Markdown after each
meaningful update, including each checked task and new results section.

```bash
curl -s -X PUT "http://127.0.0.1:8010/projects/<project_id>/boards/<board_id>/cards/<card_id>/report" \
  -H "Content-Type: application/json" -d '{"content": "<full Markdown report>"}'
```

## Card report and run journal

Follow the [report template](../koi-report-review/report-skeleton.en.md). Use §1 for purpose, §2 for metrics and criteria, §3 for design and milestones, then one section per experiment with plots, tables, examples and descriptions before conclusions. A retry alone does not create an experiment. Include resource metrics only when studying efficiency. Check completed milestones promptly, including missing user-requested tasks. Tell the user what happened, what comes next and any decision needed. Monitor shows current status.

Maintain a separate technical journal for every run, including failed and local runs. Use experiments_command or python -m koi.experiments from the engine root. Check status PROJECT first. Register a new TensorBoard source with attach PROJECT --card CARD --name NAME --dir DIR or a run without a source once with begin PROJECT --card CARD --name NAME. Before each new execution, including a retry after failure, pass a fresh name and --attempt ID to attach or begin. Prefer a separate log folder. Save the returned journal ID. Reuse these identifiers only for monitoring and reconnecting to the same attempt. Never append a new attempt to an earlier journal. Append journal PROJECT --card CARD --run ID --actor ROLE --note TEXT per event. Use journal_entries instead when instructed by the workflow. Respect read-only mode. Never guess a run ID.

Record purpose, revision, environment, settings, commands, changes, verified job IDs, times, states, resources, log references, failures, decisions, approvals, fixes, verification, outcome, artifacts and retries in koi-structure/run-journals/<ID>.jsonl. Keep raw logs separate. Exclude secrets. Keep execution history out of the card report and appendix. Preserve the registry, monitor and .run.md ingestion record.

### Monitor

Use the run journal for connections, queues, job IDs and states,
debugging, commands and reviewer activity. Never duplicate that chronology
in the report or appendix. Keep the setup, checklist, results, conclusions
and necessary protocol limitations in the report. State missing results briefly.
Follow koi-card-autoresearch for detailed monitoring.

Place live fields at the top of the report or card description. Paths are
relative to code_root or the adjacent experiment repository. The UI reads
files from disk while the card is running.

```text
live_log: projectcode/runs/train.log
metrics_dir: projectcode/runs/plots
live_note: epoch 3, loss 0.38
compute_cost: wall_h=2.4; gpu_h=4.8; n_gpus=2; until=SMA SR≥0.8; source=measured
```

At launch set a tail log and one-line note. Log started_at in ISO UTC and n_gpus.
Update live_note at milestones and errors without copying stderr. Set metrics_dir
or copy PNGs to reports/.../assets/. Record finished_at or threshold timestamp.
After completion remove live fields if appropriate but retain compute_cost.

Compute cost is optional. Omit it for analysis or literature. Separate keys with
semicolons and provide wall_h or gpu_h. wall_h covers the measured interval,
possibly to a milestone named by until. For exclusive GPUs multiply by n_gpus,
otherwise use actual allocation. Set source to measured, recovered from logs
or estimated as appropriate.

## 3. Finish before replying

Complete §2, every §3 task and §4/§5 results and conclusions. Run
koi-report-review critic 4 and the relevant prose review. Verify saved files,
checklist and actual job completion. Never close a card with pending or running
jobs. Move running → done immediately after completion using the same PATCH
with `{"column_id":"done"}` or use the same CLI with done. This enqueues
done-research. Run koi-done-research for the question and narrative before
replying or verify it is scheduled.

For knowledge integration use the following commands. Ingest itself moves the
card to done. Complete the public checklist before ingest. Validate a manual
.run.md with --dry-run first.

```bash
python -m koi.projects.report_ingest.cli <project_id> <card_id>
python -m koi.projects.report_ingest.cli <project_id> <card_id> --ingest-only --dry-run
python -m koi.projects.report_ingest.cli <project_id> <card_id> --ingest-only
```

For systematic or long runs use koi-card-autoresearch for Manager, Researcher,
Debugger and cadence. Keep this workflow for the board and report. Check
the experiment repository's .cursor/skills for launch, sysmon and remote
instructions such as verl-experiment-run. Use koi-prose-style for readable
text. Offer koi-project-sync after significant changes and perform Git actions
only as instructed by the user.
