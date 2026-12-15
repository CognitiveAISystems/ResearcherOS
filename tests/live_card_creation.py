"""Opt-in live CLI check. Example: python tests/live_card_creation.py codex gpt-6-luna --scope tree.

Uses the configured provider and may consume quota. Never run as part of pytest.
"""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = 'card-probe'
BOARD = 'b-test'
TITLE = 'Сравнение точности на тестовой выборке'
DOCUMENT = """---
id: card-probe
title: Проверка моделей
---
# problem: p

Качество классификации

## method: m

Сравнение моделей

<!-- koi:kanban b-test -->
| backlog | running | done |
| --- | --- | --- |
|  |  | Сбор данных <!-- id:c-existing --> |

## method: other

Обработка данных

<!-- koi:kanban other-board -->
| backlog | running | done |
| --- | --- | --- |
"""


def probe(backend, model, scope):
    base = Path.cwd().parent
    if not base.name.startswith('ros-card-test-') or Path(os.environ['KOI_WORKSPACE']) != base:
        raise RuntimeError('Run the probe only inside its temporary workspace')
    root = base / 'tree' / PROJECT / 'koi-structure'
    root.mkdir(parents=True)
    (root / 'project.md').write_text(DOCUMENT, encoding='utf-8')
    (root / 'research.json').write_text('{"version":1,"questions":[]}', encoding='utf-8')

    from koi.adapters import project_mount, agent_chat_queue as queue, card_storage
    from koi.agent_chat import runner, conversations, research, research_tools
    from koi.core.md_io import parse_project_md

    assert project_mount.get_mount(PROJECT).koi_root.resolve() == root
    assert research.PATH.is_relative_to(base) and queue.QUEUE_PATH.is_relative_to(base)
    assert all(m.koi_root.resolve().is_relative_to(base) for m in project_mount.list_mounts())
    card_storage.inspect(root, apply=True)
    board = BOARD if scope == 'board' else None
    chat = conversations.create(PROJECT, board_id=board, backend=backend)
    question = (f'Добавь на канбан метода «Сравнение моделей» одну карточку «{TITLE}» в backlog. '
                'Описание «Проверить точность двух моделей на одинаковых данных». '
                'Это тест создания карточки, эксперимент не запускай. '
                'Не создавай другие задачи, не делегируй. Верни ID новой карточки.')
    item = queue.enqueue_question(PROJECT, question, board_id=board, cli_agent=backend,
                                  cli_model=model, conversation_id=chat['id'])
    writes = []
    perform = research_tools.perform

    def audit(run, operation, args):
        result = perform(run, operation, args)
        if operation == 'create_card':
            writes.append((root / 'project.md').read_bytes())
        return result

    research_tools.perform = audit
    runner.process_item(item['id'])
    text = (root / 'project.md').read_bytes()
    project = parse_project_md(text.decode())
    index, records = card_storage.read_metadata(root)
    saved = [c for b in project.boards for c in b.cards]
    print(backend, model, scope, 'host creates:', len(writes), 'cards:', len(saved))
    assert writes == [text], 'Expected exactly one host write and no subsequent direct edit'
    assert len(saved) == 2 and any(c.id == 'c-existing' and c.column_id == 'done' for c in saved)
    card, = [c for c in saved if c.id != 'c-existing']
    assert (card.board_id, card.column_id, card.title) == (BOARD, 'backlog', TITLE)
    report = Path(index[card.id])
    assert (root / 'reports' / report).is_file()
    assert records[report.with_suffix('.card.json').as_posix()]['id'] == card.id
    assert card_storage.inspect(root)['files'] == 0
    assert card.id in (queue.find_item(item['id']).get('answer') or '')
    print('PASS', backend, model, scope, card.id)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backend', choices=['codex', 'cursor', 'opencode'])
    parser.add_argument('model')
    parser.add_argument('--scope', choices=['board', 'tree'], default='board')
    args = parser.parse_args()
    if Path(__file__).name == 'probe.py':
        probe(args.backend, args.model, args.scope)
        return
    source = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='ros-card-test-') as tmp:
        base = Path(tmp).resolve()
        engine = base / 'engine'
        for part in ('koi', 'agents/skills'):
            shutil.copytree(source / part, engine / part, symlinks=True,
                            ignore=shutil.ignore_patterns('__pycache__', '.env*', '.git', '*.pyc'))
        shutil.copyfile(__file__, engine / 'probe.py')
        env = dict(os.environ, KOI_WORKSPACE=str(base), KOI_DESKTOP_CONFIG_DIR=str(base / 'config'),
                   KOI_DATA_DIR=str(engine), KOI_SCAN_ROOTS='', PYTHONPATH=str(engine))
        subprocess.run([sys.executable, '-u', 'probe.py', *sys.argv[1:]], env=env, cwd=engine,
                       check=True, timeout=240)


if __name__ == '__main__':
    main()
