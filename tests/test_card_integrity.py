
import pytest

from koi.adapters import card_storage
from koi.adapters.card_merge import merge_project
from koi.core.card_integrity import cards
from koi.core.md_io import parse_project_md

DOC = """---
id: demo
title: Demo
---
# problem: p

Problem

## method: m

HomeGrid

<!-- koi:kanban b -->
| backlog | running | done |
| --- | --- | --- |
|  | Learn <!-- id:learn --> | Adapter <!-- id:adapter --> Expert <!-- id:expert desc:16864 --> |
| CrafText <!-- id:craft --> | RL <!-- id:rl --> |  |

Keep this paragraph.
"""


def board(text):
    return cards(parse_project_md(text, project_id='demo'))


def test_repair_homegrid_and_rebuild_from_sidecars(tmp_path):
    path = tmp_path / 'project.md'
    path.write_text(DOC)
    reports = tmp_path / 'reports'
    (reports / 'legacy').mkdir(parents=True)
    report = reports / 'legacy/expert.md'
    report.write_text('16864')
    (reports / 'index.json').write_text('{"expert":"legacy/expert.md"}')
    assert card_storage.inspect(tmp_path)['cards'] == 5
    assert path.read_text() == DOC
    card_storage.inspect(tmp_path, apply=True)
    assert 'Keep this paragraph.' in path.read_text()
    assert board(path.read_text())['expert'].column_id == 'done'
    assert len(list(reports.rglob('*.card.json'))) == 5
    assert card_storage.inspect(tmp_path)['files'] == 0
    report.write_text('Edited directly')
    path.write_text(path.read_text().replace('Expert <!-- id:expert desc:16864 -->', ''))
    card_storage.inspect(tmp_path, apply=True)
    assert board(path.read_text())['expert'].column_id == 'done'
    assert report.read_text() == 'Edited directly'


def test_orphan_and_duplicate_do_not_write(tmp_path):
    path = tmp_path / 'project.md'
    path.write_text(DOC)
    reports = tmp_path / 'reports'
    reports.mkdir()
    (reports / 'index.json').write_text('{"missing":"old.md"}')
    (reports / 'old.md').write_text('important')
    with pytest.raises(ValueError, match='missing'):
        card_storage.inspect(tmp_path, apply=True)
    assert path.read_text() == DOC
    assert (reports / 'old.md').read_text() == 'important'
    with pytest.raises(ValueError, match='expert'):
        board(DOC.replace('id:rl', 'id:expert'))


def test_merge_per_field_and_conflicts(tmp_path):
    local = DOC.replace('Expert ', 'New name ')
    incoming = DOC.replace('desc:16864', 'desc:changed')
    merged, _, _ = merge_project([DOC, local, incoming], [{}, {}, {}], [{}, {}, {}], tmp_path)
    assert board(merged)['expert'].title == 'New name'
    assert board(merged)['expert'].description == 'changed'
    with pytest.raises(ValueError, match='expert/title'):
        merge_project([DOC, local, DOC.replace('Expert ', 'Conflict ')], [{}, {}, {}], [{}, {}, {}], tmp_path)
    with pytest.raises(ValueError, match='expert'):
        merge_project([DOC, local, DOC.replace('Expert <!-- id:expert desc:16864 -->', '')],
                      [{}, {}, {}], [{}, {}, {}], tmp_path)


def test_restore_table_and_column_and_protect_direct_reports(tmp_path):
    path = tmp_path / 'project.md'
    path.write_text(DOC)
    card_storage.inspect(tmp_path, apply=True)
    path.write_text(path.read_text().replace('|  | Learn <!-- id:learn --> |', '| Learn <!-- id:learn --> | |'))
    card_storage.inspect(tmp_path, apply=True)
    assert board(path.read_text())['learn'].column_id == 'running'
    path.write_text(DOC.split('<!-- koi:kanban')[0])
    card_storage.inspect(tmp_path, apply=True)
    assert board(path.read_text()) == board(DOC)
    assert card_storage.inspect(tmp_path)['files'] == 0


def test_wrong_mount_stops_before_repair(tmp_path, monkeypatch):
    from koi.projects import structure_cli
    monkeypatch.setattr(structure_cli, 'koi_root', lambda pid: tmp_path)
    with pytest.raises(ValueError, match='другой каталог'):
        structure_cli.execute('demo', 'repair', {}, expected_root=tmp_path / 'copy')
    monkeypatch.setenv('KOI_WORKSPACE', str(tmp_path / 'copy'))
    with pytest.raises(ValueError, match='KOI_WORKSPACE'):
        structure_cli.execute('demo', 'repair', {})
    assert not list(tmp_path.iterdir())


def test_report_scope_excludes_metadata(tmp_path):
    from types import SimpleNamespace
    from koi.agent_chat.filesystem_scope import _research_targets
    (tmp_path / 'project.md').write_text(DOC)
    card_storage.inspect(tmp_path, apply=True)
    mount = SimpleNamespace(koi_root=tmp_path)
    targets = _research_targets({'project_id': 'demo'}, mount)
    assert len(targets) == 5 and all(p.suffix == '.md' for p in targets)
    assert len(_research_targets({'card_id': 'adapter'}, mount)) == 1


def test_delete_marker_prevents_resurrection(tmp_path):
    path = tmp_path / 'project.md'
    path.write_text(DOC)
    card_storage.inspect(tmp_path, apply=True)
    before = parse_project_md(path.read_text())
    project = before.model_copy(deep=True)
    project.boards[0].cards = [c for c in project.boards[0].cards if c.id != 'expert']
    files = card_storage.prepare(tmp_path, project, before, deleted=['expert'])
    card_storage.commit(tmp_path, files)
    with pytest.raises(ValueError, match='Удалённая'):
        card_storage.inspect(tmp_path, apply=True)


def test_merge_migrated_card_status_and_title(tmp_path):
    from koi.core.card_integrity import render_tables
    versions = []
    indexes = []
    sidecars = []
    for i, status in enumerate(('running', 'running', 'done')):
        project = parse_project_md(DOC)
        card = cards(project)['learn']
        card.column_id = status
        card.title = 'Renamed' if i == 1 else 'Learn'
        text = render_tables(DOC, project).replace('id: demo', f"id: demo\nupdated: '2026-01-0{i+1}'")
        versions.append(text)
        indexes.append({'learn': 'method/learn.md'})
        sidecars.append({'method/learn.card.json': card.model_dump()})
    result, _, metadata = merge_project(versions, indexes, sidecars, tmp_path)
    assert board(result)['learn'].title == 'Renamed'
    assert board(result)['learn'].column_id == 'done'
    assert metadata['method/learn.card.json']['column_id'] == 'done'
    assert "updated: '2026-01-03'" in result


def test_interrupted_write_rolls_back(tmp_path, monkeypatch):
    first, second = tmp_path / 'first', tmp_path / 'second'
    first.write_bytes(b'old')
    replace = card_storage._replace

    def fail(path, content):
        if path == second:
            raise OSError('disk full')
        replace(path, content)

    monkeypatch.setattr(card_storage, '_replace', fail)
    with pytest.raises(OSError):
        card_storage.commit(tmp_path, {first: b'new', second: b'other'})
    assert first.read_bytes() == b'old' and not second.exists()


def test_sync_never_deletes_report_missing_from_parser(tmp_path, monkeypatch):
    from koi.adapters import card_reports
    monkeypatch.setattr(card_reports, 'project_reports_dir', lambda _: tmp_path)
    (tmp_path / 'orphan.md').write_text('Preserve this')
    card_reports.save_index('demo', {'orphan': 'orphan.md'})
    card_reports.sync_reports_for_project(parse_project_md(DOC))
    assert card_reports.load_index('demo')['orphan'] == 'orphan.md'
    assert (tmp_path / 'orphan.md').read_text() == 'Preserve this'


def test_rebuild_project_from_independent_node_fields(tmp_path):
    base = DOC.replace('title: Demo', 'title: Demo\ngit_sync_branch: koi/research')
    local = base.replace('HomeGrid', 'New title')
    incoming = base.replace('HomeGrid', 'HomeGrid\n\nNew description')
    result, _, _ = merge_project([base, local, incoming], [{}, {}, {}], [{}, {}, {}], tmp_path)
    node = parse_project_md(result).nodes[-1]
    assert (node.title, node.description) == ('New title', 'New description')
    assert 'git_sync_branch: koi/research' in result
    assert 'Keep this paragraph.' in result
    assert set(board(result)) == set(board(base))


def test_merge_independent_tag_additions():
    from koi.adapters.card_merge import merge_fields
    assert merge_fields(["a"], ["a", "rl"], ["a", "rl", "ppo"], "project.md/meta/card_tags") == ["a", "rl", "ppo"]
    with pytest.raises(ValueError):
        merge_fields(["a"], ["rl"], ["a", "ppo"], "project.md/meta/card_tags")


def test_new_tag_keeps_local_color_but_existing_color_conflicts():
    from koi.adapters.card_merge import merge_fields
    local, remote = {'rl': '#abcdef'}, {'rl': '#123456'}
    key = 'project.md/meta/card_tag_colors'
    assert merge_fields({}, local, remote, key) == local
    with pytest.raises(ValueError):
        merge_fields({'rl': '#ffffff'}, local, remote, key)
