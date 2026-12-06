from __future__ import annotations

import hashlib
import json
from pathlib import Path
from threading import Lock
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError

from api.deps import get_project as require_project
from api.schemas import (
    CardReportBody,
    CreateCardBody,
    CreateNodeBody,
    CreateProjectBody,
    UpdateCardBody,
    UpdateTagBody,
    UpdateNodeBody,
)
from koi.adapters.paths import koi_root
from koi.adapters.repository import tree_state_lock
from koi.core.models import NodeType
from koi.paper.collaboration.materializer import atomic_write_text
from koi.laboratory.programs import list_project_summaries
from koi.projects import commands as project_commands
from koi.projects import live as live_queries
from koi.projects import reports as report_commands
from koi.projects.views import project_to_client

router = APIRouter(tags=["projects"])


@router.get("/projects")
def projects() -> list[dict]:
    return list_project_summaries()


@router.post("/projects")
def post_project(body: CreateProjectBody) -> dict:
    try:
        project = project_commands.create_project(
            project_commands.CreateProjectCommand(
                title=body.title,
                project_id=body.tag,
                description=body.description,
                program_id=body.program_id,
                program_title=body.program_title,
                root_type=body.root_type,
            )
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.get("/projects/{project_id}")
def read_project(project_id: str) -> dict:
    return project_to_client(require_project(project_id, sync_reports=False))


_canvas_write_lock = Lock()
_layout_write_lock = Lock()
_groups_write_lock = Lock()


class CanvasBody(BaseModel):
    revision: str = Field(max_length=64)
    scene: str = Field(max_length=24_000_000)


class NodePosition(BaseModel):
    x: float = Field(ge=-1_000_000, le=1_000_000, allow_inf_nan=False)
    y: float = Field(ge=-1_000_000, le=1_000_000, allow_inf_nan=False)


class TreeLayoutBody(BaseModel):
    revision: str = Field(max_length=64)
    positions: dict[str, NodePosition] = Field(max_length=10000)


class ReparentBody(BaseModel):
    parent_id: str | None


class GraphNodeBody(BaseModel):
    parent_id: str | None = None
    node_type: NodeType
    title: str = Field(min_length=1, max_length=10000)
    request_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    insertion_side: Literal['left', 'right'] = 'right'
    sibling_order: list[str] | None = Field(default=None, max_length=10000)


class AdditionalTreeBody(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    root_type: NodeType = NodeType.TOPIC
    statements: list[str] | None = Field(default=None, min_length=4, max_length=4)
    request_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")


class TreeOrderBody(BaseModel):
    revision: str = Field(max_length=64)
    ids: list[str] = Field(max_length=10000)


def _tree_family(project_id: str) -> tuple[str, list[str], Path]:
    from koi.adapters import repository
    from koi.adapters.project_mount import get_mount
    summaries = repository.list_projects()
    selected = next((item for item in summaries if item['id'] == project_id), None)
    if selected is None:
        raise HTTPException(404, "Дерево не найдено")
    primary_id = str(selected['workspace_project_id'])
    primary = get_mount(primary_id)
    if primary is None:
        raise HTTPException(409, "Не найдено основное дерево проекта")
    ids = [str(item['id']) for item in summaries if item['workspace_project_id'] == primary_id]
    path = primary.koi_root / 'tree-order.json'
    if path.is_symlink():
        raise HTTPException(409, "Порядок деревьев должен храниться в обычном файле")
    return primary_id, ids, path


@router.get("/projects/{project_id}/tree-order")
def read_tree_order(project_id: str) -> dict:
    with tree_state_lock:
        primary_id, ids, path = _tree_family(project_id)
        raw = _read_canvas(path)
        try:
            saved = json.loads(raw).get('ids', []) if raw else []
            if not isinstance(saved, list) or any(not isinstance(item, str) for item in saved) or len(set(saved)) != len(saved):
                raise ValueError('invalid tree order')
        except (ValueError, AttributeError) as exc:
            raise HTTPException(409, "Не удалось прочитать порядок деревьев") from exc
        current = [item for item in saved if item in ids]
        remaining = sorted((item for item in ids if item not in current), key=lambda item: (item != primary_id, item))
        return {"ids":current + remaining, "revision":_canvas_revision(raw)}


@router.put("/projects/{project_id}/tree-order")
def save_tree_order(project_id: str, payload: TreeOrderBody) -> dict:
    with tree_state_lock:
        primary_id, ids, path = _tree_family(project_id)
        if len(set(payload.ids)) != len(payload.ids) or set(payload.ids) != set(ids):
            raise HTTPException(409, "Состав деревьев изменился; обновите список")
        text = json.dumps({"ids": payload.ids}, ensure_ascii=False, separators=(',', ':')) + '\n'
        raw = text.encode('utf-8')
        current = _read_canvas(path)
        if current != raw:
            if _canvas_revision(current) != payload.revision:
                raise HTTPException(409, "Порядок деревьев изменился; обновите список")
            atomic_write_text(path, text)
            project_commands._enqueue_sync(primary_id, "tree_updated", "порядок деревьев")
        return {"revision":_canvas_revision(raw)}


class SubgraphData(BaseModel):
    id: str = Field(pattern=r"^sg-[A-Za-z0-9_-]{1,80}$")
    title: str = Field(min_length=1, max_length=500)
    members: list[str] = Field(min_length=1, max_length=10000)


class SubgraphsBody(BaseModel):
    revision: str = Field(max_length=64)
    groups: list[SubgraphData] = Field(max_length=10000)


def _subgraphs_path(project_id: str) -> Path:
    path = koi_root(project_id) / "tree-subgraphs.json"
    if path.is_symlink():
        raise HTTPException(409, "Сабграфы должны храниться в обычном файле")
    return path


def _validate_subgraphs(groups: list[SubgraphData], node_ids: set[str]) -> None:
    ids = {group.id for group in groups}
    if len(ids) != len(groups) or ids & node_ids:
        raise ValueError("Повторяющийся идентификатор сабграфа")
    owner: dict[str, str] = {}
    for group in groups:
        if not group.title.strip():
            raise ValueError("Укажите название сабграфа")
        for member in group.members:
            if member not in ids and member not in node_ids:
                raise ValueError("Неизвестный участник сабграфа")
            if member in owner:
                raise ValueError("Узел уже принадлежит сабграфу")
            owner[member] = group.id
    for group in groups:
        seen: set[str] = set()
        current = group.id
        while current in owner:
            if current in seen:
                raise ValueError("Сабграфы не могут образовывать цикл")
            seen.add(current)
            current = owner[current]


@router.get("/projects/{project_id}/subgraphs")
def read_subgraphs(project_id: str) -> dict:
    require_project(project_id, sync_reports=False)
    raw = _read_canvas(_subgraphs_path(project_id))
    try:
        groups = [SubgraphData.model_validate(item).model_dump() for item in (json.loads(raw) if raw else [])]
    except (ValueError, TypeError) as exc:
        raise HTTPException(409, "Не удалось прочитать сабграфы") from exc
    return {"groups": groups, "revision": _canvas_revision(raw)}


@router.put("/projects/{project_id}/subgraphs")
def save_subgraphs(project_id: str, payload: dict) -> dict:
    with tree_state_lock:
        return _save_subgraphs_locked(project_id, payload)


def _save_subgraphs_locked(project_id: str, payload: dict) -> dict:
    project = require_project(project_id, sync_reports=False)
    try:
        body = SubgraphsBody.model_validate(payload)
        _validate_subgraphs(body.groups, {node.id for node in project.nodes})
    except (ValidationError, ValueError) as exc:
        raise HTTPException(422, "Некорректные сабграфы: " + str(exc)) from exc
    path = _subgraphs_path(project_id)
    groups = [group.model_dump() for group in body.groups]
    text = json.dumps(groups, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n'
    raw = text.encode('utf-8')
    changed = False
    with _groups_write_lock:
        current = _read_canvas(path)
        if current != raw:
            if _canvas_revision(current) != body.revision:
                raise HTTPException(409, "Сабграфы изменились на диске")
            try:
                previous = json.loads(current) if current else []
                previous_ids = {item['id'] for item in previous}
            except (ValueError, KeyError, TypeError) as exc:
                raise HTTPException(409, "Не удалось прочитать сабграфы") from exc
            ids = {group.id for group in body.groups}
            if any(group.id not in previous_ids and len(group.members) == 1 and group.members[0] in ids for group in body.groups):
                raise HTTPException(422, "Один сабграф нельзя группировать отдельно")
            atomic_write_text(path, text)
            changed = True
    if changed:
        project_commands._enqueue_sync(project_id, "tree_updated", "сабграфы")
    return {"revision": _canvas_revision(raw)}


def _layout_path(project_id: str) -> Path:
    path = koi_root(project_id) / "tree-layout.json"
    if path.is_symlink():
        raise HTTPException(409, "Макет дерева должен быть обычным файлом")
    return path


@router.get("/projects/{project_id}/tree-layout")
def read_tree_layout(project_id: str) -> dict:
    require_project(project_id, sync_reports=False)
    raw = _read_canvas(_layout_path(project_id))
    try:
        positions = json.loads(raw) if raw else {}
        positions = {key: NodePosition.model_validate(value).model_dump() for key, value in positions.items()}
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(409, "Не удалось прочитать макет дерева") from exc
    return {"positions": positions, "revision": _canvas_revision(raw)}


@router.put("/projects/{project_id}/tree-layout")
def save_tree_layout(project_id: str, payload: dict) -> dict:
    with tree_state_lock:
        return _save_tree_layout_locked(project_id, payload)


def _save_tree_layout_locked(project_id: str, payload: dict) -> dict:
    try:
        body = TreeLayoutBody.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(422, "Некорректный макет дерева") from exc
    project = require_project(project_id, sync_reports=False)
    allowed = {node.id for node in project.nodes}
    if any(key not in allowed for key in body.positions):
        raise HTTPException(422, "Макет содержит неизвестный узел")
    path = _layout_path(project_id)
    positions = {key: value.model_dump() for key, value in body.positions.items()}
    text = json.dumps(positions, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n'
    raw = text.encode('utf-8')
    changed = False
    with _layout_write_lock:
        current = _read_canvas(path)
        if current != raw:
            if _canvas_revision(current) != body.revision:
                raise HTTPException(409, "Макет дерева изменился на диске")
            atomic_write_text(path, text)
            changed = True
    if changed:
        project_commands._enqueue_sync(project_id, "tree_updated", "расположение узлов")
    return {"revision": _canvas_revision(raw)}


def _canvas_path(project_id: str) -> Path:
    require_project(project_id)
    path = koi_root(project_id) / "sketch.excalidraw"
    if path.is_symlink():
        raise HTTPException(409, "Холст должен быть обычным файлом")
    return path


def _canvas_revision(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _read_canvas(path: Path) -> bytes:
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return b""


@router.get("/projects/{project_id}/canvas")
def read_canvas(project_id: str) -> dict:
    raw = _read_canvas(_canvas_path(project_id))
    return {
        "scene": raw.decode("utf-8") if raw else None,
        "revision": _canvas_revision(raw),
    }


@router.put("/projects/{project_id}/canvas")
def save_canvas(project_id: str, body: CanvasBody) -> dict:
    path = _canvas_path(project_id)
    try:
        scene = json.loads(body.scene)
    except (ValueError, RecursionError) as exc:
        raise HTTPException(422, "Некорректный формат холста") from exc
    if (
        not isinstance(scene, dict)
        or scene.get("type") != "excalidraw"
        or not isinstance(scene.get("elements"), list)
        or not isinstance(scene.get("appState"), dict)
        or not isinstance(scene.get("files"), dict)
    ):
        raise HTTPException(422, "Некорректный формат холста")
    raw = body.scene.encode("utf-8")
    with _canvas_write_lock:
        current = _read_canvas(path)
        if current != raw:
            if _canvas_revision(current) != body.revision:
                raise HTTPException(409, "Холст изменился на диске. Скачайте свою версию перед повторным открытием.")
            atomic_write_text(path, body.scene)
    return {"revision": _canvas_revision(raw)}


@router.get("/projects/{project_id}/kanban/running-activity")
def get_kanban_running_activity(project_id: str) -> dict:
    try:
        items = live_queries.running_activity(project_id)
    except live_queries.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    return {"ok": True, "items": items}


@router.get("/projects/{project_id}/kanban/live-monitor")
def get_kanban_live_monitor(project_id: str) -> dict:
    try:
        items = live_queries.live_monitor(project_id)
    except live_queries.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    return {"ok": True, "items": items}


@router.put("/projects/{project_id}")
def put_project(project_id: str, payload: dict) -> dict:
    try:
        project = project_commands.replace_project(project_id, payload)
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.post("/projects/{project_id}/nodes")
def post_node(project_id: str, body: CreateNodeBody) -> dict:
    try:
        project = project_commands.create_node(
            project_id,
            project_commands.CreateNodeCommand(
                parent_id=body.parent_id,
                node_type=body.node_type,
                edge_type=body.edge_type,
                edge_label=body.edge_label,
                title=body.title,
                description=body.description,
            ),
        )
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.post("/projects/{project_id}/graph-nodes")
def post_graph_node(project_id: str, body: GraphNodeBody) -> dict:
    try:
        project, node = project_commands.create_graph_node(project_id, body.parent_id, body.node_type, body.title,
                                                           body.request_id, body.insertion_side, body.sibling_order)
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {"project": project_to_client(project), "node_id": node.id}


@router.post("/projects/{project_id}/trees")
def post_additional_tree(project_id: str, body: AdditionalTreeBody) -> dict:
    from koi.adapters.repository import create_additional_tree
    try:
        project = create_additional_tree(project_id, body.title, root_type=body.root_type,
                                         statements=body.statements, request_id=body.request_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    project_commands._enqueue_sync(project.id, "tree_updated", "новое дерево проекта")
    return project_to_client(project)


@router.patch("/projects/{project_id}/nodes/{node_id}")
def patch_node(project_id: str, node_id: str, body: UpdateNodeBody) -> dict:
    research_questions = None
    if body.research_questions is not None:
        research_questions = [
            project_commands.ResearchQuestionInput(
                id=item.id,
                question=item.question,
                answer=item.answer,
                narrative=item.narrative,
                certainty=item.certainty,
                importance=item.importance,
                card_id=item.card_id,
            )
            for item in body.research_questions
        ]
    try:
        project = project_commands.update_node(
            project_id,
            node_id,
            project_commands.UpdateNodeCommand(
                title=body.title,
                description=body.description,
                research_questions=research_questions,
                root_type=body.root_type,
                edge_type=body.edge_type,
                edge_label=body.edge_label,
            ),
        )
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.put("/projects/{project_id}/nodes/{node_id}/parent")
def put_node_parent(project_id: str, node_id: str, body: ReparentBody) -> dict:
    try:
        project = project_commands.reparent_node(project_id, node_id, body.parent_id)
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.delete("/projects/{project_id}/nodes/{node_id}")
def remove_node(project_id: str, node_id: str) -> dict:
    with tree_state_lock:
        return _remove_node_locked(project_id, node_id)


def _remove_node_locked(project_id: str, node_id: str) -> dict:
    try:
        project = require_project(project_id, sync_reports=False)
        raw = _read_canvas(_subgraphs_path(project_id))
        try:
            groups = json.loads(raw) if raw else []
            members = {member for group in groups for member in group['members']}
        except (ValueError, KeyError, TypeError) as exc:
            raise HTTPException(409, "Не удалось прочитать сабграфы") from exc
        descendants = {node_id}
        while True:
            expanded = descendants | {node.id for node in project.nodes if node.parent_id in descendants}
            if expanded == descendants:
                break
            descendants = expanded
        if members & descendants:
            raise HTTPException(409, "Сначала разгруппируйте удаляемые узлы")
        project = project_commands.delete_node(project_id, node_id)
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.post("/projects/{project_id}/boards/{board_id}/cards")
def post_card(project_id: str, board_id: str, body: CreateCardBody) -> dict:
    try:
        project = project_commands.create_card(
            project_id,
            board_id,
            project_commands.CreateCardCommand(
                column_id=body.column_id,
                title=body.title,
                description=body.description,
                tags=tuple(body.tags),
                depends_on=tuple(body.depends_on),
            ),
        )
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.patch("/projects/{project_id}/boards/{board_id}/cards/{card_id}")
def patch_card(
    project_id: str,
    board_id: str,
    card_id: str,
    body: UpdateCardBody,
    background_tasks: BackgroundTasks,
) -> dict:
    try:
        project = project_commands.update_card(
            project_id,
            board_id,
            card_id,
            project_commands.UpdateCardCommand(
                title=body.title,
                description=body.description,
                column_id=body.column_id,
                tags=tuple(body.tags) if body.tags is not None else None,
                depends_on=tuple(body.depends_on) if body.depends_on is not None else None,
                pinned=body.pinned,
                favorite=body.favorite,
            ),
        )
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    if body.column_id == "done":
        from koi.projects.done_research_auto import kick_recent

        background_tasks.add_task(kick_recent)
    return project_to_client(project)


@router.delete("/projects/{project_id}/boards/{board_id}/cards/{card_id}")
def delete_card(project_id: str, board_id: str, card_id: str) -> dict:
    try:
        project = project_commands.delete_card(project_id, board_id, card_id)
    except project_commands.EntityNotFoundError as e:
        raise HTTPException(404, str(e)) from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return project_to_client(project)


@router.get("/projects/{project_id}/boards/{board_id}/cards/{card_id}/report")
def get_card_report(project_id: str, board_id: str, card_id: str) -> dict:
    try:
        return report_commands.read_card_report(project_id, board_id, card_id)
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error


@router.get("/projects/{project_id}/boards/{board_id}/cards/{card_id}/report-path")
def get_card_report_path(project_id: str, board_id: str, card_id: str) -> dict:
    try:
        return report_commands.card_report_path(project_id, board_id, card_id)
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error


@router.put("/projects/{project_id}/boards/{board_id}/cards/{card_id}/report")
def put_card_report(
    project_id: str, board_id: str, card_id: str, body: CardReportBody
) -> dict:
    try:
        return report_commands.write_card_report(
            project_id,
            board_id,
            card_id,
            body.content,
        )
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error


@router.post("/projects/{project_id}/boards/{board_id}/cards/{card_id}/report/assets")
async def post_report_asset(
    project_id: str,
    board_id: str,
    card_id: str,
    file: UploadFile = File(...),
) -> dict:
    try:
        report_commands.ensure_report_card(project_id, board_id, card_id)
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    data = await file.read()
    if not data:
        raise HTTPException(400, "Empty file")
    try:
        return report_commands.store_report_asset(
            project_id,
            board_id,
            card_id,
            data,
            file.content_type or "application/octet-stream",
        )
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@router.get("/projects/{project_id}/boards/{board_id}/cards/{card_id}/live")
def get_card_live(
    project_id: str,
    board_id: str,
    card_id: str,
    tail_lines: int = 100,
) -> dict:
    try:
        return live_queries.card_snapshot(
            project_id,
            board_id,
            card_id,
            tail_lines=tail_lines,
        )
    except live_queries.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error


@router.get("/projects/{project_id}/live/file")
def get_live_file(project_id: str, path: str) -> FileResponse:
    try:
        resolved = live_queries.resolve_live_file(project_id, path)
    except live_queries.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except FileNotFoundError as error:
        raise HTTPException(404, "File not found") from error
    return FileResponse(resolved)


@router.get(
    "/projects/{project_id}/boards/{board_id}/cards/{card_id}/report/assets/{asset_name:path}"
)
def get_report_asset(
    project_id: str,
    board_id: str,
    card_id: str,
    asset_name: str,
) -> FileResponse:
    try:
        path = report_commands.report_asset_path(
            project_id,
            board_id,
            card_id,
            asset_name,
        )
    except report_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except FileNotFoundError as error:
        raise HTTPException(404, "Asset not found") from error
    return FileResponse(path)


@router.patch("/projects/{project_id}/card-tags/{tag}")
def patch_card_tag(project_id: str, tag: str, body: UpdateTagBody) -> dict:
    try:
        return project_to_client(project_commands.update_card_tag(project_id, tag, body.name, body.color))
    except project_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@router.delete("/projects/{project_id}/card-tags/{tag}")
def delete_card_tag(project_id: str, tag: str) -> dict:
    try:
        return project_to_client(project_commands.delete_card_tag(project_id, tag))
    except project_commands.EntityNotFoundError as error:
        raise HTTPException(404, str(error)) from error
