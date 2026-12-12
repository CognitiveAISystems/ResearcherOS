"""Laboratory and research programs — derived from project frontmatter."""

from __future__ import annotations

from uuid import uuid4

import os
import re
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Optional

import yaml

from koi.adapters.paths import project_md
from koi.adapters.project_mount import list_mounts, rescan_projects
from koi.core.models import NodeType, Verdict
from koi.adapters.repository import list_projects as list_stored_projects
from koi.adapters.repository import PROJECT_MD_LOCK, load_project


_FRONTMATTER = re.compile(r"\A---[^\S\r\n]*\r?\n(.*?)^---[^\S\r\n]*(?=\r?$)", re.M | re.S)


def _split_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    match = _FRONTMATTER.match(text)
    if match is None:
        return {}, f"\n\n{text}"
    return yaml.safe_load(match[1]) or {}, text[match.end():]


def _serialize_frontmatter(meta: dict, body: str) -> str:
    return f"---\n{yaml.safe_dump(meta, allow_unicode=True, sort_keys=False).rstrip()}\n---{body}"


def _slugify(title: str) -> str:
    s = title.lower().strip()
    s = re.sub(r"[^\w\s-]", "", s, flags=re.UNICODE)
    s = re.sub(r"[\s_]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s[:48] or "program"


def parse_program_entries(raw: Any) -> list[dict[str, str]]:
    if raw is None:
        return []
    if isinstance(raw, str):
        return [{"id": raw, "title": raw, "description": ""}]
    out: list[dict[str, str]] = []
    for item in _raw_entries(raw):
        if isinstance(item, dict):
            pid = str(item.get("id") or "").strip()
            if not pid:
                continue
            out.append(
                {
                    "id": pid,
                    "title": str(item.get("title") or pid),
                    "description": str(item.get("description") or ""),
                }
            )
        elif item:
            pid = str(item)
            out.append({"id": pid, "title": pid, "description": ""})
    return out


def _raw_entries(raw: Any) -> list:
    if isinstance(raw, list):
        return raw
    return [raw] if isinstance(raw, (str, dict)) else []


# Back-compat for internal callers
_parse_program_entries = parse_program_entries


def _read_project_programs(project_id: str) -> list[dict[str, str]]:
    path = project_md(project_id)
    if not path.exists():
        return []
    meta, _ = _split_frontmatter(path.read_text(encoding="utf-8"))
    return _parse_program_entries(meta.get("programs"))


def _program_index() -> tuple[list[dict[str, Any]], dict[str, dict[str, int]]]:
    membership: dict[str, set[str]] = {}
    program_meta: dict[str, dict[str, str]] = {}
    orders = {}
    for mount in list_mounts():
        path = mount.koi_root / "project.md"
        if not path.is_file():
            continue
        meta, _ = _split_frontmatter(path.read_text(encoding="utf-8"))
        order = meta.get("program_order")
        if isinstance(order, dict):
            orders[mount.project_id] = {key: rank for key, rank in order.items() if type(rank) is int}
        for entry in parse_program_entries(meta.get("programs")):
            pid = entry["id"]
            membership.setdefault(pid, set()).add(mount.project_id)
            current = program_meta.get(pid)
            if (
                current is None
                or (entry["title"] != pid and current["title"] == pid)
                or (entry["title"] == current["title"] and entry["description"] and not current["description"])
            ):
                program_meta[pid] = entry
    items: list[dict[str, Any]] = []
    for program_id in sorted(membership):
        project_ids = sorted(
            membership[program_id], key=lambda pid: (orders.get(pid, {}).get(program_id, float("inf")), pid)
        )
        items.append(
            {
                **program_meta[program_id],
                "projects": project_ids,
                "body": "",
            }
        )
    return items, orders


def _laboratory() -> dict[str, str]:
    return {"id": "discovered", "title": "Laboratory", "description": ""}


def load_laboratory() -> dict[str, Any]:
    return {**_laboratory(), "programs": [p["id"] for p in list_programs()]}


def list_programs() -> list[dict[str, Any]]:
    with PROJECT_MD_LOCK:
        programs, _ = _program_index()
        return programs


def load_program(program_id: str) -> Optional[dict[str, Any]]:
    for item in list_programs():
        if item["id"] == program_id:
            return item
    return None


def create_program(title: str, description: str = "") -> dict[str, Any]:
    """Register a program id (metadata lives on projects that reference it)."""
    program_id = _slugify(title)
    return {
        "id": program_id,
        "title": title,
        "description": description.strip(),
        "projects": [],
        "body": "",
    }


def add_project_to_program(program_id: str, project_id: str, title: str | None = None) -> dict[str, Any]:
    with PROJECT_MD_LOCK:
        return _add_project_to_program(program_id, project_id, title)


def _add_project_to_program(program_id: str, project_id: str, title: str | None) -> dict[str, Any]:
    path = project_md(project_id)
    if not path.exists():
        raise ValueError(f"Project not found: {project_id}")
    text = path.read_text(encoding="utf-8")
    meta, body = _split_frontmatter(text)
    entries = _parse_program_entries(meta.get("programs"))
    if not any(e["id"] == program_id for e in entries):
        entries.append({"id": program_id, "title": (title or program_id).strip() or program_id, "description": ""})
    meta["programs"] = entries
    path.write_text(_serialize_frontmatter(meta, body), encoding="utf-8")
    rescan_projects()
    program = load_program(program_id)
    if program is None:
        raise RuntimeError(f"Failed to reload program {program_id}")
    return program


def _methods_under(nodes, cause_id: str) -> list:
    out = []
    for mid in (n for n in nodes if n.parent_id == cause_id):
        out += [m for m in nodes if m.parent_id == mid.id and m.node_type == NodeType.METHOD]
    return out


def _project_stats(project_id: str) -> Optional[dict[str, Any]]:
    project = load_project(project_id, sync_reports=False)
    if project is None:
        return None
    nodes = project.nodes
    causes = [n for n in nodes if n.node_type == NodeType.CAUSE]
    running = 0
    for board in project.boards:
        for card in board.cards:
            if card.column_id == "running":
                running += 1
    return {
        "id": project.id,
        "title": project.title,
        "description": project.description,
        "hypotheses": len(causes),
        "supported": sum(1 for c in causes if c.verdict == Verdict.SUPPORTED),
        "refuted": sum(1 for c in causes if c.verdict == Verdict.REFUTED),
        "insights": sum(
            len(m.research_questions) for c in causes for m in _methods_under(nodes, c.id)
        ),
        "running_experiments": running,
    }


def program_summary(program_id: str) -> Optional[dict[str, Any]]:
    program = load_program(program_id)
    if program is None:
        return None

    project_stats = []
    totals = {
        "projects": 0,
        "hypotheses": 0,
        "supported": 0,
        "refuted": 0,
        "insights": 0,
        "running_experiments": 0,
    }
    for pid in program["projects"]:
        stats = _project_stats(pid)
        if stats is None:
            continue
        project_stats.append(stats)
        totals["projects"] += 1
        totals["hypotheses"] += stats["hypotheses"]
        totals["supported"] += stats["supported"]
        totals["refuted"] += stats["refuted"]
        totals["insights"] += stats["insights"]
        totals["running_experiments"] += stats["running_experiments"]

    return {**program, "totals": totals, "project_stats": project_stats}


def projects_for_program(program_id: str) -> list[str]:
    program = load_program(program_id)
    return list(program["projects"]) if program else []


def programs_for_project(project_id: str) -> list[str]:
    return [e["id"] for e in _read_project_programs(project_id)]


def enrich_projects(projects: list[dict[str, Any]]) -> list[dict[str, Any]]:
    from koi.projects.composites import read_composite_id

    out: list[dict[str, Any]] = []
    for p in projects:
        cid = read_composite_id(p["id"])
        entry = {**p, "programs": programs_for_project(p["id"])}
        if cid:
            entry["composite_id"] = cid
        out.append(entry)
    return out


def list_project_summaries() -> list[dict[str, Any]]:
    """Project summaries enriched with laboratory and composite membership."""
    return enrich_projects(list_stored_projects())


def grouped_projects() -> dict[str, Any]:
    """Projects grouped by program for UI; unassigned projects go to ``ungrouped``."""
    with PROJECT_MD_LOCK:
        return _grouped_projects()


def _grouped_projects() -> dict[str, Any]:
    from koi.projects.composites import list_composites_summary

    from koi.adapters.tree_names import tree_names

    try:
        names = tree_names()
    except (OSError, ValueError):
        names = {}
    all_projects = {p["id"]: p for p in list_project_summaries()}
    composites = list_composites_summary()
    programs, orders = _program_index()
    groups: list[dict[str, Any]] = []
    assigned: set[str] = set()

    for program in programs:
        projects = []
        program_composites = []
        for comp in composites:
            if program["id"] in (comp.get("programs") or []):
                program_composites.append(comp)
        for project_id in program["projects"]:
            if project_id in all_projects:
                projects.append(all_projects[project_id])
                assigned.add(project_id)
        program_id = program["id"]
        composite_ids = {f"composite:{comp['id']}": comp["member_ids"][0] for comp in program_composites}
        tree_ids = [*composite_ids, *(p["id"] for p in projects)]
        tree_order = sorted(
            tree_ids, key=lambda tid: orders.get(composite_ids.get(tid, tid), {}).get(program_id, float("inf"))
        )
        groups.append(
            {
                "id": program["id"],
                "title": program["title"],
                "description": program["description"],
                "composites": program_composites,
                "projects": projects,
                "tree_order": tree_order,
            }
        )

    ungrouped = sorted(
        (p for pid, p in all_projects.items() if pid not in assigned),
        key=lambda p: (orders.get(p["id"], {}).get("", float("inf")), p["id"]),
    )
    return {
        "laboratory": _laboratory(),
        "composites": composites,
        "groups": groups,
        "ungrouped": ungrouped,
        "tree_names": names,
    }


def _program_entry_id(entry: Any) -> str:
    return str((entry.get("id") if isinstance(entry, dict) else entry) or "").strip()


def _write_program_changes(edits: dict[Path, tuple[str, str]]) -> None:
    # Stage both versions first. A failed replacement can then restore the files
    # already written, without needing to create any additional files.
    with ExitStack() as stack:
        staged = {}
        for path, (original, updated) in edits.items():
            if original == updated:
                continue
            temp = Path(stack.enter_context(TemporaryDirectory(prefix=".program-", dir=path.parent)))
            old, new = temp / "old", temp / "new"
            for target, content in ((old, original), (new, updated)):
                target.write_bytes(content.encode("utf-8"))
                target.chmod(path.stat().st_mode & 0o777)
            staged[path] = (old, new)
        replaced = []
        try:
            for path, (old, new) in staged.items():
                os.replace(new, path)
                replaced.append((path, old))
        except OSError:
            for path, old in reversed(replaced):
                os.replace(old, path)
            raise


# A token refers only to organizational fields changed by this move.
_move_history = {}


def _remember_move(changes):
    token = uuid4().hex
    _move_history[token] = changes
    if len(_move_history) > 256:
        del _move_history[next(iter(_move_history))]
    return token


def undo_tree_move(token: str) -> dict:
    with PROJECT_MD_LOCK:
        changes = _move_history.get(token)
        if not changes:
            raise ValueError("История переноса больше недоступна")
        edits = {}
        inverse = []
        for pid, path, before, after in changes:
            if project_md(pid) != path:
                raise ValueError("Рабочее пространство изменилось")
            original = path.read_bytes().decode("utf-8")
            meta, body = _split_frontmatter(original)
            keys = before.keys() | after.keys()
            if {k: meta[k] for k in keys if k in meta} != after:
                raise ValueError("Состав или порядок программы уже изменился")
            for key in keys:
                meta.pop(key, None)
            meta.update(before)
            edits[path] = original, _serialize_frontmatter(meta, body)
            inverse.append((pid, path, after, before))
        _write_program_changes(edits)
        del _move_history[token]
        rescan_projects()
        return {**_grouped_projects(), "undo_token": _remember_move(inverse)}


def move_tree(
    tree_id: str, source_id: str, destination_id: str, before_id: str | None = None
) -> dict[str, Any]:
    """Move one visible tree without changing any of its other memberships."""
    with PROJECT_MD_LOCK:
        grouped = _grouped_projects()
        groups = {group["id"]: group for group in grouped["groups"]}
        groups[""] = {"tree_order": [p["id"] for p in grouped["ungrouped"]]}
        composites = {f"composite:{item['id']}": item["member_ids"] for item in grouped["composites"]}
        hidden_members = {
            member for group in grouped["groups"]
            for composite in group["composites"] for member in composite["member_ids"]
        }
        rows = {
            pid: [tid for tid in group["tree_order"] if tid not in hidden_members]
            for pid, group in groups.items()
        }
        if destination_id not in groups:
            raise ValueError("Целевая программа больше не существует")
        if not destination_id and tree_id in composites:
            raise ValueError("Составное дерево можно перенести только в программу")
        members = composites.get(tree_id, [tree_id])
        destination = rows[destination_id]
        if before_id == tree_id and tree_id in rows.get(source_id, []) and source_id == destination_id:
            return grouped
        ordered = [tid for tid in destination if tid != tree_id]
        if before_id is not None and before_id not in ordered:
            raise ValueError("Позиция в целевой программе изменилась")
        ordered.insert(ordered.index(before_id) if before_id is not None else len(ordered), tree_id)
        in_source = tree_id in rows.get(source_id, [])
        if ordered == destination and (source_id == destination_id or not in_source):
            return grouped
        if not in_source:
            raise ValueError("Дерево больше не находится в исходной программе")

        documents: dict[str, tuple[Path, str, dict, str, dict]] = {}

        def edit(project_id: str) -> dict:
            if project_id not in documents:
                path = project_md(project_id)
                original = path.read_bytes().decode("utf-8")
                meta, body = _split_frontmatter(original)
                documents[project_id] = path, original, meta, body, meta.copy()
            return documents[project_id][2]

        if source_id != destination_id:
            target = groups[destination_id]
            for member in members:
                meta = edit(member)
                entries = _raw_entries(meta.get("programs"))
                ids = {_program_entry_id(entry) for entry in entries}
                if source_id and source_id not in ids:
                    continue
                if not destination_id and ids - {source_id, ""}:
                    raise ValueError("Дерево состоит и в других программах. Перенос без программы недоступен")
                entries = [entry for entry in entries if _program_entry_id(entry) != source_id]
                if destination_id and destination_id not in ids:
                    entries.append({"id": destination_id, "title": target["title"], "description": target["description"]})
                meta["programs"] = entries
            if source_id:
                source = groups[source_id]
                remaining = [p["id"] for p in source["projects"] if p["id"] not in members]
                # The source may keep only shorthand references after its title moves away.
                if remaining and (source["title"] != source_id or source["description"]):
                    source_details = {key: source[key] for key in ("id", "title", "description")}
                    entries = [
                        entry for project_id in remaining
                        for entry in parse_program_entries(edit(project_id).get("programs"))
                        if entry["id"] == source_id
                    ]
                    if source_details not in entries:
                        meta = edit(remaining[0])
                        meta["programs"] = [
                            {**(entry if isinstance(entry, dict) else {}), **source_details}
                            if _program_entry_id(entry) == source_id else entry
                            for entry in _raw_entries(meta.get("programs"))
                        ]
            owner = edit(members[0])
            order = owner.get("program_order")
            if isinstance(order, dict) and source_id in order:
                owner["program_order"] = {key: rank for key, rank in order.items() if key != source_id}
        for rank, tid in enumerate(ordered):
            meta = edit(composites.get(tid, [tid])[0])
            order = meta.get("program_order")
            order = order if isinstance(order, dict) else {}
            meta["program_order"] = {**order, destination_id: rank}

        _write_program_changes({
            path: (original, _serialize_frontmatter(meta, body))
            for path, original, meta, body, old_meta in documents.values()
            if meta != old_meta
        })
        if source_id != destination_id:
            rescan_projects()
        changes = []
        for pid, (path, _, meta, _, old_meta) in documents.items():
            keys = [key for key in ("programs", "program_order") if meta.get(key) != old_meta.get(key)]
            if keys:
                changes.append((pid, path, {k: old_meta[k] for k in keys if k in old_meta},
                                {k: meta[k] for k in keys if k in meta}))
        return {**_grouped_projects(), "undo_token": _remember_move(changes) if changes else None}
