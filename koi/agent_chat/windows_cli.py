"""Run native CLI binaries inside the Windows sandbox without invoking a Codex model."""
import json
import os
from pathlib import Path
from contextlib import contextmanager

from koi.agent_chat import filesystem_scope as scope


def native_binary(binary):
    if not binary:
        return None
    path = Path(binary)
    if not path.is_absolute():
        return None
    if path.suffix.lower() == ".exe" and path.is_file():
        return path
    if path.name.lower() == "codex.cmd":
        packages = path.parent / "node_modules" / "@openai" / "codex" / "node_modules" / "@openai"
        for arch in ("x64", "arm64"):
            target = "x86_64" if arch == "x64" else "aarch64"
            exe = packages / f"codex-win32-{arch}" / "vendor" / f"{target}-pc-windows-msvc" / "bin" / "codex.exe"
            if exe.is_file():
                return exe
    if path.name.lower() == "opencode.cmd":
        exe = path.parent / "node_modules" / "opencode-ai" / "node_modules" / "opencode-windows-x64" / "bin" / "opencode.exe"
        if exe.is_file():
            return exe
    return None


@contextmanager
def opencode_launch(argv, cwd, directory, env, allow_edits):
    from koi.adapters.agent_backends import AgentBackendError, _codex_bin
    sandbox = native_binary(_codex_bin())
    cli = native_binary(argv[0])
    hint = scope.edit_hint(scope._chat.get() or {})
    if not sandbox or not cli:
        raise AgentBackendError(hint + "\n\nДля защищённого запуска OpenCode в Windows нужны opencode.exe "
                                "и codex.exe с командой sandbox. Проверьте установку OpenCode и Codex CLI.")
    work = Path(cwd).resolve()
    root = scope._code_root.get()
    scratch = Path(directory).resolve()
    targets = scope._windows_targets.get() if allow_edits else ()
    if not allow_edits or root is None or work in targets:
        work = scratch / "work"
        work.mkdir()
    elif not work.is_relative_to(root) or any(
        work.is_relative_to(path) or path.is_relative_to(work) for path in scope._active.get()[0]
    ):
        raise AgentBackendError("Для запуска OpenCode выберите отдельную рабочую папку репозитория.")
    home = scratch / "codex"
    home.mkdir()
    child = dict(os.environ if env is None else env)
    child.update(CODEX_HOME=str(home), TEMP=str(scratch), TMP=str(scratch),
                 XDG_CACHE_HOME=str(scratch / "cache"), XDG_STATE_HOME=str(scratch / "state"))
    # OpenCode stores its own session database beside its provider configuration.
    data = Path(child.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "opencode"
    if not data.is_absolute() or data.resolve() != data or any(
        data.is_relative_to(path) or path.is_relative_to(data) for path in scope._active.get()[0]
    ):
        raise AgentBackendError("Папка данных OpenCode должна быть отделена от исследовательских материалов.")
    data.mkdir(parents=True, exist_ok=True)
    roots = json.dumps([p.as_posix() for p in (*targets, data)], ensure_ascii=False)
    command = [str(sandbox), "sandbox", "-c", 'windows.sandbox="unelevated"',
               "-c", 'sandbox_mode="workspace-write"', "-c", "sandbox_workspace_write.network_access=true",
               "-c", "sandbox_workspace_write.writable_roots=" + roots,
               "--", str(cli), *argv[1:]]
    token = scope._windows_codex.set(command)
    try:
        yield command, work, child
    finally:
        scope._windows_codex.reset(token)
