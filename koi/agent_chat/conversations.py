"""Durable UI conversations, independent of an agent's protocol session."""
from __future__ import annotations

import hashlib
import json
import os
import threading
from datetime import datetime, timezone
from uuid import uuid4
from koi.adapters.workspace import get_workspace
from koi.adapters import agent_chat_queue as queue

PATH = get_workspace().run_dir / "agent-conversations.json"
LOCK = threading.RLock()


def legacy_id(item):
    scope = [item["project_id"], item.get("board_id"), item.get("card_id")]
    return "legacy-" + hashlib.sha256(json.dumps(scope).encode()).hexdigest()[:20]


def item_conversation(item):
    return item.get("conversation_id") or legacy_id(item)


def _load():
    if not PATH.exists():
        return []
    return json.loads(PATH.read_text(encoding="utf-8"))


def _save(rows):
    PATH.parent.mkdir(parents=True, exist_ok=True)
    temp = PATH.with_suffix(".tmp")
    temp.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, PATH)


def ensure_git_chats(project_ids):
    title = "GIT синхронизация"
    with LOCK:
        rows = _load()
        known = {r["project_id"]: r for r in rows if r.get("kind") == "git_sync"}
        changed = False
        for project_id in project_ids:
            row = known.get(project_id)
            if row is None:
                row = dict(id="chat-" + uuid4().hex, project_id=project_id, board_id=None,
                           card_id=None, kind="git_sync", read_through="", backend=None,
                           created_at=datetime.now(timezone.utc).isoformat())
                rows.append(row)
            if row.get("title") != title:
                row["title"] = title
                changed = True
        if changed:
            _save(rows)


def _visible_messages():
    # Keep prior Git reviews in the audit history, but expose a single live summary.
    items = queue._load()
    latest = {}
    for item in items:
        if item.get("purpose") == "git_notice":
            cid = item_conversation(item)
            if cid not in latest or item["enqueued_at"] > latest[cid]["enqueued_at"]:
                latest[cid] = item
    return [item for item in items if item.get("purpose") != "git_notice"
            or latest[item_conversation(item)] is item]


def list_conversations(project_id=None, board_id=None, card_id=None, *, active_only=False):
    with LOCK:
        stored = _load()
        rows = {r["id"]: {**r, "pending": False, "agent_active": False,
                          "last_message_preview": "", "last_message_role": "user"} for r in stored}
        explicit_paths = {r["id"] for r in stored if "knowledge_paths" in r}
        answer_times = {}
        preview_times = {}
        messages = sorted(_visible_messages(), key=lambda i: i["enqueued_at"])
        for item in messages:
            cid = item_conversation(item)
            if cid not in rows:
                rows[cid] = {"id": cid, "project_id": item["project_id"],
                    "board_id": item.get("board_id"), "card_id": item.get("card_id"),
                    "title": item["question"][:80], "created_at": item["enqueued_at"],
                    "backend": item.get("cli_agent")}
            # Older report editors saved card coordinates and the open report with the turn.
            if (not rows[cid].get("kind") and rows[cid].get("card_id") and item.get("report_markdown")
                    and (rows[cid].get("board_id"), rows[cid]["card_id"]) == (item.get("board_id"), item.get("card_id"))):
                rows[cid]["kind"] = "report"
            # Earlier knowledge turns carried their context in a message suffix.
            marker = "\n\nКонтекст: база знаний проекта (knowledge/ и research.json)."
            if marker in item["question"] and not rows[cid].get("board_id") and rows[cid].get("kind") in (None, "knowledge"):
                rows[cid]["kind"] = "knowledge"
                if cid not in explicit_paths:
                    paths = rows[cid].setdefault("knowledge_paths", [])
                    for line in item["question"].rsplit(marker, 1)[1].splitlines():
                        if line.startswith("Файл: ") and line[6:] not in paths:
                            paths.append(line[6:])
            timestamp = item.get("answered_at") or item["enqueued_at"]
            if timestamp >= preview_times.get(cid, ""):
                preview_times[cid] = timestamp
                answer = item.get("answer") if item["status"] == "answered" else None
                rows[cid].update(updated_at=timestamp,
                    last_message_preview=" ".join((answer or item["question"]).split())[:240],
                    last_message_role="assistant" if answer else "user")
            rows[cid]["pending"] = rows[cid].get("pending", False) or item["status"] != "answered"
            rows[cid]["agent_active"] = rows[cid].get("agent_active", False) or queue.agent_active(item)
            if item["status"] == "answered" and item.get("answered_at") and not (
                item.get("purpose") == "git_notice" and (item.get("git_notice_version") or 0) < 3
            ):
                answer_times.setdefault(cid, []).append(item["answered_at"])
                if item["answered_at"] > rows[cid].get("latest_answer_at", ""):
                    rows[cid].update(latest_answer_at=item["answered_at"], latest_answer_id=item["id"])
        # Establish a baseline once, so installing unread tracking does not light up old history.
        migrated = False
        for row in rows.values():
            if "read_through" not in row:
                saved = next((r for r in stored if r["id"] == row["id"]), None)
                if saved is None:
                    saved = {k: v for k, v in row.items() if k not in ("pending", "agent_active", "latest_answer_at", "latest_answer_id", "last_message_preview", "last_message_role")}
                    stored.append(saved)
                row["read_through"] = saved["read_through"] = row.get("latest_answer_at", "")
                migrated = True
            row["unread"] = row.get("latest_answer_at", "") > row["read_through"]
            row["unread_count"] = sum(timestamp > row["read_through"] for timestamp in answer_times.get(row["id"], []))
        if migrated:
            _save(stored)
        result = sorted((r for r in rows.values()
            if (project_id is None or r["project_id"] == project_id)
            and (board_id is None or r.get("board_id") == board_id)
            and (card_id is None or r.get("card_id") == card_id)),
            key=lambda r: r.get("updated_at", r["created_at"]), reverse=True)
    return _active_chats(result, messages) if active_only else result


def _active_chats(rows, messages):
    from koi.agent_chat import acp_client, approvals, workflows
    from koi.agent_chat.interrupt import live_for

    pending = {row["id"]: row for row in rows if row["pending"] and not row.get("archived")}
    active = {}
    for item in messages:
        cid = item_conversation(item)
        if cid not in pending or item["status"] == "answered":
            continue
        session = acp_client.snapshot(cid)
        if session and session["item_id"] != item["id"]:
            continue
        consent = approvals.snapshot(cid)
        waiting = bool((consent and consent["item_id"] == item["id"]) or (session or {}).get("permission"))
        if not waiting and not session and item["status"] != "processing":
            continue
        progress = session or live_for(item)
        if (not progress and not waiting) or (progress or {}).get("cancelled"):
            continue
        active[cid] = dict(pending[cid], active_id=item["id"], waiting=waiting,
                           preview=((progress or {}).get("text") or item["question"])[:240])
    cycles = workflows.active_by_chat()
    for row in rows:
        cid = row["id"]
        flow = cycles.get(cid)
        if not flow or row.get("archived"):
            continue
        chat = active.setdefault(cid, dict(row, active_id=flow["item"], preview=flow["plan"]["title"]))
        chat["cycle"] = flow["state"]
        chat["waiting"] = chat.get("waiting", False) or any(
            node["state"] in ("approval", "question") for node in flow["nodes"].values())
    return [active[row["id"]] for row in rows if row["id"] in active]


def find(cid):
    return next((r for r in list_conversations() if r["id"] == cid), None)


def create(project_id=None, board_id=None, card_id=None, title="Новый чат", backend=None,
           *, program_id=None, focus_project_id=None, kind=None, document_path=None, paper_slug=None, review_id=None):
    with LOCK:
        rows = _load()
        row = {"id": "chat-" + uuid4().hex, "project_id": project_id,
               "board_id": board_id, "card_id": card_id, "title": title[:80],
               "backend": backend, "created_at": datetime.now(timezone.utc).isoformat(), "read_through": ""}
        if kind:
            row["kind"] = kind
        if kind == "knowledge":
            row["knowledge_paths"] = [document_path] if document_path else []
        if review_id:
            row["review_id"] = review_id
        if kind == "paper":
            row["paper_slug"] = paper_slug
        if program_id:
            row.update(program_id=program_id, focus_project_id=focus_project_id)
        rows.append(row)
        _save(rows)
        return row


def move_document_chats(project_id, old_path, new_path):
    with LOCK:
        affected = {row["id"]: [new_path if path == old_path else path
                                for path in row["knowledge_paths"] if path != old_path or new_path]
                    for row in list_conversations(project_id)
                    if old_path in row.get("knowledge_paths", [])}
        if affected:
            rows = _load()
            for row in rows:
                if row["id"] in affected:
                    row.update(kind="knowledge", knowledge_paths=affected[row["id"]],
                               document_removed=not affected[row["id"]])
            _save(rows)


def update(cid, **fields):
    with LOCK:
        rows = _load()
        row = next((r for r in rows if r["id"] == cid), None)
        if row is None:
            row = find(cid)
            if row is None:
                raise KeyError(cid)
            rows.append(row)
        row.update(fields)
        _save(rows)


def messages(cid):
    return sorted((i for i in _visible_messages() if item_conversation(i) == cid),
                  key=lambda i: i["enqueued_at"], reverse=True)


@queue._locked
def mark_read(cid, answer_id):
    """Acknowledge only the answer actually displayed, never a later concurrent reply."""
    with LOCK:
        row = find(cid)
        if row is None:
            raise KeyError(cid)
        answer = next((i for i in messages(cid) if i["id"] == answer_id and i["status"] == "answered"), None)
        if not answer or not answer.get("answered_at"):
            raise ValueError("Answer not found in this chat")
        update(cid, read_through=max(row.get("read_through", ""), answer["answered_at"]))
        return find(cid)


@queue._locked
def delete(cid):
    """Delete one idle conversation and its queue history, including legacy chats."""
    with LOCK:
        if find(cid) is None:
            raise KeyError(cid)
        items = queue._load()
        history = [item for item in items if item_conversation(item) == cid]
        if any(item.get("status") != "answered" for item in history):
            raise ValueError("Дождитесь завершения ответа перед удалением чата")
        queue._save([item for item in items if item_conversation(item) != cid])
        _save([row for row in _load() if row["id"] != cid])
        for item in history:
            queue.delete_attachments(item)
        return [item["id"] for item in history]
