import os

import pytest

from koi.paper.collaboration.materializer import atomic_write_text


def test_failed_replace_preserves_previous_project_and_cleans_temporary_file(tmp_path, monkeypatch):
    project = tmp_path / 'project.md'
    project.write_text('original', encoding='utf-8')

    def fail(*args):
        raise OSError('simulated replacement failure')

    monkeypatch.setattr(os, 'replace', fail)
    with pytest.raises(OSError, match='simulated'):
        atomic_write_text(project, 'new content')
    assert project.read_text(encoding='utf-8') == 'original'
    assert list(tmp_path.iterdir()) == [project]


def test_writing_through_file_symlink_preserves_link(tmp_path):
    target = tmp_path / 'target.md'
    target.write_text('original', encoding='utf-8')
    link = tmp_path / 'project.md'
    try:
        link.symlink_to(target)
    except OSError:
        pytest.skip('file symlinks unavailable')
    atomic_write_text(link, 'updated')
    assert link.is_symlink()
    assert target.read_text(encoding='utf-8') == 'updated'
