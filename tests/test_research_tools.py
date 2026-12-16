import pytest
from koi.agent_chat import research, research_tools
from koi.core.models import Node, NodeType, Project


@pytest.fixture
def context(tmp_path, monkeypatch):
    monkeypatch.setattr(research, 'PATH', tmp_path / 'runs.sqlite3')
    run = research.create_run('chat-a', 'aq-123', 'demo', 'Goal')
    project = Project(id='demo', title='Original', nodes=[
        Node(id='root', project_id='demo', node_type=NodeType.PROBLEM, title='Original'),
        Node(id='method', project_id='demo', parent_id='root', node_type=NodeType.METHOD, title='Method')])
    monkeypatch.setattr(research_tools.repository, 'load_project', lambda *a, **kw: project)
    monkeypatch.setattr(research_tools.repository, 'save_project', lambda *a: None)
    monkeypatch.setattr(research_tools.commands, '_enqueue_sync', lambda *a: None)
    return run, project


def test_root_guard_and_existing_commands(context):
    run, project = context
    for operation in ('update_node', 'delete_node'):
        with pytest.raises(ValueError, match='protected'):
            research_tools.perform(run, operation, {'node_id': 'root', 'title': 'Changed'})
    result = research_tools.perform(run, 'update_node', {'node_id': 'method', 'title': 'Improved'})
    assert result['nodes'][1]['title'] == 'Improved'
    assert project.nodes[0].title == 'Original'


@pytest.mark.parametrize('during_dispatch', [False, True])
def test_sandboxed_tool_request_is_saved_by_host(context, tmp_path, monkeypatch, during_dispatch):
    import json
    import os
    import subprocess
    import sys
    from koi.agent_chat import research_runtime

    run, project = context
    marker = tmp_path / 'project.md'
    monkeypatch.setattr(research_tools.repository, 'save_project',
                        lambda *args: marker.write_text('saved by host'))
    client = '''
import json,os,sys
from pathlib import Path
from koi.agent_chat import research,research_tools
research.PATH=Path(sys.argv[1])
os.environ['CODEX_SANDBOX']='seatbelt'
research._process_start=lambda pid: ''
if os.environ.get('RESEARCHOS_TEST_SEATBELT'):
    try:
        Path(sys.argv[5]).write_text('Forbidden direct write')
    except PermissionError:
        pass
    else:
        raise AssertionError('Sandbox did not deny direct file write')
def forbidden(*args):
    raise PermissionError('Child may not write project.md directly')
research_tools.perform=forbidden
result=research_tools.request(sys.argv[2],sys.argv[3],json.loads(sys.argv[4]),timeout=5)
print(json.dumps(result))
'''
    def invoke(operation='update_node', args=None):
        command = [sys.executable, '-c', client, str(research.PATH), run,
                   operation, json.dumps(args or {'node_id':'method','title':'Updated'}), str(marker)]
        if os.environ.get('RESEARCHOS_TEST_SEATBELT'):
            profile = '(version 1)(allow default)(deny file-write* (literal ' + json.dumps(str(marker)) + '))'
            command = ['sandbox-exec', '-p', profile, *command]
        proc = subprocess.run(command,
                              capture_output=True, text=True, timeout=8)
        return proc
    with research_runtime.broker('aq-123'):
        if during_dispatch:
            monkeypatch.setattr(research_runtime, '_dispatch_local',
                                lambda *a, **kw: {'code': invoke().returncode})
            from concurrent.futures import ThreadPoolExecutor
            with ThreadPoolExecutor() as pool:
                result = pool.submit(research_runtime.dispatch, run,
                    [{'backend': 'codex', 'cwd': str(tmp_path), 'task': 'Check host tools'}], timeout=5).result(timeout=8)
            assert result['code'] == 0
        else:
            proc = invoke()
            assert proc.returncode == 0, proc.stderr
        assert marker.read_text() == 'saved by host'
        assert project.nodes[1].title == 'Updated'
        refused = invoke('update_node', {'node_id':'root','title':'Forbidden'})
        assert refused.returncode != 0 and 'protected' in refused.stderr
        assert project.nodes[0].title == 'Original'


def test_sandboxed_tool_without_host_fails_before_writing(context, monkeypatch):
    run, _ = context
    monkeypatch.setenv('CODEX_SANDBOX', 'seatbelt')
    monkeypatch.setattr(research_tools, 'perform', lambda *a: pytest.fail('Direct write attempted'))
    with pytest.raises(RuntimeError, match='host is unavailable'):
        research_tools.request(run, 'view', {})


@pytest.mark.parametrize('holds_registry_lock', [False, True])
def test_host_probe_survives_busy_project_worker(context, monkeypatch, holds_registry_lock):
    import json
    import threading
    import time
    from koi.agent_chat import research_runtime
    run, project = context
    busy = threading.Event()

    def slow_operation(*args, **kwargs):
        busy.set()
        time.sleep(2)
        return project if holds_registry_lock else {}

    if holds_registry_lock:
        monkeypatch.setattr(research_tools.repository, 'load_project', slow_operation)
    else:
        monkeypatch.setattr(research_tools, 'perform', slow_operation)
    with research_runtime.broker('aq-123'):
        with research._db() as db:
            db.execute('INSERT INTO tool_requests VALUES (?,?,?,?,?)',
                       ('slow', run, json.dumps({'operation': 'view', 'args': {}}), 'pending', ''))
        if not holds_registry_lock:
            assert busy.wait(timeout=3)
        assert research_tools._host_probe(run)


def test_unknown_run_and_operations_fail(context):
    run, project = context
    with pytest.raises(KeyError):
        research_tools.perform('missing', 'view', {})
    with pytest.raises(ValueError, match='Unknown operation'):
        research_tools.perform(run, 'replace_project', {'title': 'Overwrite everything'})


def test_budget_is_required_bounded_and_cannot_be_reset(context):
    run, _ = context
    with pytest.raises(ValueError, match='contract'):
        research.reserve_executors(run, 1, 10)
    research_tools.perform(run, 'contract', {'max_seconds':60, 'max_executors':2, 'stop_condition':'Compare variants'})
    assert 0 < research.reserve_executors(run, 2, 100) <= 60
    live_budget = research_tools.perform(run, 'view', {})['research_budget']
    assert live_budget['launched'] == 2
    assert live_budget['max_executors'] == 2
    with pytest.raises(ValueError, match='exhausted'):
        research.reserve_executors(run, 1, 10)
    with pytest.raises(ValueError, match='replaced'):
        research_tools.perform(run, 'contract', {'max_seconds':60, 'max_executors':20, 'stop_condition':'More work'})


def test_arbor_metadata_uses_existing_run_without_a_second_tree(context):
    run, _ = context
    settings={'baseline_score':.4, 'metric_direction':'maximize', 'eval_cmd':'python evaluate.py'}
    assert research_tools.perform(run,'meta',settings)==settings
    view=research_tools.perform(run,'view',{})
    assert view['arbor_metadata']==settings
    assert view['nodes'][0]['title']=='Original'
    with pytest.raises(ValueError,match='scientific state'):
        research_tools.perform(run,'meta',{'nodes':[]})


def test_agent_titles_follow_project_eight_word_limit(context):
    run,_=context
    with pytest.raises(ValueError,match='eight words'):
        research_tools.perform(run,'update_node',{'node_id':'method','title':'one two three four five six seven eight nine'})


def test_coordinator_can_build_multiple_research_levels(context):
    run,_=context
    first=research_tools.perform(run,'create_node',{'parent_id':'root','node_type':'program','title':'Верхняя гипотеза','edge_type':'hypothesis','edge_label':'Разнообразие улучшает перенос'})
    upper=first['nodes'][-1]['id']
    second=research_tools.perform(run,'create_node',{'parent_id':upper,'node_type':'program','title':'Нижняя гипотеза','description':'Разнообразие окружений важнее числа эпизодов.'})
    lower=second['nodes'][-1]['id']
    final=research_tools.perform(run,'create_node',{'parent_id':lower,'node_type':'method','title':'Сравнение фиксированных бюджетов'})
    assert final['nodes'][-1]['parent_id']==lower
    assert final['nodes'][-2]['parent_id']==upper
    assert final['nodes'][0]['title']=='Original'
    assert any(board['owner_node_id']==final['nodes'][-1]['id'] for board in final['boards'])


def test_visible_wave_must_precede_execution_and_single_run_can_finish(context, monkeypatch):
    run, project = context
    monkeypatch.setattr(research_tools.card_reports, 'ensure_card_report', lambda *a: None)
    # Use real existing project commands for the tree/card/status transitions.
    created = research_tools.perform(run, 'create_node', {
        'parent_id': 'root', 'node_type': 'method', 'title': 'Adaptive retrieval',
        'edge_type': 'hypothesis', 'edge_label': 'Disagreement identifies missing evidence',
        'description': 'Retrieve evidence only when competing predictions disagree.'})
    board = created['boards'][-1]['id']
    created = research_tools.perform(run, 'create_card', {
        'board_id': board, 'title': 'Check disagreement mechanism'})
    card = created['boards'][-1]['cards'][-1]['id']
    ref = {'board_id': board, 'card_id': card}
    report = {'content': '## 1. Purpose\nTest mechanism.\n## 2. Metric\nFixed criterion.\n## 3. Setup\nControl and intervention.'}
    monkeypatch.setattr(research_tools.card_reports, 'read_report', lambda *a: report)
    with pytest.raises(ValueError, match='hypotheses'):
        research_tools.perform(run, 'phase', {'phase': 'execution'})
    with pytest.raises(ValueError, match='backlog wave'):
        research_tools.perform(run, 'update_card', {**ref, 'column_id': 'running'})
    with pytest.raises(ValueError, match='non-root'):
        research_tools.perform(run, 'phase', {'phase': 'hypotheses', 'node_ids': ['root']})
    research_tools.perform(run, 'phase', {'phase': 'hypotheses', 'node_ids': [created['nodes'][-1]['id']]})
    with pytest.raises(ValueError, match='nonempty'):
        research_tools.perform(run, 'phase', {'phase': 'backlog', 'cards': []})
    report['content'] = '## 1. Purpose\nOnly a draft.'
    with pytest.raises(ValueError, match='every wave'):
        research_tools.perform(run, 'phase', {'phase': 'backlog', 'cards': [ref]})
    report['content'] += '\n## 2. Metric\nFixed rule.\n## 3. Setup\nControl and intervention.'
    research_tools.perform(run, 'phase', {'phase': 'backlog', 'cards': [ref]})
    research_tools.perform(run, 'phase', {'phase': 'execution'})
    research_tools.perform(run, 'update_card', {**ref, 'column_id': 'running'})
    with pytest.raises(ValueError, match='results'):
        research_tools.perform(run, 'update_card', {**ref, 'column_id': 'done'})
    report['content'] += '\n## 4. Experiment\n### 4.1 Results\nMeasured evidence.\n### 4.2 Conclusions\nRefuted.'
    result = research_tools.perform(run, 'update_card', {**ref, 'column_id': 'done'})
    assert result['boards'][-1]['cards'][-1]['column_id'] == 'done'
    workflow = research_tools.perform(run, 'view', {})['arbor_metadata']['research_workflow']
    assert workflow['cards'] == [ref]
    # A new wave must publish its hypotheses again, without duplicating old cards.
    research_tools.perform(run, 'phase', {'phase': 'hypotheses', 'node_ids': workflow['node_ids']})
    assert 'cards' not in research_tools.perform(run, 'view', {})['arbor_metadata']['research_workflow']


@pytest.fixture
def progress_card(context, tmp_path, monkeypatch):
    from koi.core.models import KanbanBoard, ExperimentCard
    from koi.projects import live_artifacts
    run, project = context
    project.boards.append(KanbanBoard(id='board', owner_node_id='method', cards=[
        ExperimentCard(id='card', board_id='board', title='Experiment', column_id='running')]))
    reports = tmp_path / 'tree' / 'demo' / 'koi-structure' / 'reports'
    reports.mkdir(parents=True)
    monkeypatch.setattr(research_tools.card_reports, 'reports_dir', lambda _: reports)
    repo = tmp_path / 'code'
    repo.mkdir()
    monkeypatch.setattr(live_artifacts, 'repo_root', lambda _: repo)
    research_tools.perform(run, 'write_report', {'board_id': 'board', 'card_id': 'card',
        'content': '## 1. Goal\nTest.\n## 2. Metric\nScore.\n## 3. Setup\n- [ ] Prepare\n- [ ] Evaluate\n## 4. Experiment\n### 4.1 Results\n\n### 4.2 Conclusions\n'})
    return run, project, {'board_id': 'board', 'card_id': 'card'}


def test_progress_is_saved_before_experiment_finishes(progress_card):
    run, project, ref = progress_card
    research_tools.perform(run, 'complete_subtask', {**ref, 'task': 'Prepare'})
    report = research_tools.perform(run, 'read_report', ref)['content']
    assert '- [x] Prepare' in report
    assert '- [ ] Evaluate' in report
    assert project.boards[0].cards[0].column_id == 'running'
    research_tools.perform(run, 'complete_subtask', {**ref, 'task': 'Prepare'})  # idempotent
    with pytest.raises(ValueError, match='exactly one'):
        research_tools.perform(run, 'complete_subtask', {**ref, 'task': 'Missing'})


def test_executor_image_is_visible_in_monitor_and_report(progress_card, tmp_path):
    from koi.projects import live_artifacts
    run, project, ref = progress_card
    source = tmp_path / 'isolated-executor' / 'loss.png'
    source.parent.mkdir()
    import base64
    source.write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='))
    result = research_tools.perform(run, 'publish_image', {**ref, 'source_path': str(source),
        'caption': 'Observed loss', 'section': '### 4.1 Results'})
    source.unlink()  # executor workspace can disappear
    report = research_tools.perform(run, 'read_report', ref)['content']
    assert f'![Observed loss]({result["markdown_path"]})' in report
    assert report.index('![Observed loss]') < report.index('### 4.2 Conclusions')
    image = research_tools.card_reports.resolve_report_asset_path(project, 'board', 'card', 'Experiment',
        result['markdown_path'].removeprefix('assets/'))
    assert image.is_file()
    snapshot = live_artifacts.live_snapshot('demo', hints=live_artifacts.parse_live_hints(report),
        description=report, column_id='running')
    assert snapshot['metrics_dir']['images'][0]['name'] == image.name
    assert snapshot['metrics_dir']['exists']
    assert '- [ ] Evaluate' in report


def test_progress_rejects_wrong_section_and_inactive_card(progress_card, tmp_path):
    run, project, ref = progress_card
    with pytest.raises(ValueError, match='existing report heading'):
        research_tools.perform(run, 'publish_image', {**ref, 'source_path': str(tmp_path / 'absent.png'),
            'caption': 'Loss', 'section': '### Missing'})
    project.boards[0].cards[0].column_id = 'done'
    with pytest.raises(ValueError, match='running'):
        research_tools.perform(run, 'complete_subtask', {**ref, 'task': 'Prepare'})


def test_report_chat_can_only_write_its_own_report(context, monkeypatch):
    from koi.agent_chat import conversations
    run, _ = context
    monkeypatch.setattr(conversations, 'find', lambda _: {'kind': 'report', 'board_id': 'b', 'card_id': 'c'})
    with pytest.raises(ValueError, match='за область'):
        research_tools.perform(run, 'write_report', {'board_id': 'b', 'card_id': 'another'})
    with pytest.raises(ValueError, match='недоступна'):
        research_tools.perform(run, 'update_card', {'board_id': 'b', 'card_id': 'c'})
    assert research_tools.perform(run, 'view', {})['id'] == 'demo'


def test_report_chat_closes_only_its_ready_card(progress_card, monkeypatch):
    from koi.agent_chat import conversations
    run, project, ref = progress_card
    monkeypatch.setattr(conversations, 'find', lambda _: {'kind': 'report', **ref})
    close = {**ref, 'column_id': 'done'}
    with pytest.raises(ValueError, match='за область'):
        research_tools.perform(run, 'update_card', {**close, 'card_id': 'other'})
    with pytest.raises(ValueError, match='недоступна'):
        research_tools.perform(run, 'update_card', {**close, 'title': 'Renamed'})
    with pytest.raises(ValueError, match='subtasks'):
        research_tools.perform(run, 'update_card', close)
    for task in ('Prepare', 'Evaluate'):
        research_tools.perform(run, 'complete_subtask', {**ref, 'task': task})
    research_tools.perform(run, 'update_card', close)
    assert project.boards[0].cards[0].column_id == 'done'


def test_cli_can_read_sibling_document_and_only_write_selected_document(tmp_path):
    import shutil
    import subprocess
    import sys
    from koi.agent_chat import filesystem_scope
    if sys.platform != 'darwin' and not (sys.platform.startswith('linux') and shutil.which('bwrap')):
        pytest.skip("native filesystem sandbox unavailable")
    selected, sibling = tmp_path / 'selected.md', tmp_path / 'other.md'
    selected.write_text('old')
    sibling.write_text('source')
    token = filesystem_scope._active.set(({tmp_path.resolve()}, [selected.resolve()]))
    try:
        command = filesystem_scope.command([sys.executable, '-c',
            'import pathlib,sys; a,b=map(pathlib.Path,sys.argv[1:]); a.write_text(b.read_text()); b.write_text("forbidden")',
            str(selected), str(sibling)])
        result = subprocess.run(command, capture_output=True, text=True)
    finally:
        filesystem_scope._active.reset(token)
    assert result.returncode != 0
    assert selected.read_text() == 'source', result.stderr
    assert sibling.read_text() == 'source'


@pytest.mark.parametrize("editor", [True, False], ids=["editor", "critic"])
def test_macos_scoped_codex_reads_index_and_respects_report_scope(tmp_path, monkeypatch, editor):
    import sys
    if sys.platform != "darwin":
        pytest.skip("macOS Seatbelt")
    from koi.adapters import agent_backends
    from koi.agent_chat import filesystem_scope

    reports = tmp_path / "reports"
    reports.mkdir()
    report = reports / "selected.md"
    sibling = reports / "other.md"
    index = reports / "index.json"
    index.write_text('{"selected":"selected.md"}')
    report.write_text("draft")
    sibling.write_text("other")
    outside = tmp_path / "outside.txt"
    outside.write_text("outside")
    cli_home = tmp_path / "cli-home"
    cli_home.mkdir()
    (cli_home / "installation_id").write_text("test")
    monkeypatch.setenv("CODEX_HOME", str(cli_home))
    binary = tmp_path / "codex-test"
    binary.write_text(f"""#!{sys.executable}
import json, os, sys
from pathlib import Path
assert sys.argv[sys.argv.index("-s") + 1] == "danger-full-access"
report = Path("reports") / json.loads(Path("reports/index.json").read_text())["selected"]
assert report.read_text() == "draft"
cli_home = Path(os.environ["CODEX_HOME"])
with (cli_home / "installation_id").open("r+"):
    pass
blocked = [cli_home / "config.toml", cli_home / "auth.json", Path("reports/other.md"), Path("outside.txt"), Path("reports/index.json")]
if {editor}:
    report.write_text("edited")
else:
    blocked.append(report)
for path in blocked:
    try:
        path.write_text("unexpected")
    except PermissionError:
        continue
    raise AssertionError(path)
Path(sys.argv[sys.argv.index("-o") + 1]).write_text("verified")
""")
    binary.chmod(0o755)
    monkeypatch.setattr(agent_backends, "_codex_bin", lambda: str(binary))
    token = filesystem_scope._active.set(({reports.resolve()}, [report.resolve()]))
    try:
        assert agent_backends.run_codex_exec("check", cwd=tmp_path, allow_edits=editor,
                                             on_event=lambda _: None) == "verified"
    finally:
        filesystem_scope._active.reset(token)
    assert report.read_text() == ("edited" if editor else "draft")


def test_report_chat_publishes_only_own_done_finding(progress_card, monkeypatch, tmp_path):
    from koi.agent_chat import conversations
    from koi.adapters import done_research_queue as queue, rq_discoveries_feed as feed
    from koi.projects import done_research_cli, done_research_auto
    from koi.knowledge.summary import build_summary

    run, project, ref = progress_card
    monkeypatch.setattr(conversations, "find", lambda _: {"kind": "report", **ref})
    monkeypatch.setattr(done_research_cli, "load_project", lambda *a, **kw: project)
    monkeypatch.setattr(queue, "QUEUE_PATH", tmp_path / "queue.json")
    monkeypatch.setattr(feed, "FEED_PATH", tmp_path / "feed.json")
    args = {**ref, "conclusion": {"question": "Better?", "narrative": "No.", "answer": "Score +1"}}
    with pytest.raises(ValueError, match="completed"):
        research_tools.perform(run, "conclusion", args)
    for task in ("Prepare", "Evaluate"):
        research_tools.perform(run, "complete_subtask", {**ref, "task": task})
    research_tools.perform(run, "update_card", {**ref, "column_id": "done"})
    queue.enqueue_done_card("demo", "board", "card")
    with pytest.raises(ValueError, match="за область"):
        research_tools.perform(run, "conclusion", {**args, "card_id": "other"})
    with pytest.raises(ValueError):
        research_tools.perform(run, "conclusion", {**ref, "conclusion": {}})
    assert queue.list_pending()
    result = research_tools.perform(run, "conclusion", args)
    assert not queue.list_pending()
    assert research_tools.perform(run, "conclusion", args) == result
    assert len(feed.list_feed()) == 1
    assert feed.list_feed()[0]["question_id"] == result["question_id"]
    done_research_auto.publish_conclusion("demo", "board", "card", {"question":"Stale", "narrative":"Yes"}, automatic=True)
    findings = build_summary(project, report_index={}, documents=[], recent_log=[])["findings"]
    assert [(q["card_id"], q["narrative"]) for q in findings] == [("card", "No.")]


def test_card_denial_reaches_user_even_if_agent_omits_it(context, tmp_path, monkeypatch):
    from koi.adapters import agent_chat_queue as queue
    from koi.agent_chat import conversations

    run, project = context
    monkeypatch.setattr(queue, "QUEUE_PATH", tmp_path / "queue.json")
    monkeypatch.setattr(queue, "_note_inbox", lambda *_: None)
    monkeypatch.setattr(conversations, "find", lambda _: {"kind": "card", "board_id": "b", "card_id": "c"})
    queue._save([dict(id="aq-123", project_id="demo", question="Создай карточку", enqueued_at="now")])
    with pytest.raises(ValueError, match="текущую карточку"):
        research_tools.perform(run, "create_card", {"board_id": "b", "title": "Experiment"})
    assert not project.boards
    item = queue.submit_answer("aq-123", "Ответ агента")
    assert item["answer_kind"] == "warning"
    assert "чат канбана" in item["answer"] and item["answer"].endswith("Ответ агента")


@pytest.mark.parametrize("kind", ["card", "report"])
def test_direct_chat_moves_only_bound_card(progress_card, monkeypatch, kind):
    from koi.agent_chat import conversations

    run, project, ref = progress_card
    monkeypatch.setattr(conversations, "find", lambda _: {"kind": kind, **ref})
    with research._db() as db:
        db.execute("UPDATE runs SET metadata=? WHERE id=?", ('{"delegation":true}', run))
    card = project.boards[0].cards[0]
    card.column_id = "backlog"
    for other in ({"board_id": "other"}, {"card_id": "other"}):
        with pytest.raises(ValueError, match="за область"):
            research_tools.perform(run, "update_card", {**ref, **other, "column_id": "running"})
    assert card.column_id == "backlog"
    for column in ("running", "backlog"):
        research_tools.perform(run, "update_card", {**ref, "column_id": column})
        assert card.column_id == column
