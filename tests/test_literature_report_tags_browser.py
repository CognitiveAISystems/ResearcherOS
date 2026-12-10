"""Report scopes switch without altering the set used for synthesis."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest
from playwright.sync_api import sync_playwright


@pytest.mark.parametrize("embedded", [False, True])
def test_report_tags_and_back_navigation(embedded):
    root = Path(__file__).resolve().parents[1]
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(root / 'web')))
    Thread(target=server.serve_forever, daemon=True).start()
    source = (root / 'web/literature.js').read_text().split('init().catch(')[0]
    source += '''window.reportTest = (run) => {
      latestPaperAnswerRun = run;
      activeReadingView = READING_VIEW_RESUME;
      bindLiteratureUiEvents();
      setWorkspaceSplit(true);
      renderClusterResults(run);
      renderLiteratureHistory([{...run, run_id: "demo-run", status: "ready"}]);
      document.getElementById("rw-related-pane").classList.remove("hidden");
    };'''
    run = {'question': 'Как методы учитывают ограничения?', 'papers': [], 'clusters': [
        {'key': 'a', 'label': 'Явные ограничения', 'answer': 'Ограничения заданы в оптимизации.', 'rationale': 'Общая целевая функция.'},
        {'key': 'b', 'label': 'Проверка результата', 'answer': 'Ограничения проверяются после генерации.'}],
        'report_markdown': '# Общий ответ\nСравнение всех подходов.'}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={'width': 1440, 'height': 1000})
            page.route('**/literature.js*', lambda route: route.fulfill(body=source, content_type='text/javascript'))
            page.route('**/api/**', lambda route: route.fulfill(json={}))
            page.goto(f'http://127.0.0.1:{server.server_port}/literature.html')
            host = page
            if embedded:
                page.set_content('<iframe src="literature.html?embedded" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')
                page = page.frames[-1]
            page.wait_for_function('!!window.reportTest')
            page.evaluate('(run) => window.reportTest(run)', run)
            nav = page.locator('#rw-cluster-nav')
            assert nav.locator('button').all_text_contents() == ['Общий обзор', '1. Явные ограничения', '2. Проверка результата']
            assert nav.locator('input').count() == 0
            assert page.evaluate("""() => {
              const diagram = document.getElementById('rw-cluster-venn-slot');
              const related = document.getElementById('rw-related-pane');
              const report = document.getElementById('rw-report-markdown');
              const detail = document.getElementById('rw-cluster-detail');
              return !!(diagram.compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING)
                && !!(related.compareDocumentPosition(report) & Node.DOCUMENT_POSITION_FOLLOWING)
                && !!(related.compareDocumentPosition(detail) & Node.DOCUMENT_POSITION_FOLLOWING);
            }""")
            assert page.locator('#rw-report-markdown').is_visible()
            nav.get_by_role('button', name='1. Явные ограничения').click()
            detail = page.locator('#rw-cluster-detail')
            assert 'Ограничения заданы в оптимизации.' in detail.inner_text()
            assert 'Общая целевая функция.' in detail.inner_text()
            assert page.locator('.rw-cluster-answer').is_visible()
            host.screenshot(path=str(root / '.run/ui-screenshots/report-answer-light.png'))
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            host.screenshot(path=str(root / '.run/ui-screenshots/report-answer-dark.png'))
            nav.get_by_role('button', name='2. Проверка результата').click()
            assert 'Основание группировки не указано' in detail.inner_text()
            nav.get_by_role('button', name='Общий обзор').click()
            assert not detail.is_visible()
            for theme in ['light', 'dark']:
                page.evaluate('(theme) => document.documentElement.dataset.theme = theme', theme)
                for width in [2048, 1440, 768, 390, 320]:
                    host.set_viewport_size({'width': width, 'height': 1000})
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (theme, width)
                    assert page.get_by_role('button', name='Закрыть отчёт').is_visible()
                    assert page.locator('#rw-workspace').evaluate('el => el.inert')
                    assert page.locator('#rw-report-layer > .modal-backdrop').is_visible()
                    assert page.locator('#rw-reading-page').bounding_box()['width'] <= 1024
                    diagram = page.locator('#rw-cluster-venn-slot').bounding_box()
                    related = page.locator('#rw-related-pane').bounding_box()
                    assert abs(diagram['width'] - related['width']) < 2
                    host.screenshot(path=str(root / f'.run/ui-screenshots/report-tags-{theme}-{width}.png'))
            page.locator('#rw-report-back').click()
            assert not page.locator('#rw-report-layer').is_visible()
            assert page.locator('#rw-browser .rw-history-inline').count() == 1
            # General also covers runs which have cluster answers but no synthesis yet.
            run['report_markdown'] = ''
            page.evaluate('(run) => window.reportTest(run)', run)
            assert page.locator('#rw-report-markdown').is_visible()
            assert page.locator('#rw-workspace').evaluate('el => el.inert')
            assert not page.locator('.rw-clusters-top-actions').is_visible()
            browser.close()
    finally:
        server.shutdown()
