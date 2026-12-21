"""DesktopServer with the real web shell, queue and scheduler. Only the LLM is simulated."""
import json
import os
from pathlib import Path
from unittest.mock import patch
from playwright.async_api import async_playwright
import test_chat_conversations_e2e as desktop


def agent(prompt, **kwargs):
    if os.getenv('WF_TEST_CARD'):
        if 'Спроектируй минимальный граф' in prompt:
            assert not kwargs['allow_edits']
            return json.dumps(dict(goal='обучение GRPO',processes=[dict(kind=k,title=t,until='проверено') for k,t in zip(('work','submit','monitor','report'),('Подготовить данные и код','Отправить задачу и проверить очередь','Следить за обучением GRPO','Сверить метрики и обновить отчёт'))])), 'codex'
        if 'Разбери последнее message' in prompt:
            assert not kwargs['allow_edits']
            return json.dumps(dict(kind='interval',minutes=7,reply='Проверю через семь минут.')), 'codex'
        if os.getenv('WF_TEST_REPAIR_GROUPS'):
            if not kwargs['allow_edits']:
                return json.dumps(dict(status='diagnosed',result='Причина установлена')), 'codex'
            failure = next(agent.failures,None)
            if failure:
                return json.dumps(dict(status='error',failure_kind=failure,
                                       result='Ошибка отправки' if failure=='submit' else 'Нет кода выхода CPU')), 'codex'
        assert kwargs['allow_edits']
        if os.getenv('WF_TEST_CAPACITY'):
            return json.dumps(dict(status='capacity',submission_rejected=True,
                                   result='PROJECT_GPU_LIMIT_REACHED_ONLY_0_FREE')), 'codex'
        return json.dumps(dict(status='started',active_job_id='test-123',result='Запуск подтверждён',
            milestones=[dict(task='Проверить данные',evidence='Контрольные суммы совпали')])), 'codex'
    if os.getenv('WF_TEST_ANSWER'):
        if 'спроектируй цикл' in prompt:
            return json.dumps(dict(title='Проверка данных',minutes=20,steps=[
                dict(role='Исследователь',task='Сравнить результаты по группам')])), 'codex'
        if 'по неделям' in prompt:
            return json.dumps(dict(result='Сравнил по неделям',active_job_id='test-job')), 'codex'
        return json.dumps(dict(question='Выборка готова. Как сгруппировать результаты? После ответа проверю данные.',recommendation='По дням, чтобы видеть динамику.')), 'codex'
    if 'спроектируй цикл' in prompt and os.getenv('WF_TEST_WHILE'):
        return json.dumps(dict(title='Проверка данных',mode='while',guard='Остались непроверенные записи?',
                               steps=[dict(role='Исследователь',task='Проверить следующую партию записей')])), 'codex'
    if 'спроектируй цикл' in prompt:
        return json.dumps(dict(title='Мониторинг обучения', minutes=20, steps=[
            dict(role='Исследователь', task='Сравнить метрики с прошлой проверкой', condition='Есть аномалии?',
                 yes=[dict(role='Исследователь', kind='notify', task='Сообщить об аномалии')]),
            dict(role='Дебагер', task='Проверить журнал обучения', condition='Есть ошибки?',
                 yes=[dict(role='Дебагер', task='Найти решение', condition='Решение найдено?',
                           yes=[dict(role='Дебагер', task='Исправить ошибку', kind='write')])])])), 'codex'
    import time
    kwargs['on_event'](dict(type='item.started',item=dict(type='command_execution',command='hidden_command')))
    time.sleep(3 if 'Сравнить метрики' in prompt else 4)
    if os.getenv('WF_TEST_MISSING_ID') and 'Дебагер' in prompt:
        if 'независимую диагностику' in prompt:
            assert not kwargs['allow_edits']
            return json.dumps(dict(error='В карточке и журнале нет квитанции.',help='Пришлите ID запуска или ссылку на квитанцию.')), 'codex'
        return json.dumps(dict(error='Не найден ID запуска.')), 'codex'
    return json.dumps(dict(result='Метрики стабильны' if 'Исследователь' in prompt else 'Файл не найден. Предлагаю исправить путь в конфигурации.',
                           active_job_id='test-job',yes='Дебагер' in prompt)), 'codex'


async def smoke(url):
    agent.failures = iter(('submit','submit','local'))
    out = Path('.run/ui-screenshots/workflows')
    out.mkdir(parents=True,exist_ok=True)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page(locale='ru-RU',viewport={'width':1440,'height':900})
        page.set_default_timeout(12000)
        page.on('pageerror',lambda e: print(str(e)[:250]))
        await page.route('https://**/*',lambda route:route.abort())
        with patch('koi.agent_chat.workflows.run_agent', agent):
            try:
                if os.getenv('WF_TEST_CARD'):
                    from koi.adapters import card_reports, repository
                    fixture = repository.load_project('demo',sync_reports=False)
                    card_reports.write_report(fixture,'board','card','Проверка чатов',
                        '## 3. Подготовка\n- [ ] Проверить данные\n- [ ] Собрать данные\n')
                    await page.goto(url+'?desktop=1&project=demo&board=board&card=card',wait_until='networkidle')
                    await page.locator('[data-research-add-chat]:visible').click()
                    await page.locator('.agent-chat-input:visible').fill('можешь запустить цикл обучения - не забудь настроить логирование')
                    await page.locator('.agent-chat-send:visible').click()
                    choices = page.locator('.wf-choices:visible')
                    await choices.wait_for()
                    await page.locator('.agent-chat-log:visible strong').filter(has_text='Запускаем обучение в цикле').wait_for()
                    if not os.getenv('WF_TEST_REPAIR_GROUPS'):
                        for theme in ('light','dark'):
                            await page.evaluate('t=>document.documentElement.dataset.theme=t',theme)
                            await page.locator('.wf-preview:visible').screenshot(path=out/f'proposal-{theme}.png')
                        await page.set_viewport_size({'width':1440,'height':1500})
                        await page.locator('.wf-preview:visible').locator('..').screenshot(path=out/'proposal-chat.png')
                        await page.set_viewport_size({'width':1440,'height':900})
                    if os.getenv('WF_ITERATIVE'):
                        await choices.get_by_text('Действовать итеративно').click()
                        await choices.wait_for(state='detached')
                        assert 'только первый шаг' in await page.locator('.agent-chat-input:visible').input_value()
                        assert not await page.locator('.wf-chat-state:visible').count()
                        return
                    await page.locator('.wf-preview .btn:visible').click()
                    assert await page.locator('[data-timeout]').input_value() == '2'
                    rows=page.locator('.wf-processes .wf-node')
                    assert await rows.count()==4
                    assert '20 мин' in await rows.nth(1).inner_text()
                    assert '20 мин' in await rows.nth(2).inner_text()
                    await rows.nth(2).click()
                    assert 'Следить' in await page.locator('.wf-detail').inner_text()
                    await page.screenshot(path=out/'card-cycle.png')
                    with patch('koi.agent_chat.cli.code_checkout',return_value=dict(code_root=str(Path.cwd()),code_branch='main')):
                        await page.locator('[data-action=close]').click()
                        await choices.get_by_text('Запустить цикл').click()
                        await choices.wait_for(state='detached')
                        if os.getenv('WF_TEST_CAPACITY'):
                            await page.locator('.wf-chat-state:visible').filter(has_text='Жду свободные GPU').first.wait_for(timeout=20000)
                            assert await page.locator('#card-report-preview input[type=checkbox]:checked').count()==0
                            await page.screenshot(path=out/'capacity.png')
                            return
                        await page.locator('.agent-chat-log:visible').get_by_text('Выполнено 1 из 2',exact=False).first.wait_for(timeout=65000)
                        if os.getenv('WF_TEST_REPAIR_GROUPS'):
                            assert next(agent.failures,None) is None
                            assert 'Нет кода выхода CPU' in await page.locator('.agent-chat-log:visible').inner_text()
                            await page.screenshot(path=out/'repair-groups.png')
                            return
                        await page.locator('#card-report-preview input[type=checkbox]:checked').first.wait_for()
                        assert await page.locator('#card-report-preview input[type=checkbox]:checked').count()==1
                        await page.locator('.agent-chat-log:visible').get_by_text('Выполнено 1 из 2',exact=False).first.evaluate("el => el.scrollIntoView({block:'center'})")
                        await page.screenshot(path=out/'card-progress.png')
                        await page.locator('.agent-chat-input:visible').fill('Проверяй каждые 7 минут')
                        await page.locator('.agent-chat-send:visible').click()
                        await page.locator('.agent-chat-log:visible').get_by_text('Проверю через семь минут.',exact=False).first.wait_for(timeout=20000)
                    assert '[x] Проверить данные' in card_reports.read_report_indexed('demo','card')['content']
                    from koi.agent_chat import research
                    cid = await page.locator('.agent-chat-log:visible').get_attribute('data-conversation')
                    for i in range(4):
                        run = research.create_run(cid, f'aq-demo{i}', 'demo', 'Запрос')
                        agent_id = research.register(run,'Координатор',f'Вопрос {i+1}','codex')
                        research.update(agent_id,'completed',f'Ответ {i+1}')
                    coordinators = page.locator('.research-agent-strip:visible summary[aria-label^="Координатор:"]')
                    await coordinators.first.wait_for()
                    assert await coordinators.count()==1
                    await coordinators.first.click()
                    panel = page.locator('.research-agent-panel:visible')
                    await panel.get_by_text('Ответ 1',exact=False).first.wait_for()
                    await panel.get_by_text('Ответ 4',exact=False).first.wait_for()
                    await page.screenshot(path=out/'coordinator.png')
                    return
                await page.goto(url+'?desktop=1',wait_until='networkidle')
                assert await page.locator('html').get_attribute('data-app-variant')=='quick'
                await page.locator('[data-research-add-chat]').click()
                if os.getenv('WF_TEST_ANSWER'):
                    box = page.locator('#agent-chat-input')
                    send = page.locator('#btn-agent-chat-send')
                    await box.fill('Можешь поставить цикл выполнения данной карточки?')
                    await send.click()
                    await page.locator('#agent-chat-log strong').filter(has_text='будем действовать итеративно?').first.wait_for()
                    await page.screenshot(path=out/'first-question.png')
                    await page.locator('#agent-chat-log .wf-preview .btn').click()
                    timer = page.locator('[data-timeout]')
                    assert await timer.input_value() == '10'
                    await timer.fill('5')
                    async with page.expect_response(lambda r: r.url.endswith('/workflows/'+r.url.split('/')[-1]) and r.request.method=='POST') as response:
                        await timer.press('Tab')
                    assert (await (await response.value).json())['answer_minutes']==5
                    await page.locator('[data-action=start]').click()
                    await page.locator('.wf-dialog [data-clock]').filter(has_text=':').wait_for()
                    for theme in ['light','dark']:
                        await page.evaluate('t=>document.documentElement.dataset.theme=t',theme)
                        await page.screenshot(path=out/f'answer-{theme}.png')
                    await page.locator('[data-action=answer]').click()
                    assert await box.evaluate('el=>el===document.activeElement')
                    await page.locator('.wf-chat-state [data-clock]').filter(has_text=':').wait_for()
                    question = page.locator('#agent-chat-log .chat-markdown strong').filter(has_text='Как сгруппировать результаты?')
                    await question.wait_for()
                    assert await question.inner_text() == 'Как сгруппировать результаты?'
                    assert int(await question.evaluate('el=>getComputedStyle(el).fontWeight')) >= 600
                    await page.screenshot(path=out/'answer-chat.png')
                    await box.fill('по неделям')
                    await send.click()
                    await page.locator('#agent-chat-log').get_by_text('Сравнил по неделям',exact=False).first.wait_for(timeout=20000)
                    return
                if os.getenv('WF_TEST_WHILE'):
                    await page.locator('#agent-chat-input').fill('Пока есть непроверенные записи, проверяй их партиями')
                    await page.locator('#btn-agent-chat-send').click()
                    await page.locator('#agent-chat-log .wf-preview .btn').click()
                    await page.get_by_text('While · без задержки',exact=False).last.wait_for()
                    await page.screenshot(path=out/'while.png')
                    return
                await page.locator('#agent-chat-input').fill('А можем тогда переделать и перезапусть со всеми инструкциями из train\n\nнужно, чтобы ты сделал агентский цикл на основе скил run для этого перезапуска')
                await page.locator('#btn-agent-chat-send').click()
                preview = page.locator('#agent-chat-log .wf-preview .btn')
                await preview.wait_for()
                assert '10 → 30 → 60' in await preview.inner_text()
                await page.locator('#agent-chat-log strong').filter(has_text='будем действовать итеративно?').first.wait_for()
                await page.screenshot(path=out/'question.png')
                assert 'run-monitor' in await page.locator('#agent-chat-log').inner_text()
                from koi.agent_chat import research
                cid = await page.locator('#agent-chat-log').get_attribute('data-conversation')
                from koi.agent_chat import workflows as w
                old = w.draft(dict(conversation_id=cid,id='aq-old'),w.listing(cid)[0]['plan'],'codex')
                with w.database(True) as db:
                    old['plan']['title'] = 'Hero Factory · сбор демонстраций train-all'
                    old['plan']['summary'] = 'Следит за сбором данных и сообщает об ошибках.'
                    old['plan']['steps'][1]['yes'] = []
                    old.update(state='paused', due=1, first_started=1797582329, resumed_at=1797583907)
                    w.save(db,old)
                run = research.create_run(cid, 'aq-test', 'comparison', 'Проверка статусов')
                for state, role in [('completed','Координатор'),('cancelled','Исполнитель'),('waiting','Дебагер'),('running','Исследователь')]:
                    uid = research.register(run, role, 'Проверка', 'codex')
                    research.update(uid, state, 'Проверка статуса')
                strip = page.locator('#agent-chat-panel .research-agent-strip')
                inactive = strip.locator('details[data-status=completed] svg').first
                await inactive.wait_for()
                assert await inactive.evaluate('el => getComputedStyle(el).filter') == 'grayscale(1)'
                assert await strip.locator('details').first.get_attribute('data-status') == 'running'
                await page.mouse.move(900,400)
                await page.screenshot(path=out/'agents.png')
                await strip.locator('details[data-status=completed] summary').click()
                await page.locator('#agent-chat-panel .research-agent-panel').get_by_text('Проверка статуса').wait_for()
                await strip.locator('.research-agent-all').click()
                await preview.click()
                assert not await page.locator('[data-list=flows]').count()
                await page.locator('[data-action=start]').click()
                await page.locator('.wf-dialog .wf-pulse').wait_for()
                assert await page.locator('.wf-dialog .wf-pulse i').first.evaluate('el => el.getAnimations().length === 1')
                assert not await page.locator('.wf-dialog footer, [data-action=stop]').count()
                await page.screenshot(path=out/'running.png')
                await page.locator('[data-action=close]').click()
                indicator = page.locator('#agent-chat-form .wf-trigger')
                line = page.locator('#agent-chat-controls .wf-chat-state')
                assert await indicator.evaluate("e => getComputedStyle(e,'::after').animationName") == 'wf-beacon'
                assert await line.locator('.wf-pulse i').first.evaluate('e => e.getAnimations().length === 1')
                assert 'Цикл запущен' in await preview.inner_text()
                assert 'Агенты работают' in await line.inner_text()
                await page.screenshot(path=out/'active-chat.png')
                await page.emulate_media(reduced_motion='reduce')
                assert await indicator.evaluate("e => getComputedStyle(e,'::after').animationName") == 'none'
                await page.emulate_media(reduced_motion='no-preference')
                await strip.locator('summary[aria-label="Дебагер: Работает"]').click()
                await page.locator('#agent-chat-panel .research-agent-panel').get_by_text('Проверить журнал обучения').wait_for()
                await page.mouse.move(900,400)
                await page.locator('#agent-chat-panel .wf-agent-action').filter(has_text='Выполняю команду…').first.wait_for()
                assert await line.count() == 1
                assert 'hidden_command' not in await page.locator('body').inner_text()
                await page.screenshot(path=out/'debugger.png')
                await strip.locator('.research-agent-all').click()
                assert 'Началась проверка' in await page.locator('#agent-chat-log').inner_text()
                if os.getenv('WF_TEST_MISSING_ID'):
                    log = page.locator('#agent-chat-log')
                    await log.get_by_text('Дебагер выясняет причину', exact=False).first.wait_for()
                    await log.get_by_text('Пришлите ID запуска',exact=False).first.wait_for()
                    await page.locator('#agent-chat-controls .wf-chat-state').get_by_text('Ожидаю ответа в чате',exact=False).wait_for()
                    await log.evaluate('el=>el.scrollTop=el.scrollHeight')
                    await page.screenshot(path=out/'failure.png')
                    return
                await line.get_by_text('Дебагер проверяет задачу').wait_for()
                await line.click()
                await page.locator('.wf-dialog [role=status]').filter(has_text='Дебагер проверяет задачу').wait_for()
                await page.locator('[data-action=approve]').wait_for()
                assert not await page.locator('.wf-dialog .wf-pulse').count()
                await page.screenshot(path=out/'graph.png')
                await page.locator('[data-action=close]').click()
                await page.locator('#agent-chat-controls [data-decision=approve]').wait_for()
                await page.screenshot(path=out/'decision.png')
                await page.locator('#agent-chat-controls [data-decision=reject]').click()
                await page.locator('#agent-chat-controls .wf-requests').wait_for(state='detached')
                await line.get_by_text('Следующий запуск', exact=False).wait_for()
                assert await indicator.evaluate("e => getComputedStyle(e,'::after').animationName") == 'none'
                await indicator.click()
                await page.locator('[data-action=pause]').click()
                await page.locator('[data-action=resume]:enabled').wait_for()
                await line.get_by_text('На паузе').wait_for()
                assert await strip.locator('details').count() == 4
                assert await line.count() == 1
                assert not await page.locator('.wf-dialog .wf-pulse, #agent-chat-controls .wf-pulse').count()
                assert await indicator.evaluate("e => getComputedStyle(e,'::after').animationName") == 'none'
                await page.locator('[data-action=close]').click()
                await page.locator('#agent-chat-input').fill('Перезапусти цикл')
                await page.locator('#btn-agent-chat-send').click()
                await page.locator('#agent-chat-log').get_by_text('возобновлён по прежней схеме', exact=False).first.wait_for()
                other, chosen = w.listing(cid)
                assert other['id']==old['id'] and chosen['state'] in ('waiting','active') and other['state']=='replaced'
                await page.screenshot(path=out/'resumed.png')
                await page.locator('#agent-chat-form .wf-trigger').click()
                await page.set_viewport_size({'width':390,'height':800})
                await page.screenshot(path=out/'narrow.png')
                await page.locator('[data-action=edit]').click()
                assert 'Измени цикл' in await page.locator('#agent-chat-input').input_value()
            except Exception:
                await page.screenshot(path=out/'error.png')
                raise
            finally:
                await browser.close()


if __name__ == '__main__':
    with patch.object(desktop,'smoke',smoke):
        desktop.check()
