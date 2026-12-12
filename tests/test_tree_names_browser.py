"""Exercise local tree names against a temporary desktop workspace."""
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1360, 'height': 820})
        page.on('pageerror', lambda error: print(error))
        page.set_default_timeout(5000)
        await page.route('https://**/*', lambda route: route.abort())
        await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
        path = page.locator('.tree-context__name')
        await expect(path).to_have_text('дерево 2')
        await page.locator('.tree-context__program').click()
        frame = page.locator('.lab-project-frame[data-project-id="demo"] .lab-project-frame__label')
        await frame.dblclick()
        editor = page.get_by_role('textbox', name='Имя дерева')
        await editor.fill('Планирование')
        await editor.press('Enter')
        await expect(path).to_have_text('Планирование')
        await expect(frame).to_have_text('Исследования агентов · Планирование')
        await page.locator('html').evaluate("el => el.dataset.theme = 'dark'")
        await page.reload(wait_until='networkidle')
        await expect(path).to_have_text('Планирование')
        await path.dblclick()
        await editor.fill('Отмена')
        await editor.press('Escape')
        await expect(path).to_have_text('Планирование')
        await path.dblclick()
        await editor.fill('')
        await editor.press('Enter')
        await expect(path).to_have_text('дерево 2')
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
