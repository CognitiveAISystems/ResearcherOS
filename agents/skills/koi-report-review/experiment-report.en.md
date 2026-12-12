# Experiment run report

> Complete one reports/<node>/<card>.run.md per card immediately after execution.
> Remove all quoted guidance. This working file supports the public report
> (report-skeleton.en.md) and the integration decision under docs/research-workflow.md.
> Include exact commands, raw data and paths here. Use public names in the paper.

## 0. Binding

| Field | Value |
|---|---|
| Hypothesis (cause) | `c-…` — short name |
| Method / card | `m-…` / `…` |
| Hypothesis specified before the run | yes / no |
| Run date | YYYY-MM-DD |
| Executed by | model or person |
| Status | completed / failed / partial |
| Optional compute cost | `wall_h=…; gpu_h=…; n_gpus=…` |

> For training, also add a separate line to the public report header, e.g.
> `compute_cost: wall_h=2.4; gpu_h=4.8; n_gpus=2; until=SMA SR≥0.8; source=measured`.

## 1. Reproducibility

- Exact command: …
- Run count and IDs: …
- Environment, versions, hardware and commit: …
- Raw metric artifact: …
- Logs: …

## 2. Primary metric and results

> Use the metric from the original decision rule. Report raw values from JSONL,
> one row per run or seed.

| Run | Conditions | Seed | Budget | Primary metric | Time | Other |
|---|---|---|---|---|---|---|
| … | … | … | … | … | … | … |

One-sentence summary: …

## 3. Apply the decision rule

> Copy the original rule exactly, substitute the measured values and derive
> the verdict from that comparison.

- Rule: supported if …, refuted if …, open if …
- Measurement: … (threshold …)
- Verdict: …

## 4. Limitations

> List two to four limits. Consider variation across seeds, one-time cold start
> costs such as scene_creation_s, and ceiling effects. If success_rate saturates
> at 1.0 under a short budget, consider reward or position_error.

- …

## 5. Knowledge base submission

> The reviewer decides what to integrate under docs/research-workflow.md.

### 5.1 Proposed verdict

> Use the real cause ID and exactly one of supported, refuted or open.

- `c-…` → **open**
- Justification referring to §3: …

### 5.2 Proposed insights

> Include one JSON block and at most three insights per method. Use definite
> only when the threshold is cleared by a margin and §4 does not undermine
> the conclusion. Otherwise use tentative.

```json
[
  {
    "method_id": "m-…",
    "card_id": "…",
    "question": "What question did the run answer?",
    "answer": "Technical summary with measurements",
    "narrative": "Plain-language answer for the UI",
    "certainty": "tentative",
    "importance": 3
  }
]
```

### 5.3 Integration recommendation

> Choose one option and explain why in a sentence. Accept, downgrade to
> tentative and open, split into insights, reject and rerun due to a method
> error, or retain only a methodological insight.

- Recommendation: …
- Reason: …
