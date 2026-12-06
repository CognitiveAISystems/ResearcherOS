from pathlib import Path
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from api.routers import projects as project_routes

from koi.adapters import project_mount, project_sync, repository
from koi.core.models import NodeType
from koi.projects import commands


def test_additional_trees_share_research_worktree_without_overwriting(tmp_path, monkeypatch):
    engine = tmp_path / 'engine'
    engine.mkdir()
    (tmp_path / 'demo').mkdir()
    worktree = tmp_path / 'tree' / 'demo'
    koi = worktree / 'koi-structure'
    koi.mkdir(parents=True)
    original = '---\nid: demo\ntitle: Demo\ngit_repo: true\ngit_sync_branch: koi/research\n---\n\n# problem: root\n\nDemo\n'
    (koi / 'project.md').write_text(original, encoding='utf-8')
    monkeypatch.setattr(project_mount, 'ENGINE_ROOT', engine)
    monkeypatch.setenv('KOI_DESKTOP_CONFIG_DIR', str(tmp_path / 'empty-config'))
    monkeypatch.setenv('KOI_SCAN_ROOTS', str(tmp_path))
    project_mount.rescan_projects()
    request_id = 'a' * 32
    first = repository.create_additional_tree('demo', 'First', root_type=NodeType.TOPIC,
        statements=['First', 'Problem', 'Cause', 'Evidence'], request_id=request_id)
    retry = repository.create_additional_tree('demo', 'First', root_type=NodeType.TOPIC,
        statements=['First', 'Problem', 'Cause', 'Evidence'], request_id=request_id)
    assert retry.id == first.id
    with pytest.raises(ValueError, match='идентификатор|Идентификатор'):
        repository.create_additional_tree('demo', 'Different', request_id=request_id)
    second = repository.create_additional_tree('demo', 'Second', root_type=NodeType.PROBLEM,
        statements=['Second', 'Problem', 'Cause', 'Evidence'])
    try:
        mounts = {mount.project_id: mount for mount in project_mount.discover_projects()}
        assert set(mounts) == {'demo', first.id, second.id}
        assert mounts[first.id].repo_root == mounts[second.id].repo_root == tmp_path / 'demo'
        assert project_mount.sync_worktree_path(mounts[first.id]) == worktree
        assert project_sync._koi_rel(mounts[first.id]) == f'koi-structure/trees/{first.id}'
        assert (koi / 'project.md').read_text(encoding='utf-8') == original
        assert repository.load_project(first.id).title == 'First'
        topic_id, problem_id, cause_id = (f'{first.id}-{kind}' for kind in ('topic', 'problem', 'cause'))
        assert [(node.node_type.value, node.parent_id) for node in repository.load_project(first.id).nodes] == [
            ('topic', None), ('problem', topic_id), ('cause', problem_id), ('cause_evidence', cause_id)]
        assert repository.load_project(second.id).title == 'Second'
        assert not ({node.id for node in repository.load_project(first.id).nodes} &
                    {node.id for node in repository.load_project(second.id).nodes})
        summaries = {item['id']:item for item in repository.list_projects()}
        assert summaries[first.id]['workspace_project_id'] == 'demo'
        assert summaries[second.id]['workspace_project_id'] == 'demo'
        monkeypatch.setattr(project_routes.project_commands, '_enqueue_sync', lambda *args: None)
        app = FastAPI(); app.include_router(project_routes.router)
        client = TestClient(app)
        url = f'/projects/{first.id}/tree-order'
        initial = client.get(url).json()
        order = [second.id, 'demo', first.id]
        result = client.put(url, json={'revision':initial['revision'], 'ids':order})
        assert result.status_code == 200
        assert client.get(url).json()['ids'] == order
        assert client.put(url, json={'revision':initial['revision'], 'ids':['demo', first.id, second.id]}).status_code == 409
        assert client.put(url, json={'revision':result.json()['revision'], 'ids':['demo']}).status_code == 409
        summaries = {item['id']:item for item in repository.list_projects()}
        assert [summaries[item]['tree_order'] for item in order] == [0, 1, 2]
        # Competing graph edits must read the latest aggregate inside the lock.
        original_read = commands._require_project
        def delayed_read(project_id):
            value = original_read(project_id)
            time.sleep(.05)
            return value
        monkeypatch.setattr(commands, '_require_project', delayed_read)
        monkeypatch.setattr(commands, '_enqueue_sync', lambda *args: None)
        barrier = threading.Barrier(2)
        def edit():
            barrier.wait()
            return commands.update_node(first.id, topic_id, commands.UpdateNodeCommand(title='Renamed'))
        def add():
            barrier.wait()
            return commands.create_graph_node(first.id, topic_id, NodeType.PROBLEM, 'Concurrent child')
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(edit), pool.submit(add)]
            for job in jobs:
                job.result()
        updated = repository.load_project(first.id)
        assert next(node for node in updated.nodes if node.id == topic_id).title == 'Renamed'
        assert any(node.title == 'Concurrent child' and node.parent_id == topic_id for node in updated.nodes)
        path = mounts[first.id].koi_root / 'project.md'
        before = path.read_bytes()
        invalid = updated.model_copy(deep=True)
        invalid.nodes[0].parent_id = 'missing-parent'
        with pytest.raises(ValueError, match='Unknown parent'):
            repository.save_project(invalid)
        assert path.read_bytes() == before
    finally:
        project_mount.rescan_projects()


def test_retry_accepts_older_initial_node_identifiers(tmp_path, monkeypatch):
    engine = tmp_path / 'engine'; engine.mkdir()
    (tmp_path / 'demo').mkdir()
    root = tmp_path / 'tree' / 'demo' / 'koi-structure'; root.mkdir(parents=True)
    (root / 'project.md').write_text('---\nid: demo\ntitle: Demo\n---\n\n# problem: root\n\nDemo\n', encoding='utf-8')
    monkeypatch.setattr(project_mount, 'ENGINE_ROOT', engine)
    monkeypatch.setenv('KOI_DESKTOP_CONFIG_DIR', str(tmp_path / 'empty-config'))
    monkeypatch.setenv('KOI_SCAN_ROOTS', str(tmp_path))
    project_mount.rescan_projects()
    answers = ['Topic', 'Problem', 'Cause', 'Evidence']
    first = repository.create_additional_tree('demo', 'Topic', statements=answers, request_id='b' * 32)
    path = root / 'trees' / first.id / 'project.md'
    path.write_text(path.read_text(encoding='utf-8').replace(first.id + '-', ''), encoding='utf-8')
    try:
        retry = repository.create_additional_tree('demo', 'Topic', statements=answers, request_id='b' * 32)
        assert retry.id == first.id
        assert [node.id for node in retry.nodes] == ['topic', 'problem', 'cause', 'evidence']
    finally:
        project_mount.rescan_projects()


def test_additional_trees_use_one_git_worktree(tmp_path, monkeypatch):
    engine, repo, worktree = tmp_path / 'engine', tmp_path / 'demo', tmp_path / 'tree' / 'demo'
    engine.mkdir(); repo.mkdir(); worktree.parent.mkdir()
    def git(cwd, *args):
        return subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True, text=True).stdout
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@example.invalid')
    git(repo, 'config', 'user.name', 'Test')
    remote = tmp_path / 'remote.git'; remote.mkdir()
    git(remote, 'init', '--bare', '-b', 'main')
    git(repo, 'remote', 'add', 'origin', str(remote))
    (repo / 'README.md').write_text('code\n', encoding='utf-8')
    git(repo, 'add', 'README.md'); git(repo, 'commit', '-m', 'code')
    git(repo, 'worktree', 'add', '-b', 'koi/research', str(worktree))
    koi = worktree / 'koi-structure'; koi.mkdir()
    (koi / 'project.md').write_text('---\nid: demo\ntitle: Demo\ngit_repo: true\ngit_sync_branch: koi/research\n---\n\n# problem: root\n\nDemo\n', encoding='utf-8')
    git(worktree, 'add', 'koi-structure'); git(worktree, 'commit', '-m', 'research')
    git(worktree, 'push', '-u', 'origin', 'koi/research')
    monkeypatch.setattr(project_mount, 'ENGINE_ROOT', engine)
    monkeypatch.setenv('KOI_DESKTOP_CONFIG_DIR', str(tmp_path / 'empty-config'))
    monkeypatch.setenv('KOI_SCAN_ROOTS', str(tmp_path))
    project_mount.rescan_projects()
    first = repository.create_additional_tree('demo', 'First')
    second = repository.create_additional_tree(first.id, 'Second')
    try:
        for tree in (first, second):
            mount = project_mount.get_mount_or_raise(tree.id)
            assert project_mount.sync_worktree_path(mount) == worktree
            assert project_sync._ensure_push_worktree(mount) == (worktree, None)
            assert (mount.koi_root / 'project.md').is_file()
        assert git(repo, 'worktree', 'list', '--porcelain').count('worktree ') == 2
        assert 'trees/' in git(worktree, 'status', '--porcelain', '--', 'koi-structure')
        assert not project_sync._dirty_koi_paths(project_mount.get_mount_or_raise('demo'))
        result = project_sync.push_mount(project_mount.get_mount_or_raise(first.id))
        assert result['ok'], result
        committed = git(worktree, 'show', '--pretty=format:', '--name-only', 'HEAD')
        assert first.id in committed and second.id not in committed
        assert project_sync._dirty_koi_paths(project_mount.get_mount_or_raise(second.id))
    finally:
        project_mount.rescan_projects()
