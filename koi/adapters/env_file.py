"""Read one-line ResearcherOS settings without shell evaluation."""

from __future__ import annotations

import re
import sys
from pathlib import Path

_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_PROVIDER_KEYS = {
    "ANTHROPIC_API_KEY", "CURSOR_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY",
    "OPENAI_API_KEY", "OPENROUTER_API_KEY", "SEMANTIC_SCHOLAR_API_KEY", "ZOTERO_API_KEY",
}


def is_single_line(value: str) -> bool:
    return "\0" not in value and value.splitlines() == ([value] if value else [])


def parse_env_text(text: str) -> dict[str, str]:
    values = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("export "):
            stripped = stripped[7:].strip()
        key, equals, value = stripped.partition("=")
        key, value = key.strip(), value.strip()
        if not equals or not _KEY.fullmatch(key) or not is_single_line(value):
            continue
        if len(value) >= 2 and value[0] in "\"'" and value[-1] == value[0]:
            value = value[1:-1]
        if key.startswith("KOI_") or key in _PROVIDER_KEYS:
            values[key] = value
    return values


def main() -> None:
    values = parse_env_text(Path(sys.argv[1]).read_text(encoding="utf-8"))
    for key, value in values.items():
        sys.stdout.buffer.write(f"{key}\0{value}\0".encode("utf-8"))
    # Empty key marks successful completion, including an empty settings file.
    sys.stdout.buffer.write(b"\0")


if __name__ == "__main__":
    main()
