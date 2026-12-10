"""Opening and closing a saved literature report keeps the current conversation."""
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    from koi.adapters import agent_chat_queue as queue

    chat = conversations.create('demo', title='Обсуждение архитектур', program_id='agents')
    turn = queue.enqueue_question('demo', 'Какие модели сравниваем?', conversation_id=chat['id'])
    answer = 'Посмотрим, какие статьи используют декодер и где сравнивают архитектуры.'
    queue.submit_answer(turn['id'], answer)
    run = {
        'run_id': 'architecture', 'status': 'ready', 'conversation_id': 'archived-agent',
        'question': 'Какие архитектуры языковых моделей используют в этих работах?',
        'report_markdown': 'В выборке представлены три семейства архитектур.',
        'related_work_markdown': 'В большинстве работ используют декодер. Две статьи сравнивают его с моделями T5.',
        'clusters': [
            {'key': 'decoder', 'label': 'Декодеры', 'paper_titles': ['A', 'B', 'C']},
            {'key': 't5', 'label': 'Энкодер и декодер', 'paper_titles': ['A', 'D']},
            {'key': 'hybrid', 'label': 'Гибридные модели', 'paper_titles': ['E']},
        ],
        'count': 5,
    }
    out = fixture.ROOT / '.run/ui-screenshots/literature-chat'
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width, height in [(1440, 900), (390, 844)]:
            page = await browser.new_page(viewport={'width': width, 'height': height})
            await page.route('https://fonts.**/*', lambda route: route.abort())
            await page.route('**/projects/demo/literature', lambda r: r.fulfill(json={'runs': [run]}))
            await page.route('**/projects/demo/literature/architecture', lambda r: r.fulfill(json=run))
            requests = []
            page.on('request', lambda r: requests.append(r.url))
            await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
            await page.get_by_role('navigation', name='Научные программы').get_by_role('button', name='Исследования агентов').click()
            await page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]').click()
            draft = page.locator('#agent-chat-input')
            await expect(page.locator('#agent-chat-log')).to_contain_text(answer)
            await draft.fill('Сравнить модели в этих статьях')
            await page.locator('#btn-related-work').click()
            reader = page.frame_locator('#literature-workspace')
            history = reader.get_by_role('button', name='Открыть обзор:', exact=False)
            query = reader.locator('#literature-query')
            await query.fill('Архитектуры языковых моделей')
            await history.click()
            await expect(reader.locator('#rw-workspace')).to_have_js_property('inert', True)
            await expect(reader.locator('#rw-report-layer > .modal-backdrop')).to_be_visible()
            await expect(reader.get_by_role('heading', name=run['question'])).to_be_visible()
            await expect(draft).to_be_visible()
            await expect(draft).to_have_value('Сравнить модели в этих статьях')
            await expect(page.locator('#agent-chat-log')).to_contain_text(answer)
            await page.mouse.move(0, 0)
            frame = await page.locator('#literature-workspace').bounding_box()
            panel = await page.locator('#agent-chat-panel').bounding_box()
            if width > 700:
                assert frame['x'] >= panel['x'] + panel['width'] - 1
            else:
                assert frame['width'] >= width - 1
                assert frame['height'] > 150
                assert frame['y'] + frame['height'] <= panel['y'] + 1
            for theme in ['light', 'dark']:
                await page.evaluate('t => document.documentElement.dataset.theme = t', theme)
                await expect(reader.locator('html')).to_have_attribute('data-theme', theme)
                await page.screenshot(path=str(out / f'{width}-{theme}.png'), animations='disabled')
            await reader.get_by_role('button', name='Закрыть отчёт').click()
            await expect(query).to_have_value('Архитектуры языковых моделей')
            await expect(reader.locator('#rw-workspace')).to_have_js_property('inert', False)
            await expect(history).to_be_focused()
            await expect(reader.locator("#rw-report-layer")).to_be_hidden()
            await expect(page.locator('#agent-chat-log')).to_contain_text(answer)
            await expect(draft).to_be_editable()
            await expect(draft).to_have_value('Сравнить модели в этих статьях')
            assert not any('archived-agent' in request for request in requests)
            await page.close()
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
