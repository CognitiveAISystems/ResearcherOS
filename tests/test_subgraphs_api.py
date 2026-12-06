from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers import projects
from koi.core.models import Node, NodeType, Project
from koi.adapters import repository
import json
import pytest
from types import SimpleNamespace


def test_nested_subgraphs_roundtrip_and_invalid_memberships(tmp_path, monkeypatch):
    project = Project(id="demo", title="Demo", nodes=[
        Node(id=node, project_id="demo", node_type=NodeType.PROBLEM, title=node)
        for node in ("a", "b", "c")])
    monkeypatch.setattr(projects, "require_project", lambda *args, **kwargs: project)
    monkeypatch.setattr(projects, "koi_root", lambda _: tmp_path)
    monkeypatch.setattr(projects.project_commands, "_enqueue_sync", lambda *args: None)
    app = FastAPI()
    app.include_router(projects.router)
    client = TestClient(app)
    url = '/projects/demo/subgraphs'
    revision = client.get(url).json()['revision']
    groups = [{"id":"sg-inner", "title":"Inner", "members":["a", "b"]},
              {"id":"sg-outer", "title":"Outer", "members":["sg-inner", "c"]}]
    saved = client.put(url, json={"revision":revision, "groups":groups})
    assert saved.status_code == 200
    assert client.get(url).json() == {"groups":groups, **saved.json()}
    assert client.put(url, json={"revision":revision, "groups":[]}).status_code == 409
    for bad in [
        [{"id":"sg-x", "title":"X", "members":["missing"]}],
        [{"id":"sg-x", "title":"X", "members":["a", "a"]}],
        [{"id":"sg-x", "title":"X", "members":["sg-y", "a"]},
         {"id":"sg-y", "title":"Y", "members":["sg-x", "b"]}],
        [{"id":"sg-x", "title":"X", "members":["a"]},
         {"id":"sg-y", "title":"Y", "members":["sg-x"]}],
    ]:
        assert client.put(url, json={"revision":saved.json()['revision'], "groups":bad}).status_code == 422
        assert client.get(url).json()['groups'] == groups


def test_repository_rejects_removing_grouped_nodes(tmp_path, monkeypatch):
    (tmp_path / 'project.md').write_text('original', encoding='utf-8')
    (tmp_path / 'tree-subgraphs.json').write_text(json.dumps([
        {"id":"sg-1", "title":"Group", "members":["a"]}]), encoding='utf-8')
    monkeypatch.setattr(repository, 'get_mount', lambda _: SimpleNamespace(koi_root=tmp_path))
    monkeypatch.setattr(repository, '_project_snapshot', lambda _: None)
    with pytest.raises(ValueError, match='разгруппируйте'):
        repository.save_project(Project(id='demo', title='Demo', nodes=[]))
    assert (tmp_path / 'project.md').read_text(encoding='utf-8') == 'original'
