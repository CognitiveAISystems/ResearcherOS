from pathlib import Path
from playwright.sync_api import sync_playwright


def test_wizard_collects_four_answers_and_preserves_cancelled_draft():
    root = Path(__file__).resolve().parents[1]
    chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        def serve(route):
            path = route.request.url.rsplit('/', 1)[-1]
            if path == 'tree-wizard.js':
                route.fulfill(content_type='text/javascript', body=(root/'web'/path).read_text(encoding='utf-8'))
            else:
                route.fulfill(content_type='text/html', body='<main></main>')
        page.route('http://wizard.test/**', serve)
        page.goto('http://wizard.test/')
        page.evaluate("""async () => {
          window.calls = []; window.confirm = () => false;
          const {openTreeWizard} = await import('./tree-wizard.js');
          openTreeWizard('Demo', async values => calls.push(values));
        }""")
        field = page.locator('#tree-wizard-input')
        field.fill('Тема'); field.press('Enter')
        page.locator('.tree-wizard [data-close]').first.click()
        assert page.locator('.tree-wizard').is_visible()
        assert page.evaluate('calls.length') == 0
        preview = page.locator('.tree-wizard__preview')
        plane = page.locator('.tree-wizard__plane')
        before = plane.evaluate('e => e.style.transform')
        preview.dispatch_event('wheel', {"deltaY":-100})
        assert plane.evaluate('e => e.style.transform') != before
        for answer in ['Проблема', 'Причина', 'Доказательство']:
            field.fill(answer); field.press('Enter')
        assert page.locator('.tree-wizard__card.is-pending').count() == 0
        page.locator('.tree-wizard [data-create]').click()
        assert page.evaluate('calls') == [['Тема', 'Проблема', 'Причина', 'Доказательство']]
        page.wait_for_function("!document.querySelector('.tree-wizard')")
        assert page.locator('.tree-wizard').count() == 0
        browser.close()
