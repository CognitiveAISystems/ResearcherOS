"""Tests for laboratory / program layer (discovered projects)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers.programs import router
from koi.adapters import project_mount as pm
from koi.adapters.paths import project_md
from koi.adapters.repository import load_project, save_project
from koi.adapters.workspace import reset_workspace_cache
from koi.laboratory.programs import (
    grouped_projects,
    list_project_summaries,
    list_programs,
    load_laboratory,
    program_summary,
    programs_for_project,
)


@pytest.fixture
def program_layout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    engine = tmp_path / "ReseachOS"
    engine.mkdir()

    def write_project(
        folder: str,
        project_id: str,
        programs: list[str],
        *,
        composite_id: str | None = None,
    ) -> None:
        repo = tmp_path / folder
        koi = repo / "koi-structure"
        koi.mkdir(parents=True)
        prog_yaml = "\n".join(f"  - {p}" for p in programs)
        composite_yaml = f"composite_id: {composite_id}\n" if composite_id else ""
        (koi / "project.md").write_text(
            f"---\nid: {project_id}\ntitle: {project_id}\n{composite_yaml}programs:\n{prog_yaml}\n---\n\n"
            f"# problem: p\n\n{project_id}\n",
            encoding="utf-8",
        )
        (koi / "research.json").write_text(
            json.dumps({"version": 1, "questions": []}) + "\n",
            encoding="utf-8",
        )

    write_project(
        "proj_a",
        "proj-a",
        ["embodied-ai"],
        composite_id="shared-problem",
    )
    write_project("proj_b", "proj-b", ["embodied-ai", "demos"])

    monkeypatch.setattr(pm, "ENGINE_ROOT", engine)
    monkeypatch.setattr(pm, "scan_roots", lambda: (tmp_path,))
    reset_workspace_cache()
    pm.rescan_projects()
    yield write_project
    reset_workspace_cache()


def test_laboratory_loads(program_layout: None):
    lab = load_laboratory()
    assert lab["id"] == "discovered"
    assert "embodied-ai" in lab["programs"]


def test_programs_list_and_membership(program_layout: None):
    programs = list_programs()
    ids = {p["id"] for p in programs}
    assert "embodied-ai" in ids
    assert "demos" in ids
    assert "embodied-ai" in programs_for_project("proj-a")


def test_program_summary_has_totals(program_layout: None):
    summary = program_summary("embodied-ai")
    assert summary is not None
    assert summary["totals"]["projects"] == 2


def test_grouped_projects(program_layout: None):
    data = grouped_projects()
    assert data["laboratory"]["title"] == "Laboratory"
    assert any(g["id"] == "embodied-ai" for g in data["groups"])
    assigned = {p["id"] for g in data["groups"] for p in g["projects"]}
    assert "proj-a" in assigned
    assert "proj-b" in assigned
    assert "composites" in data


def test_project_summaries_include_programs_and_composite(program_layout: None) -> None:
    projects = {item["id"]: item for item in list_project_summaries()}

    assert projects["proj-a"]["programs"] == ["embodied-ai"]
    assert projects["proj-a"]["composite_id"] == "shared-problem"


def test_move_rewrites_membership_and_order_seen_by_a_fresh_client(program_layout):
    program_layout("proj_c", "proj-c", ["demos"])
    pm.rescan_projects()
    path = project_md("proj-b")
    path.write_text(path.read_text().replace(
        "  - embodied-ai", "  - id: embodied-ai\n    title: Embodiment\n    description: Research on embodied agents"
    ))
    original_body = path.read_text().split("\n---\n", 1)[1]
    unrelated_body = project_md("proj-a").read_text().split("\n---\n", 1)[1]
    app = FastAPI()
    app.include_router(router)

    def move(source, destination, before):
        with TestClient(app) as client:
            response = client.post("/programs/move-tree", json={
                "tree_id": "proj-b", "source_id": source, "destination_id": destination, "before_id": before,
            })
            assert response.status_code == 200, response.text

    move("embodied-ai", "demos", None)
    assert programs_for_project("proj-b") == ["demos"]
    assert project_md("proj-a").read_text().split("\n---\n", 1)[1] == unrelated_body
    assert path.read_text().split("\n---\n", 1)[1] == original_body
    assert program_summary("demos")["projects"] == ["proj-c", "proj-b"]
    source = program_summary("embodied-ai")
    assert source["projects"] == ["proj-a"]
    assert (source["title"], source["description"]) == ("Embodiment", "Research on embodied agents")

    move("demos", "demos", "proj-c")
    save_project(load_project("proj-b", sync_reports=False))
    pm.rescan_projects()
    with TestClient(app) as client:
        data = client.get("/projects/grouped").json()
        assert next(group for group in data["groups"] if group["id"] == "demos")["tree_order"] == ["proj-b", "proj-c"]


def test_move_composite_preserves_other_programs_and_saved_position(program_layout):
    from koi.laboratory.programs import move_tree

    program_layout("proj_c", "proj-c", ["embodied-ai", "other"], composite_id="shared-problem")
    pm.rescan_projects()
    result = move_tree("composite:shared-problem", "embodied-ai", "demos")
    groups = {group["id"]: group for group in result["groups"]}
    assert groups["embodied-ai"]["tree_order"] == ["proj-b"]
    assert programs_for_project("proj-a") == ["demos"]
    assert programs_for_project("proj-c") == ["other", "demos"]
    assert [tid for tid in groups["demos"]["tree_order"] if tid not in {"proj-a", "proj-c"}] == [
        "proj-b", "composite:shared-problem",
    ]


def test_failed_multi_file_save_leaves_programs_as_they_were(program_layout, monkeypatch):
    from koi.laboratory import programs

    before = {mount.project_id: project_md(mount.project_id).read_bytes() for mount in pm.list_mounts()}
    replace = programs.os.replace

    def fail_second_write(source, destination):
        if source.name == "new" and destination == project_md("proj-b"):
            raise PermissionError("read only")
        replace(source, destination)

    monkeypatch.setattr(programs.os, "replace", fail_second_write)
    with pytest.raises(PermissionError):
        programs.move_tree("proj-a", "embodied-ai", "demos", "proj-b")
    assert {pid: project_md(pid).read_bytes() for pid in before} == before
