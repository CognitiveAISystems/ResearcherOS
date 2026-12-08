#!/usr/bin/env python3
"""Durable card-scoped agent wakeup. No GPU submissions or cancellations."""
import argparse
import fcntl
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone


def next_due(origin, now):
    minutes = (now - origin) / 60
    offsets = [10, 20, 30, 40, 50, 60, 90, 120, 150, 180]
    for offset in offsets:
        if offset > minutes:
            return origin + offset * 60
    return origin + max(240, (math.floor(minutes / 60) + 1) * 60) * 60


def save(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    os.replace(temp, path)


def request(base, route, payload=None):
    req = urllib.request.Request(base + route,
        data=None if payload is None else json.dumps(payload).encode(),
        headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def blocked(path, state, now, reason):
    state.setdefault('blocked_since', now)
    state['blocked_reason'] = reason
    save(path, state)
    if now - state['blocked_since'] >= 1800:
        raise RuntimeError('Wakeup blocked for 30 minutes: ' + reason)


def tick(path, state, now, api=request):
    # Agent-owned research state; the timer remains the only writer of alarm.json.
    control_path = path.with_suffix('.research.json')
    control = json.loads(control_path.read_text()) if control_path.exists() else {}
    if control and any(control.get(k) != state.get(k) for k in ('project_id', 'board_id', 'card_id')):
        raise ValueError('Research state scope changed')
    if control.get('phase') in ('completed', 'paused'):
        if not control.get('checked_at') or not control.get('completion_evidence' if control['phase'] == 'completed' else 'user_pause_evidence'):
            raise ValueError('Research completion/pause requires evidence')
        state['stopped'] = True
        state['terminal'] = control
        save(path, state)
        return
    active = control.get('active_job') or {}
    if active.get('job_id') and active['job_id'] != state.get('job_id'):
        origin = datetime.fromisoformat(active['submitted_at'].replace('Z', '+00:00'))
        if origin.tzinfo is None:
            raise ValueError('Job submission must include timezone')
        state.update(job_id=active['job_id'], schedule_origin=origin.timestamp(), next_check_at=now)
        save(path, state)
    # Old job result files are observations, never a research stop condition.
    result = path.with_suffix('.result.json')
    if result.exists():
        answer = json.loads(result.read_text())
        if answer.get('job_id') == state.get('job_id') and answer.get('status') in ('completed', 'failed', 'cancelled'):
            if state.get('last_job_result') != answer:
                state['last_job_result'] = answer
                state['next_check_at'] = now
                save(path, state)
    if state.get('stopped') or now < state['next_check_at']:
        return
    chat = api(state['api_url'], '/agent-conversations/' + urllib.parse.quote(state['conversation_id'], safe=''))
    scope = chat['conversation']
    if any(scope.get(k) != state[k] for k in ('project_id', 'board_id', 'card_id')):
        raise ValueError('Conversation scope changed; refusing delivery')
    marker = state.get('delivery_marker')
    if marker:
        delivered = next((m for m in chat['items'] if marker in m.get('question', '')), None)
        if delivered:
            if delivered['status'] != 'answered':
                blocked(path, state, now, 'Agent has not answered')
                return  # Never overlap model invocations.
            state['last_delivery_id'] = delivered['id']
            state['last_answer_at'] = now
            state.pop('delivery_marker')
            state.pop('post_attempted', None)
            state['next_check_at'] = next_due(state['schedule_origin'], now)
            # Continue handoffs and approvals even after a job has terminated.
            if control.get('phase') != 'monitoring' or control.get('pending_approvals'):
                state['next_check_at'] = min(state['next_check_at'], now + 60)
            state.pop('blocked_since', None)
            state.pop('blocked_reason', None)
            save(path, state)
            return
    if marker and state.get('post_attempted'):
        # No server idempotency key: an ambiguous POST must never be resent.
        blocked(path, state, now, 'Delivery uncertain; reconcile history before resending')
        raise RuntimeError('Delivery uncertain; waiting for history or manual reconciliation')
    if any(m['status'] != 'answered' for m in chat['items']):
        blocked(path, state, now, 'Conversation busy')
        return  # HTTP 409 is also retried by the outer loop.
    if not marker:
        marker = f"[run-monitor:{state['job_id']}:{int(state['next_check_at'])}]"
        state['delivery_marker'] = marker
        save(path, state)  # Persist BEFORE POST; recover ambiguous timeouts via GET.
    prompt = (
        f"{marker}\nПродолжение исследования /run-monitor. Прочитай {state['skill_path']}. "
        f"Только карточка {state['card_id']}, исходный conversation_id {state['conversation_id']}. "
        f"Состояние исследования: {control_path}; последняя известная джоба {state.get('job_id')}. "
        "Ты координатор продолжения: восстанови план и незакрытые поручения, вызови нужную роль. "
        "Проверь очередь Cryri, подготовку, факт начала обучения, ресурсы, прогресс, качество и свежесть данных "
        "через независимого read-only дебаггера. Краткая сводка в ЭТОТ чат, подробный live_log, live_note и графики в Монитор. "
        "При ошибке дебаггер ищет решение в интернете и передаёт источники, исправление и критерий проверки исполнителю. "
        "Перед изменением используй request_approval: error_fix — согласие через 30 минут после доставки; "
        "training_change — только явное согласие, иначе обучение продолжается. Сохраняй permission_id, "
        "проверяй get_approval, не блокируй наблюдение. Остановка активной Cryri-джобы требует отдельного явного согласия. "
        "Завершение джобы передай оркестратору для оценки и следующего действия; оно не завершает исследование. "
        "Не дублируй отправку джобы, не перезапускай без разрешения. "
        f"Не меняй {path}; обнови {control_path} по скиллу: phase, active_job, next_action, pending_approvals, checked_at. "
        "Завершай цикл только с доказательствами готовности всей карточки или явной паузы пользователя. "
        "Не запускай второй будильник. Пропущенные проверки укажи как пробел."
    )
    state['post_attempted'] = True
    save(path, state)
    try:
        reply = api(state['api_url'], '/agent-chat', {
            k: state[k] for k in ('project_id', 'board_id', 'card_id', 'conversation_id')
        } | {'question': prompt, 'purpose': 'agent', 'cli_agent': state['cli_agent']})
    except urllib.error.HTTPError as exc:
        if exc.code == 409:  # Definitively rejected before enqueueing.
            state['post_attempted'] = False
            save(path, state)
        raise
    state['last_delivery_id'] = reply['item']['id']
    state['last_sent_at'] = now
    save(path, state)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=('init', 'run', 'start', 'status'))
    p.add_argument('--state', type=Path, required=True)
    p.add_argument('--api-url')
    for field in ('project-id', 'board-id', 'card-id', 'conversation-id', 'job-id'):
        p.add_argument('--' + field)
    p.add_argument('--origin', help='Confirmed submission ISO UTC timestamp')
    p.add_argument('--cli-agent', default='codex')
    args = p.parse_args()
    path = args.state.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    if args.command == 'init':
        if path.exists():
            p.error('State already exists; use start/status to resume')
        required = ('api_url','project_id','board_id','card_id','conversation_id')
        if any(not getattr(args, key) for key in required):
            p.error('init requires API URL, exact scope and originating conversation')
        url = urllib.parse.urlparse(args.api_url)
        if url.scheme != 'http' or url.hostname not in ('127.0.0.1', 'localhost') or url.username or url.password or url.query or url.fragment:
            p.error('Only a local HTTP API without credentials is supported')
        origin = datetime.fromisoformat(args.origin.replace('Z', '+00:00')) if args.origin else datetime.now(timezone.utc)
        if origin.tzinfo is None:
            p.error('origin must include timezone')
        state = {key: getattr(args, key) for key in required if key != 'origin'}
        state.update(job_id=args.job_id, schedule_origin=origin.timestamp(), next_check_at=time.time(),
                     cli_agent=args.cli_agent, skill_path=str(Path(__file__).resolve().parents[1] / 'SKILL.md'))
        save(path, state)
        return
    if args.command == 'status':
        print(path.read_text())
        return
    if args.command == 'start':
        with path.with_suffix('.alarm.log').open('a') as log:
            child = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), 'run', '--state', str(path)],
                stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        print(json.dumps({'pid': child.pid, 'state': str(path), 'log': str(path.with_suffix('.alarm.log'))}))
        return
    with path.with_suffix('.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit('Alarm already running for this state')
        while True:
            state = json.loads(path.read_text())
            if state.get('stopped'):
                return
            try:
                tick(path, state, time.time())
                print(datetime.now(timezone.utc).isoformat(), 'heartbeat', state.get('last_delivery_id', ''), flush=True)
            except Exception as exc:
                # Never print response bodies, prompts or credentials.
                print(datetime.now(timezone.utc).isoformat(), 'retry', type(exc).__name__, flush=True)
            time.sleep(15)


if __name__ == '__main__':
    main()
