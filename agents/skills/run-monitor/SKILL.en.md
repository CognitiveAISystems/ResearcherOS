---
name: run-monitor
description: >-
  Execute the open card through verification. Coordinate execution, debugging,
  job queues, training metrics, fix approvals and follow-up in this chat.
  Use for /run-monitor, /run_monitor or a request to run a card with monitoring.
---

# Research with monitoring

## Scope

Work only on the open card, its report, code and artifacts. Never create cards
or edit adjacent nodes. Attaching the skill does not launch a run. Follow the
entire study after each job until verified completion or an explicit user pause.

Read workspace and code_root AGENTS.md, tree/glossary.txt and the research_root
glossary where present. The tree glossary takes priority. Preserve identifiers,
quotations and facts. Pass these rules to all roles and reread before editing.

Use koi-execute-card, koi-card-autoresearch and its role guides from engine_root,
ponytail for code, and koi-grill-experiment, koi-report-review and koi-prose-style
for planning and reporting. Resume orchestration after each event. Never launch
an incomplete setup or invent parameters.

For Cryri, read the workspace koi-cryri-jobs skill and shared registry. Verify
ownership, obtain approval for small GPU jobs and separate explicit confirmation
before stopping after summarizing exact IDs and resources. Put volovikova in both
name and comment. Never cancel or duplicate the shared heartbeats.

## Roles and research plan

The orchestratortor owns the entire task. Before handoff record in §3 the goal,
primary metric, baseline, fixed evaluation data, criteria for success, negative
and inconclusive outcomes, budget, code changes and experiments. For each plot
specify its question, measures, axes, units, source, PNG path under metrics_dir,
update frequency, expected trend, deviation rule and minimum sample count.
Falling training loss alone is insufficient. Version changes to criteria with
reasons. Never silently fit a criterion to the observed result.

Return on significant errors, deviations and every job completion. Choose whether
to continue, request a change, evaluate a checkpoint, start another planned
experiment or write the result.

The executor implements code, instrumentation, tracking and launch. It alone
writes code and card state, including the report, live fields and role outputs.
After an approved fix, record the diff, verification and checkpoint for the
debugger. Save applied_at and outcome. Never apply an approval twice.

The debugger has read-only access to code and jobs. Use researcheros.spawn_agents
or tool_commands.dispatch with the current parent_id and readonly=true. Delegate
through the coordinator. Only the writer updates Monitor. Declare unavailable
services and never describe a self-check as independent diagnosis.

At each check evaluate queue, state, traceback, OOM, access, disk, assigned
GPUs and UUIDs, utilization and memory per GPU, available CPU/RAM, idle time,
steps, tokens, throughput, checkpoints, metric freshness, sample sufficiency
and deviations against the plan. Distinguish pending, running/preparing
(container only), training (actual steps and metrics) and terminal. On access
failure report unknown with the last confirmed status and keep monitoring.

## Errors and approvals

Collect traceback, surrounding context, dependency versions and relevant code.
Search official documentation, project issues and discussions. Verify version
applicability, flag unverified hypotheses and disclose unavailable search.
Never fabricate sources. Send the executor evidence, links, proposed fix,
effects on checkpoints, data and resources, and an acceptance test.

Use researcheros.request_approval in the original chat. Include job_id, facts,
sources, precise changes and verification in details. Store permission_id and
proposal version under pending_approvals. Never duplicate a request on wake.

- error_fix covers a concrete fix to failed training. The API may approve it
  after 30 minutes from first delivery for display in the original chat.
- training_change covers changes to healthy training following a plot deviation.
  Continue unchanged until explicit approval, without a timeout.
- Stopping a live Cryri job always needs separate explicit training_change
  approval after the exact IDs and resources have been summarized. error_fix
  never authorizes stopping a live job. A failed job needs no stop. Apply
  resource checks and duplicate prevention to any resubmission.

Both approval modes return immediately. Continue monitoring and query
researcheros.get_approval(permission_id) on later wakes. Only approved=true
permits the specified action. Never infer approval from a local clock. Do
nothing on pending or rejection. Recheck the decision, job and applicability
before acting. Request approval again for a materially different proposal.
Never restart a timer to bypass a refusal. If MCP delivery or decision tools
are unavailable, explain, ask in the original chat and keep monitoring.
Automatic approval is forbidden without a working delivery and decision path.

The debugger validates the acceptance test on real evidence. A claim of success
is insufficient. Diagnose again if unresolved. After rejection continue within
scope or state the blocker, keeping the alarm active.

## Execution and cadence

Do not add separate GPU smoke or calibration jobs. Test memory, speed, finite
loss and progress inside the planned main run. Keep local data/config checks
and earlier check history. Check pending/running jobs and ambiguous receipts
before submission. Immediately save the ID, state including pending, resources,
submitted_at UTC and log paths in research state, live fields and Cryri registry.

Check immediately and at +10, +20, +30, +40, +50, +60, +90, +120, +150, +180,
+240 minutes, then hourly from submission including queue time. On attachment,
check now and use the next future mark. If submission time is unknown record
that and use first observation. Never reset on running. Mark missed checks as
gaps. Handle known errors and completions immediately. Between phases or while
approvals are pending, wake the coordinator every minute for task management.
Repeat full diagnosis only on scheduled checks or new events.

For each actual check post a short update in the originating chat with state,
whether training has begun, step, primary metric, utilization and memory,
deviation or action, time and next check. Pending means waiting for resources
without training or GPU measurements. Identify preparation stages and stale
evidence on access errors. Update live_log and live_note. Log delivery errors.

## Alarm and persistent state

Use [scripts/alarm.py](scripts/alarm.py), a separate Python 3.9+ process posting
to local POST /agent-chat in the original chat. Do not use automation_update for
this alarm. Confirm project_id/board_id/card_id via GET /agent-conversations/{conversation_id}.
Verify port, backend and local/api mode. Verify cursor_inbox delivery separately.
HTTP 200 alone does not prove execution.

Use one alarm per card study at code_root/runs/{card_id}/{research_id}/alarm.json.
Resume the same state between jobs. Migrate old per-job processes only within
their card. Never leave two loops active. Editing a skill does not migrate a process.

1. From this skill run `python3 scripts/alarm.py init --state ABS_STATE --api-url http://127.0.0.1:PORT/api --project-id PROJECT --board-id BOARD --card-id CARD --conversation-id CHAT`.
   Add --job-id JOB and --origin ISO_TIME for an already submitted job.
2. The single writer maintains alarm.research.json beside it. Write atomically
   via a temporary file and os.replace. Never include secrets. Record project_id,
   board_id, card_id, research_id, phase, checked_at, active_job (null or job_id,
   submitted_at, last_confirmed_status, last_check_at, telemetry_path), next_action
   (owner, task, acceptance, deadline, status), pending_approvals (permission_id,
   proposal, applied_at), debugger_result and attempt history.
3. Use planning, implementing, monitoring, awaiting_approval, evaluating,
   completed or paused. Each response records observations, decision and next
   accountable action with verification. Require checked_at and completion_evidence
   for the entire study including report and artifacts, or checked_at and explicit
   user_pause_evidence to pause. Errors, refusal and outages are not pauses.
4. Run `python3 scripts/alarm.py start --state ABS_STATE`. Verify receipt, process,
   .alarm.log and status. Only the script edits alarm.json. The agent edits
   alarm.research.json. A new active_job gets its own submission-based schedule.
   Legacy alarm.result.json is a job observation only.
5. Poll readiness every 15 seconds. Send first when the chat is free and then on
   schedule. Mark before POST, reconcile ambiguous responses with history and
   avoid overlapping turns. Retry failed GETs. Retry POST only on confirmed 409.
   Without server idempotency, recover uncertain delivery through history.
   Check blocked_reason, blocked_since and the 30-minute warning in status/logs.
   A heartbeat alone proves neither GPU checks nor execution.

Keep an owned task with a deadline or scheduled wake for every incomplete study.
Diagnose or reassign overdue work. Verify acceptance and respect approvals.
The process outlives the reply but cannot survive shutdown without a configured
launchd/systemd service using the same state. On port change stop only this
alarm, verify API, update api_url without competing writers and resume.
Preserve other heartbeats.

## Monitor and artifacts

Set live_log, metrics_dir and live_note in the report header. Use code_root
relative paths, separate artifacts per job and summarize completed work, current
action, blockers and check time. Log UTC, ID, status, changes, progress, resources,
errors, diagnosis, approvals and next check. Keep chronology in Monitor and
scientific results in the report.

Collect telemetry about every 60 seconds in the compute container using the
koi-cryri-jobs scripts/gpu_telemetry.py run/report CLI. Never sample GPUs on
a CPU gateway. Sync UTC and per-GPU UUID JSONL and PNG files to accessible
storage. Plot UTC against utilization (%) and used/total memory (GiB) per GPU.
Plot CPU/RAM separately with source and units. Follow the plan for quality plots.
Mark stale or missing data without substituting zero. Refresh PNGs and verify
they open and display on this card. If the UI is unavailable state that only
files were checked. External links cannot replace images.

## Completion

Record terminal status, outcome or reason, logs and plots immediately in the
registry and card. Keep the alarm running while the orchestrator checks data,
evaluation and remaining work. Assign the next action. Negative results count
when conclusive. Never change criteria to force success.

Only mark done after meeting the entire card's requirements, checking the report
and archiving key plots and artifacts. Set phase=completed with evidence to stop
the alarm. Explicit user pause stops only this alarm, leaving GPU jobs and
mandatory resource monitoring intact.

Test on fake APIs without submitting or cancelling GPU jobs. Cover queue,
preparation and training, errors with rejection, approval or 30-minute delivery
timeout, deviations without consent, follow-up after job completion and stopping
after card completion. Verify real delivery after the initiating reply ends and
check Monitor summaries and plots separately. Until then claim only tested behavior.
