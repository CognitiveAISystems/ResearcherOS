---
name: koi-cryri-jobs
description: Manage Cryri and MLSpace jobs across projects. Required for submission, status and log checks, GPU monitoring, stopping and deletion.
---

# Cryri Jobs

Follow workspace and project `AGENTS.md` and use `ponytail` for code.


For every run follow [the journal procedure](../koi-execute-card/SKILL.en.md#card-report-and-run-journal). Keep technical history in the run journal, current status in Monitor and scientific results in the card report.

## Registry and ownership

Before any operation read `tree/cryri-jobs.json` under `/Users/zoya/projects/research/ReseachOS`.
Generate `tree/cryri-jobs.md` with `scripts/registry.py`. Never edit the view separately.
Keep the registry and project cards in sync. Record the name, exact service ID or tag,
submission comment, project, card, purpose, status, GPU count, submission and check times,
ownership evidence, logs and telemetry paths. Never store secrets.

For a model router keep `router_endpoint` (OpenAI-compatible base_url including `/v1`),
`model`, `local_endpoint`, `tunnel_command` and `connection_note` (Tailscale or SSH needs)
current as addresses or pool members change. Keep the model address in `endpoint`.
List authentication requirements and where to find the key, never its value.
The registry script renders connection instructions below the table.

Being visible in `cryri jobs` or accessible over SSH does not prove ownership.
Match the full ID, submission receipt, name and comment. Require `volovikova` in
**both name and comment**. In `cloud.description` these are the portions before and
after `; comment:`. The generated `lm-mpi-job-UUID` is only a technical ID.
Mark unavailable fields unknown. Never import unverified or third-party jobs.
Backfill confirmed legacy runs only from real receipts and label missing monitoring.

## Submission

1. Find the project and existing card under `tree/<project>/koi-structure/`.
   Avoid duplicates. Follow koi-execute-card. Keep the card running while jobs are pending or running.
2. Estimate weights, precision, KV cache and context length or training memory, batch,
   replicas, headroom and memory per GPU. Record estimates and resources on the card and receipt.
   **Obtain explicit approval of purpose and resources before submission** if memory use
   may be small, a smaller GPU or CPU could suffice, or estimates are uncertain.
   High utilization and a general request to run an experiment are insufficient.
3. Check both fields for `volovikova` before submitting through the tested project wrapper.
4. Never limit pending time or cancel and recreate jobs because they are waiting.
   A network timeout is separate. Never silently add a runtime limit.
5. When possible wrap the command in `scripts/gpu_telemetry.py run` inside the GPU
   container. Ensure the script is accessible there. Sample utilization, used/total
   memory and UUID per GPU via `nvidia-smi` every 60 seconds. Emit
   `CRYRI_GPU_SAMPLE {json}` to stdout for `cryri logs` and persistent shared JSONL.
   Never substitute queue length or KV cache occupancy. Record any monitoring gap and reason.
6. Immediately record the exact ID, actual pending/running status, name, comment,
   resources and paths in the registry and the run journal of that card. If submission is
   uncertain retain the receipt and check the service list before any retry.
7. Use `automation_update` to maintain one 20-minute heartbeat for pending jobs and
   cancel_requested entries. Update the registry and cards each time. Announce transitions
   to running with ID and project. Stay silent on unchanged state. End when neither
   state remains. Waiting never expires. An access failure does not imply job failure.
8. Reuse a single 5-hour GPU monitoring heartbeat. It reads the service and logs and
   updates reports only. It must never submit or delete jobs.

## Inspection and monitoring

Verify SSH aliases first. If `cryri-jobs` is missing use the workspace AGENTS.md
address and key. Run in a login shell (`bash -lc`) for GWAPI_ADDR/KEY.
Never print environment variables, keys or router.env. Verified commands include
`/home/jovyan/miniconda3/bin/cryri jobs --region SR006 -n 0`,
`status FULL_JOB_ID --region SR006` and `logs FULL_JOB_ID --region SR006 --raw`.

For “our jobs” show only confirmed entries. Establish ownership before any other operation.
On changes record the status and check time in both registry and card. Terminal states
are completed, failed and cancelled. If unavailable retain the last verified state
and record the error and time. After a successful kill keep cancel_requested until
confirmed. Disappearance plus a successful kill receipt proves cancellation.
Disappearance alone is insufficient.

Every **5 hours** for running jobs:

- Copy the persistent JSONL from the recorded GPU container path into
  `tree/cryri-jobs/telemetry/<job-id>.jsonl`. Never use CPU Jupyter measurements.
- Run `gpu_telemetry.py report` with the expected GPU count. Save PNG and JSON for the
  last five hours to `tree/cryri-jobs/reports/<job-id>/`. Plot utilization (%) and
  memory (GiB) separately per GPU.
- Alert for time-averaged utilization **below 20% on any GPU**. Require at least
  80% coverage of the five-hour window, recent measurements and the expected GPU
  count. Never treat missing samples as zero. Report ID, project/card, purpose,
  GPU, average utilization and memory, coverage and PNG even if memory use is high.
- Mark insufficient evidence as “no data”, never “idle”. A chart without samples
  must say “no data” and have no zero line. Avoid repeated legacy monitoring alerts.
  Do not restart such jobs for instrumentation without a separate request.
- Stay silent on unchanged normal operation. Consult the last registry notification.
  Notify on significant change, deterioration, new issues, completion or required action.
  Never promise continuous monitoring from one sample. Local heartbeats require
  the computer and application to be running.

## Stopping or deleting

1. Check the registry, exact ID and live status. Verify project, card, process/model,
   GPU count and dependencies including routers and clients.
2. Obtain the five-hour chart and summary. Explicitly note missing data. Missing
   measurements do not establish that a job is unnecessary.
3. Summarize name, ID, purpose, project/card, state, GPUs, memory, utilization,
   dependencies and what will stop. Ask “Do you confirm stopping <exact IDs>?”
   **Wait for separate confirmation after this summary, even for a direct deletion
   request.** Only listed IDs are covered. Automated monitoring never deletes jobs.
4. After approval remove the server from routing and stop discovery and registration
   for the replica. Wait for zero active requests. Verify the remaining server.
   Use `cryri kill` only on approved IDs. Follow project dependency rules and leave
   unrelated servers alone.
5. Immediately record cancellation and receipt. Maintain the 20-minute heartbeat until
   terminal status. Update registry, card monitor and run journal with outcome, reason and
   artifacts. Retain history. Never mark done while another job on this card is active.

## Helpers

```bash
# Add a record or update existing fields ID; refresh.
python3 scripts/registry.py upsert --record /path/to/receipt.json
python3 scripts/registry.py render

# Inside GPU-Container: Memory and loading in stdout permanent JSONL.
python3 gpu_telemetry.py run --run-name volovikova-project-card \
  --output /shared/runs/volovikova-project-card/gpu.jsonl -- python train.py

# On the local computer after receiving JSONL.
python3 scripts/gpu_telemetry.py report --input /path/to/gpu.jsonl \
  --output-dir /path/to/report --expected-gpus 2 --threshold 20
```

Use registry.py only for verified entries with volovikova in both fields.
Consult the shared JSON for schema and examples. sample/run use the Python
standard library. report requires matplotlib.
