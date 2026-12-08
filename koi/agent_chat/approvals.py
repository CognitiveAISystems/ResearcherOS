"""Chat consent, with durable nonblocking requests for monitored research."""
import json
import time
from uuid import uuid4

from koi.agent_chat import research


def _requests(db):
    db.execute('''CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY, run_id TEXT NOT NULL, agent_id TEXT NOT NULL,
        payload TEXT NOT NULL, decision TEXT)''')


def _resolve(db, row, now):
    payload = json.loads(row['payload'])
    deadline = payload.get('deadline')
    if row['decision'] is None and payload.get('mode') == 'error_fix' and deadline is not None and now >= deadline:
        db.execute("UPDATE approvals SET decision='timeout_approve' WHERE id=? AND decision IS NULL", (row['id'],))
        return db.execute('SELECT * FROM approvals WHERE id=?', (row['id'],)).fetchone()
    return row


def snapshot(cid):
    with research._db() as db:
        _requests(db)
        rows = db.execute('''SELECT a.*, r.item_id, p.status AS agent_status FROM approvals a
            JOIN runs r ON r.id=a.run_id JOIN participants p ON p.id=a.agent_id
            WHERE r.conversation_id=? AND a.decision IS NULL ORDER BY a.rowid''', (cid,)).fetchall()
        for row in rows:
            payload = json.loads(row['payload'])
            if payload.get('mode', 'blocking') == 'blocking' and row['agent_status'] != 'running':
                continue
            if _resolve(db, row, time.time())['decision'] is not None:
                continue
            if payload.get('mode') == 'error_fix' and 'deadline' not in payload:
                # Start only when the conversation API actually exposes the permission.
                payload['delivered_at'] = time.time()
                payload['deadline'] = payload['delivered_at'] + 1800
                db.execute('UPDATE approvals SET payload=? WHERE id=?', (json.dumps(payload, ensure_ascii=False), row['id']))
            return {'item_id': row['item_id'], 'permission': payload}
    return None


def decide(cid, permission_id, option_id):
    with research._db() as db:
        _requests(db)
        row = db.execute('''SELECT a.* FROM approvals a JOIN runs r ON r.id=a.run_id
            WHERE a.id=? AND r.conversation_id=? AND a.decision IS NULL''', (permission_id, cid)).fetchone()
        if row is None:
            return False
        if option_id not in {o['optionId'] for o in json.loads(row['payload'])['options']}:
            raise ValueError('Unknown permission option')
        if _resolve(db, row, time.time())['decision'] is not None:
            return False
        updated = db.execute('UPDATE approvals SET decision=? WHERE id=? AND decision IS NULL', (option_id, permission_id))
        return updated.rowcount == 1


def status(run_id, permission_id):
    """A later wakeup may inspect a request only in its originating conversation."""
    with research._db() as db:
        _requests(db)
        row = db.execute('''SELECT a.* FROM approvals a JOIN runs origin ON origin.id=a.run_id
            JOIN runs current ON current.conversation_id=origin.conversation_id
            WHERE a.id=? AND current.id=?''', (permission_id, run_id)).fetchone()
        if row is None:
            raise ValueError('Approval not found in this conversation')
        row = _resolve(db, row, time.time())
        payload = json.loads(row['payload'])
        return {'permission_id': permission_id, 'approved': row['decision'] in ('approve', 'timeout_approve'),
                'decision': row['decision'] or 'pending', 'mode': payload.get('mode', 'blocking'),
                'deadline': payload.get('deadline'), 'details': payload['tool_call']['rawInput']['details']}


def request(run_id, agent_id, title, details='', mode='blocking'):
    if not isinstance(title, str) or not title.strip() or not isinstance(details, str):
        raise ValueError('A consent question and text details are required')
    if mode not in ('blocking', 'error_fix', 'training_change'):
        raise ValueError('Unknown consent mode')
    permission_id = uuid4().hex
    if mode == 'error_fix':
        details += '\nПри отсутствии ответа исправление будет согласовано через 30 минут после доставки запроса. Остановка активной Cryri-джобы этим не разрешается.'
    elif mode == 'training_change':
        details += '\nБез явного согласия обучение продолжается с текущими настройками. Автоматического согласия нет.'
    payload = {'id': permission_id, 'title': title, 'mode': mode,
               'tool_call': {'rawInput': {'details': details}},
               'options': [{'optionId': 'approve', 'name': 'Согласовать', 'kind': 'allow_once'},
                           {'optionId': 'reject', 'name': 'Отклонить', 'kind': 'reject_once'}]}
    with research._db() as db:
        _requests(db)
        db.execute('INSERT INTO approvals VALUES (?,?,?,?,NULL)',
                   (permission_id, run_id, agent_id, json.dumps(payload, ensure_ascii=False)))
    if mode != 'blocking':
        return status(run_id, permission_id)
    try:
        while not research.participant_cancelled(run_id, agent_id):
            result = status(run_id, permission_id)
            if result['decision'] != 'pending':
                return result
            time.sleep(0.25)
        return {'approved': False, 'decision': 'cancelled'}
    finally:
        with research._db() as db:
            db.execute('UPDATE approvals SET decision=COALESCE(decision, ?) WHERE id=?', ('cancelled', permission_id))
