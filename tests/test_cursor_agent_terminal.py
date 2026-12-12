import os
from pathlib import Path


from koi.literature.cursor_agent_terminal import (
    agent_terminal_shell,
    open_agent_terminal,
)


def test_shell_reads_prompt_from_a_file() -> None:
    shell = agent_terminal_shell(
        Path("/tmp/koi-explain-1.txt"),
        Path("/work/tree/ZeroHero"),
        Path("/Users/zoya/.local/bin/agent"),
    )
    assert shell == (
        "cd /work/tree/ZeroHero && "
        '/Users/zoya/.local/bin/agent --trust "$(cat /tmp/koi-explain-1.txt)"'
    )


def test_open_writes_prompt_and_keeps_a_tty(monkeypatch, tmp_path: Path) -> None:
    written = tmp_path / "prompt.txt"
    captured: dict[str, str] = {}

    def fake_mkstemp(*, prefix: str, suffix: str):
        fd = os.open(written, os.O_CREAT | os.O_RDWR, 0o600)
        return fd, str(written)

    def fake_run(args, input, text, capture_output, check):  # noqa: A002
        captured["script"] = input

        class Result:
            returncode = 0
            stderr = ""
            stdout = ""

        return Result()

    monkeypatch.setattr("koi.literature.cursor_agent_terminal.sys.platform", "darwin")
    monkeypatch.setattr(
        "koi.literature.cursor_agent_terminal.find_agent_bin",
        lambda: Path("/Users/zoya/.local/bin/agent"),
    )
    monkeypatch.setattr("koi.literature.cursor_agent_terminal.tempfile.mkstemp", fake_mkstemp)
    monkeypatch.setattr("koi.literature.cursor_agent_terminal.subprocess.run", fake_run)

    open_agent_terminal("поясни связку", tmp_path)

    assert written.read_text(encoding="utf-8") == "поясни связку"
    script = captured["script"]
    assert 'do script' in script
    assert '$(cat ' in script
    assert "поясни связку" not in script
