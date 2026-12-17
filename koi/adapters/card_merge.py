"""Plan a research merge in an isolated Git index before touching the checkout."""
from __future__ import annotations

import io
import json
import os
import subprocess
import tempfile
import re
from pathlib import Path

from koi.adapters.git_message import with_koi_coauthor
from koi.adapters.card_storage import encode
from koi.adapters.project_sync import GIT_COMMAND_TIMEOUT_SEC
from koi.core import card_integrity as integrity
from koi.core.md_io import parse_project_md
from koi.core.models import ExperimentCard

MISSING = object()


def merge_fields(base, local, incoming, label, choice=None):
    if local == incoming or incoming == base:
        return local
    if local == base:
        return incoming
    if all(isinstance(v, dict) for v in (base, local, incoming)):
        result = {}
        for key in dict.fromkeys([*base, *local, *incoming]):
            values = [obj.get(key, MISSING) for obj in (base, local, incoming)]
            if key == 'updated_at' and all(isinstance(v, str) for v in values[1:]):
                result[key] = max(values[1:])
                continue
            value = merge_fields(*values, f'{label}/{key}', choice)
            if value is not MISSING:
                result[key] = value
        return result
    if choice:
        return local if choice == 'ours' else incoming
    raise ValueError(f'Конфликт изменений: {label}')


def merge_questions(documents, choice):
    normalized = []
    for doc in documents:
        rows = doc.get('questions', [])
        questions = {q['id']: q for q in rows}
        if len(questions) != len(rows):
            raise ValueError('Повторяющийся ID вывода')
        normalized.append({**doc, 'questions': questions})
    result = merge_fields(*normalized, 'research.json', choice)
    result['questions'] = list(result['questions'].values())
    return result


def _outline(text):
    return integrity.TABLE.sub(lambda m: m[1] + '\n| backlog | running | done |\n| --- | --- | --- |\n', text)


def _merge_outline(texts, temp, choice):
    outlines = list(map(_outline, texts))
    # Saving even one card updates this generated frontmatter line.
    stamp = re.compile(r"^updated:[ \t]*(.*)$", re.M)
    headers = [text.split('\n---\n', 1) for text in outlines]
    if all(len(parts) == 2 and parts[0].startswith('---\n') for parts in headers):
        dates = [stamp.search(parts[0]) for parts in headers]
        if all(dates):
            latest = max(match[1] for match in dates)
            outlines = [stamp.sub(lambda _: 'updated: ' + latest, meta) + '\n---\n' + body
                        for meta, body in headers]
    base, local, remote = outlines
    if base in (local, remote) or local == remote:
        return merge_fields(base, local, remote, 'project.md')
    paths = [temp / name for name in ('local', 'base', 'incoming')]
    for path, text in zip(paths, (local, base, remote)):
        path.write_text(text, encoding='utf-8')
    args = ['git', 'merge-file', '-p']
    if choice:
        args.append('--' + choice)
    merged = subprocess.run([*args, *paths], capture_output=True, timeout=GIT_COMMAND_TIMEOUT_SEC)
    if merged.returncode:
        raise ValueError('Конфликт в описании узлов project.md')
    return merged.stdout.decode()


def merge_project(texts, indexes, sidecars, temp, choice=None):
    versions = []
    repaired = []
    for text, index, records in zip(texts, indexes, sidecars):
        project = parse_project_md(text, project_id='merge')
        integrity.reconcile(project, index, records)
        repaired.append(integrity.render_tables(text, project))
        versions.append({cid: card.model_dump() for cid, card in integrity.cards(project).items()})
    merged = merge_fields(*versions, 'карточка', choice)
    index = merge_fields(*indexes, 'reports/index.json', choice)
    for cid in versions[0].keys() - merged.keys():
        if not any(data.get('deleted') and data['id'] == cid for v in sidecars for data in v.values()):
            raise ValueError(f'{cid}: исчезновение карточки без отметки об удалении')
    for cid in merged:
        if cid not in index:
            for source in indexes:
                if cid in source:
                    index[cid] = source[cid]
                    break
    for cid in versions[0].keys() - merged.keys():
        index.pop(cid, None)
    outline = _merge_outline(repaired, temp, choice)
    project = parse_project_md(outline, project_id='merge')
    boards = {b.id: b for b in project.boards}
    for cid, data in merged.items():
        card = ExperimentCard.model_validate(data)
        if card.board_id not in boards:
            raise ValueError(f'{cid}: конфликт удаления доски {card.board_id}')
        boards[card.board_id].cards.append(card)
    records = {}
    for version in sidecars:
        for name, data in version.items():
            cid = data['id']
            if cid in merged:
                if cid not in index:
                    raise ValueError(f'{cid}: нет пути отчёта после слияния')
                owner = boards[merged[cid]['board_id']].owner_node_id
                records[integrity.report_name(index[cid])] = dict(merged[cid], owner_node_id=owner)
            else:
                records[name] = {'id': cid, 'deleted': True}
    integrity.reconcile(project, index, records)
    return integrity.render_tables(outline, project), index, records


def snapshot_files(cwd, root, ref):
    """Read structural blobs in one batch, even for projects with hundreds of cards."""
    def run(*args, data=None):
        proc = subprocess.run(['git', '--literal-pathspecs', *args], input=data, cwd=cwd,
                              capture_output=True, timeout=GIT_COMMAND_TIMEOUT_SEC)
        if proc.returncode:
            raise ValueError(f'Ошибка чтения дерева Git {ref}')
        return proc.stdout

    blobs = {}
    for entry in run('ls-tree', '-r', '-z', ref, '--', root).split(b'\0'):
        if not entry:
            continue
        meta, name = entry.split(b'\t', 1)
        path = name.decode().removeprefix(root + '/')
        if path not in ('project.md', 'research.json', 'reports/index.json') and not (
            path.startswith('reports/') and path.endswith('.card.json') and '/assets/' not in path
        ):
            continue
        mode, _, oid = meta.split()
        if mode not in (b'100644', b'100755'):
            raise ValueError(f'Ожидался обычный файл {path}')
        blobs[path] = oid
    batch = io.BytesIO(run('cat-file', '--batch', data=b''.join(oid + b'\n' for oid in blobs.values())))
    result = {}
    for path in blobs:
        size = int(batch.readline().split()[-1])
        result[path] = batch.read(size).decode()
        batch.read(1)
    return result


def metadata(snapshot):
    index = json.loads(snapshot.get('reports/index.json', '{}'))
    records = {name.removeprefix('reports/'): json.loads(value)
               for name, value in snapshot.items() if name.endswith('.card.json')}
    return index, records


def verify_commit(cwd, root, tree):
    snapshot = snapshot_files(cwd, root, tree)
    text = snapshot.get('project.md', '')
    if 'koi:kanban' not in text and not any(p.endswith('.card.json') for p in snapshot):
        return
    project = parse_project_md(text, project_id='git')
    index, records = metadata(snapshot)
    changes = integrity.reconcile(project, index, records)
    if changes or any(row.count('<!-- id:') > 1 for line in text.splitlines()
                      if line.startswith('|') for row in line.split('|')):
        raise ValueError('Перед отправкой восстановите таблицу через repair_cards')
    integrity.render_tables(text, project)


def plan_merge(cwd, root, head, remote, choice=None):
    """Return a fast-forward target, or None for projects without a kanban."""
    with tempfile.TemporaryDirectory() as directory:
        temp = Path(directory)
        env = {**os.environ, 'GIT_INDEX_FILE': str(temp / 'index'), 'GIT_TERMINAL_PROMPT': '0'}

        def git(*args, data=None, conflicts=False):
            proc = subprocess.run(['git', '--literal-pathspecs', *args], cwd=cwd,
                                  env=env, input=data, capture_output=True, timeout=GIT_COMMAND_TIMEOUT_SEC)
            if proc.returncode and not (conflicts and proc.returncode == 1):
                raise ValueError(f'Не удалось подготовить слияние ({args[0]})')
            return proc.stdout.decode()

        base = git('merge-base', head, remote).strip()
        if base == remote:
            return head
        refs = (base, head, remote)
        project_path = root + '/project.md'
        prefix = root + '/reports/'
        index_path = prefix + 'index.json'
        research_path = root + '/research.json'
        snapshots = [snapshot_files(cwd, root, ref) for ref in refs]
        texts = [snap.get('project.md', '') for snap in snapshots]
        if not any('koi:kanban' in text for text in texts) and not any(
            p.endswith('.card.json') for snap in snapshots for p in snap
        ):
            return None
        if not texts[2] or not texts[1]:
            raise ValueError('Отсутствует project.md в одной из версий')
        indexes, sidecars = zip(*(metadata(snap) for snap in snapshots))
        text, index, records = merge_project(texts, indexes, sidecars, temp, choice)
        files = {project_path: text}
        if any('reports/index.json' in snap for snap in snapshots) or index:
            files[index_path] = encode(index)
        for version in sidecars:
            for name in version:
                files[prefix + name] = None
        files.update({prefix + name: encode(record) for name, record in records.items()})
        docs = [snap.get('research.json', '') for snap in snapshots]
        if docs[1] != docs[2] and docs[0] not in docs[1:]:
            files[research_path] = encode(merge_questions([json.loads(s or '{}') for s in docs], choice))

        # Let Git handle report prose, assets and code. Discard its structural blobs.
        args = ['merge-tree', '--write-tree', '--name-only', '-z']
        if choice:
            args.extend(['-X', choice])
        output = git(*args, head, remote, conflicts=True).split('\0')
        tree = output[0]
        for conflict in output[1:]:
            if not conflict:
                break
            if conflict not in files:
                raise ValueError(f'Конфликт файла {conflict}')
        git('read-tree', tree)
        generated = snapshot_files(cwd, root, tree)
        for name, content in files.items():
            if generated.get(name.removeprefix(root + '/')) == content:
                continue
            if content is None:
                git('update-index', '--force-remove', '--', name)
            else:
                blob = git('hash-object', '-w', '--stdin', data=content.encode()).strip()
                git('update-index', '--add', '--cacheinfo', '100644', blob, name)
        tree = git('write-tree').strip()
        verify_commit(cwd, root, tree)
        if head == base and tree == git('rev-parse', remote + '^{tree}').strip():
            return remote
        parents = ['-p', remote] if head == base else ['-p', head, '-p', remote]
        return git('commit-tree', tree, *parents, '-m', with_koi_coauthor('Объединить карточки исследования по ID')).strip()
