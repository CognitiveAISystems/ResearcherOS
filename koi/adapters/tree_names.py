"""Local display names keyed by stable tree IDs, outside shared project files."""

import json

from koi.adapters.project_mount import primary_scan_root, tree_dir_for
from koi.adapters.repository import PROJECT_MD_LOCK
from koi.paper.collaboration.materializer import atomic_write_text


def _path():
    return tree_dir_for(primary_scan_root()) / "tree-names.json"


def tree_names() -> dict[str, str]:
    try:
        names = json.loads(_path().read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    if not isinstance(names, dict) or not all(isinstance(v, str) for v in names.values()):
        raise ValueError("Некорректный формат tree-names.json")
    return names


def set_tree_name(tree_id: str, name: str) -> None:
    with PROJECT_MD_LOCK:
        names = tree_names()
        if name.strip():
            names[tree_id] = name.strip()
        else:
            names.pop(tree_id, None)
        path = _path()
        ignore = path.with_name(".gitignore")
        rules = ignore.read_text(encoding="utf-8") if ignore.exists() else ""
        rule = "/" + path.name
        if rule not in rules.splitlines():
            atomic_write_text(ignore, rules + ("\n" if rules and not rules.endswith("\n") else "") + rule + "\n")
        atomic_write_text(path, json.dumps(names, ensure_ascii=False, indent=2) + "\n")
