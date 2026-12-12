# Hypothesis preregistration

Complete before launch. Copy the claim to the cause node description in
project.md. Reviewers use the decision rule below under docs/research-workflow.md.
Remove quoted guidance after filling in the form.

## Identification

- Hypothesis ID: `c-…` (the cause node ID in project.md)
- Methods: `m-…`. Cards: `…`
- Author: … Date: YYYY-MM-DD

## Claim

> State one testable directional claim, for example “X increases Y under Z”.

…

## Rationale

> Explain the predicted effect in one or two sentences. Cite a related insight
> from KNOWLEDGE.md where appropriate.

…

## Prediction

> State a direction and preferably a magnitude. For example, Newton throughput
> is at least 1.3 times that of PhysX, or success_rate at equal environment
> steps varies with num_envs by no more than the variation across seeds.

…

## Design

- Variable: …
- Controls: …
- Budget per run: data volume, iterations, seeds and backend
- Exact command: …
- Metric artifact path: …

## Primary metric and decision rule

> Specify one metric and numerical thresholds for each outcome before the run.

- Primary metric and artifact field: …
- supported if …
- refuted if …
- open if evidence is insufficient because …

## Threats to validity

> Identify two to four risks including seed variation (H3), warm-up and asset
> caching effects such as cold-start scene_creation_s where relevant.

- …

## Links

- Cause node: `c-…`. Report: `reports/<node>/<card>.md`
- Prior insights: `rq-…` from KNOWLEDGE.md, if applicable

## Before launch

- [ ] The claim is directional and testable.
- [ ] The thresholds for supported, refuted and open are fixed.
- [ ] The budget and controls are specified.
- [ ] The cause and card exist in project.md.
- [ ] The thresholds account for variation across seeds (H3).
