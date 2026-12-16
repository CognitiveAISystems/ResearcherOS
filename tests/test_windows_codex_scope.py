from pathlib import Path

from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from koi.adapters import agent_backends as backend
from koi.agent_chat import conversations, filesystem_scope as scope


@pytest.fixture
def checkout(tmp_path, monkeypatch):
    repo = tmp_path / "Проект с пробелами"
    repo.mkdir()
    tree = tmp_path / "tree"
    tree.mkdir()
    reports = tree / "reports"
    reports.mkdir()
    (reports / "index.json").write_text('{"a":"selected.md","b":"other.md"}')
    (reports / "other.md").touch()
    (reports / "selected.card.json").touch()
    report = reports / "selected.md"
    report.touch()
    mount = SimpleNamespace(code_root=repo, koi_root=tree, project_id="demo")
    monkeypatch.setattr(scope, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(conversations, "find", lambda _: {"project_id": "demo", "kind": "card", "card_id": "a"})
    monkeypatch.setattr(scope, "get_mount", lambda _: mount)
    monkeypatch.setattr(scope, "list_mounts", lambda: [mount])
    monkeypatch.setattr("koi.literature.cluster_orch.literature_dir", lambda _: tree / "literature")
    monkeypatch.setattr("koi.agent_chat.cli.code_checkout", lambda _: {"code_branch": "main"})
    monkeypatch.setattr(backend, "_codex_bin", lambda: "codex.exe")
    monkeypatch.setattr(backend, "get_workspace", lambda: SimpleNamespace(run_dir=tmp_path / "run"))
    monkeypatch.delenv("KOI_CODEX_ARGS", raising=False)
    monkeypatch.delenv("KOI_CODEX_DOCKER_MCP", raising=False)
    with scope.for_conversation("chat"):
        yield repo


@pytest.mark.parametrize("edit", [True, False])
@pytest.mark.parametrize("stream", [True, False])
def test_windows_codex_reaches_process(checkout, monkeypatch, edit, stream):
    class Started(Exception):
        pass

    start = Mock(side_effect=Started)
    monkeypatch.setattr(backend.subprocess, "Popen", start)
    with pytest.raises(Started):
        backend.run_codex_exec("task", cwd=checkout, allow_edits=edit,
                               on_event=(lambda _: None) if stream else None)
    cmd = start.call_args.args[0]
    assert cmd[cmd.index("-C") + 1] == str(checkout)
    assert cmd[cmd.index("-s") + 1] == ("workspace-write" if edit else "read-only")
    assert [cmd[i+1] for i, arg in enumerate(cmd) if arg == "--add-dir"] == (
        [str((checkout.parent / "tree/reports/selected.md").resolve()), str((checkout.parent / "run").resolve())] if edit else [])
    with pytest.raises(backend.AgentBackendError):
        scope.command(cmd)


def test_windows_scope_rejects_unprotected_launches(checkout, monkeypatch):
    with pytest.raises(backend.AgentBackendError):
        scope.command(["python", "script.py"])
    with pytest.raises(backend.AgentBackendError):
        backend.run_codex_exec("task", cwd=checkout.parent, allow_edits=True)
    with pytest.raises(backend.AgentBackendError):
        backend.run_codex_exec("task", cwd=checkout, allow_edits=True, externally_sandboxed=True)

    monkeypatch.setenv("KOI_CODEX_ARGS", "--add-dir unrelated")
    with pytest.raises(backend.AgentBackendError, match="KOI_CODEX_ARGS"):
        backend.run_codex_exec("task", cwd=checkout, allow_edits=True)


def test_review_workspace_without_checkout(checkout, monkeypatch):
    folder = checkout.parent / "tree/literature/run1"
    folder.mkdir(parents=True)
    chat = {"project_id": "demo", "kind": "literature", "literature_run_id": "run1"}
    monkeypatch.setattr(conversations, "find", lambda _: chat)
    monkeypatch.setattr("koi.agent_chat.cli.code_checkout", lambda _: {"code_branch": None})
    with scope.for_conversation("review"):
        argv = ["codex", "exec", "-C", str(folder)]
        with scope.codex_launch(True, None, None, argv=argv, cwd=folder, sandbox="workspace-write"):
            assert argv == ["codex", "exec", "-C", str(folder)]
    for name in ("", ".", "..", "../reports", "run1/.."):
        chat["literature_run_id"] = name
        with scope.for_conversation("review"), pytest.raises(backend.AgentBackendError):
            with scope.codex_launch(True, None, None, argv=argv, cwd=folder, sandbox="workspace-write"):
                pytest.fail("invalid review workspace")


def test_report_without_checkout_uses_isolated_workspace(checkout, monkeypatch):
    monkeypatch.setattr("koi.agent_chat.cli.code_checkout", lambda _: {"code_branch": None})
    argv = ["codex", "exec", "-C", str(checkout.parent)]
    with scope.for_conversation("card"), scope.codex_launch(
        True, None, None, argv=argv, cwd=checkout.parent, sandbox="workspace-write"
    ):
        scratch = Path(argv[argv.index("-C") + 1])
        assert scratch.is_dir() and not list(scratch.iterdir())
        assert argv[2:4] == ["--add-dir", str((checkout.parent / "tree/reports/selected.md").resolve())]
    assert not scratch.exists()


def test_windows_opencode_explains_card_scope_and_launch_failure(checkout, monkeypatch):
    monkeypatch.setattr(backend, "_opencode_bin", lambda: "opencode.exe")
    monkeypatch.setattr(backend, "_opencode_run_flags", lambda _: frozenset())
    with pytest.raises(backend.AgentBackendError) as error:
        backend.run_opencode("Создай карточку", cwd=checkout, allow_edits=True)
    message = str(error.value)
    assert "текущую карточку" in message and "чат канбана" in message
    assert "Windows" in message and "Codex" in message and "bubblewrap" not in message


def test_opencode_native_sandbox_keeps_prompt_and_report_separate(checkout, monkeypatch):
    (checkout.parent / "codex.exe").touch()
    (checkout.parent / "opencode.exe").touch()
    monkeypatch.setattr(backend, "_codex_bin", lambda: str(checkout.parent / "codex.exe"))
    monkeypatch.setattr(backend, "_opencode_bin", lambda: str(checkout.parent / "opencode.exe"))
    monkeypatch.setattr(backend, "_opencode_run_flags", lambda _: frozenset())
    monkeypatch.setenv("XDG_DATA_HOME", str(checkout.parent / "data"))
    launched = []

    def launch(cmd, prompt, **kwargs):
        assert scope.command(cmd) is cmd
        assert kwargs["cwd"] == checkout.resolve()
        assert cmd[1] == "sandbox" and cmd[-1] == "Вопрос"
        assert cmd[cmd.index("--") + 1].endswith("opencode.exe")
        paths = next(x for x in cmd if x.startswith("sandbox_workspace_write.writable_roots="))
        assert "selected.md" in paths and "other.md" not in paths
        assert "research-runs" not in paths
        kwargs["on_started"](123)
        assert not launched
        kwargs["on_event"]({"type": "text", "part": {"text": "OK"}})
        return 0

    monkeypatch.setattr(backend, "run_json", launch)
    assert backend.run_opencode("Вопрос", cwd=checkout, allow_edits=True, on_started=launched.append) == "OK"
    assert launched == [123]
    with pytest.raises(backend.AgentBackendError):
        scope.command(["opencode.exe", "run"])


def test_opencode_cannot_grant_workspace_parent(checkout, monkeypatch):
    (checkout.parent / "codex.exe").touch()
    (checkout.parent / "opencode.exe").touch()
    monkeypatch.setattr(backend, "_codex_bin", lambda: str(checkout.parent / "codex.exe"))
    monkeypatch.setattr(backend, "_opencode_bin", lambda: str(checkout.parent / "opencode.exe"))
    monkeypatch.setattr(backend, "_opencode_run_flags", lambda _: frozenset())
    with pytest.raises(backend.AgentBackendError, match="репозитория"):
        backend.run_opencode("task", cwd=checkout.parent, allow_edits=True)
