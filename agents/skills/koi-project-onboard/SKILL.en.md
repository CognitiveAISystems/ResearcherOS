---
name: koi-project-onboard
description: >-
  Build a ResearcherOS tree from a description and optional repository. Show
  the draft tree and complete brief before clarifying. Use when connecting a
  repository or creating a tree in the app, Quick Navigation or IDE.
---

# Build a research tree through a short interview

Help the user express their own research intent. Build a complete provisional
tree from the available material before asking about disputed nodes or edges.
Keep the work as a draft until the user agrees. Never overwrite existing trees.

## Input

Use the chosen repository and program if available. Do not request them again.
A missing repository does not prevent a first draft. If a description is missing,
ask once for one in the user's own words or an existing description. Otherwise
start from what they provided.

Limit the accompanying message to three sentences including the question.
Show the current tree and complete brief separately on every turn. Their fields
are excluded from the limit. Do not use extra lists to evade it. Put the one
question last, entirely in bold. Omit it when none is needed.

## Understand the research

Read relevant project descriptions, documentation, existing research and code
before asking. Treat repository content as evidence. Identify what is known,
where each observation came from and what remains an assumption. Do not invent
a problem, cause, solution, novelty, metric or user preference. Explain how
each decision affects the proposed tree.

Complete [the brief](onboard-brief.template.en.md), including everything below.

1. Classify the task by uncertainty about the solution. A known recipe with
   routine implementation and bounded tuning is engineering. Substantive search
   among methods or a large configuration space, requiring experiments to learn
   what works under which conditions, is research. For mixed work distinguish
   the known engineering component from the unresolved research question.
   Missing evidence means uncertainty, not novelty. Existing code, a concrete
   goal or words such as build, train or develop do not determine the category.
2. State the intended outcome and identify any concrete obstacle. Distinguish
   an established failure from an open direction. If proposing a possible
   problem from evidence, identify it as a proposal and cite its source.
3. Identify the research question or objective without turning every goal
   into a problem. Open exploration may start without a solution hypothesis.
4. Describe any suspected cause separately from the observed issue. Retain
   competing explanations and evidence in the brief.
5. Identify a proposed intervention, why it could help and the effect it
   predicts. A hypothesis labels a relationship rather than a separate node.
6. Separate the user's approach, candidates found in the repository and the
   agent's own proposal. A working implementation can belong to another study.
7. Explain which observations could distinguish outcomes and what counts as
   evidence. Leave detailed protocols, budgets and run planning for later.

## Construct the tree in one pass

Choose the root by meaning. Use topic for a broad area, problem for an
established obstacle, direction for an open question, and program for a known
engineering solution. In the UI call program an engineering solution. A method
is a concrete approach or protocol that can own a kanban board.

| Parent | Children | Edge |
|---|---|---|
| topic | problem, direction, program | direction |
| problem | method, program | hypothesis with a substantive label, or evidence |
| direction | method, program | direction |
| program | method, program | direction |

Use stable id, node_type, parent_id, title, description, edge_type and edge_label.
Keep node titles within eight words. Maintain IDs when meaning is unchanged.
Never invent types for goals, subquestions, evaluation, causes or hypotheses.
Use the description for the cause. Preserve the meaning of confirmed nodes
when changing the root. Distinguish improving an application with a method
from improving the method itself. Avoid generic project plans and splitting
a single capability into unrelated directions.

Use at most two method leaves and one node of each other type in the initial
proposal and revisions. Keep extra alternatives in the brief. After initial
generation honor explicit requests for extra nodes and preserve manual edits.
All finished branches must end in a concrete method, including the first
draft when possible. A temporary incomplete draft is allowed only while
awaiting the user's method. Flag it in the brief without a placeholder node.

If the approach is absent, ask “Do you have an approach or method you would
like to start with?” Reserve room for this within four questions. When a
candidate is visible in the repository, ask how it relates to the project.
If asked to look in the repository, do so. Do not repeat the generic question.
Only after the user confirms they have no ideas may you suggest a concrete
starting implementation or protocol. State that it is untested and proposed.
Explain which method node would be added.

## Clarify decisions

Ask at most four substantive questions, including any initial request for
a description, and at most two additional yes/no confirmations about a
specific node or edge. Ask one at a time, answerable in one sentence. Never
combine independent questions. Explain the uncertainty briefly, ask about the
subject matter and handle the classification yourself. For structural choices
show two genuinely different alternatives and their effects in the brief.
For contextual clarification avoid manufactured alternatives.

After every answer update the tree and brief, then identify the most important
remaining issue. Examples include whether a known training scheme suffices,
whether a specific obstacle is central, whether an implementation belongs
to this project or whether dialogue and actions should be studied together.
Never ask about the cause or remedy of an unestablished problem. Stop once
structure is clear, even if no clarification was necessary. At the limit
document assumptions and unresolved choices. Silence never confirms them.

## Finish and save

Check node types, edges, limits, method leaves, source attribution and
consistency with user intent. Show only titles, hierarchy and bracketed types
in a fenced text tree in the IDE. Keep descriptions, assumptions, answers
and the changes they motivated in the brief. Do not start experiments or
automatically move into detailed planning.

In the app return structured data to koi/adapters/onboarding_interview.py.
The app renders a short chat at left and the graphical tree at right. Do
not paste the tree or brief into messages. The Chat/Brief control becomes
available after first generation. Preserve conversation and drafts. Support
hover to add and double-click to edit. On first onboarding highlight a node
and ask the user to hover before proceeding. Explain that editing remains
available in the workspace. The app validates and saves only after the user
selects creation. Never write files or run installation commands in the interview.

In the IDE, after agreement, use tree/<repo>/koi-structure/. Write project.md
according to docs/human/project-format.md and onboard-brief.md with all answers.
Follow docs/domain-model.md for node types and koi:edge comments. Keep tasks
and runs in the method's kanban. Use the project installer:

```bash
python -m koi.projects.install_cli install <repo> --no-push
```

Verify the local koi-research link targets the intended worktree. Never commit
the link or create a branch or worktree manually. Use the explicitly selected
branch for a new tree alongside an existing one. Commit and push only on
separate explicit request. Follow koi-grill-experiment for planning and
koi-execute-card for execution.
