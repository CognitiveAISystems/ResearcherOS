"""Opening and closing a review filters the list by its durable scope."""
import asyncio
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    from koi.adapters import agent_chat_queue as queue

    chat = conversations.create('demo', title='Обсуждение архитектур', program_id='agents')
    overview = conversations.create('demo', kind='literature_chat', title='Обсуждение литературы')
    review = conversations.create('demo', kind='literature_chat', review_id='architecture', title='Разбор обзора')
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
            page = await browser.new_page(locale='ru-RU', viewport={'width': width, 'height': height})
            await page.route('https://fonts.**/*', lambda route: route.abort())
            await page.route('**/projects/demo/literature', lambda r: r.fulfill(json={'runs': [run]}))
            await page.route('**/projects/demo/literature/architecture', lambda r: r.fulfill(json=run))
            loading, release = asyncio.Event(), asyncio.Event()
            async def hold_literature(route):
                loading.set()
                await release.wait()
                await route.continue_()
            await page.route("**/literature.html?**", hold_literature)
            requests = []
            page.on('request', lambda r: requests.append(r.url))
            await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
            await page.get_by_role('navigation', name='Научные программы').get_by_role('button', name='Исследования агентов').click()
            await page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]').click()
            draft = page.locator('#agent-chat-input')
            await expect(page.locator('#agent-chat-log')).to_contain_text(answer)
            await draft.fill('Сравнить модели в этих статьях')
            panel = page.locator("#agent-chat-panel")
            if width > 700:
                await panel.locator(".main-chat-resize").press("ArrowLeft")
            panel_width = (await panel.bounding_box())["width"]
            await page.locator('#btn-related-work').click()
            await asyncio.wait_for(loading.wait(), 5)
            await expect(draft).to_be_hidden()
            await page.locator('.conversation-rail .program-folder[data-program-id="agents"]').click()
            await expect(page.locator('#agent-chat-conversations')).to_be_visible()
            release.set()
            assert abs((await panel.bounding_box())["width"] - panel_width) < 2
            reader = page.frame_locator('#literature-workspace')
            history = reader.get_by_role('button', name='Открыть обзор:', exact=False)
            query = reader.locator('#literature-query')
            await query.fill('Архитектуры языковых моделей')
            await history.click()
            await expect(reader.locator('#rw-workspace')).to_have_js_property('inert', True)
            await expect(reader.locator('#rw-report-layer > .modal-backdrop')).to_be_visible()
            await expect(reader.get_by_role('heading', name=run['question'])).to_be_visible()
            await expect(page.locator('#agent-chat-conversations')).to_be_visible()
            entries = page.locator('.research-chat-entries')
            await expect(entries.locator(f'[data-conversation="{review["id"]}"]')).to_have_count(1)
            await expect(entries.locator(f'[data-conversation="{overview["id"]}"]')).to_have_count(0)
            await expect(entries.locator(f'[data-conversation="{chat["id"]}"]')).to_have_count(0)
            await reader.get_by_role('button', name='Закрыть отчёт').click()
            await expect(query).to_have_value('Архитектуры языковых моделей')
            await expect(entries.locator(f'[data-conversation="{overview["id"]}"]')).to_have_count(1)
            await expect(entries.locator(f'[data-conversation="{review["id"]}"]')).to_have_count(1)
            await page.locator("#workspace-chat-fold").click()
            await page.get_by_role("link", name="Деревья").click()
            await page.locator('#btn-related-work').click()
            await expect(page.locator("#workspace-chat-fold")).to_have_attribute("aria-expanded", "false")
            assert not any('archived-agent' in request for request in requests)
            await page.close()
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
