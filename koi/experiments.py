"""Card-scoped TensorBoard scalar reader. Only the local CLI registers sources."""
import argparse
from contextlib import contextmanager, closing
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import struct
import subprocess
import threading
import time

from koi.adapters.workspace import get_workspace

DB = get_workspace().run_dir / "experiments.sqlite3"
STATES = ("queued", "running", "finished", "failed", "cancelled", "paused", "unknown")
STOP = threading.Event()
WORKER = None


@contextmanager
def database():
    DB.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(DB, timeout=10)) as db, db:
        db.row_factory = sqlite3.Row
        db.executescript("""
        CREATE TABLE IF NOT EXISTS panel(
          project TEXT PRIMARY KEY, prefs TEXT);
        CREATE TABLE IF NOT EXISTS runs(
          id TEXT PRIMARY KEY, project TEXT, card TEXT, title TEXT, method TEXT,
          name TEXT, host TEXT, folder TEXT, offsets TEXT DEFAULT '{}',
          status TEXT DEFAULT 'waiting', checked REAL, updated REAL);
        CREATE TABLE IF NOT EXISTS training_state(
          run TEXT PRIMARY KEY, state TEXT NOT NULL, observed REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS points(
          run TEXT, tag TEXT, step INTEGER, value REAL, PRIMARY KEY(run,tag,step));
        """)
        yield db


# Same bounded reader on either machine. Only the fixed script is executed;
# paths and offsets are JSON on stdin. The remote host needs only Python 3.
READER = """
import base64, os, time
folder = os.path.expanduser(folder)
if not os.path.isdir(folder):
    raise FileNotFoundError()
def events(path):
    return 'tfevents.' in path and not path.endswith('.profile-empty')
if discover:
    result = [root for root, _, files in os.walk(folder) if any(map(events, files))][:200]
else:
    result = []
    remaining = 8388608
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if not events(name) or os.path.islink(path) or not os.path.isfile(path):
            continue
        with open(path, 'rb') as f:
            stat = os.fstat(f.fileno())
            inode, pos = offsets.get(name, [0, 0])
            if inode != stat.st_ino or stat.st_size < pos:
                pos = 0
            f.seek(pos)
            data = f.read(remaining)
            remaining -= len(data)
            if data:
                result.append([name,stat.st_ino,pos,base64.b64encode(data).decode()])
            if not remaining:
                break
    marker = os.path.join(folder, ".researcheros-status")
    state = None
    if os.path.isfile(marker) and not os.path.islink(marker):
        try:
            with open(marker, "rb") as f:
                state = f.read(32).decode("ascii").strip()
                if state == "running" and time.time() - os.fstat(f.fileno()).st_mtime > 120:
                    state = "unknown"
        except (OSError, UnicodeError):
            pass
    result = [result, state]

"""


def ssh_args(host):
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._-]*', host):
        raise ValueError("Укажи SSH-алиас без параметров")
    config = subprocess.run(["ssh", "-G", host], capture_output=True, timeout=8, check=True).stdout
    args = ["ssh", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=8"]
    if not re.search(rb"(?m)^controlpath (?!none$)", config):
        root = Path.home() / ".ssh" / "researcheros"
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        args += ["-S", str(root / "%C")]
    return args


def read_source(host, folder, offsets, discover=False):
    import base64
    if host:
        import shlex
        cmd = ssh_args(host) + ["-o", "BatchMode=yes", host, "python3 -c " + shlex.quote(
            "import json,sys\nfolder,offsets,discover=json.load(sys.stdin)\n" + READER + "\nprint(json.dumps(result))")]
        result = subprocess.run(cmd, input=json.dumps([folder,offsets,discover]), text=True, capture_output=True, timeout=25)
        if result.returncode == 255:
            raise ConnectionError()
        if result.returncode:
            raise OSError()
        rows = json.loads(result.stdout)
    else:
        scope = dict(folder=folder, offsets=offsets, discover=discover)
        exec(READER, scope)
        rows = scope["result"]
    if discover:
        return rows
    chunks, state = rows
    return [(name, inode, pos, base64.b64decode(blob)) for name, inode, pos, blob in chunks], state


def checksum(data):
    import google_crc32c
    crc = google_crc32c.value(data)
    return (((crc >> 15) | (crc << 17)) + 0xa282ead8) & 0xffffffff


def parse(data, run, points):
    from tensorboard.compat.proto.event_pb2 import Event
    from tensorboard.util.tensor_util import make_ndarray
    pos = 0
    while pos + 12 <= len(data):
        size, crc = struct.unpack_from("<QI", data, pos)
        if checksum(data[pos:pos+8]) != crc:
            raise ValueError("CRC")
        if size + 16 > 8388608:
            raise OverflowError()
        end = pos + 12 + size
        if end + 4 > len(data):
            break
        record = data[pos+12:end]
        if checksum(record) != struct.unpack_from("<I", data, end)[0]:
            raise ValueError("CRC")
        event = Event.FromString(record)
        for v in event.summary.value:
            if v.HasField("simple_value"):
                value = v.simple_value
            elif v.HasField("tensor") and not v.tensor.tensor_shape.dim and v.tensor.dtype in (1, 2, 3, 9, 19):
                value = float(make_ndarray(v.tensor).item())
            else:
                continue
            if math.isfinite(value):
                points.append((run, v.tag, event.step, value))
        pos = end + 4
    return pos


def refresh(row):
    offsets = json.loads(row["offsets"])
    points = []
    state = None
    try:
        chunks, state = read_source(row["host"], row["folder"], offsets)
        for name, inode, pos, data in chunks:
            offsets[name] = [inode, pos + parse(data, row["id"], points)]
        status = "connected" if points or row["updated"] else "waiting"
    except (ConnectionError, subprocess.SubprocessError):
        status = "ssh_error"
    except OSError:
        status = "source_error"
    except OverflowError:
        status = "event_too_large"
    except Exception:
        status = "invalid_data"
    with database() as db:
        if status not in ("connected", "waiting"):
            offsets, points = json.loads(row["offsets"]), []
        now = time.time()
        changed = db.execute("""UPDATE runs SET offsets=?, status=?, checked=?, updated=?
            WHERE id=? AND offsets=? AND checked IS ?""",
            (json.dumps(offsets), status, now, now if points else row["updated"],
             row["id"], row["offsets"], row["checked"]))
        if changed.rowcount:
            if state in STATES:
                db.execute("INSERT OR REPLACE INTO training_state VALUES (?,?,?)", (row["id"], state, now))
            db.executemany("INSERT OR REPLACE INTO points VALUES(?,?,?,?)", points)


def collect():
    while not STOP.is_set():
        with database() as db:
            rows = db.execute("SELECT * FROM runs ORDER BY checked").fetchall()
        for row in rows:
            if STOP.is_set():
                return
            refresh(row)
        STOP.wait(10)


def start():
    global WORKER
    if not WORKER or not WORKER.is_alive():
        STOP.clear()
        WORKER = threading.Thread(target=collect, daemon=True, name="tensorboard-reader")
        WORKER.start()


def snapshot(project, selected=None, metric=None, history=True, *, chart_runs=None, chart_metrics=None):
    with database() as db:
        result = []
        for row in db.execute("""SELECT id,card,title,method,name,host,status,checked,updated,
                              CASE WHEN state='running' AND observed < ? THEN 'unknown'
                                   ELSE coalesce(state, 'unknown') END AS training
                              FROM runs LEFT JOIN training_state ON run=id
                              WHERE project=? ORDER BY method,title,name""", (time.time()-120, project)):
            if selected and row["id"] not in selected:
                continue
            series = {}
            # Keep project order for consistent chart colors, even for unplotted runs.
            if chart_runs and row["id"] not in chart_runs:
                result.append(dict(row, metrics=series))
                continue
            query = "SELECT tag,count(*) FROM points WHERE run=?"
            params = [row["id"]]
            if chart_metrics:
                query += " AND tag IN (" + ",".join("?" for _ in chart_metrics) + ")"
                params.extend(chart_metrics)
            for tag, count in db.execute(query + " GROUP BY tag", params):
                if metric and tag != metric:
                    continue
                if history:
                    series[tag] = [list(p) for p in db.execute("""
                        SELECT step,value FROM (SELECT step,value,row_number() OVER(ORDER BY step) AS n
                        FROM points WHERE run=? AND tag=?) WHERE (n-1)%?=0 OR n=? ORDER BY step""",
                        (row["id"], tag, (count+999)//1000, count))]
                else:
                    series[tag] = list(db.execute("""SELECT step,value FROM points WHERE run=? AND tag=?
                        ORDER BY step DESC LIMIT 1""", (row["id"], tag)).fetchone())
            result.append(dict(row, metrics=series))
        return result


def attach(project, card, name, folder, host=""):
    from koi.adapters.repository import load_project
    from koi.adapters.paths import code_root
    tree = load_project(project, sync_reports=False)
    matches = [(b, c) for b in tree.boards for c in b.cards if c.id == card] if tree else []
    if len(matches) != 1:
        raise ValueError("Карточка не найдена в проекте")
    board, item = matches[0]
    method = next((n.title for n in tree.nodes if n.id == board.owner_node_id), board.id)
    if host:
        ssh_args(host)
        if not folder.startswith(("/", "~/")):
            raise ValueError("Нужен абсолютный путь на сервере")
    else:
        folder = str((code_root(project) / Path(folder).expanduser()).resolve())
    key = hashlib.sha256(json.dumps([project, card, host, folder]).encode()).hexdigest()[:16]
    with database() as db:
        db.execute("""INSERT INTO runs(id,project,card,title,method,name,host,folder)
            VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,title=excluded.title,method=excluded.method""",
            (key, project, card, item.title, method, name, host, folder))
        row = db.execute("SELECT * FROM runs WHERE id=?", (key,)).fetchone()
    refresh(row)
    return snapshot(project, [key], history=False)


def sync(project):
    """Retry only previously configured remote sources, preserving their offsets."""
    with database() as db:
        failed = db.execute("""SELECT * FROM runs WHERE project=? AND host!=''
            AND status IN ('ssh_error','source_error')""", (project,)).fetchall()
    for row in failed:
        refresh(row)
    return snapshot(project, history=False)


def panel(project, *, pin=(), unpin=(), smoothing=None):
    if smoothing is not None and not 0 <= smoothing <= .9:
        raise ValueError("Сглаживание от 0 до 0.9")
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT prefs FROM panel WHERE project=?", (project,)).fetchone()
        prefs = json.loads(row[0]) if row else {}
        revision = str(time.time_ns())
        if pin or unpin:
            tags = {r[0] for r in db.execute("SELECT DISTINCT tag FROM points JOIN runs ON runs.id=points.run WHERE project=?", (project,))}
            unknown = set(pin) - tags
            if unknown:
                raise ValueError("Неизвестные графики: " + ", ".join(sorted(unknown)))
            changes = prefs.setdefault("pins", {})
            prefs.setdefault("pinVersions", {}).update(dict.fromkeys([*pin, *unpin], revision))
            for tag in pin:
                changes[tag] = True
            for tag in unpin:
                changes[tag] = False
        if smoothing is not None:
            prefs["smoothing"] = smoothing
            prefs["smoothingVersion"] = revision
        if pin or unpin or smoothing is not None:
            prefs["revision"] = revision
            db.execute("INSERT OR REPLACE INTO panel VALUES(?,?)", (project, json.dumps(prefs)))
        return prefs


def append_charts(project, card, metrics, ids, smoothing):
    from koi.adapters.repository import load_project
    from koi.projects import reports
    from koi.experiment_charts import series
    tree = load_project(project, sync_reports=False)
    matches = [(b.id, c) for b in tree.boards for c in b.cards if c.id == card] if tree else []
    if len(matches) != 1 or matches[0][1].column_id == "done":
        raise ValueError("Выберите незавершённую карточку проекта")
    board = matches[0][0]
    rows = snapshot(project)
    ids = ids or [r["id"] for r in rows if r["card"] == card and any(t in r["metrics"] for t in metrics)]
    config = dict(metrics=metrics, runs=ids, smoothing=smoothing or 0)
    series(config, rows)
    fence = "```experiment\n" + json.dumps(config, ensure_ascii=False) + "\n```"
    report = reports.read_card_report(project, board, card)
    if fence not in report["content"]:
        reports.write_card_report(project, board, card, report["content"].rstrip() + "\n\n" + fence + "\n")
    return config


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["discover","attach","status","metrics","compare","detach","login","sync","panel","report","state"])
    parser.add_argument("project")
    parser.add_argument("--state", choices=STATES)
    parser.add_argument("--card")
    parser.add_argument("--name")
    parser.add_argument("--dir")
    parser.add_argument("--host", default="")
    parser.add_argument("--run", action="append")
    parser.add_argument("--metric", action="append")
    parser.add_argument("--pin", action="append", default=[])
    parser.add_argument("--unpin", action="append", default=[])
    parser.add_argument("--smoothing", type=float)
    a = parser.parse_args(argv)
    try:
        if a.operation == "login":
            return subprocess.call(ssh_args(a.host) + ["-M", "-fN", "-o", "ControlPersist=30m", a.host])
        if a.operation == "state":
            if not a.state or not a.run or len(a.run) != 1:
                parser.error("state requires one --run and --state")
            with database() as db:
                changed = db.execute("""INSERT OR REPLACE INTO training_state
                    SELECT id,?,? FROM runs WHERE project=? AND id=?""", (a.state, time.time(), a.project, a.run[0]))
                if not changed.rowcount:
                    raise ValueError("Запуск не найден")
            result = snapshot(a.project, a.run, history=False)
        elif a.operation == "panel":
            result = panel(a.project, pin=a.pin, unpin=a.unpin, smoothing=a.smoothing)
        elif a.operation == "report":
            if not a.card or not a.metric:
                parser.error("--card and --metric required")
            result = append_charts(a.project, a.card, a.metric, a.run, a.smoothing)
        elif a.operation == "discover":
            if not a.dir:
                parser.error("--dir required")
            from koi.adapters.paths import code_root
            folder = a.dir if a.host else str(code_root(a.project) / Path(a.dir).expanduser())
            result = read_source(a.host, folder, {}, True)
        elif a.operation == "attach":
            if not all([a.card, a.name, a.dir]):
                parser.error("--card --name --dir required")
            result = attach(a.project, a.card, a.name, a.dir, a.host)
        elif a.operation == "sync":
            result = sync(a.project)
        elif a.operation == "detach":
            if not a.run or len(a.run) != 1:
                parser.error("one --run required")
            with database() as db:
                deleted = db.execute("DELETE FROM runs WHERE project=? AND id=?", (a.project,a.run[0]))
                if deleted.rowcount:
                    db.execute("DELETE FROM points WHERE run=?", (a.run[0],))
                    db.execute("DELETE FROM training_state WHERE run=?", (a.run[0],))
                result = {"detached": bool(deleted.rowcount)}
        else:
            result = snapshot(a.project, a.run, a.metric[0] if a.metric else None, a.operation != "status")
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.error(str(error) or "Проверь SSH и доступ к папке")
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
