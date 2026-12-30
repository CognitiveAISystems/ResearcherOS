"""Access checks shared by the loopback API and its browser proxy."""

from __future__ import annotations

import argparse
import hmac
import os
import re
import secrets
from pathlib import Path

COOKIE_NAME = "researcheros_local_session"
TOKEN_FILE_ENV = "RESEARCHOS_LOCAL_TOKEN_FILE"
_TOKEN = re.compile(r"[a-f0-9]{64}")


def new_token() -> str:
    return secrets.token_hex(32)


def matches(actual: str, expected: str) -> bool:
    return bool(expected and actual.isascii() and hmac.compare_digest(actual, expected))


def browser_token(api_token: str) -> str:
    if not api_token:
        return ""
    return hmac.digest(bytes.fromhex(api_token), b"ResearcherOS browser session", "sha256").hex()


def read_token(path: Path) -> str:
    value = path.read_text(encoding="ascii").strip()
    if not _TOKEN.fullmatch(value):
        raise ValueError(f"Invalid ResearcherOS access token file: {path}")
    return value


def configured_token() -> str:
    path = os.environ.get(TOKEN_FILE_ENV)
    return read_token(Path(path)) if path else ""


def allowed_source(host: str, origin: str | None, fetch_site: str | None, port: int) -> bool:
    return (
        host in {f"127.0.0.1:{port}", f"localhost:{port}"}
        and origin in {None, f"http://{host}"}
        and fetch_site in {None, "none", "same-origin"}
    )


class LocalAPI:
    """Authenticate HTTP and WebSocket requests before invoking application routes."""

    def __init__(self, app, token: str) -> None:
        self.app = app
        self.token = token

    async def __call__(self, scope, receive, send) -> None:
        kind = scope["type"]
        if kind not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return

        headers = {}
        for name, value in scope["headers"]:
            key = name.decode("ascii").lower()
            headers[key] = headers[key] + "," if key in headers else value.decode("latin-1")
        port = (scope.get("server") or ("", 0))[1]
        local = allowed_source(headers.get("host", ""), headers.get("origin"), headers.get("sec-fetch-site"), port)
        health = kind == "http" and scope["method"] == "GET" and scope["path"] == "/health"
        authorized = matches(headers.get("authorization", ""), f"Bearer {self.token}") if self.token else False
        if local and (health or authorized):
            await self.app(scope, receive, send)
        elif kind == "websocket":
            await send({"type": "websocket.close", "code": 1008})
        else:
            body = b'{"detail":"ResearcherOS local authorization required"}'
            await send({
                "type": "http.response.start", "status": 403,
                "headers": [(b"content-type", b"application/json"), (b"cache-control", b"no-store")],
            })
            await send({"type": "http.response.body", "body": body})


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage local ResearcherOS API access")
    parser.add_argument("command", choices=["init", "token"])
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    if args.command == "init":
        # Publish only a complete file and leave an existing session usable.
        import tempfile

        with tempfile.NamedTemporaryFile(dir=args.path.parent, mode="w", delete=False) as handle:
            pending = Path(handle.name)
            handle.write(new_token() + "\n")
        try:
            os.link(pending, args.path)
        except FileExistsError:
            pass
        finally:
            pending.unlink()
        read_token(args.path)
    else:
        print(browser_token(read_token(args.path)))


if __name__ == "__main__":
    main()
