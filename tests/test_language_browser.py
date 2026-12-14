"""Browser regression for localization. Uses local assets and no project data."""
from pathlib import Path
from urllib.parse import urlparse
import re

from playwright.sync_api import sync_playwright


def test_language_switch():
    web = Path(__file__).resolve().parents[1] / 'web'

    def serve(route):
        request = urlparse(route.request.url)
        if request.hostname != 'language.test':
            return route.abort()
        path = web / (request.path.lstrip('/') or 'index.html')
        if path.name == 'index.html':
            # Isolate the real shell from the project API and agent workers.
            html = re.sub(r'<script type="module".*?</script>', '', path.read_text(), flags=re.S)
            return route.fulfill(content_type='text/html', body=html)
        if path.is_file():
            return route.fulfill(path=path)
        return route.abort()

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for locale, expected in [('ru-RU', 'ru'), ('en-US', 'en'), ('de-DE', 'en')]:
            page = browser.new_page(locale=locale, color_scheme='dark')
            page.route('**/*', serve)
            page.add_init_script("localStorage.setItem('koi-theme','dark')")
            page.goto('http://language.test/')
            root = page.locator('html')
            assert root.get_attribute('lang') == expected
            assert root.get_attribute('data-theme') == 'light'
            assert page.locator('#btn-theme').count() == 0
            page.evaluate('''document.body.insertAdjacentHTML('beforeend',
                '<output class="desktop-onboarding__path" data-empty>Папка не выбрана</output>' +
                '<span class="col-empty">Перетащите сюда</span>')''')
            assert page.locator('.desktop-onboarding__path[data-empty]').text_content() == (
                'Folder not selected' if expected == 'en' else 'Папка не выбрана')
            draft = page.locator('#agent-chat-input')
            draft.evaluate("node => node.value = 'Удалить'")
            for language in ['ru', 'en', 'ru' if expected == 'en' else 'en']:
                page.locator(f'.language-switch [lang={language}]').click()
                assert root.get_attribute('lang') == language
                assert page.locator('.col-empty').last.text_content() == (
                    'Drag it over here' if language == 'en' else 'Перетащите сюда')
                assert draft.input_value() == 'Удалить'
                assert page.locator('#btn-agent-chat').get_attribute('aria-label') == (
                    'Open chat' if language == 'en' else 'Открыть чат')
            page.reload()
            assert root.get_attribute('lang') != expected
            page.close()
        browser.close()
