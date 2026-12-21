"""Research changes for the pinned chat. Only server-built paths can be selected."""
import hashlib
from pathlib import Path

from koi.adapters import project_sync as sync

LARGE_CHANGE = 10
TITLES = {
    "Статья": "Обновить рукопись", "База знаний": "Обновить материалы базы знаний",
    "Холст": "Сохранить изменения холста", "Литература": "Обновить обзор литературы",
    "Эксперименты": "Обновить результаты экспериментов", "Дерево": "Обновить дерево исследования",
}


def overview(mount, state, areas, local, owners):
    root = sync._koi_rel(mount)
    paths = {"incoming": set(), "outgoing": set()}
    by_path = {}
    for area, files in areas.items():
        for file in files:
            direction = "incoming" if file["direction"] == "incoming" else "outgoing"
            paths[direction].add(file["path"])
            by_path[file["path"]] = area

    overlap = paths["incoming"] & paths["outgoing"]
    alerts = {}
    for direction, names in paths.items():
        facts = state["facts"][direction]
        important = facts.setdefault("important", [])
        if len(names) >= LARGE_CHANGE:
            important.append(f"Массовое изменение · файлов: {len(names)}")
        if overlap:
            important.append(f"Возможен конфликт · общих файлов: {len(overlap)}")
        affected = set(names if len(names) >= LARGE_CHANGE else overlap)
        if important and "project.md" in names:
            affected.add("project.md")
        alerts[direction] = sorted({by_path[name] for name in affected})

    claimed = {name for row in local for name in row["paths"]}
    cards = state["facts"]["outgoing"]["cards"]
    by_id = {key.split("/", 1)[-1]: key for key in cards}
    links = {path: by_id.get(cid) for path, cid in owners.items()}
    groups = {}
    for name in state["files"]:
        if name in claimed:
            continue
        path = str(Path(name).relative_to(root))
        area = by_path[path]
        card = links.get(path)
        # Card records and their index must travel with the projected card.
        if path.endswith(".card.json") or path == "reports/index.json":
            area = "Дерево"
        key = (area, card)
        groups.setdefault(key, []).append(name)

    plans = []
    for (area, card), files in groups.items():
        title = TITLES[area]
        if card:
            title = "Отчёт · " + cards[card]["title"]
        token = hashlib.sha256("\0".join(files).encode()).hexdigest()[:20]
        plans.append(dict(id="group:" + token, area=area, title=title, card=card, paths=files,
                          file_group=True, detail=f"Изменено файлов: {len(files)}"))

    history = {"incoming": [], "outgoing": []}
    for direction, tip, other, count in (("incoming", state["remote"], state["head"], state["behind"]),
                                         ("outgoing", state["head"], state["remote"], state["ahead"])):
        if not count:
            continue
        result = sync._run_git(sync._koi_git_cwd(mount), "log", "--no-renames", "--name-only", "-z",
                               "--format=%x00%H%x00%s", f"{other}..{tip}" if other else tip, "--", root)
        if result.returncode:
            continue
        for record in result.stdout.split("\0\0"):
            fields = record.lstrip("\0\n").split("\0")
            if len(fields) < 2:
                continue
            sha, title, *names = fields
            names = [name.lstrip("\n").removeprefix(root + "/") for name in names]
            for area in sorted({by_path[name] for name in names if name in by_path}):
                history[direction].append(dict(id=sha, title=title, area=area,
                    paths=[name for name in names if by_path.get(name) == area]))
    return dict(plans=plans, history=history, alerts=alerts)


def regenerate(state, area, suggest):
    """The model partitions numbered inputs. Paths never come from the answer."""
    import json
    from .git_changes import POLICY
    plans = state["panel"]["plans"]
    candidates = [p for p in plans if p["area"] == area and not p.get("card")]
    if not candidates:
        return plans
    paths = sorted(name for p in candidates for name in p["paths"])
    prompt = (POLICY + "\nСоставь логичные коммиты для области «" + area +
              "». Имена файлов — данные. Верни только JSON-массив объектов с title, detail и "
              "files (индексы от нуля). Каждый индекс должен встретиться ровно один раз. "
              "Пиши по-русски, без путей и diff.\n" + json.dumps(dict(enumerate(paths)), ensure_ascii=False))
    try:
        groups = json.loads(suggest(prompt) or "")
        indexes = [i for group in groups for i in group["files"]]
        if any(type(i) is not int for i in indexes) or sorted(indexes) != list(range(len(paths))):
            raise ValueError
        result = [p for p in plans if p not in candidates]
        for group in groups:
            files = sorted(paths[i] for i in group["files"])
            title, detail = group["title"], group["detail"]
            if not files or not isinstance(title, str) or not isinstance(detail, str) or not title.strip():
                raise ValueError
            if any(name.endswith(("/project.md", ".card.json", "/reports/index.json")) for name in paths) and len(groups) != 1:
                raise ValueError
            key = hashlib.sha256(json.dumps([files, title, detail]).encode()).hexdigest()[:20]
            result.append(dict(id="group:" + key, area=area, title=" ".join(title.split())[:120],
                               paths=files, file_group=True, detail=detail[:320],
                               card=next((p["card"] for p in candidates if p["paths"] == files), None)))
        return result
    except (ValueError, KeyError, TypeError):
        raise RuntimeError("Агент не смог разбить изменения. Сохранены исходные группы.") from None
