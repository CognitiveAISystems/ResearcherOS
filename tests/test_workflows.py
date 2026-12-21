import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from koi.agent_chat import workflows as w, conversations, research

ITEM = dict(conversation_id='chat', id='aq-1', question='Проверяй каждые 20 минут')
PLAN = dict(title='Обучение', minutes=20, limit=2, steps=[
    dict(role='Исследователь', task='Сравни метрики', condition='Аномалия?',
         yes=[dict(role='Исследователь', kind='notify', task='Аномалия')]),
    dict(role='Дебагер', task='Проверь ошибки', condition='Есть ошибка?',
         yes=[dict(role='Дебагер', task='Исправь', kind='write')])])


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(research, 'PATH', tmp_path / 'db')
    monkeypatch.setattr(w, 'publish', lambda *args: None)
    monkeypatch.setattr(conversations, 'find', lambda cid: {'id':cid})
    monkeypatch.setattr(conversations, 'messages', lambda cid: [ITEM])


def create():
    return w.draft(ITEM, w.validate(json.dumps(PLAN)), 'codex')['id']


def test_conversation(monkeypatch):
    monkeypatch.setattr(w, 'run_agent', lambda *a, **k: (json.dumps(PLAN), 'codex'))
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.chat(ITEM)
    first, = w.listing('chat')
    assert not w.claim('chat', first['id'], 1e10)
    revised = dict(ITEM, id='aq-2', question='Добавь в цикл график')
    w.chat(revised)
    second, old = w.listing('chat')
    assert old['state'] == 'replaced'
    confirm = dict(ITEM, id='aq-3', question='да')
    monkeypatch.setattr(conversations, 'messages', lambda cid: [confirm, revised, ITEM])
    assert 'запущен' in w.chat(confirm)
    with pytest.raises(ValueError):
        w.control('other',second['id'],'stop')


def test_iterations(monkeypatch):
    wid = create()
    now = w.control('chat', wid, 'start')['due']
    barrier = Barrier(2)
    def run(*a, **kw):
        assert not kw['allow_edits']
        barrier.wait(timeout=3)
        return '{"result":"данные","yes":true}', 'codex'
    monkeypatch.setattr(w, 'run_agent', run)
    tasks = w.claim('chat', wid, now)
    assert len(tasks) == 2 and not w.claim('chat', wid, now+5000)
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda task: w.execute(*task), tasks))
    notices = []
    monkeypatch.setattr(w, 'publish', lambda f, text: notices.append(text))
    notification, = w.claim('chat', wid, now)
    w.execute(*notification)
    assert notices == ['Аномалия\n\nданные']
    assert not w.claim('chat',wid,now)
    w.control('chat',wid,'reject',1,'1.yes.0')
    assert not w.claim('chat',wid,now+1)
    w.control('chat',wid,'pause')
    assert not w.claim('chat',wid,now+1200)
    w.control('chat',wid,'resume')
    tasks = w.claim('chat',wid,now+1200)
    assert len(tasks)==2
    for task in tasks:
        w.complete(*task, 'ok', False)
    assert not w.claim('chat',wid,now+1202)
    assert w.history('chat',wid,1)['nodes']['1.yes.0']['state']=='rejected'
    assert w.history('chat',wid,2)['state']=='completed'


def test_recovery_and_stop():
    wid = create()
    now = w.control('chat',wid,'start')['due']
    tasks = w.claim('chat',wid,now)
    w.recover()
    assert w.listing('chat')[0]['state']=='active'
    assert len(w.claim('chat',wid,now+5000)) == 2
    w.recover()
    assert w.listing('chat')[0]['state']=='paused'
    w.control('chat',wid,'stop')
    w.complete(*tasks[0], 'late', True)
    assert not w.claim('chat',wid,now+5000)


def test_invalid():
    for plan in [dict(PLAN, minutes=0),dict(PLAN,steps=[]),dict(PLAN,command='shell')]:
        with pytest.raises(ValueError):
            w.validate(json.dumps(plan))


def test_approval_is_single_use(monkeypatch, tmp_path):
    from koi.agent_chat import cli
    monkeypatch.setattr(cli, 'code_checkout', lambda pid: {'code_root':str(tmp_path)})
    monkeypatch.setattr(conversations, 'find', lambda cid: {'id':cid, 'project_id':'demo'})
    plan = dict(PLAN, steps=[dict(role='Дебагер', task='Исправить путь', kind='write')])
    wid = w.draft(dict(ITEM,project_id='demo'), w.validate(json.dumps(plan)), 'codex')['id']
    now = w.control('chat',wid,'start')['due']
    assert not w.claim('chat', wid, now)
    w.control('chat',wid,'approve',1,'0')
    with pytest.raises(ValueError):
        w.control('chat',wid,'approve',1,'0')
    calls = []
    def agent(prompt, **kwargs):
        assert '"approved_action": "Исправить путь"' in prompt
        calls.append(kwargs['allow_edits'])
        return '{"result":"ok"}','codex'
    monkeypatch.setattr(w, 'run_agent', agent)
    task, = w.claim('chat',wid,now+1)
    w.execute(*task)
    assert calls == [True]
    w.claim('chat',wid,now+2)
    assert not w.claim('chat',wid,now+1200)
    with pytest.raises(ValueError):
        w.control('chat',wid,'approve',1,'0')


def test_previous_result_and_finish(monkeypatch):
    plan = dict(PLAN,steps=[dict(role='Исследователь',task='Оценить',condition='Готово?',
                                yes=[dict(kind='finish',role='Агент',task='Готово')])])
    wid = w.draft(ITEM,w.validate(json.dumps(plan)),'codex')['id']
    now = w.control('chat',wid,'start')['due']
    task, = w.claim('chat',wid,now)
    w.complete(*task,'loss 2.45',False)
    w.claim('chat',wid,now+2)
    def agent(prompt, **kwargs):
        assert 'loss 2.45' in prompt
        return '{"result":"готово","yes":true}','codex'
    monkeypatch.setattr(w,'run_agent',agent)
    for offset in (1200,1202):
        task, = w.claim('chat',wid,now+offset)
        w.execute(*task)
    w.claim('chat',wid,now+1204)
    assert w.history('chat',wid,2)['state']=='completed'


@pytest.mark.parametrize('command', ['Заверши цикл', 'Давай остановим цикл'])
def test_close_in_chat(command):
    first = create()
    second = create()
    w.control('chat',first,'start')
    assert 'закрыт' in w.chat(dict(ITEM,question=command))
    assert w.history('chat',first,0)['state']=='stopped'
    assert w.history('chat',second,0)['state']=='draft'
    assert not w.claim('chat',first,1e10)


def test_stop_cycle_and_jobs(monkeypatch):
    wid = create()
    w.control('chat', wid, 'start')
    notices = []
    monkeypatch.setattr(w, 'publish', lambda flow, message: notices.append(message))
    item = dict(ITEM, question='останови цикл и джобы')
    assert 'нет подходящего' in w.chat(dict(item, card_id='other'))
    assert w.chat(item) is None
    assert w.history('chat', wid, 0)['state'] == 'stopped'
    assert not w.claim('chat', wid, 1e10)
    assert 'отдельное подтверждение' in item['once_request']
    assert 'Джобы пока не остановлены' in notices[0]


@pytest.mark.parametrize('question', [
    'А можем тогда переделать и перезапусть со всеми инструкциями из train \n\n'
    'нужно, чтобы ты сделал агентский цикл на основе скил run для этого перезапуска',
    'Сделай агентский цикл',
    'Нужно создать цикл агентов',
    'Хочу, чтобы ты настроил\nагентский цикл без запуска',
])
def test_explicit_cycle_without_period(monkeypatch, question):
    def planner(prompt, **kwargs):
        assert not kwargs['allow_edits']
        assert prompt.startswith(w.PLANNER)
        assert json.loads(prompt[len(w.PLANNER):])['request'] == question
        return json.dumps(PLAN), 'codex'
    monkeypatch.setattr(w, 'run_agent', planner)
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.chat(dict(ITEM,question=question))
    flow, = w.listing('chat')
    assert flow['state'] == 'draft'
    assert w.claim('chat',flow['id'],1e10) == []


def test_regular_training_cycle_is_not_workflow():
    assert w.chat(dict(ITEM,question='Проверь цикл обучения в train.py')) is None


def test_interval_priority(monkeypatch):
    def planner(prompt, **kwargs):
        request = json.loads(prompt[len(w.PLANNER):])
        assert request['skill']['name'] == 'run-monitor'
        assert '+240 минут' in request['skill']['instructions']
        return json.dumps(PLAN), 'codex'
    monkeypatch.setattr(w, 'run_agent', planner)
    reply = w.chat(dict(ITEM,question='Сделай агентский цикл на основе скил run'))
    assert 'run-monitor' in reply and 'каждые 30 мин' in reply
    flow, = w.listing('chat')
    assert flow['plan']['schedule']['staged']
    assert w.schedule_for('Добавь графики',None,flow,PLAN)['staged']
    reply = w.chat(dict(ITEM,question='По /run-monitor, но каждые 7 минут'))
    assert 'Из сообщения' in reply
    assert w.listing('chat')[0]['plan']['schedule'] == dict(minutes=7, source='Из сообщения')


def test_schedule_matches_skill():
    import runpy
    from koi.agent_chat.project_skills import CREATOR
    next_due = runpy.run_path(str(CREATOR.parents[1]/'run-monitor/scripts/alarm.py'))['next_due']
    flow = dict(origin=12345,plan={'schedule':{'staged':True}})
    for elapsed in (0, 9, 10, 59, 60, 75, 90, 179, 180, 214, 240, 450):
        now = flow['origin'] + elapsed*60
        assert w.next_check(flow, now) == next_due(flow['origin'],now)


def test_skill_and_choice(monkeypatch):
    skill = dict(name='demo', instructions='Проверяй каждые 42 минуты.')
    assert w.schedule_for('по /demo',skill,None,PLAN)['minutes']==42
    assert w.schedule_for('раз в 2 часа',skill,None,PLAN)['minutes']==120
    assert w.schedule_for('ежедневно',skill,None,PLAN)['minutes']==1440
    assert w.schedule_for('раз в полчаса',skill,None,PLAN)['minutes']==30
    monkeypatch.setattr(w,'run_agent',lambda *a, **k: (json.dumps(dict(PLAN,minutes=13,schedule_reason='Короткие этапы.')), 'codex'))
    reply = w.chat(dict(ITEM,question='Сделай агентский цикл для длительной задачи'))
    assert 'Предложение агента' in reply and '13 мин' in reply and 'Короткие этапы' in reply


@pytest.mark.parametrize('question', ['Проверь прогресс задачи', 'Давай добавим график', 'Нужно поменять в отчете тогда - указать это явно',
    'Почему агент проверяет каждые 10 минут?', 'Как создать агентский цикл?',
    'Не создавай цикл, проверь один раз', 'Проверь, почему он ходит каждые 10 минут',
    'Отчёт обновляется ежедневно', 'Проверь прогресс по /run-monitor', 'Ты создал агентский цикл?', 'Проверь агентский цикл', 'Проверь по /run-monitor разово'])
def test_no_implicit_workflow(question):
    wid = create()
    item = dict(ITEM,question=question)
    assert w.chat(item) is None
    assert w.from_reply(item,'Проверено.\n<workflow_request>Проверять каждые 20 минут</workflow_request>') == 'Проверено.'
    assert [f['id'] for f in w.listing('chat')] == [wid]


@pytest.mark.parametrize('question', ['/run-monitor', '/run_monitor проверь', 'Следи за обучением каждый час','Периодически проверяй результаты'])
def test_monitoring_goes_through_graph(monkeypatch,question):
    monkeypatch.setattr(w, 'run_agent',lambda *a,**kw:(json.dumps(PLAN),'codex'))
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.chat(dict(ITEM,question=question))
    assert w.listing('chat')[0]['state']=='draft'


def test_pause_after_claim(monkeypatch):
    wid=create()
    now=w.control('chat',wid,'start')['due']
    tasks=w.claim('chat',wid,now)
    w.control('chat',wid,'pause')
    monkeypatch.setattr(w,'run_agent',lambda *a,**kw:pytest.fail('paused'))
    for t in tasks:
        w.execute(*t)
    assert not w.claim('chat',wid,now+400)
    w.control('chat',wid,'resume')
    assert len(w.claim('chat',wid,now+401))==2


def test_legacy_alarm_rejected_at_api():
    from api.routers.agents import post_agent_chat, AgentChatBody
    from fastapi import BackgroundTasks, HTTPException
    with pytest.raises(HTTPException) as exc:
        post_agent_chat(AgentChatBody(question='[run-monitor:old:123] Продолжение', conversation_id='chat'), BackgroundTasks())
    assert exc.value.status_code == 410


@pytest.mark.parametrize('resolved', [True,False])
def test_diagnostic_reports_to_chat(monkeypatch, resolved):
    wid=create()
    now=w.control('chat',wid,'start')['due']
    task=w.claim('chat',wid,now)[1]
    notices=[]
    monkeypatch.setattr(w,'publish', lambda f,msg:notices.append(msg))
    answers=iter([{'error':'Нет ID'}, {'result':'Квитанция найдена','yes':False} if resolved else
                  {'error':'Нет квитанции','help':'Пришлите ID запуска'}])
    def agent(prompt, **kwargs):
        assert not kwargs['allow_edits']
        return json.dumps(next(answers)),'codex'
    monkeypatch.setattr(w,'run_agent',agent)
    w.execute(*task)
    assert 'Проверь ошибки' in notices[0] and 'выясняет' in notices[1]
    assert ('Квитанция найдена' if resolved else 'Пришлите ID') in notices[-1]
    assert w.history('chat',wid,1)['nodes']['1']['state']==('done' if resolved else 'question')


def test_restart_existing_after_error():
    wid = create()
    w.control('chat', wid, 'start')
    tasks = w.claim('chat', wid, 10**10)
    w.complete(*tasks[0], 'ok', False)
    w.complete(*tasks[1], 'Нет ID', False, True)
    request = dict(ITEM, question='Можешь перезапустить цикл - если есть критичные ошибки - пиши мне решим вопрос - в противном случае решай сам. Уж проверить актуальность джоб ты можешь')
    assert 'возобновлён' in w.chat(request)
    assert 'уже работает' in w.chat(request)
    assert len(w.listing('chat')) == 1
    assert w.claim('chat', wid, w.time.time())[0][0]['number'] == 2
    assert w.history('chat', wid, 1)['nodes']['1']['result'] == 'Нет ID'


def test_single_cycle():
    wid, peer = create(), create()
    w.control('chat', wid, 'start')
    with pytest.raises(ValueError):
        w.control('chat', peer, 'start')
    assert w.chat(dict(ITEM,question='Не перезапускай цикл')) is None
    w.control('chat', wid, 'pause')
    w.control('chat', peer, 'start')
    assert [f['state'] for f in w.listing('chat')] == ['waiting','replaced']


def test_reverse_word_order_and_pending_context():
    wid = create()
    w.control('chat', wid, 'start')
    w.control('chat', wid, 'pause')
    assert 'возобновлён' in w.chat(dict(ITEM, question='Можешь цикл перезапустить?'))
    flow, = w.listing('chat')
    assert json.loads(w.workflow_context(flow))['pending_chat_requests'] == []
    assert json.loads(w.workflow_context(flow))['other_active_graphs_same_card'] == []
    assert 'уже работает' in w.chat(dict(ITEM, question='Можешь цикл перезапустить?'))


def test_context_does_not_deliver_or_grant_approval():
    from koi.agent_chat import approvals, research_mcp
    create()
    flow, = w.listing('chat')
    for cid in ('other', 'chat'):
        run = research.create_run(cid, 'aq-123', 'demo', 'Goal')
        agent = research.register(run, 'Coordinator', 'Task', 'codex')
        request = approvals.request(run, agent, 'Изменить?', mode='error_fix')
        if cid == 'other':
            foreign = request['permission_id']
    with pytest.raises(ValueError):
        research_mcp.call(run, agent, 'get_approval', dict(permission_id=foreign))
    assert json.loads(w.workflow_context(flow))['pending_chat_requests'] == [request['permission_id']]
    state = research_mcp.call(run, agent, 'get_approval', dict(permission_id=request['permission_id']))
    assert not state['approved'] and state['deadline'] is None
    approvals.decide('chat', request['permission_id'], 'reject')
    assert not json.loads(w.workflow_context(flow))['pending_chat_requests']


def test_action_labels_are_scoped_and_hide_tool_data():
    wid = create()
    w.control('chat', wid, 'start')
    flow, key, step = w.claim('chat', wid, 10**10)[0]
    record = w.action_recorder(flow, key, step['role'])
    for path in ('secret.py', 'secret.md'):
        record(dict(type='item.started', item=dict(type='file_change', changes=[dict(path=path)])))
    record(dict(type='item.started', item=dict(type='command_execution', command='secret')))
    record(dict(type='item.completed', item=dict(type='agent_message', text='secret')))
    nodes = w.listing('chat')[0]['nodes']
    assert [a['message'] for a in nodes[key]['actions']] == ['Редактирую код…','Редактирую текст…','Выполняю команду…']
    assert 'actions' not in nodes['1']


def test_restart_inclusive_verb_preserves_graph():
    wid = create()
    w.control('chat', wid, 'start')
    w.control('chat', wid, 'pause')
    assert 'возобновлён' in w.chat(dict(ITEM,question='Давай перезапустим цикл'))
    flow, = w.listing('chat')
    assert flow['id'] == wid


def test_custom_phases_and_bold_question(monkeypatch):
    question = 'Создай цикл каждые 7 минут первые 25 минут, затем каждые 13 минут, после часа каждые 45 минут'
    phases = [dict(start=0, minutes=7),dict(start=25, minutes=13),dict(start=60, minutes=45)]
    replies = iter([dict(question='Граф поддерживает только фиксированный интервал minutes?'),
                    dict(PLAN,phases=phases,period_quote=question),dict(question='Какие данные проверять?')])
    monkeypatch.setattr(w,'run_agent',lambda *a,**kw:(json.dumps(next(replies)),'codex'))
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.chat(dict(ITEM,question=question))
    flow, = w.listing('chat')
    flow['origin'] = 100
    assert flow['plan']['schedule']['phases'] == phases
    for t, due in [(0,7),(23,25),(25,38),(59,60),(60,105),(110,150)]:
        assert w.next_check(flow,100+t*60) == 100+due*60
    assert w.chat(ITEM) == '**Какие данные проверять?**'
    with pytest.raises(ValueError):
        w.schedule_for(question,None,None,dict(phases=phases[::-1]))


def test_real_step_delegation(monkeypatch,tmp_path):
    from koi.agent_chat import research_mcp, research_runtime, project_skills
    from koi.adapters import agent_chat_activity
    monkeypatch.setattr(agent_chat_activity,'ACTIVITY_DIR',tmp_path/'activity')
    monkeypatch.setattr(project_skills,'context',lambda *a,**kw:{})
    monkeypatch.setattr(research,'delegation_prompt',lambda *a:'')
    def child(prompt,**kw):
        assert not kw['allow_edits']
        return 'Independent result','codex'
    monkeypatch.setattr(research_runtime,'run_agent',child)
    def agent(prompt, **kwargs):
        run, parent = kwargs['delegation']
        assert parent in prompt and 'dispatch' in prompt
        rows = research_mcp.call(run,parent,'spawn_agents',dict(tasks=[dict(
            backend='codex',role='Критик',task='Проверь данные',cwd=str(tmp_path),readonly=True)]))
        assert rows[0]['result'] == 'Independent result'
        return '{"result":"ok","yes":false}', 'codex'
    monkeypatch.setattr(w,'run_agent',agent)
    wid=create()
    now=w.control('chat',wid,'start')['due']
    w.execute(*w.claim('chat',wid,now)[0])
    assert w.listing('chat')[0]['nodes']['0']['result']=='ok'
    child_row, = research.participants('chat')
    assert child_row['role']=='Критик' and not child_row['allow_edits']


def test_legacy_paused_cycles_resume_most_recent_without_menu():
    wid, peer = create(), create()
    with w.database(True) as db:
        for i, key in enumerate([peer, wid]):
            f = w.get(db, 'chat', key)
            f.update(state='paused', started=i+1, due=1)
            w.save(db, f)
    assert 'возобновлён' in w.chat(dict(ITEM,question='Перезапусти цикл'))
    assert [f['state'] for f in w.listing('chat')] == ['replaced','waiting']


@pytest.mark.parametrize('confirmed', ['none','submitted','observed'])
def test_clock_starts_with_job_not_graph(monkeypatch, confirmed):
    notices = []
    monkeypatch.setattr(w, 'publish', lambda f, text: notices.append(text))
    plan = w.validate(json.dumps(dict(PLAN,steps=[dict(role='Оркестратор',task='Статус')])))
    plan['schedule'] = dict(staged=True, minutes=10, source='run-monitor')
    wid = w.draft(ITEM,plan,'codex')['id']
    start = w.control('chat',wid,'start')['due']
    task, = w.claim('chat',wid,start)
    monkeypatch.setattr(w.time,'time',lambda: start+200)
    w.complete(*task,'Проверил состояние',False,submitted=start+100 if confirmed=='submitted' else None,
               observed=confirmed=='observed',progress='План неполон' if confirmed=='none' else 'Жду запуска')
    assert not w.claim('chat',wid,start+200)
    flow, = w.listing('chat')
    if confirmed=='none':
        assert flow['state']=='active' and not flow['due']
        review, = w.claim('chat',wid,start+201)
        monkeypatch.setattr(w,'invoke_step',lambda *a,**kw:dict(resolved_evidence='Квитанция',active_job_id='job-1'))
        w.execute(*review)
        w.claim('chat',wid,start+202)
        assert w.listing('chat')[0]['state']=='waiting'
        assert 'Квитанция' in notices[-1]
    else:
        assert len(notices)==1
        assert flow['state']=='waiting' and flow['due']==start+(700 if confirmed=='submitted' else 800)
        assert 'Жду запуска' in notices[0] and 'Следующая проверка' in notices[0]


def test_milestones_preserve_report_and_require_request():
    content = '## 3. План\n- [ ] Сверить файлы\n- [ ] Запустить сбор\n\n## 4. Итоги\n- [ ] Сверить файлы\n'
    context = dict(requests=['Прошу отдельно проверить наличие дублей'])
    tasks = [dict(task='Сверить файлы',evidence='Пять сумм совпали'),
             dict(task='Проверить дубли',request_quote='проверить наличие дублей',evidence='Дублей нет')]
    result, marked = w.mark_milestones(content,tasks,context)
    assert len(marked)==2 and '- [x] Сверить файлы' in result and '- [ ] Запустить сбор' in result
    assert result.endswith('## 4. Итоги\n- [ ] Сверить файлы\n')
    assert w.mark_milestones(result,tasks,context)==(result,[])
    with pytest.raises(ValueError):
        w.mark_milestones(content,tasks,{})
    with pytest.raises(ValueError):
        w.mark_milestones(content,[dict(task='Запустить сбор',evidence='')],context)


def test_step_announces_and_saves_requested_work(monkeypatch, tmp_path):
    from types import SimpleNamespace
    from koi.adapters import card_reports, repository
    from koi.agent_chat import cli
    scope = dict(project_id='demo',board_id='board',card_id='card')
    report = tmp_path / 'progress.md'
    report.write_text('## 3. Подготовка\n- [ ] Подготовить выборку\n\n## 4. Итог\n')
    card = SimpleNamespace(id='card',title='Сбор',column_id='running')
    project = SimpleNamespace(id='demo',boards=[SimpleNamespace(id='board',cards=[card])])
    monkeypatch.setattr(repository,'load_project',lambda *a,**kw:project)
    monkeypatch.setattr(card_reports,'read_report_indexed',lambda *a:dict(content=report.read_text()))
    monkeypatch.setattr(card_reports,'write_report',lambda *a:report.write_text(a[-1]))
    monkeypatch.setattr(cli,'code_checkout',lambda uid:dict(code_root=str(tmp_path)))
    monkeypatch.setattr(conversations,'find',lambda cid:scope)
    monkeypatch.setattr(conversations,'messages',lambda cid:[dict(scope,purpose='agent',question='Проверь также дубли')])
    notices=[]
    monkeypatch.setattr(w,'publish',lambda f,text:notices.append(text))
    def agent(prompt, **kwargs):
        assert 'Подготовить выборку' in prompt
        return json.dumps(dict(result='Готово',progress='Проверил выборку. Жду решения.',milestones=[
            dict(task='Подготовить выборку',evidence='Файл data.json'),
            dict(task='Проверить дубли',request_quote='Проверь также дубли',evidence='Совпадений нет')])), 'codex'
    monkeypatch.setattr(w,'run_agent',agent)
    plan=w.validate(json.dumps(dict(PLAN,steps=[dict(role='Исследователь',task='Проверить данные')])))
    wid=w.draft(dict(ITEM,**scope),plan,'codex')['id']
    start=w.control('chat',wid,'start')['due']
    w.execute(*w.claim('chat',wid,start)[0])
    w.claim('chat',wid,start+1)
    assert report.read_text().count('[x]')==2
    assert 'Исследователь' in notices[0] and 'Жду решения' in notices[-1] and 'Совпадений нет' in notices[-1]


def recovery_plan():
    verify = dict(role='Исследователь',task='Проверить результат')
    repair = dict(kind='write',role='Исполнитель',task='Исправить путь',local_fix=True,yes=[verify])
    critical = dict(kind='write',role='Исполнитель',task='Изменить среду',yes=[verify])
    debug = dict(role='Дебагер',task='Выяснить причину',condition='Правка локальна?',yes=[repair],no=[critical])
    root = dict(role='Оркестратор',task='Проверить план',check_blocker=True,
                condition='Есть препятствие?',yes=[debug],no=[dict(role='Исполнитель',task='Дальше')])
    return w.validate(json.dumps(dict(PLAN,steps=[root])))


@pytest.mark.parametrize('safe',[True,False])
def test_known_blocker_survives_no_news(monkeypatch,safe):
    notices=[]
    monkeypatch.setattr(w,'publish',lambda flow,message:notices.append(message))
    wid=w.draft(ITEM,recovery_plan(),'codex')['id']
    now=w.control('chat',wid,'start')['due']
    with w.database(True) as db:
        f=w.get(db,'chat',wid)
        f['blocker']='90 инструкций Hard'
        w.save(db,f)
    first,=w.claim('chat',wid,now)
    w.complete(*first,'Новых событий нет',False)
    diagnostic,=w.claim('chat',wid,now+1)
    assert diagnostic[2]['role']=='Дебагер' and '90 инструкций' in notices[0]
    w.complete(*diagnostic,'Причина установлена',True,safe_local_fix=safe)
    tasks=w.claim('chat',wid,now+2)
    if not safe:
        assert not tasks
        flow,=w.listing('chat')
        key,=[k for k,n in flow['nodes'].items() if n['state']=='approval']
        assert key.endswith('.no.0')
        w.control('chat',wid,'reject',1,key)
        assert not w.claim('chat',wid,now+3)
        assert w.listing('chat')[0]['state']=='paused'
        return
    repair,=tasks
    assert repair[2]['local_fix']
    w.complete(*repair,'Внесена правка',True)
    check,=w.claim('chat',wid,now+3)
    assert check[0]['blocker'] and check[2]['kind']=='read'
    w.complete(*check,'Тест прошёл',True,resolved='Список полон')
    w.claim('chat',wid,now+4)
    flow,=w.listing('chat')
    assert not flow.get('blocker') and flow['state']=='waiting'


def test_no_automatic_edit_without_diagnosis():
    with pytest.raises(ValueError):
        w.validate(json.dumps(dict(PLAN,steps=[dict(role='Исполнитель',kind='write',task='Правка',local_fix=True)])))
    result=dict(PLAN,steps=[dict(role='Оркестратор',task='Проверить таймер')])
    w.ensure_triage(result)
    root=w.validate(json.dumps(result))['steps'][0]
    assert root['check_blocker'] and root['yes'][0]['role']=='Дебагер'


def test_recover_legacy_parallel_schedules():
    first, latest = create(), create()
    with w.database(True) as db:
        for i, key in enumerate([first, latest]):
            flow = w.get(db, 'chat', key)
            flow.update(state='waiting', first_started=i+1, due=1)
            w.save(db, flow)
    w.recover()
    assert [f['state'] for f in w.listing('chat')] == ['waiting','paused']
    assert not w.claim('chat',first,100)


@pytest.mark.parametrize('mode,question,delay',[
    ('while','Пока есть ошибки, исправляй код',0),
    ('until','Собирай данные, пока не выполнены квоты',0),
    ('while','Пока идёт обучение, проверяй каждые 10 минут',600)])
def test_conditional_round_trip(monkeypatch,mode,question,delay):
    plan = dict(title='Проверка',mode=mode,guard='Есть ошибки?',steps=[dict(role='Дебагер',task='Разбор')])
    monkeypatch.setattr(w,'run_agent',lambda *a,**kw:(json.dumps(plan),'codex'))
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.chat(dict(ITEM,question=question))
    f, = w.listing('chat')
    assert f['state']=='draft'
    wid=f['id']
    now=w.control('chat',wid,'start')['due']
    for proceed in (True,False):
        root, = w.claim('chat',wid,now)
        w.complete(*root,'проверено',proceed == (mode=='while'))
        action, = w.claim('chat',wid,now)
        assert action[2]['kind']==('read' if proceed else 'finish')
        w.complete(*action,'готово',True)
        assert not w.claim('chat',wid,now)
        f, = w.listing('chat')
        if proceed:
            assert f['due']==now+delay
            now=f['due']
        else:
            assert f['state']=='completed'


def test_ambiguous_choice(monkeypatch):
    first=dict(ITEM,question='Следи за обучением')
    first['answer']=w.chat(first)
    assert first['answer'].startswith(w.MODE_QUESTION)
    for choice in ['один раз','цикл']:
        reply=dict(ITEM,id='aq-next',question=choice)
        monkeypatch.setattr(conversations,'messages',lambda cid:[reply,first])
        monkeypatch.setattr(w,'run_agent',lambda *a,**kw:(json.dumps(PLAN),'codex'))
        response=w.chat(reply)
        if choice=='один раз':
            assert not response and reply['once_request']==first['question'] and not w.listing('chat')
        else:
            assert '**Запускаем цикл или будем действовать итеративно?**' in response and w.listing('chat')[0]['state']=='draft'


@pytest.mark.parametrize('stop_at_start', [True,False])
def test_while_zero_actions_or_stagnation(monkeypatch, stop_at_start):
    plan = dict(title='Проверка',mode='while',guard='Остались записи?',steps=[dict(role='Исследователь',task='Разбор')])
    monkeypatch.setattr(w,'run_agent',lambda *a,**kw:(json.dumps(plan),'codex'))
    w.chat(dict(ITEM,question='Пока есть записи, проверяй их'))
    f, = w.listing('chat')
    wid=f['id']
    now=w.control('chat',wid,'start')['due']
    for i in range(1 if stop_at_start else 3):
        root, = w.claim('chat',wid,now)
        w.complete(*root,'проверка '+str(i),not stop_at_start,progress='10 записей')
        action, = w.claim('chat',wid,now)
        assert action[2]['kind']==('finish' if stop_at_start else 'read')
        w.complete(*action,'готово',True)
        assert not w.claim('chat',wid,now)
    assert w.listing('chat')[0]['state']==('completed' if stop_at_start else 'waiting')
    assert not w.claim('chat',wid,now+1)
    assert bool(w.claim('chat',wid,now+10000)) == (not stop_at_start)


def test_polite_cycle_request_and_followup(monkeypatch):
    monkeypatch.setattr(w, 'run_agent', lambda *a, **k: (json.dumps(PLAN), 'codex'))
    question = 'Я добавила в знания рецепт.\n\nМожешь теперь запустить цикл работ по выполнению задач в карточке?'
    assert w.requested(question)
    assert not w.requested('Можешь не запускать цикл?')
    assert not w.requested('Как запустить цикл?')
    previous = dict(ITEM, question=question, answer='Ожидаю подтверждения графа.', status='answered', card_id='a')
    item = dict(ITEM, id='aq-2', question='ок', card_id='b')
    monkeypatch.setattr(conversations, 'messages', lambda cid: [item, previous])
    reply = 'Передаю граф.<workflow_request>Проверять каждые 20 минут</workflow_request>'
    w.from_reply(item, reply)
    assert not w.listing('chat')
    item['card_id'] = 'a'
    assert '**Запускаем цикл или будем действовать итеративно?**' in w.from_reply(item, reply)
    flow, = w.listing('chat')
    assert flow['item'] == item['id'] and flow['state'] == 'draft'


def waiting_question(monkeypatch, recommendation='По дням'):
    plan = w.validate(json.dumps(dict(PLAN,steps=[dict(role='Исследователь',task='Разбор')])) )
    wid = w.draft(ITEM,plan,'codex')['id']
    start = w.control('chat',wid,'start')['due']
    task, = w.claim('chat',wid,start)
    monkeypatch.setattr(w,'invoke_step',lambda *a,**kw:dict(question='Как группировать?',recommendation=recommendation))
    w.execute(*task)
    return wid, w.listing('chat')[0]['nodes']['0']


@pytest.mark.parametrize('automatic',[True,False])
def test_answer_continues_same_step(monkeypatch,automatic):
    wid,node = waiting_question(monkeypatch)
    assert node['deadline'] - node['asked'] == 600
    w.recover()
    assert not w.claim('chat',wid,node['deadline']-1)
    assert not w.answer_question(w.listing('chat')[0],dict(ITEM,card_id='wrong'))
    if not automatic:
        assert 'Ответ получен' in w.chat(dict(ITEM,question='По неделям'))
    task, = w.claim('chat',wid,node['deadline'])
    assert not w.claim('chat',wid,node['deadline']+1)
    calls = []
    def agent(flow,key,role,prompt,*args,**kwargs):
        calls.append(role)
        assert not kwargs.get('write')
        if role=='Оркестратор':
            return dict(answer='По дням, чтобы видеть динамику')
        assert ('По дням, чтобы видеть динамику' if automatic else 'По неделям') in prompt
        return dict(result='Готово')
    monkeypatch.setattr(w,'invoke_step',agent)
    w.execute(*task)
    assert calls == (['Оркестратор','Исследователь'] if automatic else ['Исследователь'])
    assert w.history('chat',wid,1)['nodes']['0']['state']=='done'


def test_deadline_and_manual_pause(monkeypatch):
    wid,node = waiting_question(monkeypatch)
    for value in (0,-1,True,'4',1441):
        with pytest.raises(ValueError):
            w.control('chat',wid,'timeout',minutes=value)
    w.control('chat',wid,'pause')
    assert not w.claim('chat',wid,node['deadline']+5000)
    w.control('chat',wid,'resume')
    flow = w.control('chat',wid,'timeout',minutes=2)
    assert 119 < flow['nodes']['0']['deadline'] - w.time.time() <= 120
    w.control('chat',wid,'stop')
    assert not w.claim('chat',wid,10**10)


def test_required_info_never_inferred(monkeypatch):
    wid,node = waiting_question(monkeypatch,'')
    assert not node['deadline'] and not w.claim('chat',wid,10**10)
    assert w.chat(dict(ITEM,question='ID 123'))
    assert w.claim('chat',wid,10**10)


def test_timeout_and_reply_race(monkeypatch):
    wid,node = waiting_question(monkeypatch)
    target, = w.listing('chat')
    barrier = Barrier(2)
    def race(reply):
        barrier.wait()
        if reply:
            return w.answer_question(target,dict(ITEM,question='По неделям'))
        return w.claim('chat',wid,node['deadline'])
    with ThreadPoolExecutor(2) as pool:
        reply,tasks = pool.map(race,[True,False])
    task, = tasks
    current = task[0]['nodes']['0']
    assert bool(reply) != bool(current.get('choose_answer'))
    assert not w.claim('chat',wid,10**10)


def test_parallel_questions_do_not_mix_answers():
    wid = create()
    now = w.control('chat',wid,'start')['due']
    first, second = w.claim('chat',wid,now)
    w.ask(*first,'Источник?')
    w.ask(*second,'Какой журнал?')
    assert 'Несколько' in w.chat(dict(ITEM,question='тест'))
    assert 'Ответ получен' in w.chat(dict(ITEM,question='Ответ на шаг 1 — локальный'))
    task, = w.claim('chat',wid,now)
    assert task[1]=='1' and task[0]['nodes']['1']['answers'][0]['answer']=='локальный'
    assert task[0]['nodes']['0']['state']=='question'


def test_interrupted_write_never_repeats(monkeypatch):
    notices = []
    monkeypatch.setattr(w,'publish',lambda flow,message:notices.append(message))
    plan = w.validate(json.dumps(dict(PLAN,steps=[dict(role='Исполнитель',kind='write',task='Изменить файл')])))
    wid = w.draft(ITEM,plan,'codex')['id']
    now = w.control('chat',wid,'start')['due']
    assert not w.claim('chat',wid,now)
    assert not w.claim('chat',wid,now+6000)
    w.control('chat',wid,'approve',1,'0')
    task, = w.claim('chat',wid,now)
    w.recover()
    assert 'Изменить файл' in notices[-1] and 'перезапустился' in notices[-1]
    assert not w.claim('chat',wid,now+6000)
    assert w.history('chat',wid,1)['nodes']['0']['state']=='error'


def test_automatic_choice_can_defer_to_user(monkeypatch):
    wid,node = waiting_question(monkeypatch)
    task, = w.claim('chat',wid,node['deadline'])
    monkeypatch.setattr(w,'invoke_step',lambda *a,**kw:dict(question='Нужны данные'))
    w.execute(*task)
    assert not w.claim('chat',wid,10**10)
    assert w.history('chat',wid,1)['nodes']['0']['deadline'] is None


def test_card_cycle_first_message(monkeypatch):
    item = dict(ITEM,question='Можешь поставить цикл выполнения данной карточки?',
                project_id='hero-factory',board_id='board-compare-model-sizes',card_id='c-314da55d')
    monkeypatch.setattr(w,'checklist_context',lambda flow:dict(open_tasks=['Собрать 10 000 демонстраций']))
    monkeypatch.setattr(w,'run_agent',lambda *a,**kw:pytest.fail('Шаблон не требует генерации плана'))
    reply = w.chat(item)
    assert 'Собрать 10 000' in reply and '20 мин' in reply
    assert reply.endswith('**Выполняем карточку в цикле или будем действовать итеративно?**')
    flow, = w.listing('chat')
    assert flow['item']==item['id'] and flow['state']=='draft' and flow['plan']['minutes']==20
    assert flow['answer_minutes']==2
    assert not w.claim('chat',flow['id'],10**10)
    assert not w.requested('Можешь объяснить, как поставить цикл?')
    assert not w.requested('Можешь поставить цикл на паузу?')


@pytest.mark.parametrize('change',[True,False,'legacy'])
def test_review_explains_the_actual_decision(monkeypatch,change):
    notices = []
    monkeypatch.setattr(w,'publish',lambda flow,message:notices.append(message))
    wid = create()
    now = w.control('chat',wid,'start')['due']
    first,second = w.claim('chat',wid,now)
    w.complete(*first,'Проверено',False,blocker='Нет подтверждения')
    w.complete(*second,'Проверено',False)
    assert not w.claim('chat',wid,now)
    review, = w.claim('chat',wid,now)
    response = (dict(plan_change='План допускает один запуск. Для двух измените число сборщиков.')
                if change else dict(context='Доступны два набора.',question='Какой набор проверить?'))
    if change == 'legacy':
        response = dict(question='Повторный сбор согласован. Текущий шаг допускает только чтение. Дополнительного решения человека не требуется.')
    monkeypatch.setattr(w,'invoke_step',lambda *a,**kw:response)
    w.execute(*review)
    msg = notices[-1]
    assert 'Оркестратор' in msg and 'Проверь ошибки' not in msg and 'Уточните данные' not in msg
    flow, = w.listing('chat')
    if change:
        assert 'Изменить в чате' in msg and 'ожидаю ответа' not in msg
        assert flow['state']=='paused' and not w.claim('chat',wid,10**10)
    else:
        assert 'Доступны два набора.\n\nКакой набор проверить?' in msg
        assert flow['nodes']['1']['asked_by']=='Оркестратор'


@pytest.fixture
def cycle(monkeypatch,tmp_path):
    monkeypatch.setattr(w,'invoke',lambda *a,**kw:('{"kind":"answer"}','codex'))
    from types import SimpleNamespace
    from koi.adapters import card_reports, repository
    from koi.agent_chat import cli
    from koi.projects import commands
    scope = dict(project_id='demo',board_id='board',card_id='card')
    test = SimpleNamespace(scope=scope, messages=[],calls=[], states=[], report=tmp_path/'report.md')
    test.report.write_text('## 3. План\n- [ ] Подготовить данные\n- [ ] Собрать данные\n\n## 4. Итоги\n')
    card = SimpleNamespace(id='card',title='Сбор',column_id='running')
    project = SimpleNamespace(id='demo',boards=[SimpleNamespace(id='board',cards=[card])])
    monkeypatch.setattr(repository,'load_project',lambda *a,**kw:project)
    monkeypatch.setattr(card_reports,'read_report_indexed',lambda *a:dict(content=test.report.read_text()))
    monkeypatch.setattr(card_reports,'write_report',lambda *a:test.report.write_text(a[-1]))
    monkeypatch.setattr(cli,'code_checkout',lambda uid:dict(code_root=str(tmp_path)))
    monkeypatch.setattr(conversations,'find',lambda cid:scope)
    monkeypatch.setattr(commands,'start_card',lambda **kw:test.states.append('running'))
    monkeypatch.setattr(commands,'update_card',lambda command,**kw:test.states.append(command.column_id))
    monkeypatch.setattr(w,'publish',lambda flow,message:test.messages.append(message))
    def agent(flow,key,role,prompt,cwd,cancelled,**options):
        test.calls.append((role,prompt,options.get('write',False)))
        return test.responses.pop(0)
    monkeypatch.setattr(w,'invoke_step',agent)
    w.chat(dict(ITEM,**scope,question='Можешь поставить цикл выполнения карточки?'))
    test.flow = lambda:w.listing('chat')[0]
    test.wid = test.flow()['id']
    test.now = w.control('chat',test.wid,'start')['due']
    test.claim = lambda:w.claim('chat',test.wid,test.now)
    def step(*responses):
        test.responses = list(responses)
        tasks = test.claim()
        assert tasks
        for task in tasks:
            w.execute(*task)
        assert not test.responses
        if all(n['state']=='done' for n in test.flow()['nodes'].values()):
            assert not test.claim()
    test.step = step
    test.reply = lambda text:w.chat(dict(ITEM,**scope,question=text))
    return test


def test_card_clarify_execute_monitor_and_finish(cycle):
    c = cycle
    c.step(dict(question='Какой источник?',recommendation='Первый'))
    assert c.reply('Второй')
    c.step(dict(question='Какой формат?',recommendation='CSV'))
    node = c.flow()['nodes']['0']
    assert node['deadline']-node['asked']==120
    c.now = node['deadline']
    c.step(dict(answer='CSV'),dict(status='started',active_job_id='run1',result='Запущено',
           milestones=[dict(task='Подготовить данные',evidence='Проверен файл input.csv')]))
    assert 'Второй' in c.calls[-1][1] and 'CSV' in c.calls[-1][1]
    assert c.calls[-1][2] and all(role=='Оркестратор' for role,_,_ in c.calls)
    assert '[x] Подготовить' in c.report.read_text() and '[ ] Собрать' in c.report.read_text()
    assert any('1 из 2' in m for m in c.messages)
    assert c.flow()['due']==c.now+1200 and not c.claim()
    c.now += 1200
    c.step(dict(status='running',result='Работает'),dict(status='running',result='Собрано 20%'))
    assert {role for role,_,write in c.calls[-2:] if not write}=={'Исследователь','Дебагер'}
    c.now += 1200
    c.step(*[dict(status='finished',result='Завершено')]*2)
    c.step(dict(status='verify',result='Проверить'))
    c.step(dict(status='complete',result='Готово',evidence='OK'))
    assert c.states==['running'] and c.flow()['phase']=='execute'
    c.report.write_text(c.report.read_text()+'Получены данные.\n### Выводы\nПроверены все квоты.\n')
    c.step(dict(status='verify',result='Всё собрано',milestones=[dict(task='Собрать данные',evidence='Есть манифест')]))
    c.step(dict(status='complete',result='Проверены критерии',evidence='Проверен манифест'))
    assert c.flow()['state']=='completed' and c.states==['running','done']


def test_card_three_failed_attempts(cycle):
    c=cycle
    for i in range(3):
        c.step(dict(status='error',result=f'Ошибка {i}'))
        assert c.flow()['phase']=='repair'
        c.step(dict(status='diagnosed',result=f'Исправление {i}'))
    assert [r for r,_,_ in c.calls]==['Оркестратор','Дебагер']*3
    c.now+=10000
    assert not c.claim()
    assert c.reply('Используй новый путь')
    c.step()
    c.step(dict(status='started',result='Исправлено',active_job_id='job'))
    assert 'Используй новый путь' in c.calls[-1][1] and c.flow()['phase']=='monitor'


def test_launch_permission_question_needs_explicit_approval(cycle):
    question = 'Разрешаете однократную отправку GRPO Case B 025 на SR006?'
    cycle.step(dict(question=question, context='2 H100, 480 обновлений'))
    node = cycle.flow()['nodes']['0']
    assert node['state'] == 'approval' and not node.get('decided')
    assert question in node['approval_text'] and '2 H100' in node['approval_text']
    w.control('chat',cycle.wid,'approve',1,'0')
    cycle.step(dict(status='progress',result='Выполнено'))
    assert '"approved_action": "2 H100' in cycle.calls[-1][1]


def test_card_approval_is_separate(cycle):
    c=cycle
    c.step(dict(approval='Разрешить действие X?'))
    c.now+=10000
    assert not c.claim()
    assert c.flow()['nodes']['0']['state']=='approval'
    w.control('chat',c.wid,'approve',1,'0')
    c.step(dict(status='progress',result='Выполнено'))
    assert 'Разрешить действие X?' in c.calls[-1][1]
    c.step(dict(status='progress',result='Следующий этап'))
    assert '"approved_action": null' in c.calls[-1][1]


def test_card_checklist_add_and_reopen(cycle):
    c=cycle
    c.step(dict(status='progress',result='Подготовлено',milestones=[dict(task='Подготовить данные',evidence='Есть файл')]))
    c.step(dict(status='progress',result='Ошибка исходных данных',milestones=[
        dict(action='reopen',task='Подготовить данные',evidence='Файл пуст'),
        dict(action='add',task='Сверить источник',evidence='Неверный размер')]))
    assert c.report.read_text().count('[ ]')==3
    assert any('0 из 3' in m and 'Файл пуст' in m for m in c.messages)


def test_card_uncertain_submission_requires_reconciliation(cycle):
    c = cycle
    c.step(dict(status='started',result='Нет квитанции'))
    c.step(dict(status='diagnosed',result='Нет данных'))
    assert c.flow()['phase']=='repair' and not c.claim()
    assert c.flow()['state']=='waiting'
    c.now = c.flow()['due']
    c.step(dict(status='started',active_job_id='run-existing',result='Нашёл квитанцию'))
    assert c.flow()['phase']=='monitor'
    assert [r for r,_,_ in c.calls]==['Оркестратор','Дебагер','Дебагер']


def test_card_custom_interval_and_read_only(monkeypatch):
    from koi.agent_chat import card_cycle
    assert not card_cycle.applies('Проверяй статус каждые 15 минут',None)
    assert not card_cycle.applies('Создай цикл выполнения карточки без запуска',None)
    question = 'Запусти цикл по выполнению карточки каждые 15 минут'
    assert card_cycle.applies(question,None)
    w.chat(dict(ITEM,question=question,project_id='demo',board_id='board',card_id='card'))
    flow, = w.listing('chat')
    assert flow['plan']['minutes']==15 and flow['answer_minutes']==2


def steer_as(monkeypatch,kind,**fields):
    def invoke(prompt,*args,**kwargs):
        assert not kwargs['allow_edits']
        return json.dumps(dict(kind=kind,reply='Принято',**fields)), 'codex'
    monkeypatch.setattr(w,'invoke',invoke)


def test_card_question_does_not_resolve_pending(cycle,monkeypatch):
    cycle.step(dict(question='Какой источник?',recommendation='Первый'))
    before = cycle.flow()
    steer_as(monkeypatch,'question')
    assert cycle.reply('Какой прогресс?')=='Принято'
    assert cycle.flow()==before


def test_card_monitor_interval_in_place(cycle,monkeypatch):
    cycle.step(dict(status='started',active_job_id='run1',result='Запущено'))
    steer_as(monkeypatch,'interval',minutes=7)
    cycle.reply('Проверяй каждые 7 минут')
    flow = cycle.flow()
    assert flow['id']==cycle.wid and flow['plan']['minutes']==7 and flow['job']=='run1'
    assert flow['due']==pytest.approx(w.time.time()+420,abs=2,rel=0)


def test_card_change_during_verification(cycle,monkeypatch):
    cycle.report.write_text(cycle.report.read_text().replace('[ ]','[x]')+'Результаты.\n### Выводы\nГотово.\n')
    cycle.step(dict(status='verify',result='Проверить'))
    task, = cycle.claim()
    steer_as(monkeypatch,'task')
    cycle.reply('Также проверь дубли')
    cycle.responses=[dict(status='complete',result='Готово',evidence='OK')]
    w.execute(*task)
    assert not cycle.claim()
    assert cycle.states==['running']
    cycle.step(dict(status='progress',result='Проверяю'))
    assert 'Также проверь дубли' in cycle.calls[-1][1]


def test_card_change_preserves_inflight_launch(cycle,monkeypatch):
    task, = cycle.claim()
    steer_as(monkeypatch,'change')
    cycle.reply('Считай метрики по группам')
    cycle.responses=[dict(status='started',active_job_id='abc',result='Запуск')]
    w.execute(*task)
    assert not cycle.claim()
    cycle.step(dict(status='started',active_job_id='abc',result='Проверил'))
    assert '"job": "abc"' in cycle.calls[-1][1] and cycle.flow()['phase']=='monitor'


def test_changed_plan_releases_obsolete_question(cycle,monkeypatch):
    cycle.step(dict(question='Где сохранён вывод CPU-проверки?'))
    assert 'Где сохранён' in cycle.reply('продолжи цикл')
    steer_as(monkeypatch,'change',supersedes=['0'])
    assert 'Снял ожидание' in cycle.reply('Не жди CPU-проверку, запускай сбор')
    assert cycle.flow()['nodes']['0']['state']=='ready'
    cycle.step(dict(status='started',active_job_id='id1',result='Квитанция в receipt.json'))
    assert 'Не жди CPU-проверку' in cycle.calls[-1][1]
    assert cycle.flow()['work_log'][-1]['job']=='id1'


def test_card_reads_recent_decisions_only_in_scope(cycle,monkeypatch):
    turn=dict(ITEM,**cycle.scope,question='Пропусти проверку',status='answered')
    monkeypatch.setattr(conversations,'messages',lambda cid:[turn,dict(turn,card_id='other',question='Пропусти сбор')])
    cycle.step(dict(status='progress',result='Готово'))
    assert 'Пропусти проверку' in cycle.calls[-1][1] and 'Пропусти сбор' not in cycle.calls[-1][1]
    assert w.requested('запусти теперь цикл сбора данных')


def test_card_technical_lookup_stays_inside_cycle(cycle):
    cycle.step(dict(question='Где найти логи проверки?'))
    assert cycle.flow()['phase']=='repair'
    cycle.step(dict(question='Какой SSH-алиас использовать?'))
    assert cycle.flow()['phase']=='execute'
    cycle.step(dict(status='started',active_job_id='run2',result='Получена квитанция'))
    assert 'Какой SSH-алиас' in cycle.calls[-1][1]
    assert cycle.flow()['job']=='run2'


def test_card_unknown_submission_does_not_retry_on_technical_question(cycle):
    cycle.step(dict(error='Потерян ответ'))
    cycle.step(dict(question='Где найти квитанции?'))
    assert cycle.flow()['uncertain'] and not cycle.claim()


def test_gpu_quota_wait_and_retry(cycle):
    cycle.step(dict(status='capacity',submission_rejected=True,result='PROJECT_GPU_LIMIT_REACHED_ONLY_0_FREE'))
    f = cycle.flow()
    assert f['waiting_for_gpu'] and f['due']==cycle.now+1200
    assert not f.get('failures') and not cycle.claim()
    cycle.now=f['due']
    cycle.step(dict(status='started',active_job_id='run2',result='Получена квитанция'))
    assert cycle.flow()['phase']=='monitor' and not cycle.flow().get('waiting_for_gpu')


def test_capacity_without_confirmed_rejection_requires_diagnosis(cycle):
    cycle.step(dict(status='capacity',result='Нет ответа'))
    assert cycle.flow()['uncertain'] and cycle.flow()['phase']=='repair'


def test_attach_cycle_via_stdio_mcp(monkeypatch):
    import subprocess
    from koi.adapters import agent_chat_queue
    from koi.agent_chat import research_mcp, research_runtime
    item = dict(ITEM, id='aq-cycle', project_id='p', board_id='b', card_id='c',
                purpose='agent', status='processing', question='Займись этой карточкой')
    monkeypatch.setattr(agent_chat_queue, 'find_item', lambda key: item if key==item['id'] else None)
    run = research.create_run('chat', item['id'], 'p', item['question'])
    parent = research.register(run, 'Координатор', 'Карточка', 'codex')
    args = dict(goal='обучение', processes=[dict(kind='work', title='Подготовка', until='Код готов')])
    def request(i, payload):
        return json.dumps(dict(id=i, method='tools/call', params=dict(name='attach_card_cycle', arguments=payload)))+'\n'
    with research_runtime.broker(item['id']):
        proc = subprocess.run(research_mcp.command((run,parent)), text=True, capture_output=True, timeout=15,
                              input=request(1,dict(args,card_id='other'))+request(2,args)+request(3,args))
    error, first, second = [json.loads(line)['result'] for line in proc.stdout.splitlines()]
    assert error['isError'] and first == second and not first.get('isError')
    flow, = w.listing('chat')
    assert json.loads(first['content'][0]['text'])['draft_id']==flow['id']
    assert w.card_attachment(item)==flow and flow['state']=='draft' and not w.claim('chat',flow['id'],1e10)
    child = research.register(run,'Критик','Ревью','codex',parent_id=parent)
    with pytest.raises(ValueError):
        research_mcp.call(run, child, 'attach_card_cycle', args)


def test_card_cycle_verb_last(monkeypatch):
    item = dict(ITEM, project_id='p', board_id='b', card_id='c',
                status='answered', question='ок - можешь цикл работы над карточкой запустить?')
    claim = 'Подготовил цикл работы над карточкой.'
    assert 'Не удалось' in w.verified_proposal(item, claim)
    assert 'или будем действовать итеративно?**' in w.chat(item)
    assert w.verified_proposal(item, claim)==claim
    flow, = w.listing('chat')
    assert flow['state']=='draft' and flow['item']==item['id'] and flow['plan']['card_cycle']
    missing = dict(item, id='aq-again', question='опять цикл не прикрепился')
    monkeypatch.setattr(conversations, 'messages', lambda cid: [missing, item])
    assert 'или будем действовать итеративно?**' in w.chat(missing)
    saved, = w.listing('chat')
    assert saved['id']==flow['id'] and saved['item']==missing['id']
    assert not w.requested('можешь цикл работы над карточкой не запускать?')
    assert not w.requested('можешь цикл работы над карточкой описать?')


def test_training_graph_retries_from_card_chat(monkeypatch):
    item = dict(ITEM,project_id='p',board_id='b',card_id='c6',status='answered',
                question='можешь запустить цикл обучения - не забудь настроить логирование')
    retry = dict(item,id='aq-retry',question='повтори попытку')
    missing = dict(item,id='aq-missing',question='у меня граф не появился')
    monkeypatch.setattr(conversations,'messages',lambda cid:[missing,retry,item])
    assert '**Запускаем обучение в цикле или будем действовать итеративно?**' in w.chat(missing)
    flow, = w.listing('chat')
    assert flow['item']==missing['id'] and flow['state']=='draft'
    assert flow['plan']['card_cycle'] and flow['plan']['requests']==[item['question']]
    again = dict(missing,id='aq-again')
    monkeypatch.setattr(conversations,'messages',lambda cid:[again,missing,retry,item])
    assert '**Запускаем обучение в цикле или будем действовать итеративно?**' in w.chat(again)
    saved, = w.listing('chat')
    assert saved['id']==flow['id'] and saved['item']==again['id']


def test_training_graph_first_request_and_scope(monkeypatch):
    item = dict(ITEM,project_id='p',board_id='b',card_id='c6',status='answered',
                question='можешь запустить цикл обучения - не забудь настроить логирование')
    retry = dict(item,id='aq-retry',card_id='other',question='повтори попытку')
    monkeypatch.setattr(conversations,'messages',lambda cid:[retry,item])
    assert w.chat(retry) is None and not w.listing('chat')
    assert '**Запускаем обучение в цикле или будем действовать итеративно?**' in w.chat(item)
    assert w.listing('chat')[0]['plan']['card_cycle']


@pytest.mark.parametrize('outcome',['started','absent','unknown'])
def test_recover_card_execution(cycle,outcome):
    c = cycle
    assert c.claim()
    w.recover()
    assert not c.claim()
    assert c.flow()['phase']=='repair' and c.flow()['uncertain']
    if outcome=='started':
        c.step(dict(status='started',active_job_id='existing',result='Квитанция'))
        assert c.flow()['job']=='existing' and c.flow()['phase']=='monitor'
    elif outcome=='absent':
        c.step(dict(status='diagnosed',retry_safe=True,result='Проверена отмена до отправки'))
        assert c.flow()['phase']=='execute' and not c.flow().get('uncertain')
    else:
        c.step(dict(status='diagnosed',result='Нет подтверждения'))
        assert not c.claim() and c.flow()['uncertain']
    assert all(not write for _,_,write in c.calls)


def test_recover_card_keeps_manual_pause(cycle):
    assert cycle.claim()
    w.control('chat',cycle.wid,'pause')
    w.recover()
    assert not cycle.claim() and cycle.flow()['state']=='paused'
    w.control('chat',cycle.wid,'resume')
    assert not cycle.claim() and cycle.flow()['phase']=='repair'


def test_process_return_and_poll_without_resubmitting(cycle):
    from koi.agent_chat.processes import current
    with w.database(True) as db:
        flow=w.get(db,'chat',cycle.wid)
        flow['plan']['processes']=[dict(kind=k,title=k,until='проверено') for k in ('work','submit','monitor','report')]
        w.save(db,flow)
    cycle.step(dict(status='progress',result='Нужна проверка',child=dict(kind='work',title='Проверить KL',until='Есть число')))
    assert current(cycle.flow())['nested']
    cycle.step(dict(status='progress',result='Проверено',process_complete=True,process_evidence='KL=0.1'))
    assert current(cycle.flow())['title']=='work'
    cycle.step(dict(status='queued',result='Принято',active_job_id='id1'))
    assert current(cycle.flow())['kind']=='submit' and not cycle.claim()
    for response in [dict(status='queued',active_job_id='id1'),dict(error='Нет соединения'),dict(status='started',active_job_id='id1')]:
        cycle.now+=1200
        cycle.step(dict(response,result='Состояние'))
        assert not cycle.calls[-1][2] and cycle.flow()['job']=='id1'
    assert current(cycle.flow())['kind']=='monitor'
    cycle.now+=1200
    cycle.step(*[dict(status='finished',result='Готово')]*2)
    assert current(cycle.flow())['kind']=='report'


def test_periodic_nested_observation():
    from koi.agent_chat.processes import watch_due
    row=dict(nested=True,title='Проверять очередь каждые 20 минут',until='до согласования')
    flow=dict(state='active',nodes={'0':dict(state='approval')},plan=dict(processes=[row]))
    assert watch_due(flow,100) and not watch_due(flow,1299)
    assert watch_due(flow,1300)
    flow['state']='paused'
    assert not watch_due(flow,2600)


def test_recurring_child_waits_without_cloning(cycle):
    child=dict(kind='work',title='Проверять очередь каждые 20 минут',until='до согласования')
    with w.database(True) as db:
        flow=w.get(db,'chat',cycle.wid)
        flow['plan']['processes']=[dict(child,nested=True),dict(kind='work',title='Подготовка',until='готово')]
        w.save(db,flow)
    cycle.step(dict(status='progress',result='Проверено',child=child))
    assert len(cycle.flow()['plan']['processes'])==2
    assert cycle.flow()['due']==cycle.now+1200 and not cycle.claim()
    cycle.now+=1200
    cycle.step(dict(status='progress',result='Проверено',process_evidence='Ещё жду согласования'))
    assert cycle.flow()['due']==cycle.now+1200 and not cycle.claim()
    cycle.now+=1200
    cycle.step(dict(status='progress',result='Проверено',process_complete=True,process_evidence='разрешение зарегистрировано'))
    assert cycle.flow()['due']==cycle.now and cycle.flow()['plan']['processes'][0]['done']


def test_check_now_preserves_approval(cycle):
    with w.database(True) as db:
        flow=w.get(db,'chat',cycle.wid)
        flow['plan']['processes']=[dict(kind='work',nested=True,title='Проверять очередь каждые 20 минут',
                                        until='до согласования',next_check=cycle.now+1200)]
        w.save(db,flow)
    cycle.step(dict(approval='Разрешить GPU?'))
    assert 'Проверю сейчас' in cycle.reply('Проверь ресурсы сейчас')
    f=cycle.flow()
    assert f['nodes']['0']['state']=='approval' and f['plan']['processes'][0]['next_check']==0


def test_access_suggestion_resumes_without_granting_approval(cycle):
    from koi.agent_chat.card_cycle import access_hint
    cycle.step(dict(question='В каком файле сохранён токен для чтения Case B?',
                    context='Найдены HF_TOKEN_RLMM_FINEGUARD и HF_KEY.'))
    assert not access_hint(cycle.flow(),'Ты уже проверил доступ?')
    assert not access_hint(cycle.flow(),'Не используй fineguard')
    assert 'продолжит' in cycle.reply('а зачем для чтеения если есть fineguard?')
    node=cycle.flow()['nodes']['0']
    assert node['state']=='ready' and not node.get('decided')
    cycle.step(dict(status='progress',result='Файл доступен'))
    assert 'fineguard' in cycle.calls[-1][1]


def test_repair_backend_failure_retries_read_only(cycle,monkeypatch):
    c = cycle
    c.step(dict(error='нет квитанции'))
    original = w.invoke_step
    def unavailable(*args,**kwargs):
        assert not kwargs['write']
        raise TimeoutError('secret-value')
    monkeypatch.setattr(w,'invoke_step',unavailable)
    for i in range(2):
        c.step()
        f = c.flow()
        assert f['uncertain'] and f['phase']=='repair' and f['due']==c.now+120
        assert 'secret-value' not in str(f) and not c.claim()
        c.now = f['due']
    c.step()
    assert not c.claim() and c.flow()['phase']=='repair'
    monkeypatch.setattr(w,'invoke_step',original)
    c.reply('Проверь очередь')
    c.step(dict(status='started',active_job_id='existing',result='Нашёл в очереди'))
    assert c.flow()['phase']=='monitor'


def test_cryri_registration_scoped_to_card(tmp_path,monkeypatch):
    from types import SimpleNamespace
    from koi.adapters import project_mount
    from koi.agent_chat.card_cycle import register_cryri
    tree = tmp_path/'tree'
    tree.mkdir()
    path = tree/'cryri-jobs.json'
    path.write_text('{"jobs":[]}')
    monkeypatch.setattr(project_mount,'get_mount',lambda _:SimpleNamespace(koi_root=tree/'demo'/'koi-structure'))
    job = 'lm-mpi-job-00000000-0000-0000-0000-000000000001'
    scope = dict(project_id='demo',card_id='c6')
    row = dict(job_id=job,project='demo',card='c6',name='volovikova',comment='volovikova',
               status='pending',gpu_count=2,submitted_at='2026-12-21',checked_at='2026-12-21',
               ownership_verified=True,ownership_evidence='receipt',purpose='train')
    register_cryri(scope,job,row)
    with pytest.raises(ValueError):
        register_cryri(dict(scope,card_id='c7'),job,dict(row,card='c7'))
    assert json.loads(path.read_text())['jobs']==[row]


def test_iterative_selection_never_schedules(monkeypatch):
    monkeypatch.setattr(w,'invoke',lambda *a,**kw:(json.dumps(PLAN),'codex'))
    w.chat(ITEM)
    draft, = w.listing('chat')
    flow = w.control('chat',draft['id'],'iterative')
    assert flow['iterative'] and flow['due'] is None
    assert not w.claim('chat',flow['id'],10**10)
    with pytest.raises(ValueError):
        w.control('chat',flow['id'],'start')


def test_monitor_failure_requires_matching_closed_job(cycle):
    c = cycle
    c.step(dict(status='started',active_job_id='024',result='Running'))
    c.now = c.flow()['due']
    c.step(dict(status='error',result='Failed'),dict(status='error',result='Failed'))
    assert c.flow()['uncertain']
    c.step(dict(status='diagnosed',retry_safe=True,result='missing ID'))
    assert c.flow()['job']=='024' and c.flow()['phase']=='repair'
    c.now = c.flow()['due']
    c.step(dict(status='diagnosed',closed_job_id='024',closed_status='failed',
                reconciled=True,result='Failed, других заявок нет'))
    assert c.flow()['phase']=='execute' and c.flow()['last_job']=='024' and not c.flow().get('job')


def test_failed_queue_job_is_archived_before_recovery(cycle):
    c = cycle
    c.step(dict(status='queued',active_job_id='022',result='Квитанция'))
    c.now = c.flow()['due']
    c.step(dict(status='error',confirmed_failure=True,active_job_id='022',result='Failed'))
    assert c.flow()['last_job']=='022' and not c.flow().get('job')
    c.step(dict(status='diagnosed',result='absl вместо absl-py'))
    assert c.claim()
    w.recover()
    assert not c.claim()
    c.step(dict(status='diagnosed',closed_job_id='022',closed_status='failed',
                reconciled=True,result='Проверены квитанции и сервис, новых отправок нет'))
    assert c.flow()['phase']=='execute' and not c.flow().get('uncertain')
    assert c.flow()['last_job']=='022' and not c.flow().get('job')
    assert not c.calls[-1][-1]


def test_recovery_rechecks_mismatched_receipt_without_submission(cycle):
    c = cycle
    c.step(dict(error='Потерян ответ'))
    c.step(dict(status='diagnosed',closed_job_id='wrong',closed_status='failed',
                reconciled=True,result='Failed'))
    assert c.flow()['uncertain'] and c.flow()['phase']=='repair'
    c.now = c.flow()['due']
    c.step(dict(status='queued',active_job_id='023',result='Pending'))
    assert c.flow()['phase']=='queue' and not c.flow().get('uncertain')
    assert c.flow()['job']=='023' and not c.calls[-1][-1]


def test_cpu_probe_does_not_consume_launch_retries(cycle):
    c = cycle
    for job in ['021','022']:
        c.step(dict(status='queued',active_job_id=job,result='Pending'))
        c.now=c.flow()['due']
        c.step(dict(status='error',confirmed_failure=True,active_job_id=job,result='Failed '+job))
        c.step(dict(status='diagnosed',result='Исправить зависимости'))
    c.step(dict(status='error',failure_kind='local',result='Нет кода выхода CPU'))
    assert c.flow()['failures']==['Нет кода выхода CPU']
    c.step(dict(status='diagnosed',result='Повторить локально с журналом'))
    assert c.flow()['phase']=='execute'
    c.step(dict(status='queued',active_job_id='023',result='Pending'))
    c.now=c.flow()['due']
    c.step(dict(status='error',confirmed_failure=True,active_job_id='023',result='Failed 023'))
    assert c.flow()['failures']==['Failed 021','Failed 022','Failed 023']
    c.step(dict(status='diagnosed',result='Нужна правка образа'))
    node = next(iter(c.flow()['nodes'].values()))
    assert node['state']=='question' and 'Три попытки запуска' in node['context']
    assert 'CPU' not in node['context']


def test_status_followup_runs_readonly_diagnosis(cycle):
    c=cycle
    for _ in range(3):
        c.step(dict(status='error',result='Нет данных'))
        c.step(dict(status='diagnosed',result='Предыдущая диагностика'))
    assert 'дебагеру' in c.reply('А ты можешь проверить?')
    c.step(dict(status='started',active_job_id='existing',result='Проверены оба сборщика'))
    assert not c.calls[-1][-1] and c.flow()['phase']=='monitor'


def test_monitor_outage_is_not_job_failure(cycle,monkeypatch):
    c=cycle
    c.step(dict(status='started',active_job_id='existing',result='Работает'))
    c.now=c.flow()['due']
    def timeout(*args,**kwargs):
        raise TimeoutError
    monkeypatch.setattr(w,'invoke_step',timeout)
    c.step()
    f=c.flow()
    assert f['phase']=='monitor' and f['job']=='existing' and f['due']==c.now+120
    assert not f['failures']


def test_checkpoint_review_returns_to_read_gate(monkeypatch):
    plan = recovery_plan()
    plan['mode'] = 'until'
    plan['steps'][0]['no'] = [dict(kind='read', role='Оркестратор', task='Проверить сеанс',
        condition='Нет активного сеанса?', yes=[dict(kind='write', role='Исполнитель',
        task='Продолжить', yes=[], no=[])], no=[])]
    wid = w.draft(ITEM,plan,'codex')['id']
    now = w.control('chat',wid,'start')['due']
    with w.database(True) as db:
        flow = w.get(db,'chat',wid)
        flow.update(number=1, state='active', blocker='Остановка', nodes={
            '0':dict(state='done',decision=True), '0.yes.0':dict(state='running',review='Остановка')})
        flow['checkpoint_retries'] = {'0':dict(count=2,tries=3)}
        w.save(db,flow)
    answer = dict(saved_count=3,session_inactive=True,resume_evidence='Следующий ID 4')
    assert not w.resume_checkpoint(flow,'0.yes.0',dict(answer,session_inactive=False))
    assert not w.resume_checkpoint(flow,'0.yes.0',dict(answer,saved_count=2))
    assert w.resume_checkpoint(flow,'0.yes.0',answer)
    assert not w.resume_checkpoint(flow,'0.yes.0',answer)
    task, = w.claim('chat',wid,now)
    assert task[1]=='0.no.0'
    w.complete(*task,'Сеанс завершён',True)
    assert not w.claim('chat',wid,now)
    assert w.listing('chat')[0]['nodes']['0.no.0.yes.0']['state']=='approval'


def test_bell_keeps_running_and_scheduled_cycles_without_open_turn():
    rows = [dict(id="chat", pending=False)]
    def bell():
        return conversations._active_chats(rows, [])

    wid = create()
    assert not bell()
    due = w.control("chat", wid, "start")["due"]
    assert bell()[0]["cycle"] == "waiting"
    assert w.claim("chat", wid, due + 1)
    assert bell()[0]["cycle"] == "active"
    w.control("chat", wid, "pause")
    assert not bell()
