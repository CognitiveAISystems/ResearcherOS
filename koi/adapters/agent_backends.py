"""Локальные агент-бэкенды KOI: Codex CLI, OpenRouter, Claude Code CLI и Cursor SDK.

Единая точка запуска LLM-агента для авто-задач (ответы agent-chat,
проверка гипотез с генерацией отчёта). Бэкенд выбирается через
`KOI_AGENT_BACKEND` (по умолчанию `codex,openrouter,claude,cursor` — первый доступный):

- **codex** — локальный Codex CLI в non-interactive режиме (`codex exec`).
  Требуется бинарь `codex` в PATH и локальная авторизация Codex. Модель —
  `KOI_CODEX_MODEL`, доп. флаги — `KOI_CODEX_ARGS`.

- **openrouter** — OpenRouter Chat Completions API. Требуется
  `OPENAI_API_KEY` (по договорённости проекта используем его как ключ
  OpenRouter), модель — `KOI_OPENROUTER_MODEL` (по умолчанию
  `openai/gpt-5.4`).

- **claude** — Claude Code CLI (headless: `claude -p`). Требуется бинарь
  `claude` в PATH (или `KOI_CLAUDE_BIN`) и авторизация CLI
  (`claude login` либо `ANTHROPIC_API_KEY`). Модель — `KOI_CLAUDE_MODEL`,
  доп. флаги — `KOI_CLAUDE_ARGS`.
- **cursor** — Cursor SDK (python-пакет `cursor_sdk`). Требуется
  `CURSOR_API_KEY`; модель — `KOI_AGENT_CHAT_MODEL` (по умолчанию
  composer-2.5).
- **opencode** — локальный OpenCode CLI (headless: `opencode run`). Бинарь —
  программа, установленная в системе, как `codex` и `claude`; явный путь —
  `KOI_OPENCODE_BIN`. Модель — `KOI_OPENCODE_MODEL`, доп. флаги —
  `KOI_OPENCODE_ARGS`. Без правок файлов запускается встроенный агент `plan`,
  с правками — `--auto`, если установленный CLI поддерживает этот флаг.
  `--standalone` также передаётся только при наличии в справке CLI. Ответ собирается из частей `text` потока
  JSON-событий (`--format json`), как `--json` у Codex.
- **Порядок по умолчанию** — `codex,openrouter,claude,cursor,opencode`.

`allow_edits=True` (для эксперимент-агента, который пишет файл отчёта)
у Claude Code включает `--permission-mode acceptEdits` и набор
инструментов из `KOI_CLAUDE_ALLOWED_TOOLS`; Cursor SDK и так работает
в режиме локального агента с правом на правки.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from functools import lru_cache
from collections.abc import Callable
from pathlib import Path

from koi.agent_chat.filesystem_scope import command as scoped_command, writable_directories, uses_macos_scope, codex_launch
from koi.adapters.agent_process import agent_subprocess_env, run_json
from koi.adapters.workspace import get_workspace


def _resolve_cwd(cwd: Path | str | None) -> Path | str:
    if cwd is None:
        return get_workspace().agent_cwd()
    return cwd

DEFAULT_TIMEOUT_S = 1800
DEFAULT_CLAUDE_TOOLS = "Read,Glob,Grep,Bash,Write,Edit"
DEFAULT_OPENROUTER_MODEL = "openai/gpt-5.4"
DEFAULT_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_OPENCODE_READONLY_AGENT = "plan"


class AgentBackendError(RuntimeError):
    """A backend reported a user-facing failure rather than an answer."""


def _codex_bin() -> str | None:
    configured = os.environ.get("KOI_CODEX_BIN", "codex")
    found = shutil.which(configured)
    if found:
        return found
    if configured != "codex":
        return None
    # Finder starts the packaged app without the user's shell PATH. Codex may
    # still be installed with ChatGPT or in the user's local bin directory.
    candidates = (
        Path.home() / ".local" / "bin" / "codex",
        Path("/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"),
        Path.home() / "Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
    )
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None


def _codex_ready() -> bool:
    return _codex_bin() is not None


def _openrouter_api_key() -> str:
    return os.environ.get("OPENAI_API_KEY", "").strip()


def _openrouter_ready() -> bool:
    return bool(_openrouter_api_key())


def _user_cli_bin(name: str, variable: str, *local_dirs: str) -> str | None:
    configured = os.environ.get(variable, name)
    found = shutil.which(configured)
    if found or configured != name:
        return found
    for directory in local_dirs:
        candidate = Path.home() / directory / name
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None


def _claude_bin() -> str | None:
    return _user_cli_bin("claude", "KOI_CLAUDE_BIN", ".local/bin")


def _claude_ready() -> bool:
    return _claude_bin() is not None


def _cursor_cli_bin():
    from koi.literature.cursor_agent_terminal import find_agent_bin

    return find_agent_bin()


def _cursor_cli_ready() -> bool:
    return _cursor_cli_bin() is not None


def _cursor_available() -> bool:
    """Cursor запускается и через SDK, и через CLI: годится любой из путей."""
    return _cursor_sdk_ready() or _cursor_cli_ready()


def _opencode_bin() -> str | None:
    return _user_cli_bin("opencode", "KOI_OPENCODE_BIN", ".opencode/bin", ".local/bin")


def _opencode_ready() -> bool:
    return _opencode_bin() is not None


@lru_cache(maxsize=8)
def _opencode_run_flags(binary: str) -> frozenset[str]:
    # CLI generations expose different flags; ask the installed program, not its version.
    help_text = _list_command([binary, "run", "--help"])
    return frozenset(flag for flag in ("--standalone", "--auto") if flag in help_text)


def _cursor_sdk_ready() -> bool:
    if not os.environ.get("CURSOR_API_KEY", "").strip():
        return False
    try:
        import cursor_sdk  # noqa: F401
    except ImportError:
        return False
    return True


def run_codex_exec(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    externally_sandboxed: bool = False,
    on_event=None,
    is_cancelled=None,
    on_started=None,
    mcp_args=(),
    mcp_env=None,
    codex_options: dict | None = None,
    model: str | None = None,
    raise_on_timeout: bool = False,
    resume_session: str | None = None,
) -> str | None:
    """Non-interactive вызов локального Codex CLI; возвращает финальный текст или None."""
    cwd = _resolve_cwd(cwd)
    bin_path = _codex_bin()
    if not bin_path:
        return None

    # The paper worker already has OS protection; macOS forbids nested Seatbelt.
    externally_sandboxed = externally_sandboxed or uses_macos_scope()
    sandbox_mode = "danger-full-access" if externally_sandboxed else ("workspace-write" if allow_edits else "read-only")
    with tempfile.NamedTemporaryFile(prefix="koi-codex-", suffix=".txt", delete=False) as tmp:
        output_path = Path(tmp.name)
    cmd = [
        bin_path,
        "exec",
        "--skip-git-repo-check",
        "-s",
        sandbox_mode,
        "-C",
        str(cwd),
        "-o",
        str(output_path),
        "-",
    ]
    # Onboarding can resume a timed-out turn only if Codex records its session.
    if resume_session:
        cmd[-1:-1] = ["resume", resume_session]
    elif not raise_on_timeout:
        cmd.insert(2, "--ephemeral")
    model = model or os.environ.get("KOI_CODEX_MODEL", "").strip()
    if codex_options:
        if profile := codex_options.get("codex_profile"):
            cmd[2:2] = ["--profile", profile]
        if effort := codex_options.get("codex_effort"):
            cmd[2:2] = ["-c", f'model_reasoning_effort="{effort}"']
    if model:
        cmd[2:2] = ["-m", model]
    # Research tasks need APIs and local preview servers inside the workspace.
    extra = ["-c", "sandbox_workspace_write.network_access=true"] if allow_edits and not externally_sandboxed else []
    host_handles_registry = bool(mcp_args) and os.environ.get('KOI_CODEX_DOCKER_MCP') == '1'
    if allow_edits and not externally_sandboxed and not host_handles_registry:
        # Desktop state lives outside the code workspace. SQLite also needs
        # permission to create its journal beside the registry.
        run_dir = get_workspace().run_dir
        run_dir.mkdir(parents=True, exist_ok=True)
        extra += ["--add-dir", str(run_dir.resolve())]
    if allow_edits and not externally_sandboxed:
        for path in writable_directories():
            extra += ["--add-dir", str(path)]
    extra += os.environ.get("KOI_CODEX_ARGS", "").split()
    extra += list(mcp_args)
    if extra:
        cmd[2:2] = extra
    failure = ""
    try:
        with codex_launch(allow_edits, output_path, mcp_env, argv=cmd, cwd=cwd,
                          sandbox=sandbox_mode) as child_env:
            if on_event is not None:
                cmd.insert(2, "--json")
                last_message = ""
                completed = False

                def receive(event):
                    nonlocal last_message, failure, completed
                    kind = event.get("type")
                    item = event.get("item") or {}
                    if kind == "item.completed" and item.get("type") == "agent_message":
                        last_message = (item.get("text") or "").strip()
                    elif kind == "turn.completed":
                        completed = True
                    elif kind == "turn.failed":
                        completed = False
                        failure = str(event.get("error") or "turn.failed")
                    elif kind == "error":
                        failure = str(event.get("message") or "error")
                    on_event(event)

                with tempfile.TemporaryFile() as errors:
                    returncode = run_json(cmd, prompt, cwd=cwd, timeout=timeout, on_event=receive,
                                          is_cancelled=is_cancelled, on_started=on_started, env=child_env, stderr=errors)
                    errors.seek(max(0, errors.tell() - 4096))
                    diagnostic = errors.read().decode(errors="replace") if returncode else ""
                stdout = last_message if completed else ""
                if completed:
                    failure = ""
                if failure:
                    diagnostic += "\n" + failure
            else:
                proc = subprocess.run(scoped_command(cmd), input=prompt, capture_output=True,
                                      text=True, encoding="utf-8", cwd=str(cwd), timeout=timeout,
                                      env=agent_subprocess_env(child_env))
                stdout, returncode, diagnostic = proc.stdout, proc.returncode, proc.stderr or ""
        if output_path.exists():
            text = output_path.read_text(encoding="utf-8").strip()
            if text:
                return text
        if returncode == 0 and not failure:
            text = (stdout or "").strip()
            return text or None
        if "input_too_large" in diagnostic or "Input exceeds the maximum length" in diagnostic:
            raise AgentBackendError("Запрос вместе с отчётом и историей чата превышает лимит Codex. "
                                    "Сократите запрос или начните новый чат с этой карточкой.")
        unsupported = re.search(
            r"The '([a-zA-Z0-9_.-]{1,100})' model is not supported when using Codex with a ChatGPT account",
            diagnostic,
        )
        if unsupported:
            raise AgentBackendError(f"Модель {unsupported[1]} недоступна в Codex при входе через ChatGPT")
        if "failed to initialize in-process app-server client: Operation not permitted" in diagnostic:
            raise AgentBackendError("Codex не смог запустить локальный сервис: macOS отклонила операцию при инициализации.")
        if failure:
            # CLI diagnostics may include request data. Report only known categories.
            detail = diagnostic.lower()
            if any(term in detail for term in ("usage limit", "rate limit", "quota", "429")):
                raise AgentBackendError("Codex достиг лимита запросов. Повторите позже.")
            if any(term in detail for term in ("unauthorized", "401", "login required")):
                raise AgentBackendError("Codex не прошёл авторизацию. Проверьте вход в аккаунт.")
            if "model" in detail and any(term in detail for term in ("not supported", "not found", "not available")):
                raise AgentBackendError("Модель Codex недоступна. Выберите другую модель в настройках чата.")
            if any(term in detail for term in ("disconnected", "timed out", "connection reset")):
                raise AgentBackendError("Прервалось соединение с Codex. Повторите запрос.")
            raise AgentBackendError("Codex сообщил об ошибке до завершения ответа. Проверьте выбор модели и повторите запрос.")
        return None
    except subprocess.TimeoutExpired:
        if raise_on_timeout:
            raise
        return None
    except OSError:
        return None
    finally:
        try:
            output_path.unlink(missing_ok=True)
        except OSError:
            pass


def run_openrouter(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    model: str | None = None,
) -> str | None:
    """Вызов OpenRouter Chat Completions API; возвращает финальный текст или None."""
    _resolve_cwd(cwd)
    api_key = _openrouter_api_key()
    if not api_key:
        return None

    payload = {
        "model": model or os.environ.get("KOI_OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL).strip() or DEFAULT_OPENROUTER_MODEL,
        "messages": [
            {
                "role": "user",
                "content": prompt,
            }
        ],
        "temperature": 0.1,
    }
    request = urllib.request.Request(
        os.environ.get("KOI_OPENROUTER_URL", DEFAULT_OPENROUTER_URL).strip() or DEFAULT_OPENROUTER_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": os.environ.get("KOI_OPENROUTER_REFERER", "https://researchos.local"),
            "X-OpenRouter-Title": os.environ.get("KOI_OPENROUTER_TITLE", "ResearchOS"),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read().decode("utf-8", errors="replace")
    except (OSError, TimeoutError, urllib.error.URLError, urllib.error.HTTPError):
        return None

    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return None

    choices = parsed.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    first = choices[0]
    if not isinstance(first, dict):
        return None
    message = first.get("message")
    if not isinstance(message, dict):
        return None
    content = message.get("content")
    if isinstance(content, str):
        text = content.strip()
        return text or None
    if isinstance(content, list):
        text_parts: list[str] = []
        for item in content:
            if not isinstance(item, dict):
                continue
            if item.get("type") == "text" and isinstance(item.get("text"), str):
                text_parts.append(item["text"])
        text = "\n".join(part.strip() for part in text_parts if part.strip()).strip()
        return text or None
    return None


def run_claude_code(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    on_event=None,
    is_cancelled=None,
    on_started=None,
    mcp_args=(),
    mcp_env=None,
    model: str | None = None,
    raise_on_timeout: bool = False,
    resume_session: str | None = None,
) -> str | None:
    """Headless-вызов Claude Code; возвращает финальный текст или None."""
    cwd = _resolve_cwd(cwd)
    bin_path = _claude_bin()
    if not bin_path:
        return None
    cmd = [bin_path, "-p", "--output-format", "text"]
    if resume_session:
        cmd += ["--resume", resume_session]
    model = model or os.environ.get("KOI_CLAUDE_MODEL", "").strip()
    if model:
        cmd += ["--model", model]
    if allow_edits:
        cmd += ["--permission-mode", "acceptEdits"]
        tools = os.environ.get("KOI_CLAUDE_ALLOWED_TOOLS", DEFAULT_CLAUDE_TOOLS)
        if mcp_args:
            tools = ','.join(filter(None, [tools, 'mcp__researcheros__spawn_agents,mcp__researcheros__list_agents']))
        if tools.strip():
            cmd += ["--allowed-tools", tools]
    elif mcp_args:
        cmd += ['--permission-mode', 'plan', '--allowed-tools',
                'Read,Glob,Grep,mcp__researcheros__spawn_agents,mcp__researcheros__list_agents']
    else:
        cmd += ['--tools', 'Read,Glob,Grep', '--strict-mcp-config',
                '--mcp-config', '{"mcpServers":{}}']
    extra = os.environ.get("KOI_CLAUDE_ARGS", "").split()
    cmd += extra
    cmd += list(mcp_args)
    try:
        if on_event is not None:
            cmd[cmd.index("--output-format") + 1] = "stream-json"
            cmd.append("--verbose")
            answer = ""
            failed = False
            def receive(event):
                nonlocal answer, failed
                on_event(event)
                if event.get("type") == "result":
                    answer = str(event.get("result") or "").strip()
                    failed = bool(event.get("is_error"))
            code = run_json(cmd, prompt, cwd=cwd, timeout=timeout,
                            on_event=receive, is_cancelled=is_cancelled, on_started=on_started, env=mcp_env)
            if failed and raise_on_timeout:
                detail = answer.casefold()
                if any(term in detail for term in ("usage limit", "rate limit", "quota", "hit your limit", "429")):
                    raise AgentBackendError("Claude достиг лимита запросов. Повторите позже.")
                if any(term in detail for term in ("not logged in", "unauthorized", "login required", "invalid api key", "401")):
                    raise AgentBackendError("Claude не прошёл авторизацию. Проверьте вход в аккаунт.")
            return answer if code == 0 and not failed and answer else None
        proc = subprocess.run(
            scoped_command(cmd),
            input=prompt,
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=str(cwd),
            timeout=timeout,
            env=agent_subprocess_env(mcp_env),
        )
    except subprocess.TimeoutExpired:
        if raise_on_timeout:
            raise
        return None
    except OSError:
        return None
    if proc.returncode != 0:
        return None
    text = (proc.stdout or "").strip()
    return text or None


def run_cursor_sdk(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    mcp_args=(),
    mcp_env=None,
    on_event=None,
    is_cancelled=None,
    on_started=None,
    model: str | None = None,
) -> str | None:
    """Вызов Cursor SDK; возвращает финальный текст или None."""
    cwd = _resolve_cwd(cwd)
    if mcp_args:
        from koi.agent_chat.runner import _cursor_print_command, find_agent_bin
        binary = find_agent_bin()
        if not binary:
            return None
        answer = ''
        def receive(event):
            nonlocal answer
            if on_event:
                on_event(event)
            if event.get('type') == 'result':
                answer = str(event.get('result') or '').strip()
        command = _cursor_print_command(binary, mode=None if allow_edits else 'ask', force=allow_edits, model=model)
        command += list(mcp_args)
        code = run_json(command, prompt, cwd=cwd, timeout=timeout, on_event=receive,
                        is_cancelled=is_cancelled, on_started=on_started, env=mcp_env)
        return answer if code == 0 and answer else None
    api_key = os.environ.get("CURSOR_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        from cursor_sdk import Agent, AgentOptions, LocalAgentOptions
    except ImportError:
        return None
    try:
        result = Agent.prompt(
            prompt,
            AgentOptions(
                api_key=api_key,
                model=model or os.environ.get("KOI_AGENT_CHAT_MODEL", "composer-2.5"),
                local=LocalAgentOptions(cwd=str(cwd)),
            ),
        )
    except Exception:  # noqa: BLE001 — сетевые/SDK ошибки → попробует другой бэкенд
        return None
    text = (getattr(result, "result", None) or "").strip()
    if not text:
        return None
    if getattr(result, "status", "") not in ("completed", "success", ""):
        return text or None
    return text


def run_opencode(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    on_event=None,
    is_cancelled=None,
    on_started=None,
    mcp_args=(),
    mcp_env=None,
    model: str | None = None,
    raise_on_timeout: bool = False,
    resume_session: str | None = None,
) -> str | None:
    """Non-interactive вызов установленного OpenCode CLI; возвращает финальный текст или None."""
    cwd = _resolve_cwd(cwd)
    bin_path = _opencode_bin()
    if not bin_path:
        return None
    flags = _opencode_run_flags(bin_path)
    cmd = [bin_path, *(["--standalone"] if "--standalone" in flags else []), "run"]
    if resume_session:
        cmd += ["--session", resume_session]
    model = model or os.environ.get("KOI_OPENCODE_MODEL", "").strip()
    if model:
        cmd += ["--model", model]
    if allow_edits:
        cmd += ["--auto"] if "--auto" in flags else []
    else:
        cmd += ["--agent", DEFAULT_OPENCODE_READONLY_AGENT]
    cmd += os.environ.get("KOI_OPENCODE_ARGS", "").split()
    cmd += list(mcp_args)
    cmd += ["--format", "json"]
    answer = ""
    error_message = ""

    def receive(event):
        nonlocal answer, error_message
        if on_event is not None:
            on_event(event)
        if event.get("type") == "error" and isinstance(event.get("error"), dict):
            error = event["error"]
            data = error.get("data")
            error_message = str(error.get("message") or (data.get("message") if isinstance(data, dict) else None) or "Ошибка провайдера")
        part = event.get("part")
        if event.get("type") == "text" and isinstance(part, dict):
            answer += str(part.get("text") or "")

    try:
        with tempfile.TemporaryDirectory(prefix="koi-opencode-") as directory:
            args = [prompt]
            # Windows npm shims have an 8191-character command limit, below CreateProcess's limit.
            if sys.platform == "win32" and len(subprocess.list2cmdline(cmd + args)) > 7000:
                task = Path(directory) / "task.txt"
                task.write_text(prompt, encoding="utf-8")
                args = ["Выполни задание из приложенного файла task.txt. Верни ответ в указанном в нём формате.", "--file", str(task)]
            from koi.agent_chat import filesystem_scope, trusted
            if trusted.active():
                argv = cmd + args
                with trusted.permit(argv):
                    code = run_json(argv, "", cwd=cwd, timeout=timeout, on_event=receive,
                                    is_cancelled=is_cancelled, on_started=on_started, feed_stdin=False, env=mcp_env)
            elif filesystem_scope.windows_scoped():
                from koi.agent_chat.windows_cli import opencode_launch
                with opencode_launch(cmd + args, cwd, directory, mcp_env, allow_edits) as (wrapped, work, env):
                    pending = on_started
                    pid = None

                    def launched(process_id):
                        nonlocal pid
                        pid = process_id

                    def event(data):
                        nonlocal pending
                        if pending:
                            pending(pid)
                            pending = None
                        receive(data)

                    code = run_json(wrapped, "", cwd=work, timeout=timeout, on_event=event,
                                    is_cancelled=is_cancelled, on_started=launched, feed_stdin=False, env=env)
                    if code and not error_message:
                        raise AgentBackendError("OpenCode завершился с ошибкой. Проверьте запуск OpenCode и codex sandbox в Windows.")
            else:
                code = run_json(cmd + args, "", cwd=cwd, timeout=timeout, on_event=receive,
                                is_cancelled=is_cancelled, on_started=on_started, feed_stdin=False, env=mcp_env)
    except subprocess.TimeoutExpired:
        if raise_on_timeout:
            raise
        return None
    except OSError:
        return None
    if error_message:
        raise AgentBackendError("OpenCode: " + error_message)
    text = answer.strip()
    return text if code == 0 and text else None


# Единственный перечень бэкендов: порядок, подпись, поток событий, запуск, проверка.
# Добавить агента = добавить строку здесь плюс блок в backend_status().
_BACKENDS: tuple[tuple[str, str | None, bool, Callable[..., str | None], str], ...] = (
    ("codex", "Codex", True, run_codex_exec, "_codex_ready"),
    ("openrouter", None, False, run_openrouter, "_openrouter_ready"),
    ("claude", "Claude", True, run_claude_code, "_claude_ready"),
    ("cursor", "Cursor", False, run_cursor_sdk, "_cursor_available"),
    ("opencode", "OpenCode", True, run_opencode, "_opencode_ready"),
)
DEFAULT_BACKEND_ORDER = ",".join(name for name, *_ in _BACKENDS)
CLI_AGENTS: tuple[tuple[str, str], ...] = tuple((name, label) for name, label, *_ in _BACKENDS if label)
STREAMING_BACKENDS = tuple(name for name, _, streams, *_ in _BACKENDS if streams)
_RUNNERS: dict[str, Callable[..., str | None]] = {name: runner for name, _, _, runner, _ in _BACKENDS}


def _ready(name: str) -> bool:
    """Доступность бэкенда на этой машине; проверку ищем в модуле, чтобы её можно было подменить."""
    for backend, _, _, _, probe in _BACKENDS:
        if backend == name:
            return bool(globals()[probe]())
    return False


def known_backend(name: str) -> bool:
    """Может ли этот бэкенд запускать задачи агента."""
    return name in _RUNNERS


def editable_backend(name: str) -> bool:
    """Может ли бэкенд править файлы проекта: текстовая модель — нет."""
    return name in _RUNNERS and name != "openrouter"


def editable_backends() -> list[str]:
    """Бэкенды, которыми можно править проект, в порядке приоритета."""
    return [name for name in DEFAULT_BACKEND_ORDER.split(",") if editable_backend(name)]


def backend_order() -> list[str]:
    raw = os.environ.get("KOI_AGENT_BACKEND", DEFAULT_BACKEND_ORDER)
    if raw.strip().lower() in ("off", "none", "0"):
        return []
    if raw.strip().lower() == "auto":
        raw = DEFAULT_BACKEND_ORDER
    return [b.strip().lower() for b in raw.split(",") if b.strip() in _RUNNERS]


def cli_agents() -> list[dict]:
    """Какие CLI реально есть на этой машине."""
    return [
        {"id": name, "label": label, "available": _cursor_cli_ready() if name == "cursor" else _ready(name)}
        for name, label in CLI_AGENTS
    ]


_CLAUDE_MODELS = (("opus", "Opus"), ("sonnet", "Sonnet"), ("haiku", "Haiku"))
# ponytail: список моделей кэшируется на время жизни процесса; новые модели видны после перезапуска.
_MODEL_CACHE: dict[str, list[dict]] = {}


def _list_command(cmd: list[str]) -> str:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                              errors="replace", timeout=30, stdin=subprocess.DEVNULL,
                              env=agent_subprocess_env())
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return proc.stdout if proc.returncode == 0 else ""


def _probe_models(name: str) -> list[dict]:
    if name == "claude":
        return [{"id": slug, "label": label} for slug, label in _CLAUDE_MODELS] if _claude_bin() else []
    if name == "codex" and (binary := _codex_bin()):
        try:
            rows = json.loads(_list_command([binary, "debug", "models"]) or "{}").get("models") or []
        except (json.JSONDecodeError, AttributeError):
            return []
        return [{"id": row["slug"], "label": row.get("display_name") or row["slug"]}
                for row in rows if isinstance(row, dict) and row.get("slug") and row.get("visibility", "list") == "list"]
    if name == "cursor":
        binary = _cursor_cli_bin()
        out = []
        for line in _list_command([str(binary), "models"]).splitlines() if binary else []:
            slug, sep, label = line.strip().partition(" - ")
            if sep and slug and " " not in slug:
                out.append({"id": slug, "label": label.split(" (")[0].strip() or slug})
        return out
    if name == "opencode" and (binary := _opencode_bin()):
        return [{"id": line.strip(), "label": line.strip()}
                for line in _list_command([binary, "models"]).splitlines() if "/" in line and " " not in line.strip()]
    return []


def cli_models(name: str) -> list[dict]:
    """Модели, которые CLI сам сообщает для этой учётной записи."""
    if name not in _MODEL_CACHE:
        models = _probe_models(name)
        if not models:
            return []
        _MODEL_CACHE[name] = models
    return _MODEL_CACHE[name]


def acp_agents() -> list[dict]:
    """Агенты по протоколу ACP: видны только когда есть SDK и их программа."""
    if importlib.util.find_spec("acp") is None:
        return []
    try:
        from koi.adapters.acp_agents import agents as discovered
    except ImportError:
        return []
    return [
        {"id": row["id"], "label": row["label"], "available": bool(row["available"])}
        for row in discovered()
    ]


def backend_status() -> dict:
    """Что доступно на этой машине — для диагностики и эндпоинта."""
    return {
        "order": backend_order(),
        "cli": cli_agents(),
        "codex": {
            "available": _ready("codex"),
            "bin": _codex_bin(),
            "model": os.environ.get("KOI_CODEX_MODEL") or None,
        },
        "openrouter": {
            "available": _ready("openrouter"),
            "model": os.environ.get("KOI_OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL),
            "api_key_present": bool(_openrouter_api_key()),
        },
        "claude": {
            "available": _ready("claude"),
            "bin": _claude_bin(),
            "model": os.environ.get("KOI_CLAUDE_MODEL") or None,
        },
        "cursor": {
            "available": _ready("cursor"),
            "model": os.environ.get("KOI_AGENT_CHAT_MODEL", "composer-2.5"),
        },
        "opencode": {
            "available": _ready("opencode"),
            "bin": _opencode_bin(),
            "model": os.environ.get("KOI_OPENCODE_MODEL") or None,
        },
    }


def any_agent_available() -> bool:
    return any(_ready(name) for name, *_ in _BACKENDS)


def run_agent(
    prompt: str,
    *,
    cwd: Path | str | None = None,
    timeout: int = DEFAULT_TIMEOUT_S,
    allow_edits: bool = False,
    backend: str | None = None,
    externally_sandboxed: bool = False,
    on_event=None,
    is_cancelled=None,
    on_started=None,
    delegation=None,
    codex_options: dict | None = None,
    claude_low_effort: bool = False,
    model: str | None = None,
    raise_on_timeout: bool = False,
    resume_session: str | None = None,
) -> tuple[str | None, str | None]:
    """Запустить агента первым доступным бэкендом.

    Возвращает (текст_ответа, имя_бэкенда) либо (None, None), если ни один
    бэкенд не доступен или все вернули пустой результат.
    """
    cwd = _resolve_cwd(cwd)
    order = [backend] if backend else backend_order()
    for name in order:
        if is_cancelled and is_cancelled():
            from koi.adapters.agent_process import AgentCancelled
            raise AgentCancelled
        if allow_edits and name == "openrouter":
            continue  # Text-only backend cannot carry out project changes.
        runner = _RUNNERS.get(name)
        if runner is None:
            continue
        extra: dict[str, object] = {"externally_sandboxed": True} if name == "codex" and externally_sandboxed else {}
        if name == "codex" and codex_options:
            extra["codex_options"] = codex_options
        if model:
            extra["model"] = model
        if name in STREAMING_BACKENDS or (name == 'cursor' and delegation):
            if on_started is not None:
                extra["on_started"] = on_started
            if on_event is not None:
                extra["on_event"] = on_event
            if is_cancelled is not None:
                extra["is_cancelled"] = is_cancelled
        if name in STREAMING_BACKENDS and raise_on_timeout:
            extra["raise_on_timeout"] = True
        if name in STREAMING_BACKENDS and resume_session:
            extra["resume_session"] = resume_session
        from koi.agent_chat.research_mcp import configuration
        with configuration(name, delegation) as (mcp_args, mcp_env):
            if delegation and name != 'openrouter':
                from koi.agent_chat.filesystem_scope import current_card
                if allow_edits and current_card():
                    mcp_env = {**mcp_env, 'KOI_EXPERIMENT_TURN': delegation[0]}
                extra.update(mcp_args=mcp_args, mcp_env={**os.environ, **mcp_env} if mcp_env else None)
            if name == "claude" and claude_low_effort:
                extra["mcp_env"] = {**(extra.get("mcp_env") or os.environ), "CLAUDE_CODE_EFFORT_LEVEL": "low"}
            text = runner(prompt, cwd=cwd, timeout=timeout, allow_edits=allow_edits, **extra)
        if text:
            return text, name
    return None, None
