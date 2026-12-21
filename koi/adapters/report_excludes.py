"""Keep unpublished report files local without overriding user Git rules."""
from functools import lru_cache
from html.parser import HTMLParser
import json
import logging
import os
from pathlib import Path
import re
import tempfile
import threading
from urllib.parse import unquote, urlsplit

from markdown import markdown
from markdown.extensions.fenced_code import FencedCodeExtension

from . import project_sync as sync
from .project_mount import get_mount

_LOCK = threading.Lock()
_BEGIN = b"# BEGIN ResearcherOS unpublished report files\n"
_END = b"# END ResearcherOS unpublished report files\n"


class _Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key not in ('href', 'src', 'poster', 'data') or not value:
                continue
            try:
                url = urlsplit(value)
            except ValueError:
                continue
            path = Path(unquote(url.path))
            if not url.scheme and not url.netloc and not path.is_absolute() and path.parts and '\0' not in str(path):
                self.paths.add(path)


@lru_cache(maxsize=256)
def _references(path, mtime, size):
    parser = _Links()
    parser.feed(markdown(path.read_text(encoding='utf-8'), extensions=[FencedCodeExtension()]))
    parser.close()
    return parser.paths


def indexed_reports(root):
    index = root / 'reports/index.json'
    if not index.is_file() or index.is_symlink() or index.parent.is_symlink():
        return {}
    try:
        data = json.loads(index.read_text(encoding='utf-8'))
    except ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {cid: index.parent / name for cid, name in data.items()
            if isinstance(name, str) and name.endswith('.md') and not Path(name).is_absolute()
            and '..' not in Path(name).parts and '\0' not in name}


def report_stamp(root):
    paths = [root / 'reports/index.json', *indexed_reports(root).values()]
    return [p.stat().st_mtime_ns if p.is_file() and not p.is_symlink() else None for p in paths]


def _rule(path):
    return '/' + re.sub(r'([\\*?\[\] ])', r'\\\1', path)


def refresh(cwd, root, exclude=None):
    """Return report owners for grouping, and reconcile only our literal excludes."""
    base = cwd / root
    reports = indexed_reports(base)
    if not reports:
        return {}
    owners = {}
    for cid, report in reports.items():
        owners[report.relative_to(base).as_posix()] = cid
        if not report.is_file() or report.resolve() != base.resolve() / report.relative_to(base):
            continue
        st = report.stat()
        for link in _references(report, st.st_mtime_ns, st.st_size):
            path = Path(os.path.normpath(report.parent / link))
            if path.is_relative_to(base / 'reports'):
                owners.setdefault(path.relative_to(base).as_posix(), cid)

    def git(*args):
        result = sync._run_git(cwd, '--literal-pathspecs', *args)
        if result.returncode:
            raise RuntimeError('Не удалось проверить исключения Git для отчётов.')
        return result.stdout

    with _LOCK:
        target = exclude or Path(git('rev-parse', '--path-format=absolute', '--git-path', 'info/exclude').strip())
        if target.is_symlink():
            raise ValueError('Файл исключений Git является ссылкой.')
        old = target.read_bytes() if target.exists() else b''
        prefix, begin, rest = old.partition(_BEGIN)
        block, end, suffix = rest.partition(_END)
        if begin and not end:
            raise ValueError('Незавершённый блок исключений ResearcherOS.')
        rules = set(block.decode().split('\n')) - {''}
        visible = git('ls-files', '-z', '--others', '--exclude-standard', '--', root + '/reports')
        for name in visible.split('\0'):
            if (not name or '\n' in name or '\r' in name or name.endswith('.card.json')
                    or name == root + '/reports/index.json' or Path(name).name == '.gitignore'):
                continue
            rules.add(_rule(name))
        rules.difference_update(_rule(root + '/' + name) for name in owners)
        new = prefix
        if rules:
            if new and not new.endswith(b'\n'):
                new += b'\n'
            new += _BEGIN + ('\n'.join(sorted(rules)) + '\n').encode() + _END
        new += suffix
        if new != old:
            target.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
                tmp.write(new)
            try:
                if (target.read_bytes() if target.exists() else b'') != old:
                    raise RuntimeError('Правила Git изменились. Повторите проверку.')
                os.replace(tmp.name, target)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
    return owners

def report_saved(project_id, path):
    """Update ignore rules even when the Git chat is closed."""
    try:
        mount = get_mount(project_id)
        if mount and mount.git_sync_branch and path.is_relative_to(mount.koi_root):
            refresh(sync._koi_git_cwd(mount), sync._koi_rel(mount))
    except (OSError, RuntimeError, ValueError):
        logging.getLogger(__name__).warning("Could not refresh report exclusions for %s", project_id)
