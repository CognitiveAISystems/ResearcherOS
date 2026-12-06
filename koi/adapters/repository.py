"""File-based project storage under ``<repo>/koi-structure/project.md``."""

from __future__ import annotations

import json
import logging
import os
import re
import tempfile
from pathlib import Path
from threading import RLock
from typing import Optional
from uuid import uuid4

import yaml

from koi.adapters.paths import koi_root, project_md
from koi.adapters.project_mount import (
    get_mount,
    list_mounts,
    rescan_projects,
    scan_roots,
)
from koi.adapters.research_store import (
    apply_research_to_project,
    load_research_questions,
    md_has_legacy_question_blocks,
    merge_research_from_md,
    research_path,
    save_research,
)
from koi.core import project_ops
from koi.core.migrate import ensure_project_structure, kanban_md_needs_upgrade
from koi.core.md_io import normalize_kanban_board, parse_project_md, serialize_project_md
from koi.core.models import (
    KanbanBoard,
    MethodResearchQuestion,
    Node,
    NodeType,
    Project,
)
from koi.paper.collaboration.materializer import atomic_write_text


def _slugify(title: str) -> str:
    s = title.lower().strip()
    s = re.sub(r"[^\w\s-]", "", s, flags=re.UNICODE)
    s = re.sub(r"[\s_]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s[:48] or "project"


def _project_path(project_id: str) -> Path:
    return project_md(project_id)


def _read_meta(text: str) -> tuple[dict, str]:
    from koi.core.md_io import _split_frontmatter

    return _split_frontmatter(text)


def list_projects() -> list[dict]:
    items = []
    preferred = {"ai-agents-embodied": 0, "demo-aggregation": 1}
    mounts = sorted(
        list_mounts(),
        key=lambda m: (preferred.get(m.project_id, 99), m.project_id),
    )
    for mount in mounts:
        md = mount.koi_root / "project.md"
        if not md.exists():
            continue
        text = md.read_text(encoding="utf-8")
        meta, _ = _read_meta(text)
        items.append(
            {
                "id": meta.get("id", mount.project_id),
                "title": meta.get("title", mount.project_id),
                "updated": meta.get("updated"),
                "workspace_project_id": meta.get("workspace_project_id", mount.project_id),
            }
        )
    primary_mounts = {mount.project_id: mount for mount in mounts}
    order_cache: dict[str, list[str]] = {}
    for item in items:
        group_id = str(item["workspace_project_id"])
        if group_id not in order_cache:
            primary = primary_mounts.get(group_id)
            try:
                path = primary.koi_root / "tree-order.json" if primary else None
                payload = json.loads(path.read_text(encoding="utf-8")) if path and path.is_file() and not path.is_symlink() else {}
                order_cache[group_id] = payload.get("ids", []) if isinstance(payload.get("ids", []), list) else []
            except (OSError, ValueError, AttributeError):
                logging.getLogger(__name__).warning("Could not read tree order for %s", group_id)
                order_cache[group_id] = []
        order = order_cache[group_id]
        if item['id'] in order:
            item['tree_order'] = order.index(item['id'])
        elif order:
            item['tree_order'] = len(order)
    return items


def load_project(project_id: str, *, sync_reports: bool = False) -> Optional[Project]:
    if get_mount(project_id) is None:
        return None
    path = _project_path(project_id)
    if not path.exists():
        return None
    text = path.read_text(encoding="utf-8")
    project = parse_project_md(text, project_id=project_id)
    migrated_research = False
    if research_path(project_id).exists():
        apply_research_to_project(project, load_research_questions(project_id))
        if md_has_legacy_question_blocks(text):
            migrated_research = True
    else:
        migrated_research = merge_research_from_md(project)
    kanban_upgrade = kanban_md_needs_upgrade(text)
    timestamps_scrubbed = False
    try:
        from koi.adapters.card_reports import scrub_filesystem_echo_timestamps

        timestamps_scrubbed = scrub_filesystem_echo_timestamps(project)
    except Exception:
        timestamps_scrubbed = False
    if ensure_project_structure(project) or migrated_research or kanban_upgrade or timestamps_scrubbed:
        save_project(project)
    if sync_reports:
        from koi.adapters.card_reports import sync_reports_for_project

        sync_reports_for_project(project)
    from koi.adapters.done_research_queue import reconcile_done_research_queue

    reconcile_done_research_queue(project)
    return project


ORG_FRONTMATTER_KEYS = (
    "programs",
    "code_root",
    "literature_keywords",
    "card_tags",
    "composite_id",
    "git_repo",
    "git_sync_branch",
    "workspace_project_id",
)


def merge_org_frontmatter(old_text: str, new_text: str) -> str:
    """Keep organizational fields from *old_text* when *new_text* omits them."""
    old_meta, _ = _split_frontmatter(old_text)
    meta, body = _split_frontmatter(new_text)
    for key in ORG_FRONTMATTER_KEYS:
        if key in old_meta and key not in meta:
            meta[key] = old_meta[key]
    return (
        "---\n"
        + yaml.dump(meta, allow_unicode=True, sort_keys=False).strip()
        + "\n---\n\n"
        + body
    )


def _merge_preserved_frontmatter(text: str, path: Path) -> str:
    """Keep organizational fields that serialize_project_md does not emit."""
    if not path.exists():
        return text
    return merge_org_frontmatter(path.read_text(encoding="utf-8"), text)


def _project_snapshot(project_id: str) -> Optional[Project]:
    """Parse on-disk project.md without migrations or research side effects."""
    path = _project_path(project_id)
    if not path.exists():
        return None
    return parse_project_md(path.read_text(encoding="utf-8"), project_id=project_id)


tree_state_lock = RLock()


def save_project(project: Project) -> Path:
    with tree_state_lock:
        return _save_project_locked(project)


def _save_project_locked(project: Project) -> Path:
    mount = get_mount(project.id)
    if mount is None:
        raise KeyError(f"Project not found: {project.id}")
    # Every writer must validate, not just the canvas endpoints: Markdown
    # serialization omits unreachable nodes and cannot represent cycles.
    project_ops.validate_tree_links(project.nodes)
    before = _project_snapshot(project.id)
    for board in project.boards:
        normalize_kanban_board(board)
    folder = mount.koi_root
    folder.mkdir(parents=True, exist_ok=True)
    groups_path = folder / "tree-subgraphs.json"
    if groups_path.is_symlink():
        raise ValueError("Сабграфы должны храниться в обычном файле")
    if groups_path.exists():
        try:
            groups = json.loads(groups_path.read_text(encoding="utf-8"))
            group_ids = {group["id"] for group in groups}
            members = {member for group in groups for member in group["members"]}
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError("Не удалось прочитать сабграфы") from exc
        if members - group_ids - {node.id for node in project.nodes}:
            raise ValueError("Сначала разгруппируйте удаляемые узлы")
    path = folder / "project.md"
    text = serialize_project_md(project)
    atomic_write_text(path, _merge_preserved_frontmatter(text, path))
    from koi.adapters.done_research_queue import sync_done_research_on_save

    sync_done_research_on_save(before, project)
    save_research(project)
    try:
        # Transitional derived-artifact hook. Project persistence orchestration
        # will move out of this adapter in a dedicated refactor.
        from koi.knowledge import write_project_knowledge

        write_project_knowledge(project)
    except Exception:  # noqa: BLE001 — KB is a derived artifact, not source of truth
        pass
    if getattr(mount, "git_repo", False):
        from koi.agent_chat.git_changes import on_project_saved

        try:
            on_project_saved(before, project)
        except OSError:
            logging.getLogger(__name__).warning("Could not schedule research Git check for %s", project.id)
    return path


def _allocate_repo_root(project_id: str) -> Path:
    roots = scan_roots()
    if not roots:
        raise RuntimeError("No scan roots configured")
    scan_root = roots[0]
    base_folder = project_id.replace("-", "_")
    n = 0
    while True:
        folder_name = base_folder if n == 0 else f"{base_folder}_{n}"
        repo_root = scan_root / folder_name
        if not repo_root.exists():
            return repo_root
        n += 1


def _split_frontmatter(text: str) -> tuple[dict, str]:
    from koi.core.md_io import _split_frontmatter as split

    return split(text)


def _validate_project_tag(tag: str) -> str:
    cleaned = tag.strip()
    if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]*", cleaned):
        raise ValueError(
            "Tag must start with a letter and contain only English letters, digits, _ or -"
        )
    return cleaned.lower()


def _apply_project_frontmatter_extras(
    koi: Path, *, programs: list[str] | None = None
) -> None:
    path = koi / "project.md"
    meta, body = _split_frontmatter(path.read_text(encoding="utf-8"))
    if programs:
        meta["programs"] = programs
    # Discovery resolves code to <repo>/projectcode for tree/ layout; no relative
    # code_root needed (legacy ../projectcode breaks under tree/<repo>/koi-structure).
    meta.pop("code_root", None)
    path.write_text(
        "---\n"
        + yaml.dump(meta, allow_unicode=True, sort_keys=False).strip()
        + "\n---\n\n"
        + body,
        encoding="utf-8",
    )


def _repo_root_for_tag(project_id: str) -> Path:
    return scan_roots()[0] / project_id.replace("-", "_")


def create_project(
    title: str,
    *,
    project_id: str | None = None,
    description: str = "",
    programs: list[str] | None = None,
    root_type: NodeType = NodeType.PROBLEM,
    initial_tree: Project | None = None,
) -> Project:
    from koi.adapters.project_mount import tree_koi_for

    desc = description.strip()
    if project_id:
        pid = _validate_project_tag(project_id)
        if get_mount(pid) is not None:
            raise ValueError(f"Project already exists: {pid}")
        repo_root = _repo_root_for_tag(pid)
        if repo_root.exists():
            raise ValueError(f"Project folder already exists: {repo_root.name}")
    else:
        base_id = _slugify(title)
        pid = base_id
        n = 1
        while get_mount(pid) is not None:
            pid = f"{base_id}-{n}"
            n += 1
        repo_root = _allocate_repo_root(pid)

    # Canonical layout: tree/<repo>/koi-structure + <repo>/projectcode
    scan_root = repo_root.parent
    koi = tree_koi_for(scan_root, repo_root.name)
    code = repo_root / "projectcode"
    if koi.exists():
        raise ValueError(f"Project tree folder already exists: {koi}")
    koi.mkdir(parents=True)
    code.mkdir(parents=True)
    (code / "README.md").write_text(
        "# Project code\n\nExperiment scripts and implementation live here.\n",
        encoding="utf-8",
    )
    (koi / "research.json").write_text(
        json.dumps({"version": 1, "questions": []}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    problem_id = "problem"
    project = Project(id=pid, title=title, description=desc)
    project.nodes = [
        Node(
            id=problem_id,
            project_id=pid,
            parent_id=None,
            node_type=root_type,
            title=title,
            description=desc,
        )
    ]
    if initial_tree is not None:
        project.nodes = initial_tree.nodes
        project.boards = initial_tree.boards
    for board in project.boards:
        normalize_kanban_board(board)
    (koi / "project.md").write_text(serialize_project_md(project), encoding="utf-8")
    _apply_project_frontmatter_extras(koi, programs=programs or [])
    rescan_projects()
    save_project(project)
    return project


def create_additional_tree(project_id: str, title: str, *, root_type: NodeType = NodeType.TOPIC,
                           statements: list[str] | None = None, request_id: str | None = None) -> Project:
    """Create a second research tree inside the existing research worktree."""
    title = title.strip()
    if not title or '\n' in title or '\r' in title:
        raise ValueError("Название дерева должно быть одной непустой строкой")
    if root_type not in (NodeType.TOPIC, NodeType.PROBLEM, NodeType.DIRECTION, NodeType.PROGRAM):
        raise ValueError("Неподдерживаемый тип корневого узла")
    if statements is not None:
        if len(statements) != 4 or any(not item.strip() or '\n' in item or '\r' in item for item in statements):
            raise ValueError("Нужны четыре непустых однострочных формулировки")
        title = statements[0].strip()
    mount = get_mount(project_id)
    if mount is None:
        raise ValueError("Проект не найден")
    root = next((path for path in (mount.koi_root, *mount.koi_root.parents) if path.name == "koi-structure"), None)
    if root is None or not (root / "project.md").is_file():
        raise ValueError("Не найдено основное дерево проекта")
    root_meta, _ = _split_frontmatter((root / "project.md").read_text(encoding="utf-8"))
    primary_id = str(root_meta.get("id") or project_id)
    if request_id is not None and not re.fullmatch(r"[a-f0-9]{32}", request_id):
        raise ValueError("Некорректный идентификатор запроса")
    tree_id = f"tree-{request_id or uuid4().hex}"
    trees_dir = root / "trees"
    if trees_dir.is_symlink():
        raise ValueError("Каталог деревьев не должен быть ссылкой")
    trees_dir.mkdir(exist_ok=True)
    if statements is None:
        nodes = [Node(id=f"{tree_id}-root", project_id=tree_id, node_type=root_type, title=title)]
    else:
        node_types = (NodeType.TOPIC, NodeType.PROBLEM, NodeType.CAUSE, NodeType.CAUSE_EVIDENCE)
        node_ids = tuple(f"{tree_id}-{kind}" for kind in ("topic", "problem", "cause", "evidence"))
        nodes = [Node(id=node_ids[i], project_id=tree_id, parent_id=node_ids[i-1] if i else None,
                      node_type=node_types[i], title=statements[i].strip()) for i in range(4)]
    project = Project(id=tree_id, title=title, nodes=nodes)
    metadata, body = _split_frontmatter(serialize_project_md(project))
    metadata["workspace_project_id"] = primary_id
    for key in ("programs", "git_repo", "git_sync_branch"):
        if key in root_meta:
            metadata[key] = root_meta[key]
    if "code_root" in root_meta:
        from koi.adapters.project_mount import is_under_tree
        metadata["code_root"] = root_meta["code_root"] if is_under_tree(root) else os.path.relpath(mount.code_root, trees_dir / tree_id)
    with tree_state_lock:
        destination = trees_dir / tree_id
        if destination.exists():
            if destination.is_symlink() or not (destination / 'project.md').is_file():
                raise ValueError("Путь дерева уже занят")
            existing_meta, _ = _split_frontmatter((destination / 'project.md').read_text(encoding='utf-8'))
            existing = parse_project_md((destination / 'project.md').read_text(encoding='utf-8'))
            def initial_shape(items):
                indexes = {node.id: index for index, node in enumerate(items)}
                return [{**node.model_dump(exclude={'id', 'parent_id'}),
                         'parent_index': indexes.get(node.parent_id, -1) if node.parent_id else None}
                        for node in items]
            if existing_meta.get('workspace_project_id') != primary_id or initial_shape(existing.nodes) != initial_shape(project.nodes):
                raise ValueError("Идентификатор запроса уже использован для другого дерева")
            rescan_projects()
            return existing
        with tempfile.TemporaryDirectory(prefix=".new-tree-", dir=trees_dir) as temporary:
            stage = Path(temporary)
            (stage / "project.md").write_text("---\n" + yaml.safe_dump(metadata, allow_unicode=True, sort_keys=False) + "---\n\n" + body, encoding="utf-8")
            (stage / "research.json").write_text('{"version": 1, "questions": []}\n', encoding="utf-8")
            stage.rename(destination)
        rescan_projects()
    return project


def add_node(
    project: Project,
    parent_id: str,
    node_type: NodeType,
    title: str,
    description: str = "",
) -> Node:
    node = project_ops.add_node(project, parent_id, node_type, title, description)
    save_project(project)
    return node


def update_node(
    project: Project,
    node_id: str,
    *,
    title: Optional[str] = None,
    description: Optional[str] = None,
    research_questions: Optional[list[MethodResearchQuestion]] = None,
) -> Node:
    node = project_ops.update_node(
        project,
        node_id,
        title=title,
        description=description,
        research_questions=research_questions,
    )
    save_project(project)
    return node


def delete_node(project: Project, node_id: str) -> None:
    project_ops.delete_node(project, node_id)
    save_project(project)


def update_board(project: Project, board: KanbanBoard) -> KanbanBoard:
    updated = project_ops.update_board(project, board)
    save_project(project)
    return updated
