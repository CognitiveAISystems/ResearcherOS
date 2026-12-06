import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers import projects
from koi.core.models import Node, NodeType, Project
from koi.core.md_io import parse_project_md, serialize_project_md
from koi.core.project_ops import add_graph_node, reparent_node, update_node
from koi.projects import commands


@pytest.mark.parametrize("links", [
    [("a", "a")],
    [("a", "b"), ("b", "a")],
    [("a", "missing")],
    [("a", None), ("a", None)],
])
def test_invalid_snapshot_rejected_before_save(monkeypatch, links):
    existing = Project(id="demo", title="Demo", nodes=[
        Node(id="original", project_id="demo", node_type=NodeType.PROBLEM, title="Original")])
    writes = []
    monkeypatch.setattr(commands, "_require_project", lambda _: existing)
    monkeypatch.setattr(commands.repository, "save_project", writes.append)
    app = FastAPI()
    app.include_router(projects.router)
    body = {"nodes": [{"id": node_id, "parent_id": parent, "node_type": "problem", "title": node_id}
                      for node_id, parent in links], "boards": {}}
    response = TestClient(app).put("/projects/demo", json=body)
    assert response.status_code == 400
    assert not writes
    assert existing.nodes[0].id == "original"


def test_reparent_rejects_cycles_without_mutation_and_roundtrips():
    project = Project(id="demo", title="Demo", nodes=[
        Node(id="a", project_id="demo", node_type=NodeType.PROBLEM, title="A"),
        Node(id="b", project_id="demo", parent_id="a", node_type=NodeType.CAUSE, title="B"),
        Node(id="c", project_id="demo", parent_id="b", node_type=NodeType.CAUSE_EVIDENCE, title="C"),
        Node(id="d", project_id="demo", parent_id="a", node_type=NodeType.CAUSE, title="D"),
    ])
    with pytest.raises(ValueError, match="cycle"):
        reparent_node(project, "a", "c")
    assert project.nodes[0].parent_id is None
    reparent_node(project, "c", "d")
    loaded = parse_project_md(serialize_project_md(project))
    assert {node.id: node.parent_id for node in loaded.nodes} == {"a": None, "b": "a", "c": "d", "d": "a"}


def test_free_and_connected_scientific_nodes_persist_and_methods_keep_boards():
    project = Project(id="demo", title="Demo", nodes=[
        Node(id="a", project_id="demo", node_type=NodeType.PROBLEM, title="A")])
    free = add_graph_node(project, None, NodeType.CAUSE_EVIDENCE, 'Evidence')
    method = add_graph_node(project, free.id, NodeType.METHOD, 'Measure')
    assert free.id.startswith('n-') and len(free.id) == 34
    assert method.id.startswith('n-') and len(method.id) == 34 and method.id != free.id
    with pytest.raises(ValueError, match='Parent not found'):
        add_graph_node(project, 'missing', NodeType.CAUSE, 'Cause')
    loaded = parse_project_md(serialize_project_md(project))
    assert {node.id: node.parent_id for node in loaded.nodes} == {'a': None, free.id: None, method.id: free.id}
    assert loaded.boards[0].owner_node_id == method.id
    update_node(loaded, free.id, title='Renamed evidence')
    reloaded = parse_project_md(serialize_project_md(loaded))
    assert reloaded.title == 'Demo'
    assert next(node for node in reloaded.nodes if node.id == free.id).title == 'Renamed evidence'
    with pytest.raises(ValueError, match='empty'):
        update_node(reloaded, free.id, title='   ')
    assert next(node for node in reloaded.nodes if node.id == free.id).title == 'Renamed evidence'


def test_graph_creation_retry_does_not_duplicate_node(monkeypatch):
    project = Project(id='demo', title='Demo', nodes=[Node(id='a', project_id='demo', node_type=NodeType.PROBLEM, title='A')])
    saves = []
    monkeypatch.setattr(commands, '_require_project', lambda _: project)
    monkeypatch.setattr(commands.repository, 'save_project', saves.append)
    monkeypatch.setattr(commands, '_enqueue_sync', lambda *args: None)
    request_id = 'b' * 32
    _, first = commands.create_graph_node('demo', 'a', NodeType.CAUSE, 'Cause', request_id)
    _, second = commands.create_graph_node('demo', 'a', NodeType.CAUSE, 'Cause', request_id)
    assert first.id == second.id
    assert len(project.nodes) == 2 and len(saves) == 1
    with pytest.raises(ValueError, match='different node'):
        commands.create_graph_node('demo', 'a', NodeType.CAUSE, 'Different', request_id)


def test_linked_children_keep_requested_side_after_markdown_roundtrip():
    project = Project(id='demo', title='Demo', nodes=[
        Node(id='root', project_id='demo', node_type=NodeType.PROBLEM, title='Root'),
        Node(id='a', project_id='demo', parent_id='root', node_type=NodeType.CAUSE, title='A'),
        Node(id='b', project_id='demo', parent_id='root', node_type=NodeType.METHOD, title='B'),
    ])
    left = add_graph_node(project, 'root', NodeType.CAUSE_EVIDENCE, 'Left', insertion_side='left')
    right = add_graph_node(project, 'root', NodeType.CAUSE, 'Right', insertion_side='right')
    loaded = parse_project_md(serialize_project_md(project))
    assert [node.id for node in loaded.nodes if node.parent_id == 'root'] == [left.id, 'a', 'b', right.id]
    with pytest.raises(ValueError, match='side'):
        add_graph_node(project, 'root', NodeType.CAUSE, 'Invalid', insertion_side='invalid')
