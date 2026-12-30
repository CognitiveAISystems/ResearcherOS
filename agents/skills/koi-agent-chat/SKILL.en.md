---
name: koi-agent-chat
description: >-
  Answer questions sent from the ResearchOS UI chat panel. First use the project
  research question database (research.json); only read experiment reports when
  details are missing. Use when agent-chat queue has items or the user asks
  about a KOI UI question.
---

# Answer a question from ResearcherOS

Use for pending questions in .run/agent-chat-queue.json or an explicit request
about the UI chat. Inspect the queue at session start. Claim each question
immediately so the panel shows it has been read, then load its context.

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli pending
KOI/.venv/bin/python -m koi.agent_chat.cli claim <queue_id>
KOI/.venv/bin/python -m koi.agent_chat.cli context <queue_id>
```

## Special requests

For report_grill use [koi-grill-experiment](../koi-grill-experiment/SKILL.en.md),
interview_policy, current_document, card and full history. Interview about
the entire setup with one question and recommendation at a time. The interviewer
must not change card status, write the report or expose reviewer feedback.
After each reply a separate writer uses the latest card entry and a reviewer
checks setup and prose. On PASS three sections update and the editor reloads.

For project skills use [koi-create-project-skill](../koi-create-project-skill/SKILL.en.md).
Clarify only missing scope (card, method or tree). A skill is available to all
objects at its level and works only within the current object. Read applicable
instructions first. Use project_skills_root, skill_creator_path,
applicable_project_skills and project_skill_instructions.

For git_notice and git_chat use git_instructions, summary and diff in read-only
mode. Explain changes and suggest actions. Never change research files or Git.
A notification is not authorization. Only the server commits, merges or pushes
on explicit user command after verifying the snapshot. Leave conflict content
choices to the user even if the sync queue is nonempty.

## Research questions

Match user_question by meaning against research_database in the selected
project's research.json (see research_database_path). Consider scope_method
and scope_node without excluding broader evidence when relevant. Use narrative
for the explanation and answer for technical details. Explain definite versus
tentative conclusions, nuances and limitations in clear English.

Read only a relevant experiment.report_path or report_markdown when the
database lacks the requested details, such as numbers, plots or methodology.
Use card_id for attribution. Avoid bulk reading or pasting raw Markdown.
If evidence is missing, say so and ask for clarification or suggest completing
the experiment and running koi-done-research.

Follow answer_policy. End research answers with Sources listing each
method_title and experiment.card_title used, or only the method if no experiment
exists.

## Deliver to the original panel

Unless awaiting clarification, submit the answer to the queue. An IDE message
alone leaves the question pending. Use one of these alternatives.

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli answer <queue_id> "Answer text"
KOI/.venv/bin/python -m koi.agent_chat.cli answer <queue_id> -f /tmp/answer.md
printf 'Authorization: Bearer %s\n' "$(cat .run/local-api-token)" | \
  curl -fsS -H @- -X PATCH "http://127.0.0.1:8010/agent-chat/<queue_id>" \
  -H "Content-Type: application/json" -d '{"answer": "Answer text"}'
```

POST /agent-chat queues a request and starts the CLI in the background.
GET /agent-chat?project_id= returns history and status. GET /agent-chat/activity?project_id=
returns activity. Use pending, claim, context and answer for manual processing.
