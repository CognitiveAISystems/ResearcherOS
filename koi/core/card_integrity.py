"""Reconcile the kanban projection with per-report metadata, without touching report prose."""
from __future__ import annotations

import re
from graphlib import CycleError, TopologicalSorter
from pathlib import PurePosixPath

from koi.core.md_io import HEADING_RE, _write_kanban, parse_project_md
from koi.core.models import DEFAULT_KANBAN_COLUMNS, ExperimentCard, KanbanBoard

TABLE = re.compile(r"^(<!--\s*koi:kanban\s+(\S+)\s*-->)[ \t]*\n(?:[ \t]*\n)*(?:[ \t]*\|[^\n]*(?:\n|$))*", re.M | re.I)
COLUMNS = {col.id for col in DEFAULT_KANBAN_COLUMNS}


def cards(project):
    result = {}
    seen = set()
    for board in project.boards:
        if board.id in seen:
            raise ValueError(f"Повторяется доска {board.id}")
        seen.add(board.id)
        for card in board.cards:
            if card.id in result:
                raise ValueError(f"Повторяется ID карточки {card.id}")
            if card.board_id != board.id or card.column_id not in COLUMNS or not card.title.strip():
                raise ValueError(f"Проверьте доску, колонку и название карточки {card.id}")
            result[card.id] = card
    return result


def validated(project):
    result = cards(project)
    for card in result.values():
        for dep in card.depends_on:
            if dep not in result or dep == card.id or result[dep].board_id != card.board_id:
                raise ValueError(f"{card.id}: неверная зависимость {dep}")
    try:
        TopologicalSorter({c.id: c.depends_on for c in result.values()}).prepare()
    except CycleError as exc:
        raise ValueError(f"Цикл зависимостей: {exc.args[1]}") from exc
    return result


def report_name(relative):
    path = PurePosixPath(relative)
    if (path.is_absolute() or '..' in path.parts or ':' in relative or '\\' in relative
            or path.suffix != '.md' or path.name.endswith('.run.md') or str(path) != relative):
        raise ValueError(f"Некорректный путь отчёта {relative}")
    return str(path.with_suffix('.card.json'))


def reconcile(project, index, records):
    """Use sidecars for migrated cards and preserve legacy cards until their first save."""
    by_id = cards(project)
    boards = {b.id: b for b in project.boards}
    changes = []
    seen = set()
    for path, data in records.items():
        if not isinstance(data, dict) or not isinstance(data.get('id'), str):
            raise ValueError(f"{path}: отсутствует ID карточки")
        cid = data['id']
        if cid in seen:
            raise ValueError(f"Несколько файлов метаданных для {cid}")
        seen.add(cid)
        if data.get('deleted') is True:
            if cid in by_id:
                raise ValueError(f"Удалённая карточка {cid} снова присутствует в таблице")
            continue
        card = ExperimentCard.model_validate(data)
        owner = data.get('owner_node_id')
        if card.board_id not in boards:
            if not owner or owner not in {n.id for n in project.nodes} or any(
                b.owner_node_id == owner for b in project.boards
            ):
                raise ValueError(f"{cid}: не найдена доска {card.board_id}")
            board = KanbanBoard(id=card.board_id, owner_node_id=owner, columns=DEFAULT_KANBAN_COLUMNS)
            project.boards.append(board)
            boards[card.board_id] = board
            changes.append(f"Восстановить доску {card.board_id}")
        if owner and owner != boards[card.board_id].owner_node_id:
            raise ValueError(f"{cid}: доска привязана к другому узлу")
        relative = path.removesuffix('.card.json') + '.md'
        if cid in index and index[cid] != relative:
            raise ValueError(f"{cid}: расходятся пути отчёта и метаданных")
        index[cid] = relative
        old = by_id.get(cid)
        if old is None:
            boards[card.board_id].cards.append(card)
            changes.append(f"{cid}: восстановить в {card.column_id}")
        elif old != card:
            if old.model_copy(update={'column_id': card.column_id}) != card:
                raise ValueError(f"{cid}: поля в project.md и {path} расходятся")
            changes.append(f"{cid}: {old.column_id} → {card.column_id}")
            old.column_id = card.column_id
    current = validated(project)
    missing = set(index) - current.keys()
    if missing:
        raise ValueError("Отчёты без карточек. Нужна проверка: " + ', '.join(sorted(missing)))
    if len(set(index.values())) != len(index):
        raise ValueError("Несколько карточек ссылаются на один отчёт")
    for relative in index.values():
        report_name(relative)
    return changes


def check_projection(text, project):
    parsed = parse_project_md(text, project_id=project.id)
    if {b.id: b.owner_node_id for b in project.boards} != {b.id: b.owner_node_id for b in parsed.boards}:
        raise ValueError("При сборке изменилась привязка доски к узлу")
    actual = validated(parsed)
    expected = validated(project)
    for cid in expected.keys() | actual.keys():
        if actual.get(cid) != expected.get(cid):
            raise ValueError(f"{cid}: данные изменились при повторном разборе project.md")


def render_tables(text, project):
    boards = {b.id: b for b in project.boards}
    def replace(match):
        if match[2] not in boards:
            raise ValueError(f"Неоднозначная таблица {match[2]}")
        board = boards.pop(match[2])
        return '\n'.join(_write_kanban(board))
    text = TABLE.sub(replace, text)
    for board in boards.values():
        lines = text.splitlines(keepends=True)
        owners = [i for i, line in enumerate(lines)
                  if (m := HEADING_RE.match(line)) and m[3] == board.owner_node_id]
        if len(owners) != 1:
            raise ValueError(f"Не найден однозначный владелец доски {board.id}")
        end = next((i for i in range(owners[0] + 1, len(lines)) if HEADING_RE.match(lines[i])), len(lines))
        lines.insert(end, '\n' + '\n'.join(_write_kanban(board)) + '\n')
        text = ''.join(lines)
    check_projection(text, project)
    return text
