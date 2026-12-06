"""Atomic materialization of collaborative text onto disk."""

from __future__ import annotations

import os
import stat
from pathlib import Path
from uuid import uuid4


def atomic_write_text(path: Path, text: str) -> None:
    """Write ``text`` via temp file + rename so readers never see a torn file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    # Preserve existing symlinks: replacing the link itself would disconnect a
    # mounted project from its actual file. Unique temporary names also allow
    # independent processes to materialize different revisions safely.
    path = path.resolve() if path.is_symlink() else path
    mode = stat.S_IMODE(path.stat().st_mode) if path.exists() else None
    tmp = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    fd = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o666)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        if mode is not None:
            os.chmod(tmp, mode)
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass
