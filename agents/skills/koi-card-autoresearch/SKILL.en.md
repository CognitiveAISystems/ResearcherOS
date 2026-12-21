---
name: koi-card-autoresearch
description: >-
  Orchestratorte a long-running ResearchOS kanban experiment with three agent
  roles (Manager, Researcher, Debugger): start the card, run/monitor the job,
  triage failures, keep report §3 and kanban in sync via koi-execute-card.
  TRIGGER when the user says «Conduct a Systemic Study on the Card»,
  «self-examination», «card-autoresearch», or asks for manager/researcher/
  debugger cadence on a card — not for short one-shot runs (use koi-execute-card).
---

# KOI: card-test

Long run **single-handed** Kanban cards with separation of roles
**koi-execute-card** remains the law of kanban, §3 and reports; this skill
Orchestrator: who starts, who turns job And he's watching the pulse
only diagnoses malfunctions.

A short local experiment «do it and shut it down» → **koi-execute-card**.
Many hours / remote / I need a schedule debugger → **koi-card-autoresearch**.


For every run follow [the journal procedure](../koi-execute-card/SKILL.en.md#card-report-and-run-journal). Keep technical history in the run journal, current status in Monitor and scientific results in the card report.

## How different is it? koi-execute-card

| | koi-execute-card | koi-card-autoresearch |
|--|------------------|------------------------|
| Possession | One agent does everything at once | Three roles with different rights to write |
| Length | minute-hours in one session | clock-day, watch/debug loops |
| Failures | fixing the same agent | Debagger only recommends; fixes Researcher |
| Specificity of launch | any | plug-in **project-specific** script/skill, if there is |

Example project-specific implementation: `verl-experiment-run` (CrafText /
verl on remote). In the catalogue ResearchOS script GPU No, just the role and cadence.

## Trigger

> **«Conduct a system study on the card …»**\
> or **«card-test …»** / **card-autoresearch**

Also: «run with monitoring and debugger», «leader / researcher /
debagger» kanban.

With that trigger **do not** shorten koi-execute-card:
Run a full cycle of roles below.

## Three roles

| Role | It does | Don't do it |
|------|--------|-----------|
| **0. Chief executive** | one-card → `running`; live-field; state JSON; transmits to the researcher | fails job, code-free |
| **1. Investigator** | kick-off job (through project-skilful/script); watch; `[x]` in §3; calls up Debagger; `done` | Does not change someone else's code without the explicit approval of the person |
| **2. Debagger** | triage den / sysmon; recommendation `state.debugger` | **do not** edit files and **do not** restart job |

playbooks: [agents/manager.en.md](agents/manager.en.md),
[agents/researcher.en.md](agents/researcher.en.md),
[agents/debugger.en.md](agents/debugger.en.md).

## Cadence (default)

| Whoa | How often? | Why? |
|-----|-----------|-------|
| Chief executive | **once** beginning | card, live, state |
| Investigator (watch) | **1 mine × 20**, later **every 20 mine** | pulse job, `live_note`, debugger |
| Debagger | **every 10 mine** + right off | planned triage |
| Debagger | **call-on** Investigator | early mistake, don't wait 10 mine |
| sysmon (agent) | if possible **~60 with** | GPU/RAM/disk medium-like |

Specific `*.sh` / path-find project-specific If he's not here —
The researcher is still leading cadence manually (timer IDE / loop skill) and
Update the monitor in the monitor through `live_note` report-cap.

## Fast start

```text
User: «Conduct a system study on the card <id>»

Chief executive:
  1. Find a card → backlog → running (koi-execute-card)
  2. Live-field + state/<project>-<card>.json
  3. Respond to the person and pass on to the researcher

Investigator:
  1. Connect project-launcher (if) localization
  2. Watch by cadence; malfunctioning → call up Debagger
  3. Read state.debugger.pending_recommendation; repair / restart
  4. [x] subtasks; report; running → done; koi-done-research
```

## Card monitor: summary, images and links (necessarily)

**The agent writes strictly to the monitor, not to the body of the report.**
Connection attempts, errors SSH, Selection of servers and resources, waiting for the queue,
ID statuses job, teams, restarts, debugging, approvals and results
Critics' checks -- a working chronicle `live_note`, detail —
journal `live_log`; Don't add sections to the report «Launch lockdown»,
«Checking the emergency entrance» and similar diary entries, even in the appendix.
Precise ID job and keep the check time in live-same card;
Registry requirements and launch receipts remain.

Leave the production in the report, checklist §3, main results and conclusions,
answerable **card-goal**. Include the technical fact only if not
it cannot understand the protocol, the reliability of the result or the limitation of the output.
For example, memory and speed – results for efficiency cards;
for the model quality card selection GPU diagnostics SSH go to the monitor.
If there is no measurement, it is enough «Results on the main metric have not yet been received»;
If necessary, briefly indicate which conclusion is not yet possible
and attempts to eliminate the blocker describe in the monitor, do not unfold them in the report.
Before each save, check each new paragraph for the connection for the purpose of the card.

Show me the current workflow **cardboard**: brief,
Intermediate graphics and pictures, links to available materials and applications.
Do not write a summary in the visible text of the Kanban card (`desc` / «Conclusion»): stays there
summary of the task or the outcome of **koi-prose-style**. The checklist of sub-tasks is still
lead in §3 report **koi-execute-card**.

The monitor reads the service live-Report field: This is a monitor channel, not a monitor
The results section. Don't duplicate their contents in the body of the report
**beginning of the report**, off-site description cards (paths from the root of the project with code):

```text
live_log: projectcode/runs/live/train.log
metrics_dir: projectcode/runs/plots
live_note: Checked out <date, time, time zone>. Completed: <briefly>. Now: <subtask>. Blockers: <what interferes with «no»>.
live_sysmon: projectcode/runs/live/sysmon.log
compute_cost: wall_h=…; gpu_h=…; n_gpus=…; until=…; source=measured
```

If description There are old ones live-fields, put them in the report cap
and remove duplicates: outdated value should not overlap the current summary.

### Brief summary

The researcher updates `live_note` every watch and immediately after completion
subtasks, changing the current subtask, appearing or removing the blocker, changes
status job. One compact line: what has already been done, what is being done now,
What are the blockers? (if not, clearly «no»), Check time, don't replace the report
Some metrics, some log tail, some reference / access
Write it; do not give the expected result as the result received.

### Intermediate graphs and pictures

**Prior to transferring the task to the Researcher, the Manager (organizer) must choose
graph** and write down the plan in §3 For every report
Specify: which issue it helps to track, metrics and axes, data source,
path to image file in `metrics_dir`, When to update and whether it is necessary
Choose by task: dynamics of the main metric, comparison
with the basic method, diagnostics of failures or examples of the quality of the result.
Transmit this plan to the researcher as part of the assignment.

Make sure you put them on **along the way**, Don't put off until the final
Save the actual intermediate metrics, sample results
catalogue `metrics_dir` Update when new data emerges.
One path to an empty catalog isn't enough remote-run synchronize
disc images available ResearchOS. If the data for the graph is not yet available,
Point this out in the summary and add an accessible substantive visualization of the current
stage; don't draw fictional results. Make sure the images are displayed
section «Schedules» monitor.

The researcher builds selected graphs **picture** (for example PNG),
with the names, signatures of the axes and units of measurement; updates them when appearing
new measurements and monitor availability. Logs, tables and reference
You don't have to use an external dashboard to replace pictures,
state the reason in `live_note`; Don't give an old picture for fresh data.

**Before closing the card, include the most important charts in the report**: those on which
based on the answer to the research question, a comparison with the basic method,
and significant negative results and failures affecting the response
Leave the infrastructure diagnostics on the monitor, save the final ones
Images in the permanent artifacts of the report (for example `assets/`) And build them in
through `![signature](relative-path)`, renewal live-catalogue
The completed report did not change. Next, indicate the source of the data and the measurement coverage;
First show the result, then output it `done` check in,
The images are actually opened from the report.

### References to materials and annexes

If there is HTML-report, dashboard, locally deployed application or other
available material on the task, be sure to add its name to the monitor
full URL. In the current UI The links can be shown in the same line
`live_note`, for example: `References: Dashboard — http://127.0.0.1:8765/`.
Save relevant links when you update the summary HTML point out
available viewing address, for the application - the actual address with the port
and the desired route; check availability if the address is only available through
The tunnel or service is stopped, clearly mark it nearby,
report-off live-field state-The file does not replace the link in the monitor.

While the card is in `running`, UI read these fields and paths (🔍 method-map).
After setting up and significant updates, check that the monitor shows fresh
summary, images and available links of this card.
`compute_cost:` — optionally; at the finish line job fill in wall/GPU-h (see **koi-execute-card**).

## State-file

Recommended path (near project-skilfully `.run/` draft):

`state/<project_id>-<card_id>.json`

Minimum fields:

```json
{
  "project_id": "<id>",
  "card_id": "<id>",
  "training_status": "running",
  "researcher_watch": {
    "phase": "warmup",
    "tick": 0,
    "last_check": null,
    "last_summary": null
  },
  "debugger": {
    "last_check": null,
    "pending_recommendation": null
  }
}
```

Debagger writes a recommendation in `debugger.pending_recommendation`; Investigator
on watch reads, applies, or escalates to a person, then resets pending.

## Links to other Skills

- **koi-execute-card** — kanban / §3 / report / done
- **koi-report-review** — quality of the report in the stages of production and results
- **koi-done-research** — afterward `done`
- **koi-project-sync** — after significant changes
- Project-specific (example): **verl-experiment-run** — script remote/sysmon/debugger loops for verl

## Forbidden

- Put two cards in one autoresearch-run
- Debagger to edit the code or restart job
- Leader to launch training
- Close down `done` open-ended §3 plainly open/denial
