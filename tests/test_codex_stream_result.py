import pytest

from koi.adapters import agent_backends as backend


def stream(monkeypatch, tmp_path, final):
    events = [{"type": "item.completed", "item": {"type": "agent_message", "text": "Начинаю"}},
              {"type": "item.completed", "item": {"type": "agent_message", "text": "Рисунок"}}, final]
    seen = []

    def run(*args, on_event, **kwargs):
        for event in events:
            on_event(event)
        return int(final["type"] == "turn.failed")

    monkeypatch.setattr(backend, "_codex_bin", lambda: "codex")
    monkeypatch.setattr(backend, "run_json", run)
    text = backend.run_codex_exec("круг", cwd=tmp_path, on_event=seen.append)
    assert seen == events
    return text


def test_completed_without_output_file(monkeypatch, tmp_path):
    assert stream(monkeypatch, tmp_path, {"type": "turn.completed"}) == "Рисунок"


def test_failure_does_not_publish_partial_output_or_raw_error(monkeypatch, tmp_path):
    with pytest.raises(backend.AgentBackendError, match="Модель Codex недоступна") as exc:
        stream(monkeypatch, tmp_path, {"type": "turn.failed", "error": {"message": "model not available private-data"}})
    assert "private-data" not in str(exc.value)
