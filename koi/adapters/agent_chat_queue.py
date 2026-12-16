"""Queue of user questions from ResearchOS UI — for Cursor agent."""

from __future__ import annotations

from copy import deepcopy
import json
import os
import re
import shutil
import threading
from functools import lru_cache, wraps

_QUEUE_LOCK = threading.RLock()

def _locked(fn):
    @wraps(fn)
    def call(*args, **kwargs):
        with _QUEUE_LOCK:
            return fn(*args, **kwargs)
    return call
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional, TypedDict
from uuid import uuid4

from koi.adapters.agent_process import pid_alive
from koi.adapters.workspace import get_workspace

_ws = get_workspace()
QUEUE_PATH = _ws.run_dir / "agent-chat-queue.json"
MAX_ITEMS_PER_PROJECT = 50

AgentChatStatus = Literal["pending", "processing", "answered"]
AnswerKind = Literal["normal", "warning"]


class AgentChatItem(TypedDict, total=False):
    id: str
    project_id: Optional[str]
    question: str
    enqueued_at: str
    research_scope: Optional[str]
    method_id: Optional[str]
    node_id: Optional[str]
    status: AgentChatStatus
    answer: Optional[str]
    processing_at: Optional[str]
    processing_pid: Optional[int]
    answered_at: Optional[str]
    answer_kind: Optional[AnswerKind]
    purpose: str
    board_id: Optional[str]
    card_id: Optional[str]
    report_markdown: str
    proposal: Optional[dict[str, str]]
    review_passed: bool
    trusted_opencode: bool
    cli_agent: Optional[str]
    cli_model: Optional[str]
    language: str
    conversation_id: Optional[str]
    paper_slug: Optional[str]
    context_suggestions: Optional[dict]
    scope_warning: str
    card_links: list[dict]
    git_selection: Optional[list[str]]
    git_snapshot: Optional[str]
    git_notice_version: Optional[int]
    attachments: list[str]


def _attachment_dir(item_id: str) -> Path:
    return QUEUE_PATH.parent / "chat-attachments" / item_id


def _attachment_filename(index: int, name: str) -> str:
    suffix = Path(name).suffix
    return str(index) + (suffix.lower() if re.fullmatch(r"\.[a-zA-Z0-9]{1,16}", suffix) else "")


def attachment_context(item: AgentChatItem) -> list[dict[str, str]]:
    return [
        {"name": name, "path": str((_attachment_dir(item["id"]) / _attachment_filename(index, name)).absolute())}
        for index, name in enumerate(item.get("attachments", []))
    ]


def delete_attachments(item: AgentChatItem) -> None:
    if item.get("attachments"):
        shutil.rmtree(_attachment_dir(item["id"]), ignore_errors=True)


_READ_LOCK = threading.Lock()


@lru_cache(maxsize=1)
def _read_queue(path: Path, version: tuple[int, ...]) -> list[AgentChatItem]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return [_normalize(item) for item in data if _valid_item(item)] if isinstance(data, list) else []


def _load() -> list[AgentChatItem]:
    try:
        with _READ_LOCK:
            stat = QUEUE_PATH.stat()
            version = (stat.st_ino, stat.st_mtime_ns, stat.st_ctime_ns, stat.st_size)
            items = _read_queue(QUEUE_PATH, version)
        # Writers edit nested fields before saving. Keep the cached snapshot private.
        return deepcopy(items)
    except (json.JSONDecodeError, OSError):
        return []


def _save(items: list[AgentChatItem]) -> None:
    QUEUE_PATH.parent.mkdir(parents=True, exist_ok=True)
    temp = QUEUE_PATH.with_suffix(".tmp")
    temp.write_text(
        json.dumps(items, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    os.replace(temp, QUEUE_PATH)


def _normalize(item: dict) -> AgentChatItem:
    out: AgentChatItem = {
        "id": str(item["id"]),
        "project_id": str(item["project_id"]) if item["project_id"] is not None else None,
        "language": "en" if item.get("language") == "en" else "ru",
        "question": str(item["question"]),
        "enqueued_at": str(item["enqueued_at"]),
        "research_scope": item.get("research_scope") or None,
        "method_id": item.get("method_id") or None,
        "node_id": item.get("node_id") or None,
        "status": item.get("status") or "pending",
        "answer": item.get("answer") or None,
        "scope_warning": item.get("scope_warning", ""),
        "processing_at": item.get("processing_at") or None,
        "processing_pid": item.get("processing_pid"),
        "answered_at": item.get("answered_at") or None,
        "answer_kind": item.get("answer_kind") or None,
        "purpose": item.get("purpose", "agent"),
        "board_id": item.get("board_id"),
        "card_id": item.get("card_id"),
        "report_markdown": item.get("report_markdown", ""),
        "proposal": item.get("proposal"),
        "review_passed": bool(item.get("review_passed", False)),
        "conversation_id": item.get("conversation_id"),
        "paper_slug": item.get("paper_slug"),
        "context_suggestions": item.get("context_suggestions"),
        "card_links": item.get("card_links", []),
        "git_selection": item.get("git_selection"),
        "git_snapshot": item.get("git_snapshot"),
        "git_notice_version": item.get("git_notice_version"),
    }
    cli_agent = item.get("cli_agent") or None
    if item.get("attachments"):
        out["attachments"] = item["attachments"]
    if cli_agent:
        out["cli_agent"] = str(cli_agent)
        if cli_agent == "opencode" and item.get("trusted_opencode") is True:
            out["trusted_opencode"] = True
        if cli_agent == "codex":
            out.update({k: item[k] for k in ("codex_profile", "codex_effort") if item.get(k)})
        if item.get("cli_model"):
            out["cli_model"] = str(item["cli_model"])
    if out["status"] == "answered" and not out.get("answer"):
        out["status"] = "pending"
        out["answered_at"] = None
    return out


def _valid_item(item: object) -> bool:
    if not isinstance(item, dict):
        return False
    return all(
        isinstance(item.get(k), str) and item[k]
        for k in ("id", "question", "enqueued_at")
    ) and (isinstance(item.get("project_id"), str) and bool(item["project_id"])
           or item.get("project_id") is None and bool(item.get("conversation_id")))


def _prune_project(items: list[AgentChatItem], project_id: str) -> list[AgentChatItem]:
    # Interviews are durable card history, not disposable Q&A entries.
    card_items = [i for i in items if i["project_id"] == project_id and (i.get("card_id") or i.get("conversation_id"))]
    project_items = [i for i in items if i["project_id"] == project_id and not (i.get("card_id") or i.get("conversation_id"))]
    other = [i for i in items if i["project_id"] != project_id]
    if len(project_items) <= MAX_ITEMS_PER_PROJECT:
        return other + card_items + project_items
    project_items.sort(key=lambda i: i.get("answered_at") or i["enqueued_at"])
    return other + card_items + project_items[-MAX_ITEMS_PER_PROJECT:]


@_locked
def enqueue_question(
    project_id: str | None,
    question: str,
    *,
    research_scope: Optional[str] = None,
    method_id: Optional[str] = None,
    node_id: Optional[str] = None,
    purpose: str = "agent",
    board_id: Optional[str] = None,
    card_id: Optional[str] = None,
    report_markdown: str = "",
    cli_agent: Optional[str] = None,
    trusted_opencode: bool = False,
    cli_model: Optional[str] = None,
    codex_profile: Optional[str] = None,
    codex_effort: Optional[str] = None,
    language: str = "ru",
    conversation_id: Optional[str] = None,
    paper_slug: Optional[str] = None,
    git_selection: Optional[list[str]] = None,
    git_snapshot: Optional[str] = None,
    git_notice_version: Optional[int] = None,
    owned_by_current_worker: bool = False,
    attachments: list[tuple[str, bytes]] | None = None,
) -> AgentChatItem:
    text = question.strip()
    if not text:
        raise ValueError("Question is empty")
    items = _load()
    item: AgentChatItem = {
        "id": f"aq-{uuid4().hex[:10]}",
        "project_id": project_id,
        "conversation_id": conversation_id,
        "paper_slug": paper_slug,
        "git_selection": git_selection,
        "git_snapshot": git_snapshot,
        "git_notice_version": git_notice_version,
        "language": language,
        "question": text,
        "purpose": purpose,
        "board_id": board_id,
        "card_id": card_id,
        "report_markdown": report_markdown,
        "enqueued_at": datetime.now(timezone.utc).isoformat(),
        "research_scope": research_scope,
        "method_id": method_id or None,
        "node_id": node_id or None,
        "status": "pending",
        "answer": None,
        "processing_at": None,
        "answered_at": None,
        "answer_kind": None,
    }
    if cli_agent:
        item["cli_agent"] = cli_agent
        if cli_agent == "opencode" and trusted_opencode is True:
            item["trusted_opencode"] = True
        if cli_agent == "codex":
            if codex_profile:
                item["codex_profile"] = codex_profile
            if codex_effort:
                item["codex_effort"] = codex_effort
        if cli_model:
            item["cli_model"] = cli_model
    if owned_by_current_worker:
        item.update(status="processing", processing_at=item["enqueued_at"], processing_pid=os.getpid())
    items.append(item)
    items = _prune_project(items, project_id)
    if attachments:
        if not conversation_id or len(attachments) > 5 or sum(len(content) for _, content in attachments) > 10 * 1024 * 1024:
            raise ValueError("В одном сообщении можно отправить до 5 файлов общим размером до 10 МБ.")
        if any(not name.strip() or any(ord(char) < 32 for char in name) for name, _ in attachments):
            raise ValueError("Недопустимое имя файла.")
        item["attachments"] = [name for name, _ in attachments]
        directory = _attachment_dir(item["id"])
        directory.mkdir(mode=0o700, parents=True)
        try:
            for index, (name, content) in enumerate(attachments):
                (directory / _attachment_filename(index, name)).write_bytes(content)
            _save(items)
        except BaseException:
            delete_attachments(item)
            raise
    else:
        _save(items)
    return item


def list_pending() -> list[AgentChatItem]:
    return [i for i in _load() if i.get("status", "pending") == "pending"]


def list_for_project(project_id: str, *, limit: int = 30, board_id: str | None = None, card_id: str | None = None) -> list[AgentChatItem]:
    items = [i for i in _load() if i["project_id"] == project_id]
    if card_id is not None:
        items = [i for i in items if i.get("board_id") == board_id and i.get("card_id") == card_id]
    items.sort(key=lambda i: i["enqueued_at"], reverse=True)
    return items[:limit]


def find_item(item_id: str) -> Optional[AgentChatItem]:
    return next((i for i in _load() if i["id"] == item_id), None)


@_locked
def mark_processing(item_id: str) -> AgentChatItem:
    items = _load()
    for item in items:
        if item["id"] != item_id:
            continue
        status = item.get("status") or "pending"
        if status == "answered":
            return item
        if status != "processing":
            item["status"] = "processing"
            item["processing_at"] = datetime.now(timezone.utc).isoformat()
            _note_inbox(item_id, "Агент взял вопрос в работу.")
        item["processing_pid"] = os.getpid()
        _save(items)
        return item
    raise KeyError(f"Queue item not found: {item_id}")


@_locked
def clear_processing_pid(item_id: str) -> None:
    items = _load()
    for item in items:
        if item["id"] == item_id and item.get("processing_pid") == os.getpid():
            item.pop("processing_pid", None)
            _save(items)
            return


def agent_active(item: AgentChatItem) -> bool:
    pid = item.get("processing_pid")
    if item["status"] != "processing" or not isinstance(pid, int) or pid <= 0:
        return False
    return pid_alive(pid)


@_locked
def note_scope_denial(item_id: str, message: str) -> None:
    # Keep the host's decision even if the agent omits a failed tool call.
    items = _load()
    for item in items:
        if item["id"] == item_id and item["status"] != "answered":
            item["scope_warning"] = message
            _save(items)
            return


@_locked
def submit_answer(
    item_id: str,
    answer: str,
    *,
    answer_kind: AnswerKind = "normal",
    review_passed: bool = False,
) -> AgentChatItem:
    text = answer.strip()
    if not text:
        raise ValueError("Answer is empty")
    items = _load()
    for item in items:
        if item["id"] != item_id:
            continue
        item["status"] = "answered"
        if answer_kind == "normal":
            from koi.agent_chat.card_links import parse_reply as parse_card_links
            text, item["card_links"] = parse_card_links(text, item)
        if item["project_id"] is None and answer_kind == "normal":
            from koi.agent_chat.context_routing import parse_reply
            from koi.agent_chat.conversations import find
            chat = find(item.get("conversation_id")) or {}
            text, suggestions = parse_reply(text, program_id=chat.get("program_id"))
            item["context_suggestions"] = None if chat.get("context_suggestions_dismissed") else suggestions
        if item.get("purpose") in ("report_grill", "grill_me"):
            from koi.adapters.report_grill_reply import parse_reply
            item["review_passed"] = review_passed
            text, proposal = parse_reply(text)
            item["proposal"] = proposal if item["review_passed"] else None
        if warning := item.get("scope_warning"):
            if warning not in text:
                text = warning + "\n\n" + text
            answer_kind = "warning"
        item["answer"] = text
        item["answer_kind"] = answer_kind
        item["answered_at"] = datetime.now(timezone.utc).isoformat()
        _save(items)
        _note_inbox(item_id, "Ответ опубликован в чате.")
        return item
    raise KeyError(f"Queue item not found: {item_id}")


@_locked
def resolve_context_suggestions(item_id: str) -> None:
    items = _load()
    for item in items:
        if item["id"] == item_id and item.get("context_suggestions"):
            item["context_suggestions"]["resolved"] = True
            _save(items)
            return
    raise KeyError(item_id)


def _note_inbox(item_id: str, message: str) -> None:
    from koi.adapters.settings_store import get_agent_chat_mode
    if get_agent_chat_mode() != "cursor_inbox":
        return
    from koi.adapters.agent_chat_activity import record
    record(item_id, message)


@_locked
def dequeue(item_id: str) -> bool:
    """Remove item from the queue (used by DELETE /agent-chat/{id})."""
    items = _load()
    next_items = [i for i in items if i["id"] != item_id]
    if len(next_items) == len(items):
        return False
    _save(next_items)
    delete_attachments(next(i for i in items if i["id"] == item_id))
    return True
