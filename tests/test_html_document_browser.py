"""HTML uploads use the same reader as Markdown."""
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.adapters.pages import create_page

    create_page("demo", "Legacy report")
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1440, 'height': 900})
        page.on("pageerror", lambda e: print(e))
        await page.route('https://**/*', lambda route: route.abort())
        await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
        await page.screenshot(path='/tmp/ros-tree.png')
        await page.locator('#btn-knowledge').click()
        modal = page.locator('#knowledge-modal')
        await modal.locator('.knowledge-add').click()
        await modal.locator('input[type=file]').set_input_files(
            dict(name='Results.html', mimeType='text/html', buffer=b'<h1>Results</h1><p>Experiment 1</p>'))
        frame = page.frame_locator('#document-blocks iframe')
        await expect(frame.locator('p')).to_have_text('Experiment 1')
        await page.screenshot(path='/tmp/ros-html.png')
        await page.locator('#document-close').click()
        await modal.locator('[data-knowledge-path="knowledge/Results.html"]').click()
        await expect(frame.locator('p')).to_have_text('Experiment 1')
        await page.locator('#document-close').click()
        await modal.get_by_text('Legacy report', exact=True).click()
        await expect(frame.locator('body')).to_contain_text('Legacy report')
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
