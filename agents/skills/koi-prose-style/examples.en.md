# Examples of style KOI (good / bad)

Reference from the training project: `bicycle_problem/koi-structure/project.md`.

## Nodes and descriptions

Node header on the map — **at most eight words**. Details - in the description (expanded node).

| | Title: (≤8 wording) | Description (opening) |
|---|------|------|
| ✅ | Search budgets are inefficiently spent | Inefficient allocation of advertising budgets in search campaigns: broad and competitive queries eat up the expense with low returns |
| ❌ | Budget waste in search campaigns | — |
| ❌ | Ineffective budget waste in search campaigns | — |

| | Title: (≤8 wording) | Description (opening) |
|---|------|------|
| ✅ | The model does not reproduce the rules of the game | According to the recorded game, the model of the world does not restore the moves and rules of the game when checked |
| ❌ | The model of the world on the recorded game does not reproduce the moves of the game when checked | (The entire text in the title is too long) |
| ❌ | Executable code world model by trace does not reproduce the transitions of the game (validate fail) | — |

| | Title: / signature | |
|---|------|------|
| ✅ | Click-through rate of about eleven percent | In the description: the average share of clicks on impressions (CTR) — near 11% |
| ❌ | CTR ~11% | |
| ❌ | Click-through rate makeup 11% | |

## Kanban cards

Card title — **at most eight words**; details and metrics - in `desc`.

| | Title: (≤8 wording) | desc |
|---|-----------|------|
| ✅ | Summary table by display formats | Four combinations of format and device: impressions, clicks, share of clicks, click price |
| ❌ | Summary table for all unloading: text and picture on the phone and on the computer | (title too long) |
| ❌ | fmt-aggregate CTR/CPC table | aggregate by format×device |

| | Title: (≤8 wording) | desc |
|---|-----------|------|
| ✅ | Turn off pictures on your phone | new click-through rate, click-through rate and expense amount without mobile graphics |
| ❌ | What would change if you stopped showing pictures on your phone? | (title > 8 wording) |
| ❌ | Simulate fmt-policy-off | mobile display off scenario |

## research.json (question / narrative)

| | Field | Text |
|---|------|-------|
| ✅ | question | Does the agent become more diverse in the choice of actions after training on examples of trajectories? |
| ❌ | question | Does SFT improve action diversity vs baseline? |

| | Field | Text |
|---|------|-------|
| ✅ | narrative | Yeah. In one situation, the model used to go through about one and a half options, after training, about two. |
| ❌ | narrative | mean diversity 2.02 vs 1.46 base (step 77) |

| | Field | Text |
|---|------|-------|
| ✅ | answer | mean diversity 2.02 vs 1.46 base (step 77) |
| — | answer | Technical field: abbreviations and numbers are permissible here |

## Methods and hypotheses

| | Text |
|---|------|
| ✅ | Check whether the format and device actually affect the share of clicks |
| ❌ | Validate format×device effect on CTR |
| ❌ | A/B test: format device mismatch hypothesis |

| | Text |
|---|------|
| ✅ | For each segment, count impressions, clicks, share of clicks (CTR), cost in rubles, the cost of a click (CPC) |
| ❌ | Per segment: impressions, clicks, CTR, spend, CPC |

## Anti-Anti-AI pitch (Wikipedia Signs of AI writing)

Short UI-text: accumulation of markers = Fixing with fact, not synonymous.

| | Text |
|---|------|
| ✅ | After disabling pictures on the phone, the share of clicks increased by two points |
| ❌ | This decision marks a breakthrough shift and opens up new horizons for optimization |
| ❌ | It is important to note that the approach is not only effective, but also complex |

| | Text |
|---|------|
| ✅ | Hypothesis: Display format and device affect the share of clicks |
| ❌ | In today’s advertising landscape, researchers emphasize pivotal role format |
| ❌ | Method seamlessly integrate, underscoring calibration |

Detailed checklist: [anti-ai-writing.en.md](anti-ai-writing.en.md).

## Review test

Read the piece without context SFT, PPO,
`fmt-aggregate` or what it means to be naked CTR — this `FAIL` census-specific.
If the text sounds like a press release or set «crucial» words without fact, too `FAIL`.
