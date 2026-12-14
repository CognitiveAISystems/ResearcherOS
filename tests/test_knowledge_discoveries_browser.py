"""Discoveries stay highlighted for one visit to the project's knowledge area."""
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    rows = [
        dict(id='old', question='Как выбирали метрику?', narrative='Сравнили три варианта.'),
        dict(id='a', question='Как размер выборки влияет на точность?', narrative='После тысячи примеров точность стабилизировалась.'),
        dict(id='b', question='Что изменилось после обучения?', narrative='Агент стал реже повторять ошибки.'),
    ]
    items = [dict(key=r['id'], project_id='demo', question_id=r['id'], question=r['question'], answer=r['narrative']) for r in rows[1:]]
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale='ru', viewport={'width': 1280, 'height': 800})
        await page.route('https://**/*', lambda route: route.abort())
        await page.route('**/sync/rq-discoveries', lambda route: route.fulfill(json={'discoveries': items}))
        await page.route('**/sync/rq-discoveries/**', lambda route: route.fulfill(json={'items': items}))
        await page.route('**/demo/knowledge/summary', lambda route: route.fulfill(json={'project_id': 'demo', 'findings': rows}))
        await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
        button = page.locator('#btn-knowledge')
        dot = page.locator('#btn-knowledge.has-discoveries')
        await expect(dot).to_be_visible()
        await expect(page.locator('.rq-discovery-toast')).to_be_visible()
        await expect(page.locator('.rq-discovery-toast')).to_contain_text('Новые открытия · 2')
        await page.locator('.rq-discovery-toast__close').click()
        await expect(dot).to_be_visible()
        await page.reload(wait_until='networkidle')
        await expect(dot).to_be_visible()
        method = page.locator('.node-wrap[data-project-id="demo"][data-node-id="method"]')
        await method.locator('.map-node').click(timeout=4000)
        await method.locator('.method-kanban-enter').click(timeout=4000)
        board = page.locator('#kanban-modal')
        await expect(board).to_be_visible()
        handle = board.locator('.card-drag-handle')
        for column in ('done', 'running'):
            target = board.locator(f'.kanban-col[data-col="{column}"] .kanban-col-body')
            source = handle if column == 'done' else board.locator('.kanban-card')
            async with page.expect_request(lambda req: req.method == 'PATCH' and req.url.endswith('/cards/card')) as patch:
                await source.drag_to(target, timeout=4000)
            assert (await patch.value).post_data_json == {'column_id': column}
            await expect(target.locator('.kanban-card')).to_have_count(1)
        await button.click(timeout=4000)
        await expect(board).to_be_hidden()
        cards = page.locator('.knowledge-finding')
        await expect(cards.locator('h4')).to_have_text([r['question'] for r in rows[1:] + rows[:1]])
        await expect(page.locator('.knowledge-finding.is-new')).to_have_count(2)
        await page.evaluate("document.documentElement.dataset.theme='dark'")
        await page.locator('a[href="#mindmap-viewport"]').click()
        await expect(dot).to_have_count(0)
        await button.click()
        await expect(cards.locator('h4')).to_have_text([r['question'] for r in rows])
        await expect(page.locator('.knowledge-finding.is-new')).to_have_count(0)
        await page.locator('a[href="#mindmap-viewport"]').click()
        items.append(dict(key='old', project_id='demo', question_id='old', question=rows[0]['question']))
        await page.locator('.rq-discovery-toast__open').click(timeout=9000)
        await expect(page.locator('.knowledge-finding.is-new h4')).to_have_text(rows[0]['question'])
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
