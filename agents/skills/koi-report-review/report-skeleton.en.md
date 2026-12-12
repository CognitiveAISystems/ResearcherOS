# <Card title as shown on the board>

> HOW-TODO: Keep the status in sync with backlog, running and done. Give one
> short line about remaining work for unfinished cards. Follow [the rules](report-rules.en.md).
> For training runs include measured cost where available, for example
> `compute_cost: wall_h=2.4; gpu_h=4.8; n_gpus=2; until=SMA SR≥0.8`.
> Omit this field for analysis and literature reviews. Remove all guidance when done.

Status: planned\
Kanban: `kb-…`\
Dependencies: `kb-…` (…) → this card → `kb-…`

## 1. Experiment and motivation

> HOW-TODO: State a measurable goal, the method and why the hypothesis matters
> in one or two sentences. List two to four limits. Use public names in prose.
> Keep local paths in the technical sections and metrics in §2.

Goal: …

Why this hypothesis matters: …

What this experiment cannot establish: …

## 2. Primary metric for the final test

> HOW-TODO: Specify one primary decision criterion and what is excluded from
> the final test. Fix supported, refuted and open thresholds before launch.

| Parameter | Value |
|---|---|
| Metric | … |
| Aggregation | … |
| Protocol | Public dataset names, N, temperature, seeds |
| Baseline | Base model or previous checkpoint |
| Scripts and artifacts | Logs, JSONL, summary paths |

Decision rule: …

## 3. Setup and preparation

> HOW-TODO: Give each experiment its own setup, data collection notes and
> measurable checklist here. Use descriptive names. Each task states the action,
> object, acceptance criterion and destination artifact, table or section.

### 3.1 <Variant A> → §4

Overview: …

- Dataset: <public name and description>, local path, sample size and filters
- Model: checkpoint, LoRA rank, epochs
- Training: script and run ID
- Change from the previous run: …
- Status: planned → §4

Subtasks:

- [ ] Measure <quantity> on <dataset and budget> → summary artifact …
- [ ] Populate table A in §4.1 with <rows and columns> under the §2 protocol.
- [ ] Answer <specific question> in §4.2 from that table.
- [ ] If needed, compare variants in §5.1 after §3.2.

#### Data collection

> HOW-TODO: Record counts, collection and augmentation, file paths and reproducible
> commands, or state why no collection was needed. Keep evaluation scores in §4.1.

…

### 3.2 <Variant B> → §5 (optional)

Overview, dataset, model, training command, run ID, change, status: …

Subtasks:

- [ ] Produce <artifact> under <conditions>.
- [ ] Report the comparison in §5.1 and interpret it in §5.2.

#### Data collection

…

### 3.3 Completion criteria

| Check | Result |
|---|---|
| … | Fill after the run |

Checkpoint for the next card: …

## 4. Experiment 1 — <short descriptive name>

### 4.1 Results

#### Table A. <Primary result under the §2 protocol>

| Model | Mean | … |
|---|---|---|
| … | … | … |

#### Table B. <Optional diagnostics>

| … | … |
|---|---|
| … | … |

Plots and artifacts: …

### 4.2 Conclusions

> HOW-TODO: Explain each relevant table and give an overall conclusion in
> plain language. State run status and the checkpoint for the next step.

Table A shows …

Overall conclusion: …

Run status: … Next checkpoint: `global_step_…`

## 5. Experiment 2 — <short name> (optional)

### 5.1 Results

> HOW-TODO: Present the primary comparison, diagnostics and plots after the run.

### 5.2 Conclusions

…

## Appendix (optional)

<details>
<summary>Detailed results and raw tables</summary>

Raw tables, per-prompt JSONL and full paths: …

</details>
