"""Open an interactive Cursor agent terminal with a prompt on its command line."""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def find_agent_bin() -> Path | None:
    found = shutil.which("agent")
    if found:
        return Path(found)
    fallback = Path.home() / ".local" / "bin" / "agent"
    return fallback if fallback.is_file() and os.access(fallback, os.X_OK) else None


def agent_terminal_shell(prompt_path: Path, cwd: Path, agent_bin: Path) -> str:
    # ponytail: the shell expands $(cat) into argv so agent keeps a real TTY.
    # Ceiling is ARG_MAX (~1MB on macOS); a subgraph prompt is a few KB.
    return (
        f"cd {shlex.quote(str(cwd))} && "
        f'{shlex.quote(str(agent_bin))} --trust "$(cat {shlex.quote(str(prompt_path))})"'
    )


def _applescript_string(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def open_agent_terminal(prompt: str, cwd: Path) -> Path:
    """Write the prompt aside and open Terminal.app running ``agent`` on it.

    The file stays in the temp directory: Terminal reads it after this returns.
    """
    if sys.platform != "darwin":
        raise OSError("Интерактивный терминал агента доступен только на macOS.")
    agent_bin = find_agent_bin()
    if agent_bin is None:
        raise FileNotFoundError("agent")
    cwd = Path(cwd).resolve()
    if not cwd.is_dir():
        raise OSError(f"Каталог проекта не найден: {cwd}")
    fd, name = tempfile.mkstemp(prefix="koi-explain-", suffix=".txt")
    path = Path(name)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(prompt)
    shell = agent_terminal_shell(path, cwd, agent_bin)
    script = (
        'tell application "Terminal"\n'
        "activate\n"
        f"do script {_applescript_string(shell)}\n"
        "end tell\n"
    )
    result = subprocess.run(
        ["osascript", "-"],
        input=script,
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "osascript failed").strip()
        raise OSError(detail)
    return path
