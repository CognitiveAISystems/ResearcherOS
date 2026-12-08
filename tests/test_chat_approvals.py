import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from koi.agent_chat import approvals, research, research_mcp
from koi.adapters import agent_chat_activity


@pytest.mark.parametrize('decision', ['approve', 'reject', 'cancel'])
def test_consent_blocks_until_user_decision(tmp_path, monkeypatch, decision):
    monkeypatch.setattr(research, 'PATH', tmp_path / 'runs.sqlite3')
    monkeypatch.setattr(agent_chat_activity, 'ACTIVITY_DIR', tmp_path / 'activity')
    run = research.create_run('chat-a', 'aq-123', 'demo', 'Goal')
    agent = research.register(run, 'Coordinator', 'Task', 'codex')
    research.update(agent, 'running', 'Started')
    cancelled = False
    monkeypatch.setattr(research, 'participant_cancelled', lambda *_: cancelled)
    with ThreadPoolExecutor() as pool:
        result = pool.submit(research_mcp.call, run, agent, 'request_approval',
                             {'title': 'Сохранить правки?', 'details': 'Две конкретные правки'})
        try:
            deadline = time.monotonic() + 3
            while not (pending := approvals.snapshot('chat-a')):
                assert time.monotonic() < deadline
                time.sleep(0.01)
            assert not result.done()
            assert approvals.snapshot('other-chat') is None
            permission = pending['permission']
            assert not approvals.decide('other-chat', permission['id'], 'approve')
            with pytest.raises(ValueError):
                approvals.decide('chat-a', permission['id'], 'unknown')
            if decision == 'cancel':
                cancelled = True
            else:
                assert approvals.decide('chat-a', permission['id'], decision)
            assert result.result(timeout=3)['approved'] is (decision == 'approve')
            assert approvals.snapshot('chat-a') is None
            assert not approvals.decide('chat-a', permission['id'], 'approve')
        finally:
            cancelled = True


@pytest.mark.parametrize('mode', ['error_fix', 'training_change'])
def test_durable_consent_survives_turn_and_preserves_policy(tmp_path, monkeypatch, mode):
    monkeypatch.setattr(research, 'PATH', tmp_path / 'runs.sqlite3')
    monkeypatch.setattr(agent_chat_activity, 'ACTIVITY_DIR', tmp_path / 'activity')
    now = [1000.0]
    monkeypatch.setattr(approvals.time, 'time', lambda: now[0])
    run = research.create_run('chat-a', 'aq-123', 'demo', 'Goal')
    agent = research.register(run, 'Coordinator', 'Task', 'codex')
    research.update(agent, 'running', 'Started')
    result = research_mcp.call(run, agent, 'request_approval', dict(title='Change?', details='Exact change', mode=mode))
    permission_id = result['permission_id']
    assert result['decision'] == 'pending'
    # No API delivery: elapsed time alone cannot authorize changes.
    now[0] += 10000
    assert approvals.status(run, permission_id)['decision'] == 'pending'
    research.update(agent, 'completed', 'Monitoring continues in another turn')
    permission = approvals.snapshot('chat-a')['permission']
    assert permission['id'] == permission_id
    later = research.create_run('chat-a', 'aq-next', 'demo', 'Continue')
    other = research.create_run('chat-b', 'aq-other', 'demo', 'Other')
    with pytest.raises(ValueError): approvals.status(other, permission_id)
    now[0] += 1799
    assert approvals.status(later, permission_id)['decision'] == 'pending'
    now[0] += 1
    result = approvals.status(later, permission_id)
    assert result['approved'] is (mode == 'error_fix')
    if mode == 'training_change':
        assert approvals.decide('chat-a', permission_id, 'approve')
        assert approvals.status(later, permission_id)['decision'] == 'approve'
    else:
        assert result['decision'] == 'timeout_approve'
        assert not approvals.decide('chat-a', permission_id, 'reject')
    assert approvals.snapshot('chat-a') is None


def test_rejection_wins_over_later_timeout(tmp_path, monkeypatch):
    monkeypatch.setattr(research, 'PATH', tmp_path / 'runs.sqlite3')
    monkeypatch.setattr(agent_chat_activity, 'ACTIVITY_DIR', tmp_path / 'activity')
    now = [1000.0]
    monkeypatch.setattr(approvals.time, 'time', lambda: now[0])
    run = research.create_run('chat-a', 'aq-123', 'demo', 'Goal')
    agent = research.register(run, 'Coordinator', 'Task', 'codex')
    result = approvals.request(run, agent, 'Fix?', mode='error_fix')
    permission_id = result['permission_id']
    approvals.snapshot('chat-a')
    assert not approvals.decide('chat-b', permission_id, 'reject')
    assert approvals.decide('chat-a', permission_id, 'reject')
    now[0] += 2000
    assert approvals.status(run, permission_id)['decision'] == 'reject'
    assert not approvals.status(run, permission_id)['approved']
