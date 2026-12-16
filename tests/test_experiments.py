import subprocess
from types import SimpleNamespace as Obj

import pytest
from tensorboard.compat.proto.event_pb2 import Event
from tensorboard.compat.proto.summary_pb2 import Summary
from tensorboard.summary.writer.event_file_writer import EventFileWriter
from tensorboard.util.tensor_util import make_tensor_proto

from koi import experiments as exp


@pytest.fixture
def folder(tmp_path, monkeypatch):
    monkeypatch.setattr(exp, "DB", tmp_path / "cache.db")
    monkeypatch.setattr("koi.adapters.paths.code_root", lambda project: tmp_path)
    board = Obj(id="board", owner_node_id="method", cards=[Obj(id="card", title="Title", column_id="running")])
    monkeypatch.setattr("koi.adapters.repository.load_project", lambda *a, **kw: Obj(boards=[board], nodes=[]))
    return tmp_path


def write(folder, step):
    writer = EventFileWriter(str(folder))
    writer.add_event(Event(step=step, summary=Summary(value=[
        Summary.Value(tag="loss", simple_value=2.5),
        Summary.Value(tag="reward", tensor=make_tensor_proto(3.0)),
    ])))
    writer.close()


def refresh():
    with exp.database() as db:
        row = db.execute("SELECT * FROM runs").fetchone()
    exp.refresh(row)
    return exp.snapshot("test")[0]


def test_incremental_recovery(folder):
    assert exp.attach("test", "card", "A", ".")[0]["status"] == "waiting"
    write(folder, 1)
    f = next(folder.glob("*tfevents*"))
    data = f.read_bytes()
    f.write_bytes(data[:-2])
    assert refresh()["status"] == "waiting"
    f.write_bytes(data)
    assert refresh()["metrics"] == {"loss": [[1, 2.5]], "reward": [[1, 3.0]]}
    assert exp.attach("test", "card", "Renamed", ".")[0]["name"] == "Renamed"
    write(folder, 2)
    assert refresh()["metrics"]["loss"] == [[1, 2.5], [2, 2.5]]
    assert exp.snapshot("other") == []
    f.write_bytes(data + b'X'*20)
    cached = refresh()
    assert cached["status"] == "invalid_data"
    assert cached["metrics"]["loss"][-1] == [2, 2.5]
    exp.main(["detach", "test", "--run", cached["id"]])
    assert exp.snapshot("test") == []
    assert f.exists()


def test_remote_protocol(folder, monkeypatch):
    remote = folder / "test ' quotes $HOME"
    write(remote, 3)
    run = subprocess.run
    monkeypatch.setattr(exp, "ssh_args", lambda host: ["ssh"])
    def fake_ssh(cmd, **kwargs):
        assert "BatchMode=yes" in cmd and str(remote) not in cmd[-1]
        return run(["sh", "-c", cmd[-1]], **kwargs)
    monkeypatch.setattr(subprocess, "run", fake_ssh)
    assert exp.read_source("alias", str(folder), {}, True) == [str(remote)]
    row = exp.attach("test", "card", "A", str(remote), "alias")[0]
    assert row["metrics"]["loss"] == [3, 2.5]
    monkeypatch.setattr(subprocess, "run", lambda *a, **kw: Obj(returncode=255))
    assert refresh()["status"] == "ssh_error"
    monkeypatch.setattr(subprocess, "run", fake_ssh)
    write(remote, 4)
    assert exp.sync("other") == []
    assert exp.snapshot("test")[0]["status"] == "ssh_error"
    assert exp.sync("test")[0]["status"] == "connected"
    assert exp.snapshot("test")[0]["metrics"]["reward"] == [[3, 3.0], [4, 3.0]]


def test_invalid_scope(folder):
    with pytest.raises(ValueError):
        exp.attach("test", "unknown", "example", ".")
    with pytest.raises(ValueError):
        exp.ssh_args("-bad")


def test_background_collect_and_cli(folder, capsys):
    import json
    from api.main import experiment_runs
    exp.main(["attach", "test", "--card", "card", "--name", "A", "--dir", "."])
    row = json.loads(capsys.readouterr().out)[0]
    assert row["status"] == "waiting"
    write(folder, 12)
    exp.start()
    try:
        for _ in range(100):
            if experiment_runs("test")[0]["status"] == "connected":
                break
            exp.STOP.wait(0.05)
        exp.main(["compare", "test", "--run", row["id"], "--metric", "loss"])
        assert json.loads(capsys.readouterr().out)[0]["metrics"] == {"loss": [[12, 2.5]]}
    finally:
        exp.STOP.set()
        exp.WORKER.join(timeout=3)


def test_agent_chart_controls(folder, monkeypatch):
    from koi.projects import reports
    write(folder, 3)
    run, = exp.attach("test", "card", "A", ".")
    assert exp.panel("test", pin=["loss", "reward"], smoothing=.3)["pins"]["loss"]
    exp.panel("test", unpin=["loss"])
    assert exp.panel("test")["smoothing"] == .3
    assert not exp.panel("test")["pins"]["loss"]
    assert exp.panel("other") == {}
    with pytest.raises(ValueError):
        exp.panel("test", pin=["unknown"])
    saved = {"content": "Results"}
    monkeypatch.setattr(reports, "read_card_report", lambda *args: saved)
    monkeypatch.setattr(reports, "write_card_report", lambda *args: saved.update(content=args[-1]))
    for _ in range(2):
        exp.main(["report", "test", "--card", "card", "--metric", "loss", "--metric", "reward"])
    assert saved["content"].count("```experiment") == 1
    assert run["id"] in saved["content"]


def test_missing_metric_does_not_replace_report(folder):
    import json
    from koi.experiment_charts import freeze
    path = folder / "reports" / "test.md"
    path.parent.mkdir()
    (path.parent / "index.json").write_text(json.dumps({"card": path.name}))
    original = '```experiment\n{"metrics":["missing"],"runs":["r"]}\n```\n'
    path.write_text(original)
    def tree(column):
        return Obj(id="test", boards=[Obj(id="board", cards=[Obj(id="card", column_id=column)])])
    files = {}
    with pytest.raises(ValueError, match="недоступен"):
        freeze(folder, tree("done"), tree("running"), files)
    assert not files and path.read_text() == original


def test_training_status_is_independent_of_log_access(folder):
    import os
    import sys
    from pathlib import Path
    write(folder, 1)
    run, = exp.attach("test", "card", "A", ".")
    assert run["training"] == "unknown"
    exp.main(["state", "test", "--run", run["id"], "--state", "queued"])
    assert refresh()["training"] == "queued"
    marker = folder / ".researcheros-status"
    marker.write_text("running")
    assert refresh()["training"] == "running"
    os.utime(marker, (1, 1))
    assert refresh()["training"] == "unknown"
    wrapper = Path(__file__).resolve().parents[1] / "scripts/track-training.py"
    for code, expected in [(0, "finished"), (1, "failed"), (130, "cancelled")]:
        result = subprocess.run([sys.executable, wrapper, folder, sys.executable, "-c", f"exit({code})"])
        assert result.returncode == code
        current = refresh()
        assert current["status"] == "connected" and current["training"] == expected


def test_report_requests_only_plotted_history(folder):
    from fastapi.testclient import TestClient
    from api.main import app

    with exp.database() as db:
        for run in ("A", "B"):
            db.execute("INSERT INTO runs(id,project,name) VALUES (?, 'test', ?)", (run, run))
            for tag in ("env/return", "loss", "unused"):
                db.execute("INSERT INTO points VALUES (?,?,1,2)", (run, tag))
    client = TestClient(app)
    url = "/projects/test/experiments"
    rows = client.get(url, params={"run": "B", "metric": ["env/return", "loss"]}).json()
    assert [r["id"] for r in rows] == ["A", "B"]
    assert rows[0]["metrics"] == {}
    assert rows[1]["metrics"] == {"env/return": [[1, 2]], "loss": [[1, 2]]}
    assert all(len(r["metrics"]) == 3 for r in client.get(url).json())
