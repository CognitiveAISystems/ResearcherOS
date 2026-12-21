from __future__ import annotations

from base64 import b64decode
from binascii import Error
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException

from api.schemas import (
    AgentChatAnswerBody,
    ConversationCreateBody,
    ConversationScopeBody,
    ConversationContextChoiceBody,
    ConversationReadBody,
    PermissionBody,
    AgentChatBody,
    MAX_CHAT_ATTACHMENT_BASE64,
    AgentChatSettingsBody,
    CursorApiKeyBody,
    InboxConfiguredBody,
)
from koi.adapters.agent_chat_queue import (
    dequeue as dequeue_agent_chat_item,
    enqueue_question,
    find_item,
    list_for_project,
    list_pending,
    submit_answer,
)
from koi.agent_chat.auto import try_auto_answer
from koi.agent_chat.activity import delete as delete_agent_chat_activity, read as read_agent_chat_activity, record as record_agent_activity
from koi.agent_chat import workflows
from koi.agent_chat.runner import process_item
from koi.agent_chat.settings import settings_snapshot
from koi.adapters.settings_store import is_cursor_inbox_agent_mode
from koi.agent_chat.inbox import (
    inbox_task_message,
    notify_chat_inbox_wake,
    set_inbox_configured,
)
from koi.agent_chat.worker import (
    cursor_sdk_available,
    ensure_agent_worker,
    stop_agent_worker,
    worker_running,
)
from koi.adapters.agent_backends import backend_status, cli_agents, cli_models
from koi.adapters.repository import load_project
from koi.adapters.settings_store import (
    AGENT_CHAT_MODES,
    get_agent_chat_mode,
    is_api_agent_mode,
    set_agent_chat_mode,
    set_cursor_api_key,
)

from koi.agent_chat import conversations
from koi.agent_chat import live
from koi.adapters.agent_chat_queue import _locked

router = APIRouter(tags=["agents"])


def _check_scope(project_id, board_id=None, card_id=None):
    if not project_id:
        if board_id or card_id:
            raise HTTPException(400, "Project required")
        return None
    project = load_project(project_id, sync_reports=False)
    if project is None:
        raise HTTPException(404, "Project not found")
    if card_id and not board_id:
        raise HTTPException(400, "Укажите доску и карточку вместе")
    if board_id:
        board = next((b for b in project.boards if b.id == board_id), None)
        if board is None or (card_id and not any(c.id == card_id for c in board.cards)):
            raise HTTPException(404, "Card not found")
    return project


@router.get("/agent-conversations")
def get_conversations(project_id: str | None = None, board_id: str | None = None, card_id: str | None = None, kind: Literal["knowledge", "paper", "literature_chat", "report", "canvas", "experiments"] | None = None, review_id: str | None = None, document_path: str | None = None, paper_slug: str | None = None, include_git: bool = False, active_only: bool = False):
    if (board_id or card_id) and not project_id:
        raise HTTPException(400, "Project required")
    if project_id:
        _check_scope(project_id, board_id, card_id)
    if not active_only and (include_git or (not board_id and not card_id)):
        from koi.adapters.project_mount import list_mounts
        conversations.ensure_git_chats(m.project_id for m in list_mounts()
                                       if not project_id or m.project_id == project_id)
    rows = conversations.list_conversations(project_id, board_id, card_id, active_only=active_only)
    if include_git and project_id and board_id:
        rows.extend(r for r in conversations.list_conversations(project_id, active_only=active_only) if r.get("kind") == "git_sync")
    return {"items": [row for row in rows
                      if (include_git and project_id and row.get("kind") == "git_sync") or (kind is None or row.get("kind") == kind or (kind == "literature_chat" and row.get("kind") == "literature"))
                      and (review_id is None or (row.get("review_id") or row.get("literature_run_id")) == review_id)
                      and (document_path is None or document_path in row.get("knowledge_paths", []))
                      and (paper_slug is None or row.get("paper_slug") == paper_slug)]}


@router.get("/projects/{project_id}/skills")
def get_project_skills(project_id: str, level: Literal["card", "method", "tree"]):
    _check_scope(project_id)
    from koi.agent_chat.project_skills import menu
    return menu(project_id, level)


@router.post("/agent-conversations")
def create_conversation(body: ConversationCreateBody):
    _check_scope(body.project_id, body.board_id, body.card_id)
    if body.document_path and body.kind != "knowledge":
        raise HTTPException(400, "Привязка документа доступна в базе знаний.")
    if body.review_id and body.kind != "literature_chat":
        raise HTTPException(400, "Обзор относится к литературе.")
    if body.kind == "report" and not (body.board_id and body.card_id):
        raise HTTPException(400, "Для отчёта требуется карточка.")
    if body.kind and body.kind != "report" and (not body.project_id or body.board_id or body.card_id or body.program_id):
        raise HTTPException(400, "Для этого чата требуется отдельный проект.")
    if bool(body.paper_slug) != (body.kind == "paper"):
        raise HTTPException(400, "Для чата статьи требуется идентификатор статьи.")
    if body.document_path:
        from api.routers.knowledge import _resolve_project_markdown_path
        _resolve_project_markdown_path(body.project_id, body.document_path)
    if body.review_id:
        from koi.literature.cluster_orch import load_literature_run
        if not load_literature_run(body.project_id, body.review_id):
            raise HTTPException(404, "Обзор не найден в этом дереве.")
    if body.kind == "paper":
        from koi.paper.catalog import get_paper_slot_dir
        if get_paper_slot_dir(body.project_id, body.paper_slug) is None:
            raise HTTPException(404, "Статья не найдена в этом дереве.")
    if body.program_id:
        from koi.agent_chat.context_routing import catalog, for_program
        ids = {p["project_id"] for p in for_program(catalog(), body.program_id)}
        if not ids or any(pid and pid not in ids for pid in (body.project_id, body.focus_project_id)):
            raise HTTPException(400, "Дерево не относится к выбранной программе")
    elif body.focus_project_id:
        raise HTTPException(400, "Для фильтра дерева укажите программу")
    if body.backend and not any(r["id"] == body.backend and r["available"] for r in cli_agents()):
        raise HTTPException(400, "Агент недоступен")
    return {"item": conversations.create(body.project_id, body.board_id, body.card_id, body.title, body.backend,
                                        program_id=body.program_id, focus_project_id=body.focus_project_id, kind=body.kind, document_path=body.document_path, paper_slug=body.paper_slug, review_id=body.review_id)}


def _conversation(cid):
    row = conversations.find(cid)
    if not row:
        raise HTTPException(404, "Chat not found")
    _check_scope(row["project_id"], row.get("board_id"), row.get("card_id"))
    return row


@router.get("/agent-conversations/{cid}")
def get_conversation(cid: str):
    from koi.agent_chat import research
    from koi.agent_chat import acp_client
    from koi.agent_chat import approvals
    from koi.agent_chat.interrupt import live_for, reclaim_dead_turns
    reclaim_dead_turns(conversation_id=cid)
    row = _conversation(cid)
    if row.get("kind") == "git_sync":
        from koi.agent_chat import git_changes
        mount = git_changes.get_mount(row["project_id"])
        if mount and mount.git_sync_branch:
            try:
                panel = row.get("git_panel") or {}
                if panel.get("version") != git_changes.PANEL_VERSION or panel.get("ignore_stamp") != git_changes.ignore_stamp(mount):
                    with git_changes.LOCK:
                        state = git_changes.snapshot(mount)
                        fields = dict(git_snapshot=state["token"], git_panel=state["panel"])
                        if row.get("git_snapshot") != state["token"]:
                            fields.update(git_proposal=None, git_actions=[], git_conflicts=None)
                        elif panel.get("version") == git_changes.PANEL_VERSION:
                            state["panel"]["plans"] = panel["plans"]
                        row.update(fields)
                        conversations.update(cid, **fields)
            except (RuntimeError, OSError, ValueError):
                row["git_error"] = "Не удалось проверить состояние Git."
        else:
            row["git_error"] = "Для дерева не настроена синхронизация Git."
    items = conversations.messages(cid)
    from koi.agent_chat.trusted import summary
    items = [{**item, "outside_changes": summary(item["id"])} if item.get("trusted_opencode") else item
             for item in items]
    active = next((i for i in items if i["status"] != "answered"), None)
    current_live = acp_client.snapshot(cid) or (live_for(active) if active else None)
    consent = approvals.snapshot(cid) if active else None
    if consent:
        current_live = {**(current_live or {}), **consent}
    return {"conversation": row, "items": items, "live": current_live,
            "participants": research.chat_participants(cid), "workflows": workflows.listing(cid)}


@router.get("/agent-conversations/{cid}/workflows/{wid}/{number}")
def workflow_history(cid: str, wid: str, number: int):
    _conversation(cid)
    try:
        return workflows.history(cid, wid, number)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.post("/agent-conversations/{cid}/workflows/{wid}")
def workflow_control(cid: str, wid: str, body: dict):
    _conversation(cid)
    try:
        return workflows.control(cid, wid, body.get("action"), body.get("number"), body.get("key", ""), body.get("minutes"))
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


def _check_workflows(cid):
    if any(f["state"] in ("active", "waiting", "paused", "draft") for f in workflows.listing(cid)):
        raise HTTPException(409, "Сначала остановите циклы и закройте черновики в этом чате.")


@router.get("/agent-conversations/{cid}/participants/{agent_id}")
def get_research_participant(cid: str, agent_id: str):
    from koi.agent_chat import research
    _conversation(cid)
    try:
        return {"events": research.chat_events(cid, agent_id)}
    except KeyError as exc:
        raise HTTPException(404, "Agent not found in this conversation") from exc


@router.delete("/agent-conversations/{cid}")
def delete_conversation(cid: str):
    if (conversations.find(cid) or {}).get("kind") == "git_sync":
        raise HTTPException(409, "Чат синхронизации закреплён за деревом.")
    _check_workflows(cid)
    try:
        item_ids = conversations.delete(cid)
    except KeyError:
        raise HTTPException(404, "Chat not found")
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    for item_id in item_ids:
        delete_agent_chat_activity(item_id)
        live.delete(item_id)
    return {"ok": True}


@router.post("/agent-conversations/{cid}/read")
def mark_conversation_read(cid: str, body: ConversationReadBody):
    _conversation(cid)
    try:
        return {"item": conversations.mark_read(cid, body.answer_id)}
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@router.patch("/agent-conversations/{cid}")
@_locked
def move_conversation(cid: str, body: ConversationScopeBody):
    _check_workflows(cid)
    row = _conversation(cid)
    if row.get("kind") in ("paper", "report", "knowledge", "literature_chat", "canvas", "experiments"):
        raise HTTPException(409, "Чат привязан к сущности этого дерева.")
    if row.get("kind") == "git_sync":
        raise HTTPException(409, "Чат изменений связан с Git этого дерева и не переносится.")
    _check_scope(body.project_id, body.board_id, body.card_id)
    if any(i["status"] != "answered" for i in conversations.messages(cid)):
        raise HTTPException(409, "Дождитесь завершения ответа перед переносом чата")
    program_id = row.get("program_id")
    if program_id:
        from koi.agent_chat.context_routing import catalog, for_program
        if body.project_id not in {p["project_id"] for p in for_program(catalog(), program_id)}:
            program_id = None
    conversations.update(cid, project_id=body.project_id, board_id=body.board_id, card_id=body.card_id,
                         program_id=program_id, focus_project_id=None,
                         acp_session_id=None, acp_backend=None)
    return {"item": conversations.find(cid)}


@router.post("/agent-conversations/{cid}/context-choice")
@_locked
def choose_conversation_context(cid: str, body: ConversationContextChoiceBody, background_tasks: BackgroundTasks):
    from koi.adapters.agent_chat_queue import resolve_context_suggestions
    row = _conversation(cid)
    item = find_item(body.item_id)
    suggestion = (item or {}).get("context_suggestions") or {}
    if not item or conversations.item_conversation(item) != cid:
        raise HTTPException(404, "Сообщение не найдено в этом чате")
    if row["project_id"] is not None or suggestion.get("resolved"):
        raise HTTPException(409, "Контекст чата уже выбран")
    if not suggestion.get("options"):
        raise HTTPException(400, "В сообщении нет вариантов контекста")
    if any(i["status"] != "answered" for i in conversations.messages(cid)):
        raise HTTPException(409, "Дождитесь завершения ответа перед выбором контекста")
    if body.option is None:
        conversations.update(cid, context_suggestions_dismissed=True)
    else:
        options = suggestion["options"]
        if body.option >= len(options):
            raise HTTPException(400, "Вариант контекста не найден")
        option = options[body.option]
        if row.get("program_id"):
            from koi.agent_chat.context_routing import catalog, for_program
            if option["project_id"] not in {p["project_id"] for p in for_program(catalog(), row["program_id"])}:
                raise HTTPException(400, "Дерево больше не относится к выбранной программе")
        scope = ConversationScopeBody(project_id=option["project_id"], board_id=option.get("board_id"))
        project = _check_scope(scope.project_id, scope.board_id)
        method_id = next((b.owner_node_id for b in project.boards if b.id == scope.board_id), None)
        move_conversation(cid, scope)
        if suggestion.get("awaiting_selection"):
            try:
                post_agent_chat(AgentChatBody(
                    **scope.model_dump(), conversation_id=cid, question=item["question"],
                    purpose=item.get("purpose", "agent"), cli_agent=row.get("backend"), cli_model=row.get("model"),
                    method_id=method_id, node_id=method_id,
                ), background_tasks)
            except Exception:
                conversations.update(cid, project_id=None, board_id=None, card_id=None,
                                     program_id=row.get("program_id"), focus_project_id=row.get("focus_project_id"))
                raise
    resolve_context_suggestions(item["id"])
    return {"item": conversations.find(cid)}


@router.get("/agent-conversations/{cid}/activity")
def get_conversation_activity(cid: str):
    _conversation(cid)
    return {"items": [{"id": i["id"], "question": i["question"], "events": read_agent_chat_activity(i["id"])} for i in conversations.messages(cid)]}


@router.post("/agent-conversations/{cid}/cancel")
def cancel_conversation(cid: str):
    # Stopping an existing local chat must work even after its card was removed.
    if not conversations.find(cid):
        raise HTTPException(404, "Chat not found")
    item = next((i for i in conversations.messages(cid) if i["status"] != "answered"), None)
    from koi.agent_chat import research
    from koi.agent_chat import acp_client
    acp_cancelled = acp_client.cancel(cid)
    research_cancelled = research.request_cancel(cid)
    return {"ok": (_cancel_turn(item) if item else False) or research_cancelled or acp_cancelled}


@_locked
def _cancel_turn(item):
    from koi.agent_chat.interrupt import turn_alive
    item = find_item(item["id"])
    if not item or item["status"] == "answered":
        return False
    live.request_cancel(item["id"])
    # Pending always; processing only when the runner/owner is already gone.
    if item["status"] == "pending" or not turn_alive(item):
        submit_answer(item["id"], "Остановлено пользователем.", answer_kind="warning")
    return True


@router.post("/agent-chat/{item_id}/cancel")
def cancel_agent_chat_item(item_id: str):
    item = find_item(item_id)
    if not item:
        raise HTTPException(404, "Сообщение не найдено")
    return {"ok": _cancel_turn(item)}


@router.post("/agent-conversations/{cid}/permission")
def decide_permission(cid: str, body: PermissionBody):
    _conversation(cid)
    from koi.agent_chat import acp_client
    from koi.agent_chat import approvals
    try:
        if approvals.decide(cid, body.permission_id, body.option_id):
            return {"ok": True}
        acp_client.decide(cid, body.permission_id, body.option_id)
    except ValueError as exc:
        raise HTTPException(409, "Нет активного запроса разрешения") from exc
    return {"ok": True}


def _run_agent_chat_item(item_id: str) -> None:
    process_item(item_id)


def _sync_agent_worker() -> bool:
    if is_api_agent_mode():
        return ensure_agent_worker()
    stop_agent_worker()
    return False


def _auto_answer_pending(project_id: str) -> None:
    if get_agent_chat_mode() == "local":
        return
    for item in list_for_project(project_id, limit=10):
        if (item.get("status") == "answered" or item.get("card_id") or item.get("attachments")
                or item.get("purpose") != "question"):
            continue
        auto = try_auto_answer(project_id, item["question"])
        if auto:
            try:
                submit_answer(item["id"], auto)
            except (KeyError, ValueError):
                pass


@router.get("/agent/backends")
def get_agent_backends():
    return backend_status()


@router.get("/agent/backends/{agent_id}/models")
def get_agent_models(agent_id: str):
    if not any(row["id"] == agent_id for row in cli_agents()):
        raise HTTPException(404, "Агент не найден")
    return {"models": cli_models(agent_id)}


@router.post("/agent-chat")
@_locked
def post_agent_chat(body: AgentChatBody, background_tasks: BackgroundTasks) -> dict:
    if workflows.LEGACY_WAKE.match(body.question):
        raise HTTPException(410, "Используйте граф цикла в чате. Внешние будильники отключены.")
    _check_scope(body.project_id, getattr(body, "board_id", None), getattr(body, "card_id", None))
    if not body.project_id and not getattr(body, "conversation_id", None):
        raise HTTPException(400, "Chat required")
    if getattr(body, "purpose", "agent") in ("prose", "compress", "run") and not (getattr(body, "card_id", None) and getattr(body, "board_id", None)):
        raise HTTPException(400, "Откройте карточку, чтобы выполнить эту команду.")
    cid = getattr(body, "conversation_id", None)
    conversation = _conversation(cid) if cid else None
    if conversation and (conversation["project_id"], conversation.get("board_id"), conversation.get("card_id")) != (body.project_id, getattr(body, "board_id", None), getattr(body, "card_id", None)):
        raise HTTPException(400, "Чат относится к другому проекту или карточке")
    if cid and any(i["status"] != "answered" for i in conversations.messages(cid)):
        raise HTTPException(409, "Дождитесь ответа в этом чате")
    cli_agent = getattr(body, "cli_agent", None) or (conversation or {}).get("backend") or None
    cli_model = (getattr(body, "cli_model", None) if getattr(body, "cli_agent", None)
                 else (conversation or {}).get("model")) or None
    git_chat = (conversation or {}).get("kind") == "git_sync"
    attachments = getattr(body, "attachments", ())
    if attachments and (not cid or git_chat):
        raise HTTPException(400, "Вложения доступны в обычном чате.")
    if cli_agent and not git_chat:
        row = next((agent for agent in cli_agents() if agent["id"] == cli_agent), None)
        if row is None or not row["available"]:
            label = row["label"] if row else cli_agent
            raise HTTPException(400, f"{label} сейчас недоступен. Проверьте, что CLI установлен.")
        if cli_model and not any(m["id"] == cli_model for m in cli_models(cli_agent)):
            raise HTTPException(400, f"Модель {cli_model} недоступна для {row['label']}.")
    else:
        cli_model = None
    if getattr(body, "card_id", None):
        project = load_project(body.project_id, sync_reports=False)
        board = next((b for b in project.boards if b.id == body.board_id), None)
        if board is None or not any(c.id == body.card_id for c in board.cards):
            raise HTTPException(404, "Card not found")
        history = list_for_project(body.project_id, limit=10000, board_id=body.board_id, card_id=body.card_id)
        if not cid and any(i.get("status") != "answered" for i in history):
            raise HTTPException(409, "Дождитесь ответа агента на предыдущий вопрос")
    try:
        if sum(len(file.data) for file in attachments) > MAX_CHAT_ATTACHMENT_BASE64 + 4 * max(0, len(attachments) - 1):
            raise ValueError("Общий размер вложений превышает 10 МБ.")
        files = [(file.name, b64decode(file.data, validate=True)) for file in attachments]
        item = enqueue_question(
            body.project_id,
            body.question,
            language=getattr(body, "language", "ru"),
            research_scope=getattr(body, "research_scope", None),
            method_id=body.method_id,
            node_id=body.node_id,
            purpose="git_chat" if git_chat else getattr(body, "purpose", "agent"),
            board_id=getattr(body, "board_id", None),
            card_id=getattr(body, "card_id", None),
            report_markdown=getattr(body, "report_markdown", ""),
            cli_agent=cli_agent,
            cli_model=cli_model,
            **({"trusted_opencode": True} if getattr(body, "trusted_opencode", False) is True
               and cid and body.project_id and cli_agent == "opencode" and not git_chat else {}),
            **{k: getattr(body, k) for k in ("codex_profile", "codex_effort") if cli_agent == "codex" and getattr(body, k, None)},
            **({"attachments": files} if files else {}),
            **({"conversation_id": cid} if cid else {}),
            **({"paper_slug": conversation["paper_slug"]} if (conversation or {}).get("kind") == "paper" else {}),
            **({"git_snapshot": getattr(body, "git_snapshot", None), "git_selection": getattr(body, "git_selection", None)} if git_chat else {}),
        )
    except Error as e:
        raise HTTPException(400, "Не удалось прочитать вложение.") from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e

    if cid:
        conversations.update(cid, backend=cli_agent, model=cli_model, **({"title": body.question[:80]} if conversation["title"] == "Новый чат" else {}))
    answered = False
    item = find_item(item["id"]) or item

    if not answered:
        if git_chat:
            background_tasks.add_task(_run_agent_chat_item, item["id"])
        elif is_cursor_inbox_agent_mode():
            notify_chat_inbox_wake(agent_chat_id=item["id"])
            record_agent_activity(item["id"], "Вопрос отправлен в ResearcherOS Chat Inbox.")
        elif get_agent_chat_mode() in ("local", "api"):
            background_tasks.add_task(_run_agent_chat_item, item["id"])

    return {
        "ok": True,
        "item": item,
        "answered": item.get("status") == "answered",
        "inbox_message": (
            inbox_task_message(agent_chat_id=item["id"])
            if get_agent_chat_mode() == "cursor_inbox" and item.get("status") != "answered"
            else None
        ),
    }


def _review_change(item_id, change_id, undo):
    from koi.agent_chat.trusted import review
    item = find_item(item_id)
    if not item or not item.get("trusted_opencode"):
        raise HTTPException(404, "Chat change not found")
    try:
        return review(item, change_id, undo=undo)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(409, "Не удалось открыть или восстановить файл. Проверьте текущую версию.") from exc


@router.get("/agent-chat/{item_id}/changes/{change_id}")
def review_change(item_id: str, change_id: str):
    return _review_change(item_id, change_id, False)


@router.post("/agent-chat/{item_id}/changes/{change_id}/undo")
def undo_change(item_id: str, change_id: str):
    return _review_change(item_id, change_id, True)


@router.get("/agent-chat/edits")
def agent_edit_snapshot():
    from koi.agent_chat.editing import edit_snapshot
    return edit_snapshot()


@router.get("/agent-chat/pending")
def get_agent_chat_pending() -> dict:
    return {"items": list_pending()}


@router.get("/agent-chat/activity")
def get_agent_chat_activity(project_id: str, board_id: str | None = None, card_id: str | None = None) -> dict:
    if load_project(project_id, sync_reports=False) is None:
        raise HTTPException(404, "Project not found")
    return {"items": [
        {"id": item["id"], "question": item["question"], "events": read_agent_chat_activity(item["id"])}
        for item in list_for_project(project_id, limit=10000 if card_id else 30, board_id=board_id, card_id=card_id)
    ]}


@router.get("/agent-chat")
def get_agent_chat(project_id: str, board_id: str | None = None, card_id: str | None = None) -> dict:
    from koi.agent_chat.interrupt import live_for, reclaim_dead_turns
    if load_project(project_id, sync_reports=False) is None:
        raise HTTPException(404, "Project not found")
    reclaim_dead_turns()
    items = list_for_project(project_id, limit=10000, board_id=board_id, card_id=card_id)
    if card_id is None:
        items = [i for i in items if not i.get("card_id")][:30]
    return {"items": [{**i, "live": live_for(i)} for i in items]}


@router.patch("/agent-chat/{item_id}")
def patch_agent_chat_answer(item_id: str, body: AgentChatAnswerBody) -> dict:
    try:
        item = submit_answer(item_id, body.answer)
    except KeyError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {"ok": True, "item": item}


@router.delete("/agent-chat/{item_id}")
def delete_agent_chat_item(item_id: str) -> dict:
    existing = find_item(item_id)
    if existing and existing.get("status") != "answered":
        raise HTTPException(409, "Сначала дождитесь завершения или остановите агента")
    if not dequeue_agent_chat_item(item_id):
        raise HTTPException(404, f"Queue item not found: {item_id}")
    delete_agent_chat_activity(item_id)
    live.delete(item_id)
    return {"ok": True}


@router.get("/settings")
def get_settings() -> dict:
    snap = settings_snapshot()
    snap["cursor_sdk_installed"] = cursor_sdk_available()
    snap["agent_worker_running"] = worker_running()
    return snap


@router.put("/settings/cursor-api-key")
def put_cursor_api_key(body: CursorApiKeyBody) -> dict:
    key = body.cursor_api_key.strip()
    set_cursor_api_key(key or None)
    running = _sync_agent_worker()
    snap = settings_snapshot()
    snap["agent_worker_running"] = running
    return {"ok": True, **snap}


@router.put("/settings/inbox-configured")
def put_inbox_configured(body: InboxConfiguredBody) -> dict:
    kind = (body.inbox_kind or "chat").strip().lower()
    if kind not in ("chat", "literature", "paper"):
        raise HTTPException(400, "inbox_kind must be 'chat', 'literature', or 'paper'")
    set_inbox_configured(body.configured, inbox_kind=kind)
    snap = settings_snapshot()
    snap["agent_worker_running"] = worker_running()
    return {"ok": True, **snap}


@router.put("/settings/agent-chat")
def put_agent_chat_settings(body: AgentChatSettingsBody) -> dict:
    if body.agent_chat_mode is not None:
        mode = body.agent_chat_mode.strip().lower()
        if mode not in AGENT_CHAT_MODES:
            raise HTTPException(
                400,
                f"agent_chat_mode must be one of: {', '.join(sorted(AGENT_CHAT_MODES))}",
            )
        set_agent_chat_mode(mode)
    if body.cursor_api_key is not None:
        set_cursor_api_key(body.cursor_api_key.strip() or None)
    from koi.adapters.settings_store import _write_env_var
    if body.ui_variant is not None:
        _write_env_var("KOI_UI_VARIANT", body.ui_variant)
    for scope in ("main", "card"):
        width = getattr(body, f"chat_list_{scope}_width", None)
        if width is not None:
            _write_env_var(f"KOI_CHAT_LIST_{scope.upper()}_WIDTH", str(width))
    if body.chat_panel_width is not None:
        _write_env_var("KOI_CHAT_PANEL_WIDTH", str(body.chat_panel_width))
    running = _sync_agent_worker() if body.agent_chat_mode is not None or body.cursor_api_key is not None else worker_running()
    snap = settings_snapshot()
    snap["agent_worker_running"] = running
    return {"ok": True, **snap}
