from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from api.local_access import LocalAPI, new_token
from api.routers import agents
from api.schemas import AgentChatSettingsBody, CursorApiKeyBody
from koi.adapters import settings_store
from koi.adapters.env_file import parse_env_text


def test_authenticated_local_call_cannot_enable_trusted_opencode(monkeypatch):
    app = FastAPI()
    app.include_router(agents.router)

    def check_scope(*_args):
        raise HTTPException(422, "Test stopped before any agent launch")

    monkeypatch.setattr(agents, "_check_scope", check_scope)
    token = new_token()
    with TestClient(LocalAPI(app, token), base_url="http://127.0.0.1:8080") as client:
        body = {"cli_agent": "opencode", "question": "test", "trusted_opencode": True}
        auth = {"Authorization": f"Bearer {token}"}
        response = client.post("/agent-chat", json=body, headers=auth)
        assert response.status_code == 403
        assert response.json()["detail"] == "Trusted OpenCode is disabled"
        assert client.post("/agent-chat", json={**body, "trusted_opencode": False}, headers=auth).status_code == 422


def test_api_authentication_applies_to_websocket_upgrades():
    app = FastAPI()

    @app.websocket("/ws")
    async def socket(websocket: WebSocket):
        await websocket.accept()
        await websocket.send_text("ready")
        await websocket.close()

    token = new_token()
    with TestClient(LocalAPI(app, token), base_url="http://127.0.0.1:8080") as client:
        url = "ws://127.0.0.1:8080/ws"
        with pytest.raises(WebSocketDisconnect), client.websocket_connect(url):
            pytest.fail("Unauthenticated WebSocket accepted")
        auth = {"Authorization": f"Bearer {token}"}
        with pytest.raises(WebSocketDisconnect), client.websocket_connect(
            url, headers={**auth, "Origin": "http://localhost:9000"}
        ):
            pytest.fail("Cross-origin WebSocket accepted")
        with client.websocket_connect(url, headers=auth) as websocket:
            assert websocket.receive_text() == "ready"


def test_settings_are_single_line_and_round_trip_as_data(tmp_path, monkeypatch):
    path = tmp_path / ".env"
    monkeypatch.setattr(settings_store, "ENV_PATH", path)
    monkeypatch.delenv("CURSOR_API_KEY", raising=False)
    value = '"example with quotes and $ signs"'
    try:
        settings_store.set_cursor_api_key(value)
        assert parse_env_text(path.read_text()) == {"CURSOR_API_KEY": value}
        for schema in (CursorApiKeyBody, AgentChatSettingsBody):
            with pytest.raises(ValueError):
                schema(cursor_api_key="test\nsecond line")
        with pytest.raises(ValueError):
            settings_store.set_cursor_api_key("test\nsecond line")
        assert parse_env_text(path.read_text()) == {"CURSOR_API_KEY": value}
        if os.name == "posix":
            assert path.stat().st_mode & 0o777 == 0o600
    finally:
        os.environ.pop("CURSOR_API_KEY", None)


@pytest.mark.skipif(os.name != "posix", reason="Bash launcher")
def test_launcher_reads_settings_as_literal_data(tmp_path):
    root = Path(__file__).resolve().parents[1]
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    module = tmp_path / "koi" / "adapters"
    module.mkdir(parents=True)
    (module / "env_file.py").write_bytes((root / "koi/adapters/env_file.py").read_bytes())
    literal = "$HOME; a path with spaces"
    (tmp_path / ".env").write_text(f'KOI_WORKSPACE="{literal}"\nUNRELATED_SETTING=ignored\n')
    launcher = (root / "scripts/koi-serve.sh").read_text().split('case "${1:-}" in', 1)[0]
    script = scripts / "settings-check.sh"
    script.write_text(launcher + '\nload_settings\nprintf "%s" "$KOI_WORKSPACE"\n')
    result = subprocess.run(["bash", str(script)], check=True, capture_output=True, text=True)
    assert result.stdout == literal
