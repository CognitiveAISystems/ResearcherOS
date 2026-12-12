# The decision tree for grill experiment

Agent's Guide: Typical questions on branches, for every move — **single-handed**
Question from the current branch; the recommendation is mandatory.

## A — Context and claim

| # | Question (pattern) | Depends on |
|---|-----------------|------------|
| A1 | Which one? cause-node `c-…` tying the card? | project.md |
| A2 | Claim single-sentence: X **heighten/diminish** Y upon Z? | A1 |
| A3 | Why is it in the tree of hypotheses? (1–2 proposal §1)? | A2 |
| A4 | What insight from KNOWLEDGE/research.json predictor? | A3 |

**Red flags:** «influence», «see what happens», no direction.

## B — Metrics and verdict (§2)

| # | Question | Depends on |
|---|--------|------------|
| B1 | One Basic Metric for the Final Test? | A2 |
| B2 | Aggregation (mean/median/@k, how seed)? | B1 |
| B3 | Baseline for comparison? | B1 |
| B4 | **supported**, if … (numerical threshold)? | B1–B3 |
| B5 | **refuted**, if …? | B4 |
| B6 | **open**, if … (lack of / noise)? | B4 |

Thresholds fixed **until** run-through (see `hypothesis-spec.en.md`, AGENTS.md).

## C — Boundaries and dependencies

| # | Question | Depends on |
|---|--------|------------|
| C1 | What's this run? **do not** proverb (2–4 paragraph)? | A2 |
| C2 | Blocking cards `kb-…` kanban? | project.md |
| C3 | Threats to validity (seeds, warming up, leakage)? | D |

## D — Implementation (§3)

| # | Question | Depends on |
|---|--------|------------|
| D1 | How many runs? (§3.1 / §3.2 …)? | B, C |
| D2 | Data: public name, N, filter; local path? | D1 |
| D3 | Model / configur / differential? | D2 |
| D4 | Exact command or launch script? | D3 |
| D5 | Budget: eras, steps, wall-clock, number seeds? | D4 |
| D6 | Where are metrics and logs written? (`live_log`, jsonl)? | D4 |

If the team is already in repo, show it and ask «leave / We change?».

## E — Tables and graphs (§4.1 / §5.1)

| # | Question | Depends on |
|---|--------|------------|
| E1 | Table A (finale §2): columns? | B |
| E2 | Diagnostic tables B/C (non-final)? | E1 |
| E3 | What schedules? (learning curve, ablation bar, …)? | B, D |
| E4 | Format of artifacts (png in `assets/`, `metrics_dir`)? | E3 |

Sub-task §3 must refer: «→ table. A in §4.1», «→ fig. 1».

## F — Subtasks and card closure

| # | Question | Depends on |
|---|--------|------------|
| F1 | SMART-subtask §3.1 (action + facility + criterion)? | D, E |
| F2 | Should I? §3.2 (second-scale / ablation)? | D1 |
| F3 | §3.3: checklist «check-up → result»? | B4–B6 |
| F4 | What checkpoint do I transfer to the next card? | F3 |

Example of subtask: «Nana dev-500: eval mean diversity @3 seeds → json summary → §4.1 table. A».

## G — Kanban

| # | Question | Depends on |
|---|--------|------------|
| G1 | Card title (short-term project.md)? | A2 |
| G2 | board / method id in project.md? | G1 |
| G3 | Column `backlog` (default) — ok? | G2 |

After G — summary and draft report; entry in repo - at the request of the user.
