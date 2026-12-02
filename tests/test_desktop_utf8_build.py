"""Check the actual desktop build command without building optional voice models."""
from types import SimpleNamespace

from desktop import build_server


def test_desktop_build_enables_utf8_before_python_initialization(tmp_path, monkeypatch):
    root = tmp_path / 'engine'
    docs = root / 'docs'
    docs.mkdir(parents=True)
    (docs / 'guide.md').write_text('Guide', encoding='utf-8')
    for alias in ('GETTING_STARTED.md', 'KNOWLEDGE_BASE.md', 'PROGRAM_FORMAT.md', 'PROJECT_FORMAT.md'):
        (docs / alias).write_text('guide.md', encoding='utf-8')
    monkeypatch.setattr(build_server, '__file__', str(root / 'desktop' / 'build_server.py'))
    monkeypatch.setattr(build_server.importlib.util, 'find_spec',
                        lambda name: SimpleNamespace(origin=str(tmp_path / 'faster_whisper' / '__init__.py')))
    calls = []
    monkeypatch.setattr(build_server.subprocess, 'run', lambda command, **kwargs: calls.append(command))
    build_server.main()
    command = calls[0]
    assert command[command.index('--python-option') + 1] == 'X utf8'
    assert command[-1] == str(root / 'api' / 'desktop_server.py')
