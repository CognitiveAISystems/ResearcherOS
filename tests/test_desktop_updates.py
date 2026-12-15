"""Desktop settings with a simulated Electron bridge and isolated research data."""
from pathlib import Path
from playwright.async_api import async_playwright
import test_chat_conversations_e2e as fixture


async def smoke(url):
    output = Path('.run/ui-screenshots')
    output.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale='ru-RU', viewport={'width': 1100, 'height': 720})
        page.set_default_timeout(6000)
        await page.route('https://**/*', lambda route: route.abort())
        await page.add_init_script("""window.actions = [];
            window.researchOSDesktop = {
              version: '0.3.839', loadCanvas: () => null, saveCanvas: () => true,
              update: async action => {
                actions.push(action);
                if (action === 'check') return { version: '0.4.0', notes: 'Исправлен запуск OpenCode.' };
                return { version: '0.4.0', name: 'ResearcherOS-0.4.0-arm64.dmg', platform: 'darwin' };
              }
            }""")
        await page.goto(url + '?desktop=1', wait_until='networkidle')
        await page.locator('#btn-app-variant').click()
        dialog = page.locator('#app-variant-dialog')
        await dialog.locator('.settings-program').first.wait_for()
        await dialog.screenshot(path=output / 'updates-check.png')
        await dialog.get_by_text('Проверить обновления', exact=True).click()
        await dialog.get_by_text('Что нового', exact=True).click()
        assert await dialog.get_by_text('Исправлен запуск OpenCode.').is_visible()
        await dialog.screenshot(path=output / 'updates-available.png')
        await dialog.get_by_text('Скачать обновление', exact=True).click()
        await dialog.get_by_text('Показать в папке').wait_for()
        await page.set_viewport_size({'width': 900, 'height': 600})
        await dialog.screenshot(path=output / 'updates-ready.png')
        assert await page.evaluate('actions') == ['check', 'download']
        await dialog.get_by_text('Показать в папке').click()
        await dialog.get_by_text('Закрыть ResearcherOS').click()
        assert await page.evaluate('actions') == ['check', 'download', 'show', 'quit']
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
