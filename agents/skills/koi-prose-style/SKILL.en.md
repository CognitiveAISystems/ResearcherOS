---
name: koi-prose-style
description: >-
  Review and rewrite KOI user-facing prose (kanban cards, project.md nodes,
  research question/narrative, knowledge docs) for natural-language style and
  against Wikipedia Signs of AI writing tells. Launches a readonly style-reviewer
  subagent before saving. Use when adding or editing cards on a board,
  descriptions, hypotheses, method titles, or any text shown in the KOI UI
  without extra documentation.
---

# KOI: user-text

Before drafting, reviewing and saving, read both glossary files if present:
`tree/glossary.txt` and the tree's `glossary.txt` beside `project.md`. Follow
AGENTS.md. The tree takes precedence. Apply terms in context. Keep quotations,
identifiers and facts intact. Give both glossaries to all authors and reviewers.
Reviewers flag violations but respect approved terms and still verify facts.


Before you file anything **human-readable** text of the draft - headings
Nodes, descriptions, kanban cards (`title` and `desc`), `question`/`narrative` in
`research.json`, curated `knowledge/*.md` — run off **draft →
subagent-revue → copy → rehearse**. Write to the file only after `PASS`.

Technical fields (`id`, `answer`, path, fenced json report) not by this skill
They are covered, and there is a formatted gate `AGENTS.md`.

## When to launch

1. The user asks to add/kanbanize.
2. Editing `koi-structure/project.md` (problem, cause, method, remediation).
   If there is `koi-structure/onboard-brief.md` — before editing **headlines**
   re-read brief And don't stray from the lofty goals of onboarding.
3. Formulation `question` / `narrative` (including inside `koi-done-research`).
4. Curated documents in `projects/<id>/knowledge/*.md`.
5. Any text that a person will see in the UI without opening a report or glossary.
6. **Project onboarding (`koi-project-onboard`)** — style-book **each**
   message (Brief, reconciliation with literature, question, comment);
   full-cycle subagent → `PASS` stratification and before recording
   `koi-structure/project.md`. No `PASS` fileboarding doesn't write.

If the task **only** conclusion done-card-- first `koi-done-research`,
but a test of style `question`/`narrative` Do it anyway workflow below.

## Rules of style (mandatory)

### A. Understandable language (KOI)

It should be as much as possible in natural language, try not to mix several languages at once, if, for example, you need to say the name of the metric in English, then you need to first speak in natural language what is the metric, for example "number of clicks on advertising" And then in parentheses, the abbreviation, any inscriptions in the project should be written so that a person can understand without additional documentation about the project.

### B. No templates AI-pitch (Wikipedia)

Additionally, catch and remove the signs from
[Wikipedia:Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing).
Short checklist for short UI-texture:
[anti-ai-writing.en.md](anti-ai-writing.en.md).

You have to watch it:

1. **Empty «crucial» word-word** — groundbreaking, nuanced, seamless, tapestry,
   delve, underscore, foster; in English: *revolutionary*, *polyhedral*,
   *worth mentioning*, *keynote*, *It opens up new horizons*.
2. **Throat cleaners** — «It is important to understand that…», «In the context of…», «It is worth
   noting…»; formulaic «generally / Summing up» novelty.
3. **Rhetoric** — *not X, but Y*; triplet A, B and C;
   false-range «from … until …».
4. **Meaning without fact** — *shift*, *testament*, tail
   `, highlight…` / `, underscoring…` measurelessly.
5. **Blurred «expert»** — source-name.
6. **Processing** — long-dash, Title Case Russian-labeled,
   emoji/greasy as decoration, placeholders in visible text.
7. **Pretentious verbs** instead «eat / has» (*serves as*, *boasts*,
   *performer*).

Probabilistic signs: clustering in one fragment = `FAIL`. Chine specific
meaning, not synonymous with another AI-word-word.

### Length of headers on the map (rigidly)

**Heading of the tree node** (line-up `# problem:` / `## cause:` /
`### remediation:` / `### cause_evidence:` / `#### method:`) and **heading
kanban** (pre-visible `<!-- id:… -->`) — **nothing more 8 wording**
default (word-word = tokens across the gap).

**Exclusion (only `koi-project-onboard` clarity loop):** cold
The reader twice failed to understand the critical node ≤8 in words, this title maybe
exist **until 12 wording**. The remaining headlines remain ≤8. Unmarked clarity loop
> 8 wording = `FAIL`.

All clarifications, metrics, conditions, baselines, paths to scripts - only in
**node** (paragraph-post) or **`desc:`** On the map
a person sees a short label; details when opening the node/cards.

| | Example |
|---|--------|
| ✅ header (6 wording) | Politics is not transferred to new environments |
| ✅ description (opening) | After reinforcement training in one environment, the proportion of successful episodes falls outside the learning distribution… |
| ❌ heading (too long) | The agent in the language model after reinforcement training in one environment performs worse outside the training distribution |

`FAIL`, if the title > 8 wordless clarity loop — Suggested rewrite:
shorthand title + transference/`desc`.

### Additional clarifications (Do not contradict the rules above)

| Area | Writer | Revuere |
|---------|----------|---------|
| Interface language | English; one language per phrase | Mixing EN/RU in one sentence without explanation - a violation |
| Abbreviations | Meaning first, then `(CTR)`, `(CPC)`, `(SFT)` etc. | Naked `CTR analysis` / `check out SFT` decryptionless - a violation |
| Node header / cards | ≤ **8 wording** (≤12 only critical afterward onboard clarity loop) | > limit or the entire protocol in title — breach |
| Description of the node / `desc` | Details, metrics, conditions, baselines | Empty description for a long title — breach |
| Kanban card | Short title; `desc` — output | Jargon or headline id meaninglessly |
| `research.json` | `question` + `narrative` — for human beings; raw metrics - in `answer` | Numbers and steps of learning in narrative — breach |
| Identifiers | `id:fmt-aggregate` in HTML-Comments: OK; no visible text | Visible `fmt-aggregate` / `kb-sft` — breach |
| Anti-Anti-AI (Wikipedia) | Specific fact; simple verb; no throatpicks | Cluster AI-marker / idle significance - violation; see para. [anti-ai-writing.en.md](anti-ai-writing.en.md) |

Reference examples: [examples.en.md](examples.en.md), [anti-ai-writing.en.md](anti-ai-writing.en.md)
and `bicycle_problem/koi-structure/project.md`.

## Workflow

### 1. draft

Pick it up **testable fragments only** — one block per card or field.
Don't mix with diff The entire file:

```text
## Fragment: <card id:… | node cause:… | research question rq-…>
<title header>
desc: <if>
---
<posterity>
```

### 2. Subagent-reviewer

Launch it **flatly** subagent:

- `subagent_type`: `generalPurpose`
- `readonly`: `true`
- `run_in_background`: `false`
- `description`: `KOI prose style review`

Prompt subagent'at (Substitute fragments; if necessary, attach excerpts from
`anti-ai-writing.en.md` and `examples.en.md`):

```text
You are a KOI prose style reviewer. Read-only. Do not edit files.

Style rules (mandatory):
1) Natural language for a cold reader. Do not mix languages in one phrase.
   If an English metric name is needed, explain in plain language first, then
   put the abbreviation in parentheses (e.g. click-through rate (CTR)).
2) Anti-AI tells (Wikipedia:Signs of AI writing), adapted for short UI text:
   - empty prestige words (groundbreaking, nuanced, seamless, tapestry, delve,
     underscore, foster; RU: revolutionary, multifaceted, it is worth noting,
     It plays a key role and opens up new horizons)
   - throat-clearing openers / empty wrap-ups (It is worth noting; It's important to understand;
     generally / summarise without new fact)
   - rhetorical filler (not only X but also Y; forced triples; false ranges)
   - significance puffery without measurable consequence; trailing ", highlighting…"
   - vague "experts/researchers say" without a named source
   - em-dash piles, Title Case on Russian labels, emoji/bold decoration,
     placeholders in visible text
   - ornate verbs instead of plain is/has (serves as, boasts, performer)
   Clusters of tells = FAIL. Fix with specific claims, not synonym swaps.
3) Node/kanban title: at most 8 words; details only in body/desc.
4) No bare English jargon without plain English explanation first.
5) question/narrative: no raw metrics (those belong in answer).
6) Visible text must not contain internal ids (fmt-aggregate, kb-sft, …).

Fragments to review:
<paste fragments from step 1>

Reference: anti-ai-writing.en.md and examples.en.md if needed.

Output format (strict):
Line 1: exactly PASS or FAIL
If FAIL: markdown table with columns Fragment | Problem | Suggested rewrite
If PASS: one short sentence why it passes.
```

### 3. Rewriting cycle

- `PASS` → step up 4.
- `FAIL` → copy-writing **only** column Suggested rewrite;
  step up 2. Maximum **3** iteration.
- After 3-go `FAIL` — Show the user the table of comments and ask, save
  Whether as is or is manually edited. **Don't file it** consentlessly.

### 4. Conservation

Only after `PASS` — `Write`/`StrReplace` in the target file. In response to the user
briefly: «style-tested (koi-prose-style), N iteration» or listed what changed
reviewer.

## Quick self-testing (if subagent non-available)

Read each piece aloud, if you don't know what the project is about —
Unexplained abbreviation, add the transcript in brackets
by [anti-ai-writing.en.md](anti-ai-writing.en.md) (idle words, throat-cleansing,
rhetoric). This is the way to go; when available, Task/subagent prefer the full
cycle.

## Related skills

- `koi-project-onboard` — attach turno; prose-gate on frames and to the final skeleton
- `koi-report-review` — report §1–§N: four-piece (style, production, SMART, results)
- `koi-done-research` — conclusion done-card; narrative/question check here
- `koi-knowledge-curator` — curated knowledge-documents; before preservation - here
- `koi-project-sync` — commit post-mortem `koi-structure/`
- Paper anti-AI A–H (articles): `.cursor/skills/paper-orchestra-shared/writing_quality_check.md`
