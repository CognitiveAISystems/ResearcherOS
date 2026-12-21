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
    monkeypatch.setattr("koi.adapters.paths.koi_root", lambda project: tmp_path)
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
    cached, = exp.snapshot("test", chart_runs={row["id"]}, chart_metrics={"loss"})
    assert cached["updated"] == row["updated"]
    assert cached["metrics"]["loss"] == [[3, 2.5]]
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
    refresh()
    assert [e["text"] for e in exp.journal("test",run["id"])].count("Статус запуска · running") == 1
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


def test_registration_and_state_roll_back_on_journal_failure(folder, monkeypatch):
    run, = exp.attach("test", "card", "A", ".")
    def denied(*args, **kwargs):
        raise PermissionError("Operation not permitted")
    monkeypatch.setattr(exp, "journal", denied)
    with pytest.raises(PermissionError):
        exp.attach("test", "card", "B", ".", attempt="b")
    with pytest.raises(PermissionError):
        exp.attach("test", "card", "C", None)
    with pytest.raises(PermissionError):
        exp.set_state("test", run["id"], "failed")
    with exp.database() as db:
        assert db.execute("SELECT id FROM runs").fetchall()[0][0] == run["id"]
        assert db.execute("SELECT count(*) FROM runs").fetchone()[0] == 1
        assert not db.execute("SELECT * FROM training_state").fetchall()
    assert exp.snapshot("test")[0]["id"] == run["id"]


@pytest.mark.parametrize("workflow",[False,True])
def test_card_agent_journal_through_host(folder, monkeypatch, workflow):
    from koi.agent_chat import research, research_runtime, conversations
    monkeypatch.setattr(research,"PATH",folder/"research.db")
    monkeypatch.setattr(conversations,"find",lambda cid: dict(kind="report",project_id="test",card_id="card"))
    turn = research.create_run("chat","aq-pilot","test","pilot")
    parent = research.register(turn,"Координатор","pilot","codex",allow_edits=not workflow)
    with research._db() as db:
        if workflow:
            db.execute("UPDATE runs SET metadata=? WHERE id=?",('{"journal_card":"card"}',turn))
        db.execute("UPDATE participants SET status='running' WHERE id=?",(parent,))
    monkeypatch.setenv("KOI_EXPERIMENT_TURN",turn)
    with research_runtime.broker("aq-pilot"):
        begin = ["begin","test","--card","card","--name","Pilot","--attempt","1"]
        exp.main(begin)
        exp.main(begin)
        run, = exp.snapshot("test")
        exp.main(["journal","test","--run",run["id"],"--note","OK"])
        exp.main(["state","test","--run",run["id"],"--state","finished"])
        with pytest.raises(SystemExit):
            exp.main(["journal","test","--card","other","--run",run["id"],"--note","bad"])
        assert len(exp.journal("test", run["id"])) == 3
        tb = folder / "tb-025"
        tb.mkdir()
        write(tb, 1)
        attach = ["attach","test","--card","card","--name","Training","--attempt","025","--dir"]
        exp.main(attach + [tb.name])
        exp.main(attach + [str(tb)])
        rows = [r for r in exp.snapshot("test") if r["name"]=="Training"]
        assert len(rows)==1 and rows[0]["metrics"]["loss"] == [[1,2.5]]
        assert exp.journal("test", rows[0]["id"], card="card")
        with pytest.raises(SystemExit):
            exp.main(attach + [".."])
        with pytest.raises(SystemExit):
            exp.main(attach + [tb.name,"--card","other"])


def test_journals_are_scoped_and_persistent(folder, capsys):
    exp.main(["begin","test","--card","card","--name","Локальный"])
    local, = exp.snapshot("test")
    assert local["status"] == "local"
    run, = exp.attach("test", "card", "A", ".")
    exp.main(["journal","test","--run",run["id"],"--note","Сбой\\nлог", "--actor","Дебагер"])
    exp.main(["state","test","--run",run["id"],"--state","failed"])
    exp.attach("test", "card", "A", ".")
    entries = exp.journal("test",run["id"])
    assert len(entries)==3 and entries[1]["actor"]=="Дебагер" and "failed" in entries[-1]["text"]
    assert len(exp.journal("test",local["id"]))==1
    assert len(list((folder/"run-journals").glob("*.jsonl")))==2
    with pytest.raises(ValueError):
        exp.journal("other",run["id"])
    with pytest.raises(ValueError):
        exp.journal("test",run["id"],card="other",note="wrong")
    (folder/"run-journals"/(run["id"]+".jsonl")).unlink()
    assert exp.journal("test",run["id"]) == []


def test_workflow_notes_require_exact_card(folder, monkeypatch):
    from koi.agent_chat import workflows
    run, = exp.attach("test", "card", "A", None)
    warnings = []
    monkeypatch.setattr(workflows, "notice", lambda flow, message: warnings.append(message))
    answer = dict(journal_entries=[dict(run=run["id"], note="Проверил конфигурацию")])
    for card in ("other", "card"):
        workflows.record_journal(dict(scope=dict(project_id="test",card_id=card)), "Дебагер", answer)
    assert len(warnings) == 1
    entries = exp.journal("test",run["id"])
    assert len(entries)==2 and entries[-1]["actor"]=="Дебагер"


def test_retry_in_same_folder_has_separate_journal(folder):
    old, = exp.attach("test","card","First",".")
    exp.main(["state","test","--run",old["id"],"--state","failed"])
    before = exp.journal("test",old["id"])
    exp.main(["attach","test","--card","card","--name","Retry","--dir",".","--attempt","second"])
    new, = exp.attach("test","card","Retry",".",attempt="second")
    assert old["id"] != new["id"]
    assert exp.attach("test","card","Retry",".")[0]["id"]==new["id"]
    exp.journal("test",new["id"],note="OK")
    assert exp.journal("test",old["id"])==before
    assert exp.snapshot("test",[old["id"]])[0]["status"]=="archived"
    assert len(exp.snapshot("test"))==2
    assert old["id"] in exp.journal("test",new["id"])[0]["text"]


def test_cycle_registers_each_attempt(folder):
    from koi.agent_chat import workflows
    flow = dict(scope=dict(project_id='test',card_id='card'),plan=dict(card_cycle=True),phase='execute')
    for key in ['one','one','two']:
        workflows.record_journal(flow,'Оркестратор',dict(journal_entries=[dict(attempt=key,name=key,note='Проверка')]))
    rows=exp.snapshot('test')
    assert len(rows)==2
    assert [len(exp.journal('test',r['id'])) for r in rows]==[3,2]
