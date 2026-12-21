"""Validated structural writes. Markdown reports remain independently editable."""
from __future__ import annotations

import json
import os
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from koi.adapters import card_reports
from koi.core import card_integrity as integrity
from koi.core.md_io import parse_project_md


def encode(data):
    return json.dumps(data, ensure_ascii=False, indent=2) + '\n'


def read_metadata(root):
    reports = root / 'reports'
    path = reports / 'index.json'
    index = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    if not isinstance(index, dict) or not all(isinstance(v, str) for v in index.values()):
        raise ValueError("Повреждён reports/index.json")
    records = {}
    for folder, dirs, names in os.walk(reports):
        dirs[:] = [name for name in dirs if name != 'assets']
        for name in names:
            if name.endswith('.card.json'):
                path = Path(folder) / name
                if path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
                    raise ValueError(f'Некорректный путь метаданных {path}')
                records[path.relative_to(reports).as_posix()] = json.loads(path.read_text(encoding='utf-8'))
    return index, records


@contextmanager
def writing(root):
    lock = root / '.kanban.lock'
    try:
        lock.mkdir()
    except FileExistsError:
        raise RuntimeError(f"Идёт запись карточек. Проверьте {lock}") from None
    try:
        with card_reports._index_locked():
            yield
    finally:
        lock.rmdir()


def _replace(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name('.' + uuid4().hex + '.tmp')
    try:
        tmp.write_bytes(content)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def commit(root, files):
    previous = {}
    try:
        for path, content in files.items():
            if not path.resolve().is_relative_to(root.resolve()) or path.is_symlink():
                raise ValueError(f"Недопустимый путь {path}")
            old = path.read_bytes() if path.exists() else None
            if old == content:
                continue
            previous[path] = old
            _replace(path, content)
    except Exception:
        for path, old in reversed(previous.items()):
            if old is None:
                path.unlink(missing_ok=True)
            else:
                _replace(path, old)
        raise


def prepare(root, project, before, deleted=()):
    index, records = read_metadata(root)
    original_index = index.copy()
    current = integrity.validated(project)
    if before is not None:
        integrity.reconcile(before, index, records)
        lost = integrity.cards(before).keys() - current.keys() - set(deleted)
        if lost:
            raise ValueError("Нельзя потерять карточки при записи: " + ', '.join(sorted(lost)))
    for data in records.values():
        if data.get('deleted') and data['id'] in current:
            raise ValueError(f"Повторное использование удалённого ID {data['id']}")
    files = {}
    reports = root / 'reports'
    for cid in deleted:
        if cid not in index:
            from hashlib import sha256
            name = 'deleted/' + sha256(cid.encode()).hexdigest() + '.card.json'
        else:
            name = integrity.report_name(index.pop(cid))
        files[reports / name] = encode({'id': cid, 'deleted': True}).encode()
    owners = {b.id: b.owner_node_id for b in project.boards}
    for cid, card in current.items():
        if cid not in index:
            relative = card_reports._expected_relative(project, card.board_id, cid, card.title, index)
            path = reports / relative
            n = 1
            while path.exists() or path.with_suffix('.card.json').exists():
                n += 1
                path = (reports / relative).with_name(f'{Path(relative).stem}_{n}.md')
            index[cid] = path.relative_to(reports).as_posix()
            files[path] = b''
        name = integrity.report_name(index[cid])
        files[reports / name] = encode(dict(card.model_dump(), owner_node_id=owners[card.board_id])).encode()
    if original_index != index:
        files[reports / 'index.json'] = encode(index).encode()
    return files


def inspect(root, *, apply=False, preview=None):
    path = root / 'project.md'
    raw = path.read_bytes()
    text = raw.decode()
    project = parse_project_md(text, project_id=root.parent.name)
    index, records = read_metadata(root)
    original_index = index.copy()
    changes = integrity.reconcile(project, index, records)
    research = root / 'research.json'
    if research.exists():
        known = set(integrity.cards(project))
        deleted = {data['id'] for data in records.values() if data.get('deleted')}
        for row in json.loads(research.read_text(encoding='utf-8')).get('questions', []):
            cid = row.get('card_id')
            if cid and cid not in known and cid not in deleted:
                changes.append(f'{cid}: вывод без карточки, проверьте историю Git')
    for cid, relative in index.items():
        if not (root / 'reports' / relative).is_file():
            changes.append(f'{cid}: отсутствует отчёт {relative}, проверьте историю Git')
    if any(cell.count('<!-- id:') > 1 for row in text.splitlines() if row.startswith('|') for cell in row.split('|')):
        changes.append('Разделить склеенные карточки в таблице')
    rebuilt = integrity.render_tables(text, project)
    files = prepare(root, project, project)
    files[path] = rebuilt.encode()
    changed = [p for p, data in files.items() if not p.exists() or p.read_bytes() != data]
    if preview is not None:
        preview({p: files[p] for p in changed})
    if apply and changed:
        with writing(root):
            if path.read_bytes() != raw or read_metadata(root) != (original_index, records):
                raise RuntimeError('Данные изменились во время проверки')
            if path in changed:
                backup = root / ('.project-' + uuid4().hex + '.bak')
                backup.write_bytes(raw)
                changes.append(f'Резервная копия: {backup}')
            commit(root, files)
    return dict(cards=len(integrity.cards(project)), changes=changes, files=len(changed), applied=apply)
