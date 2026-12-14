"""Run directly. Hold the turn open until intermediate changes reach the browser."""
import os
from pathlib import Path

from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.adapters import agent_chat_queue as queue
    from koi.agent_chat import conversations
    from koi.core.models import EdgeType, NodeType
    from koi.projects import commands, reports

    doc = Path(os.environ['KOI_WORKSPACE']) / 'demo/koi-structure/knowledge/notes.md'
    doc.parent.mkdir(exist_ok=True)
    doc.write_text('# Наблюдения')
    paper = doc.parent.parent / 'paper'
    paper.mkdir(exist_ok=True)
    (paper / 'paper.json').write_text('{"title":"Статья"}')
    (paper / 'main.tex').write_text('Начало статьи')
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale='ru-RU', viewport={'width': 1440, 'height': 900})
        page.set_default_timeout(8000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('console', lambda msg: print(msg.text) if 'Agent update:' in msg.text else None)
        await page.route('https://**/*', lambda route: route.abort())
        await page.goto(url + '?desktop=1&project=demo', wait_until='load')
        item = queue.enqueue_question('demo', 'Проверь дерево')
        queue.mark_processing(item['id'])
        status = page.locator('#agent-edit-status')
        await expect(status).to_be_visible()
        await expect(page.locator('.node-wrap[data-project-id="demo"] .canvas-node-plus')).to_have_count(0)
        from koi.agent_chat import research
        run = research.create_run('chat-demo', item['id'], 'demo', 'Метод')
        parent = research.register(run, 'Координатор', 'Метод', 'codex')
        research.register(run, 'Критик', 'Проверь\n{"new_node":{"parent_id":"p","node_type":"method","title":"Синтетические данные"},"new_card":{"title":"Первое сравнение"}}',
                          'codex', parent_id=parent, allow_edits=False)
        draft = page.locator('.review-draft')
        await expect(draft).to_contain_text('Первое сравнение')
        await expect(draft.locator('.map-node')).to_be_disabled()
        await page.screenshot(path=str(fixture.ROOT / '.run/review-draft.png'))
        project = commands.create_node('demo', commands.CreateNodeCommand('p', NodeType.METHOD, 'Синтетические данные', edge_type=EdgeType.HYPOTHESIS, edge_label='Недостаток данных'))
        node = next(n for n in project.nodes if n.title == 'Синтетические данные')
        method = page.locator(f'.node-wrap[data-node-id="{node.id}"]')
        await expect(method).to_be_visible()
        await expect(draft).to_have_count(0)
        await page.screenshot(path=str(fixture.ROOT / '.run/live-map.png'))
        await method.locator('.map-node').click()
        await method.locator('.method-kanban-enter').click()
        await expect(page.locator('#kanban-board')).to_be_visible()
        board = next(b for b in project.boards if b.owner_node_id == node.id)
        project = commands.create_card('demo', board.id, commands.CreateCardCommand('backlog', 'Первый вариант'))
        card = next(b for b in project.boards if b.id == board.id).cards[0]
        row = page.locator(f'#kanban-board [data-card-id="{card.id}"]')
        await expect(row).to_contain_text('Первый вариант')
        await expect(row.locator('.card-delete')).to_be_disabled()
        commands.update_card('demo', board.id, card.id, commands.UpdateCardCommand(title='Второй вариант'))
        await expect(row).to_contain_text('Второй вариант')
        response = await page.request.patch(url + f'api/projects/demo/boards/{board.id}/cards/{card.id}', data={'title': 'Конфликт'})
        assert response.status == 409, response.status
        await page.screenshot(path=str(fixture.ROOT / '.run/live-board.png'))
        await row.locator('.card-expand-report').click()
        await expect(page.locator('#card-report-save')).to_be_disabled()
        await expect(page.locator('#report-edit-note')).to_be_visible()
        for text in ['Промежуточный текст', 'Готовый текст']:
            reports.write_card_report('demo', board.id, card.id, '# ' + text)
            await expect(page.locator('#card-report-preview')).to_contain_text(text)
        await page.screenshot(path=str(fixture.ROOT / '.run/live-report.png'))
        queue.submit_answer(item['id'], 'Готово')
        await expect(status).to_be_hidden()
        await expect(page.locator('#card-report-save')).to_be_enabled()
        await expect(row.locator('.card-delete')).to_be_enabled()
        scoped = queue.enqueue_question('demo', 'Обнови отчёт', board_id=board.id, card_id=card.id)
        queue.mark_processing(scoped['id'])
        await expect(page.locator('#card-report-save')).to_be_disabled()
        await expect(page.locator('#kanban-board .col-add-btn').first).to_be_enabled()
        await expect(page.locator('.node-wrap[data-project-id="demo"] .canvas-node-plus').first).to_be_attached()
        queue.submit_answer(scoped['id'], 'Остановлено', answer_kind='warning')
        await expect(page.locator('#card-report-save')).to_be_enabled()
        await page.locator('#card-report-modal .modal-close').first.click()
        await page.locator('#kanban-modal .modal-close').click()
        await page.locator('#btn-knowledge').click()
        await page.locator('[data-knowledge-path="knowledge/notes.md"]').click()
        await expect(page.locator('#document-blocks')).to_contain_text('Наблюдения')
        chat = conversations.create('demo', kind='knowledge', document_path='knowledge/notes.md')
        note = queue.enqueue_question('demo', 'Исправь текст', conversation_id=chat['id'])
        queue.mark_processing(note['id'])
        await expect(page.locator('#document-title')).not_to_be_editable()
        doc.write_text('# Новые данные')
        await expect(page.locator('#document-blocks')).to_contain_text('Новые данные')
        queue.submit_answer(note['id'], 'Готово')
        await expect(page.locator('#document-title')).to_be_editable()
        await page.locator('#btn-related-work').click()
        library = page.frame_locator('#literature-workspace')
        toggle = library.locator('#literature-select-all')
        await expect(toggle).to_be_attached()
        chat = conversations.create('demo', kind='literature_chat')
        review = queue.enqueue_question('demo', 'Собери источники', conversation_id=chat['id'])
        queue.mark_processing(review['id'])
        await expect(toggle).to_have_js_property('inert', True)
        papers = doc.parent.parent / 'literature/selection.json'
        papers.parent.mkdir(exist_ok=True)
        papers.write_text('{"papers":[{"title":"Новый источник","url":"https://example.org/paper"}]}')
        await expect(library.locator('#literature-results')).to_contain_text('Новый источник')
        queue.submit_answer(review['id'], 'Готово')
        await expect(toggle).to_have_js_property('inert', False)
        await page.locator('#btn-paper').click()
        tex = page.locator('#paper-tex-input')
        await expect(tex).to_have_value('Начало статьи')
        chat = conversations.create('demo', kind='paper', paper_slug='default')
        draft = queue.enqueue_question('demo', 'Обнови статью', conversation_id=chat['id'])
        queue.mark_processing(draft['id'])
        await expect(tex).not_to_be_editable()
        (paper / 'main.tex').write_text('Новая версия')
        preview = page.locator('#paper-proposal-preview')
        await expect(preview).to_be_visible(timeout=8000)
        await expect(preview).to_contain_text('Нов')
        accept = page.locator('#paper-proposal-accept-all')
        await expect(accept).to_be_disabled()
        queue.submit_answer(draft['id'], 'Готово')
        await expect(accept).to_be_enabled()
        await accept.click()
        await expect(tex).to_have_value('Новая версия')
        await expect(tex).to_be_editable()
        assert not errors, errors
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
