"""The sidebar folder opens conversations for the visible knowledge workspace."""
import os
from pathlib import Path

from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations

    docs = Path(os.environ['KOI_WORKSPACE']) / 'demo/koi-structure/knowledge'
    docs.mkdir(exist_ok=True)
    (docs / 'protocol.md').write_text('# Протокол\n\nУсловия проверки.')
    project_chat = conversations.create('demo', kind='knowledge', title='Вопрос по базе')
    doc_chat = conversations.create('demo', kind='knowledge', document_path='knowledge/protocol.md',
                                    title='Вопрос по протоколу')
    tree_chat = conversations.create('demo', title='Вопрос по дереву')

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1440, 'height': 900})
        await page.route('https://**/*', lambda route: route.abort())
        await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
        if await page.locator('html').get_attribute('data-app-variant') != 'quick':
            await page.locator('#btn-app-variant').click()
            await page.locator('input[value=quick]').check()
            await page.locator('#app-variant-dialog button[type=submit]').click()
        folder = page.locator('.conversation-rail .program-folder[data-program-id=agents]')
        sidebar = page.locator('#agent-chat-conversations')
        trees = page.locator('a[href="#mindmap-viewport"]')
        knowledge_button = page.locator('#btn-knowledge')
        await expect(sidebar).to_be_visible()
        await knowledge_button.click()
        await expect(sidebar).to_be_hidden()
        await expect(page.locator('#workspace-chat-fold')).to_be_hidden()
        await folder.press('Enter')
        await expect(sidebar).to_be_visible()
        await trees.click()
        await page.locator('#workspace-chat-fold').click()
        await knowledge_button.click()
        await expect(sidebar).to_be_visible()
        await trees.click()
        await expect(sidebar).to_be_hidden()
        await page.reload(wait_until='networkidle')
        await expect(sidebar).to_be_hidden()
        await knowledge_button.click()
        await expect(sidebar).to_be_visible()
        knowledge = page.locator('#knowledge-modal')
        await expect(knowledge).to_be_visible()
        await folder.click()
        entries = page.locator('.research-chat-entries')
        def entry(chat):
            return entries.locator(f'[data-conversation="{chat["id"]}"]')

        await expect(entry(project_chat)).to_be_visible()
        await expect(entry(doc_chat)).to_be_visible()
        await expect(entry(tree_chat)).to_have_count(0)
        await expect(knowledge).to_be_visible()

        await knowledge.locator('[data-knowledge-path="knowledge/protocol.md"]').click()
        editor = page.locator('#knowledge-document-page')
        await expect(editor).to_be_visible()
        await folder.press('Enter')
        await expect(entry(doc_chat)).to_be_visible()
        await expect(entry(project_chat)).to_have_count(0)
        await expect(entry(tree_chat)).to_have_count(0)
        await expect(editor).to_be_visible()
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
