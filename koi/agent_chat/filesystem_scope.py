"""Limit direct CLI writes to the chat's research materials on supported platforms."""
from contextlib import ExitStack, contextmanager
from contextvars import ContextVar
from pathlib import Path
import os
import tempfile
import json
import shutil
import sys

from koi.adapters.project_mount import get_mount, list_mounts

_active = ContextVar("chat_filesystem_scope", default=None)


_code_root = ContextVar("chat_code_root", default=None)
_windows_targets = ContextVar("windows_research_targets", default=())
_windows_codex = ContextVar("windows_codex_command", default=None)
_codex_writes = ContextVar("codex_writable_paths", default=None)


_chat = ContextVar("scoped_chat", default=None)


def edit_hint(chat):
    kind = chat.get("kind")
    if kind == "report":
        return ("В этом чате агент может редактировать отчёт и перемещать его карточку между колонками. "
                "Чтобы изменить другие поля карточки, откройте её чат. Новую карточку можно создать кнопкой «+» на канбане.")
    if chat.get("card_id") or kind == "card":
        return ("В этом чате агент может редактировать только текущую карточку и её отчёт. "
                "Чтобы создать карточку, откройте чат канбана или нажмите «+» в нужной колонке.")
    area = {"knowledge": "выбранные материалы раздела «Знания»", "paper": "текущую статью",
            "literature": "текущий раздел литературы", "literature_chat": "текущий обзор",
            "canvas": "текущий холст"}.get(kind)
    if not area:
        area = "этот канбан и его карточки" if chat.get("board_id") else "материалы текущего дерева"
    return f"В этом чате агент может редактировать только {area}. Для других изменений откройте чат нужной области."


def _research_targets(chat, mount):
    root = mount.koi_root.resolve()
    kind = chat.get("kind")
    if kind == "canvas":
        path = root / "sketch.excalidraw"
        return [] if path.is_symlink() else [path]
    if kind == "knowledge":
        if chat.get("document_removed"):
            return []
        paths = chat.get("knowledge_paths") or ["knowledge"]
        return [path for name in paths if (path := (root / name).resolve()).is_relative_to(root / "knowledge")]
    if kind == "paper":
        from koi.paper.catalog import get_paper_slot_dir
        slot = get_paper_slot_dir(mount.project_id, chat["paper_slug"])
        return [slot] if slot and slot.resolve().is_relative_to(root) else []
    if kind in ("literature_chat", "literature"):
        from koi.literature.cluster_orch import literature_dir
        directory = literature_dir(mount.project_id)
        name = chat.get("review_id") or chat.get("literature_run_id")
        if not name or Path(name).name != name or name in (".", "..") or ":" in name:
            return []
        target = directory / name
        return [target.resolve()] if target.resolve() == root / "literature" / name else []
    # Structured tree mutations go through the host tools. An open report can
    # also be edited in place by an agent that uses a file editor.
    from koi.core.card_integrity import report_name
    from koi.core.md_io import parse_project_md
    index_path = root / "reports" / "index.json"
    if not index_path.is_file():
        return []
    index = json.loads(index_path.read_text(encoding="utf-8"))
    if chat.get("card_id"):
        allowed = {chat["card_id"]}
    elif chat.get("board_id") or (chat.get("project_id") and kind in (None, "project", "tree")):
        project = parse_project_md((root / "project.md").read_text(encoding="utf-8"), strict=False)
        allowed = {card.id for board in project.boards
                   if not chat.get("board_id") or board.id == chat["board_id"] for card in board.cards}
    else:
        return []
    targets = []
    for cid in allowed.intersection(index):
        relative = index[cid]
        report_name(relative)
        report = root / "reports" / relative
        if report.is_file() and report.resolve() == report:
            targets.append(report.resolve())
    return targets


@contextmanager
def for_conversation(chat_id):
    from koi.agent_chat.conversations import find
    chat = find(chat_id) if chat_id else None
    mount = get_mount(chat["project_id"]) if chat and chat.get("project_id") else None
    token = code_token = windows_token = None
    if mount and chat.get("kind") != "git_sync":
        from koi.agent_chat.cli import code_checkout
        mounts = list_mounts()
        protected = {m.koi_root.resolve() for m in mounts}
        protected.update(m.code_root.resolve() for m in mounts
                         if m.code_root != mount.code_root and m.code_root.is_dir())
        checkout = code_checkout(mount.project_id)
        code_token = _code_root.set(mount.code_root.resolve() if checkout["code_branch"] else None)
        if not checkout["code_branch"] and mount.code_root.is_dir():
            protected.add(mount.code_root.resolve())
        targets = _research_targets(chat, mount)
        if sys.platform == "win32":
            if chat.get("kind") in ("literature", "literature_chat"):
                windows_token = _windows_targets.set(tuple(p for p in targets if p.is_dir()))
            elif chat.get("card_id"):
                windows_token = _windows_targets.set(tuple(p for p in targets if p.suffix == ".md" and p.is_file()))
            else:
                windows_token = _windows_targets.set(())
        chat_token = _chat.set(chat)
        token = _active.set((protected, targets))
    try:
        yield
    finally:
        if token is not None:
            _active.reset(token)
            _chat.reset(chat_token)
        if windows_token is not None:
            _windows_targets.reset(windows_token)
        if code_token is not None:
            _code_root.reset(code_token)


def windows_scoped():
    return sys.platform == "win32" and _active.get() is not None


def uses_macos_scope():
    return sys.platform == "darwin" and _active.get() is not None


@contextmanager
def codex_launch(allow_edits, output, env, *, argv=None, cwd=None, sandbox=None):
    """Authorize only the scoped Codex invocation on Windows, or prepare Seatbelt on macOS."""
    if sys.platform == "win32" and _active.get() is not None:
        from koi.adapters.agent_backends import AgentBackendError
        if sandbox != ("workspace-write" if allow_edits else "read-only") or not argv:
            raise AgentBackendError("Для чата Windows требуется встроенная песочница Codex.")
        # Free-form flags can override the native sandbox or add unrelated roots.
        options = os.environ.get("KOI_CODEX_ARGS", "").split()
        if options and options != ["-c", "sandbox_workspace_write.network_access=false"]:
            raise AgentBackendError("Для защищённого запуска Codex на Windows уберите дополнительные KOI_CODEX_ARGS.")
        with ExitStack() as stack:
            if allow_edits:
                root = _code_root.get()
                directory = Path(cwd).resolve()
                targets = _windows_targets.get()
                if root is None and targets and directory not in targets:
                    # Never grant the default workspace (often the entire projects folder).
                    scratch = stack.enter_context(tempfile.TemporaryDirectory(prefix="koi-chat-"))
                    argv[argv.index("-C") + 1] = scratch
                elif directory not in targets:
                    if root is None or not directory.is_relative_to(root):
                        raise AgentBackendError("Выберите рабочую папку Git-репозитория и ветку для запуска Codex.")
                    if any(path.is_relative_to(directory) or directory.is_relative_to(path) for path in _active.get()[0]):
                        raise AgentBackendError("Рабочая папка Codex пересекается с защищёнными данными проекта.")
                for target in targets:
                    if target != directory:
                        argv[2:2] = ["--add-dir", str(target)]
            token = _windows_codex.set(argv)
            try:
                yield env
            finally:
                _windows_codex.reset(token)
        return
    if not uses_macos_scope():
        yield env
        return
    from koi.adapters.workspace import get_workspace
    child_env = dict(os.environ if env is None else env)
    home = Path(child_env.get("CODEX_HOME") or Path.home() / ".codex").resolve()
    with tempfile.TemporaryDirectory(prefix="koi-scoped-codex-") as scratch:
        child_env["TMPDIR"] = scratch
        paths = [Path(scratch).resolve(), output.resolve(), get_workspace().run_dir.resolve()]
        paths.extend(home / name for name in ("tmp", "log", "sessions", "shell_snapshots", "installation_id"))
        # SQLite creates sibling journals during a turn. Keep settings, skills
        # and credentials outside the writable portion of the CLI home.
        for database in home.glob("*.sqlite"):
            paths.extend(database.with_name(database.name + suffix)
                         for suffix in ("", "-wal", "-shm", "-journal"))
        if allow_edits:
            paths.extend(_active.get()[1])
            if _code_root.get():
                paths.append(_code_root.get())
        token = _codex_writes.set((paths, allow_edits))
        try:
            yield child_env
        finally:
            _codex_writes.reset(token)


def current_card():
    return (_chat.get() or {}).get("card_id")


def writable_directories():
    scope = _active.get()
    if scope is None:
        return []
    # Windows grants exact targets in codex_launch, never a report’s parent.
    if sys.platform == "win32":
        return []
    return sorted({p if p.is_dir() else p.parent for p in scope[1] if p.parent.is_dir()})


def command(argv):
    scope = _active.get()
    if scope is None:
        return argv
    from koi.agent_chat.trusted import permitted
    if permitted(argv) or (sys.platform == "win32" and argv is _windows_codex.get()):
        return argv
    protected, targets = scope
    if sys.platform == "darwin":
        quote = lambda path: json.dumps(str(path), ensure_ascii=False)
        rules = ["(version 1)(allow default)"]
        codex = _codex_writes.get()
        if codex is not None:
            paths, allow_edits = codex
            rules.append("(deny file-write*)")
            rules.extend(f"(allow file-write* (subpath {quote(path)}))" for path in paths)
            rules.append('(allow file-write* (literal "/dev/null") (literal "/dev/tty"))')
            if not allow_edits:
                targets = []
        for root in sorted(protected):
            exceptions = "".join(f"(require-not (subpath {quote(p)}))" for p in targets
                                 if p.is_relative_to(root))
            rules.append(f"(deny file-write* (require-all (subpath {quote(root)}){exceptions}))"
                         if exceptions else f"(deny file-write* (subpath {quote(root)}))")
        return ["sandbox-exec", "-p", "".join(rules), *argv]
    if sys.platform.startswith("linux") and shutil.which("bwrap"):
        args = ["bwrap", "--die-with-parent", "--bind", "/", "/"]
        for root in sorted(protected):
            args.extend(["--ro-bind", str(root), str(root)])
        for path in targets:
            if path.exists():
                args.extend(["--bind", str(path), str(path)])
        return [*args, "--", *argv]
    from koi.adapters.agent_backends import AgentBackendError
    if sys.platform == "win32":
        raise AgentBackendError(edit_hint(_chat.get() or {}) + "\n\n"
                                "Агент не запущен. В Windows для защищённого запуска в этом чате "
                                "выберите Codex или OpenCode с установленным Codex CLI.")
    raise AgentBackendError("Для запуска CLI в области чата нужна системная изоляция файлов "
                            "(sandbox-exec на macOS или bubblewrap на Linux).")
