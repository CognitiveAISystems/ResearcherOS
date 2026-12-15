import sys
import pytest
from api import desktop_server
from koi.agent_chat import research,research_tools,research_runtime


@pytest.mark.parametrize('flag,module', [('--research-tools',research_tools),('--research-runtime',research_runtime)])
def test_bundled_tool_entrypoint_does_not_start_server(monkeypatch,flag,module):
    called=[]
    monkeypatch.setattr(sys,'argv',['researchos-server',flag])
    monkeypatch.setattr(module,'main',lambda:called.append(flag))
    monkeypatch.setattr(desktop_server,'DesktopServer',lambda **kw:pytest.fail('Unexpected server start'))
    assert desktop_server.main()==0
    assert called==[flag]


def test_frozen_commands_use_server_flags(monkeypatch):
    monkeypatch.setattr(sys,'frozen',True,raising=False)
    assert research.tool_commands()['project']==[sys.executable,'--research-tools']
    assert research.tool_commands()['dispatch']==[sys.executable,'--research-runtime']


@pytest.mark.parametrize('allow_edits,docker_mcp', [(False, False), (True, False), (True, True)])
def test_desktop_codex_registry_is_writable_only_for_editing_agents(monkeypatch, tmp_path, allow_edits, docker_mcp):
    from types import SimpleNamespace
    from koi.adapters import agent_backends
    registry = tmp_path / 'Application Support' / '.run'
    monkeypatch.setattr(agent_backends, 'get_workspace', lambda: SimpleNamespace(run_dir=registry))
    monkeypatch.setattr(agent_backends, '_codex_bin', lambda: '/test/codex')
    monkeypatch.delenv('KOI_CODEX_ARGS', raising=False)
    calls = []
    def execute(command, **kwargs):
        calls.append(command)
        return SimpleNamespace(returncode=0, stdout='ok', stderr='')
    monkeypatch.setattr(agent_backends.subprocess, 'run', execute)
    monkeypatch.setenv('KOI_CODEX_DOCKER_MCP', '1' if docker_mcp else '0')
    assert agent_backends.run_codex_exec('task', cwd=tmp_path, allow_edits=allow_edits,
                                         mcp_args=['-c', 'test=true']) == 'ok'
    command = calls[0]
    assert ('--add-dir' in command) is (allow_edits and not docker_mcp)
    if allow_edits and not docker_mcp:
        assert command[command.index('--add-dir') + 1] == str(registry.resolve())
        assert registry.is_dir()
        assert command[command.index('-s') + 1] == 'workspace-write'



def test_codex_exec_round_trips_unicode_prompt(monkeypatch, tmp_path):
    import subprocess

    from koi.adapters import agent_backends

    monkeypatch.setattr(agent_backends, '_codex_bin', lambda: sys.executable)
    monkeypatch.setattr(subprocess, '_text_encoding', lambda: 'cp1251')
    run = subprocess.run

    def echo_prompt(command, **kwargs):
        return run(
            [command[0], '-c', 'import sys; sys.stdout.buffer.write(sys.stdin.buffer.read())'],
            **kwargs,
        )

    monkeypatch.setattr(subprocess, 'run', echo_prompt)
    prompt = 'Compare method A → method B.'
    assert agent_backends.run_codex_exec(prompt, cwd=tmp_path) == prompt


@pytest.mark.parametrize('text_stream', [False, True])
def test_dispatch_stdin_preserves_unicode_agent_role(monkeypatch, tmp_path, capsys, text_stream):
    import io
    import json

    monkeypatch.setattr(research, 'PATH', tmp_path / 'runs.sqlite3')
    run_id = research.create_run('chat-utf8', 'aq-utf8', 'demo', 'Проверить метод')
    task = {'role': 'Критик методики — α → β', 'task': 'Проверить расчёты', 'backend': 'codex'}
    payload = {'run_id': run_id, 'tasks': [task]}
    text = json.dumps(payload, ensure_ascii=False)
    stream = io.StringIO(text) if text_stream else io.TextIOWrapper(io.BytesIO(text.encode('utf-8')), encoding='cp1251')
    monkeypatch.setattr(sys, 'stdin', stream)

    def dispatch(run_id, tasks, **kwargs):
        agent_id = research.register(run_id, tasks[0]['role'], tasks[0]['task'], tasks[0]['backend'])
        with research._db() as db:
            role = db.execute('SELECT role FROM participants WHERE id=?', (agent_id,)).fetchone()['role']
        return [{'role': role}]

    monkeypatch.setattr(research_runtime, 'dispatch', dispatch)
    research_runtime.main()
    assert json.loads(capsys.readouterr().out) == [{'role': task['role']}]


@pytest.mark.parametrize('text_stream', [False, True])
def test_research_tools_stdin_preserves_unicode_arguments(monkeypatch, capsys, text_stream):
    import io
    import json

    args = {'title': 'Исследование α → β', 'content': 'Результаты проверки'}
    payload = {'run_id': 'run-utf8', 'operation': 'view', 'args': args}
    text = json.dumps(payload, ensure_ascii=False)
    stream = io.StringIO(text) if text_stream else io.TextIOWrapper(io.BytesIO(text.encode('utf-8')), encoding='cp1251')
    monkeypatch.setattr(sys, 'stdin', stream)
    monkeypatch.setattr(research_tools, 'request', lambda run, operation, arguments: arguments)
    research_tools.main()
    assert json.loads(capsys.readouterr().out) == args
