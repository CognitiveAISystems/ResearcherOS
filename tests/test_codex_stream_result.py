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


def test_input_limit_before_turn_started(monkeypatch, tmp_path):
    def run(*args, stderr, **kwargs):
        stderr.write(b'private-data {"input_error_code":"input_too_large"}')
        return 1

    monkeypatch.setattr(backend, "_codex_bin", lambda: "codex")
    monkeypatch.setattr(backend, "run_json", run)
    with pytest.raises(backend.AgentBackendError, match="лимит Codex") as exc:
        backend.run_codex_exec("check", cwd=tmp_path, on_event=lambda event: None)
    assert "private-data" not in str(exc.value)


def test_card_prompt_omits_inline_gifs_in_saved_report_and_draft(monkeypatch):
    from koi.agent_chat import runner

    gif = "data:image/gif;base64," + "A" * 610000
    report = f'![Demo]({gif}) <img src="{gif}"> [Video](clip.gif) Итог'
    item = {"card_id": "c", "report_markdown": report}
    monkeypatch.setattr(runner, "find_item", lambda _: item)
    monkeypatch.setattr(runner, "_base_sdk_prompt", lambda _: report * 2)
    prompt = runner._sdk_prompt("test")
    assert len(prompt) < 100000 and "base64," not in prompt
    assert prompt.count("inline-image/gif-omitted") == 4
    assert prompt.count("[Video](clip.gif) Итог") == 2
    assert item["report_markdown"] == report
