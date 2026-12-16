"""Opt-in OpenCode turns. Compare research files, never infer who changed them."""
from contextlib import contextmanager
from contextvars import ContextVar
from difflib import unified_diff
from hashlib import sha256
import json
import os
from pathlib import Path
from stat import S_ISREG
import tempfile
import threading

from koi.adapters import agent_chat_activity, project_mount
from koi.agent_chat import filesystem_scope as scope

_turn = ContextVar("trusted_opencode", default=False)
_command = ContextVar("trusted_command", default=None)
_lock = threading.Lock()
_LIMIT = 256 * 1024
_INTERVAL = 2


def active():
    return _turn.get()


@contextmanager
def permit(argv):
    token = _command.set(argv)
    try:
        yield
    finally:
        _command.reset(token)


def permitted(argv):
    return active() and argv is _command.get()


def _file(item_id):
    return agent_chat_activity._path(item_id).with_suffix(".changes.json")


def _save(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as f:
        json.dump(rows, f, ensure_ascii=False)
    os.replace(f.name, path)


def _rows(item_id):
    try:
        return json.loads(_file(item_id).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []


def summary(item_id):
    return [{"id": row["id"], "name": row["name"], "kind": row["kind"]} for row in _rows(item_id)]


def _safe(root, path):
    return (path.is_relative_to(root) and path.resolve() == path
            and not any(part.startswith(".") or ":" in part for part in path.relative_to(root).parts)
            and path.suffix.lower() not in {".pem", ".key", ".pfx", ".env", ".p12"}
            and path.stem.lower() not in {"credentials", "secrets", "auth", "id_rsa", "id_ed25519"})


def _read(path, stat=None):
    stat = stat or path.stat()
    if stat.st_size > _LIMIT or path.suffix.lower() not in {".md", ".txt", ".json", ".tex", ".bib", ".csv", ".excalidraw"}:
        return (f"{stat.st_size}-{stat.st_mtime_ns}", None)
    data = path.read_bytes()
    try:
        text = data.decode("utf-8")
    except UnicodeError:
        text = None
    return (sha256(data).hexdigest(), text)


def _snapshot(roots, targets, cache):
    files = {}
    remaining = 32 * 1024 * 1024
    seen = set()
    for project, root in roots.items():
        for folder, dirs, names in os.walk(root):
            base = Path(folder)
            dirs[:] = [d for d in dirs if not d.startswith(".") and (base / d).resolve() == base / d]
            for name in names:
                path = base / name
                if any(path.is_relative_to(target) for target in targets):
                    continue
                try:
                    st = path.lstat()
                    if not S_ISREG(st.st_mode) or st.st_nlink != 1:
                        continue
                    version = (st.st_ino, st.st_mtime_ns, st.st_ctime_ns, st.st_size)
                    if path not in cache or cache[path][0] != version:
                        if not _safe(root, path):
                            continue
                        digest, text = _read(path, st)
                        cache[path] = (version, digest, text if remaining >= st.st_size else None)
                    _, digest, text = cache[path]
                    seen.add(path)
                    if text is not None:
                        remaining -= st.st_size
                    files[project, path.relative_to(root).as_posix()] = (digest, text)
                except (FileNotFoundError, NotADirectoryError):
                    continue
    for missing in cache.keys() - seen:
        del cache[missing]
    return files


def _changes(before, after, roots):
    rows = []
    for project, name in sorted(before.keys() | after.keys()):
        key = project, name
        old, a = before.get(key, (None, ""))
        new, b = after.get(key, (None, ""))
        if old == new:
            continue
        structured = name in {"project.md", "research.json", "reports/index.json"} or name.endswith(".card.json")
        token = sha256(json.dumps([project, name, old, new]).encode()).hexdigest()
        rows.append(dict(id=token, project=project, root=str(roots[project]), relative=name,
                         name=f"{project}/{name}", kind="created" if old is None else "deleted" if new is None else "modified",
                         old=a, new=b, digest=new, structured=structured))
    return rows


@contextmanager
def watch(item):
    if not (item.get("trusted_opencode") is True and item.get("cli_agent") == "opencode" and item.get("project_id")):
        yield ""
        return
    chat = scope._chat.get()
    if not chat or chat.get("project_id") != item["project_id"]:
        raise ValueError("Missing chat scope")
    roots = {m.project_id: m.koi_root.resolve() for m in project_mount.list_mounts()}
    if item["project_id"] not in roots:
        raise ValueError("Missing research tree")
    targets = tuple(scope._active.get()[1])
    path = _file(item["id"])
    cache = {}
    before = _snapshot(roots, targets, cache)
    stop = threading.Event()
    last = []

    def scan():
        nonlocal last
        rows = _changes(before, _snapshot(roots, targets, cache), roots)
        if rows != last:
            _save(path, rows)
            last = rows

    def poll():
        while not stop.wait(_INTERVAL):
            try:
                scan()
            except OSError:
                # A Windows editor can briefly lock a file during replacement.
                continue

    _save(path, [])
    worker = threading.Thread(target=poll, daemon=True)
    worker.start()
    token = _turn.set(True)
    try:
        yield ("\n\n" + scope.edit_hint(chat) + " Другие материалы можно только читать. "
               "Структуру меняй только через инструменты ResearcherOS. "
               "Не изменяй другие проекты. Разрешённые пути для прямой записи материалов: "
               + json.dumps([str(p) for p in targets], ensure_ascii=False))
    finally:
        _turn.reset(token)
        stop.set()
        worker.join()
        try:
            scan()
        except OSError:
            from koi.adapters.agent_chat_queue import note_scope_denial
            note_scope_denial(item["id"], "Не удалось проверить все изменения OpenCode. Проверьте файлы вручную.")


def review(item, change_id, *, undo=False):
    with _lock:
        rows = _rows(item["id"])
        row = next((r for r in rows if r["id"] == change_id), None)
        if not row:
            raise ValueError("Изменение больше недоступно.")
        a, b = row["old"], row["new"]
        diff = None
        if a is not None and b is not None:
            diff = "\n".join(unified_diff(a.splitlines(), b.splitlines(), "До", "После", lineterm=""))
            if not diff:
                diff = "Изменились окончания строк." if a != b else "Пустой файл."
        can_undo = diff is not None and not row["structured"] and item["status"] == "answered"
        if not undo:
            return dict(diff=diff, can_undo=can_undo, name=row["name"], kind=row["kind"])
        mount = project_mount.get_mount(row["project"])
        if not can_undo or not mount or str(mount.koi_root.resolve()) != row["root"]:
            raise ValueError("Автоматическая отмена недоступна.")
        root = mount.koi_root.resolve()
        path = root / row["relative"]
        if not _safe(root, path) or not path.parent.is_dir():
            raise ValueError("Путь к файлу изменился.")
        if row["kind"] == "deleted":
            with path.open("xb") as f:
                f.write(a.encode())
        else:
            if not path.is_file() or path.stat().st_nlink != 1 or _read(path)[0] != row["digest"]:
                raise ValueError("Файл изменился после проверки. Новая версия сохранена.")
            if row["kind"] == "created":
                path.unlink()
            else:
                with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
                    f.write(a.encode())
                os.chmod(f.name, path.stat().st_mode)
                os.replace(f.name, path)
        rows.remove(row)
        _save(_file(item["id"]), rows)
        return {"ok": True}
