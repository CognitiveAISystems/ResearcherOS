from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers import projects
from koi.core.models import Node, NodeType, Project
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier


def test_layout_roundtrip_rejects_stale_unknown_and_nonfinite_positions(tmp_path, monkeypatch):
    project = Project(id="demo", title="Demo", nodes=[Node(id="root", project_id="demo", node_type=NodeType.PROBLEM, title="Root")])
    monkeypatch.setattr(projects, "require_project", lambda *args, **kwargs: project)
    monkeypatch.setattr(projects, "koi_root", lambda _: tmp_path)
    queued = []
    monkeypatch.setattr(projects.project_commands, "_enqueue_sync", lambda *args: queued.append(args))
    app = FastAPI()
    app.include_router(projects.router)
    client = TestClient(app)
    url = "/projects/demo/tree-layout"
    initial = client.get(url).json()
    body = {"revision": initial["revision"], "positions": {"root": {"x": 12, "y": -20}}}
    saved = client.put(url, json=body)
    assert saved.status_code == 200
    assert client.get(url).json() == {"positions": {"root": {"x": 12, "y": -20}}, **saved.json()}
    assert len(queued) == 1
    assert client.put(url, json=body).status_code == 200  # identical retry is a no-op
    assert len(queued) == 1
    assert client.put(url, json={**body, "positions": {"root": {"x": 20, "y": 1}}}).status_code == 409
    assert client.put(url, json={"revision": saved.json()["revision"], "positions": {"missing": {"x": 0, "y": 0}}}).status_code == 422
    assert client.put(url, content='{"revision":"x","positions":{"root":{"x":NaN,"y":0}}}', headers={"Content-Type":"application/json"}).status_code == 422
    assert client.get(url).json()["positions"]["root"] == {"x": 12, "y": -20}


def test_concurrent_layout_writes_do_not_overwrite_each_other(tmp_path, monkeypatch):
    project = Project(id="demo", title="Demo", nodes=[Node(id="root", project_id="demo", node_type=NodeType.PROBLEM, title="Root")])
    monkeypatch.setattr(projects, "require_project", lambda *args, **kwargs: project)
    monkeypatch.setattr(projects, "koi_root", lambda _: tmp_path)
    monkeypatch.setattr(projects.project_commands, "_enqueue_sync", lambda *args: None)
    app = FastAPI()
    app.include_router(projects.router)
    url = '/projects/demo/tree-layout'
    client = TestClient(app)
    revision = client.get(url).json()['revision']
    barrier = Barrier(2)
    def save(x):
        barrier.wait()
        return client.put(url, json={"revision":revision, "positions":{"root":{"x":x, "y":0}}}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(save, (10, 20))) == [200, 409]
    assert client.get(url).json()['positions']['root']['x'] in (10, 20)
