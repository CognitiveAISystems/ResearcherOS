"""Run directly to check favorites against an isolated desktop API and browser."""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


async def smoke(url: str, session_token: str) -> None:
    from playwright.async_api import async_playwright

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale="ru-RU", viewport={"width": 1440, "height": 1000})
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        await page.route("https://**/*", lambda route: route.abort())
        await page.context.add_cookies([{
            "name": "researcheros_local_session", "value": session_token, "url": url + "api/",
            "httpOnly": True, "sameSite": "Strict",
        }])
        await page.goto(url + "?desktop=1", wait_until="domcontentloaded")

        async def open_board():
            await page.locator('.node-kanban-below').first.click(force=True)
            await page.locator('#kanban-modal:not(.hidden)').wait_for()

        await open_board()
        board = page.locator('#kanban-board')
        assert await board.locator('.kanban-col').count() == 3
        done = board.locator('[data-col="done"]')
        assert await done.locator('.kanban-card').count() == 2
        out = ROOT / '.run/ui-screenshots/kanban-favorites'
        out.mkdir(parents=True, exist_ok=True)
        run = board.locator('[data-card-id="run"]')
        for theme in ('light', 'dark'):
            await page.evaluate('(theme) => document.documentElement.dataset.theme = theme', theme)
            await page.wait_for_timeout(300)
            await page.screenshot(path=str(out / f'{theme}-board.png'))
        conclusion = done.locator('[data-card-id="legacy"] .kb-conclusion-text')
        assert await conclusion.evaluate('(el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).webkitLineClamp === "3"')
        assert await run.locator('.kanban-card-time').is_visible()
        await run.locator('.card-tag-kanban-overflow').click()
        assert await run.locator('[data-tag="metrics"]').is_visible()
        assert await run.locator('.kanban-card-todo-meta').inner_text() == '2/3'
        await page.locator('#kb-views [data-view="compact"]').click()
        assert not await run.locator('.kanban-card-todo').is_visible()
        await run.locator('.kb-fold').click()
        assert await run.locator('.kanban-card-todo').is_visible()
        await page.locator('#kb-views [data-view="full"]').click()
        assert await conclusion.evaluate('(el) => el.scrollHeight <= el.clientHeight')
        await run.locator('.kb-checklist form input').fill('Контрольный запуск')
        await run.locator('.kb-checklist form button').click()
        await run.get_by_text('Контрольный запуск', exact=True).wait_for()
        await run.get_by_text('Контрольный запуск', exact=True).click()
        await run.get_by_text('3/4', exact=True).wait_for()
        await page.locator('#kb-views [data-view="normal"]').click()
        await run.locator('[data-tag="eval"]').click()
        assert await board.locator('.kanban-card:visible').count() == 1
        await page.locator('#kanban-filters-toggle').click()
        await page.locator('#kanban-tag-filter [data-tag="planning"]').click()
        assert await board.locator('.kanban-card:visible').count() == 2
        await page.locator('#kb-column').select_option('backlog')
        assert await board.locator('.kanban-card:visible').count() == 1
        await page.locator('#kanban-date-filter').select_option('unknown')
        await page.locator('#kanban-filters-clear').click()
        await page.keyboard.press('Escape')
        await run.locator('[data-tag="eval"]').click()
        await page.locator('#kb-active button').click()
        await page.locator('#kanban-filters-toggle').click()
        await page.locator('#kb-query').fill('Контрольный')
        assert await board.locator('.kanban-card:visible').count() == 1
        assert await run.locator('mark').count() >= 1
        await page.locator('#kanban-filters-clear').click()
        await page.keyboard.press('Escape')
        plain = done.locator('[data-card-id="plain"]')
        assert '14.12.2026' in await plain.locator('.kanban-card-time').inner_text()
        assert 'Добавить тег' in await plain.locator('.card-tag-add').inner_text()
        plan = board.locator('[data-card-id="plan"]')
        assert await plan.locator('.kanban-card-time').inner_text() == 'Без даты'
        await plan.locator('[data-tag="planning"]').hover()
        await page.screenshot(path=str(out / 'remove-tag.png'))
        await plan.locator('.kb-untag').click()
        await plan.locator('.kb-tag-pair').wait_for(state='detached')
        assert await board.locator('.kanban-card:visible').count() == 4
        assert await page.locator('#kanban-tag-filter [data-tag="planning"]').count() == 1
        await plan.locator('.card-tag-add').click()
        editor = plan.locator('.kb-inline-tags')
        await editor.locator('input[type=search]').fill('eval')
        await editor.locator('.kb-choices input[value=eval]').check()
        await plan.locator('[data-tag="eval"]').wait_for()
        await editor.locator('input[type=search]').fill('')
        await editor.locator('.kb-choices input[value=operator]').check()
        await plan.locator('[data-tag="operator"]').wait_for()
        assert await editor.locator('.kb-colors button').count() == 12
        await editor.locator('.kb-colors button').nth(3).click()
        await editor.locator('[type=text]').fill('inline_tag')
        assert await editor.evaluate('(el) => el.scrollWidth <= el.clientWidth')
        await page.screenshot(path=str(out / 'inline-tags.png'))
        await editor.locator('[type=submit]').click()
        await plan.locator('[data-tag="inline_tag"]').wait_for()
        await page.keyboard.press('Escape')
        assert await editor.count() == 0
        assert await page.locator('#kanban-modal').is_visible()
        await page.locator('#kb-tags').click()
        await page.locator('#tag-settings-list [data-index]').first.wait_for()
        await page.screenshot(path=str(out / 'tags.png'))
        await page.locator('#kb-catalog input').fill('custom')
        await page.locator('#kb-catalog .kb-find button').click()
        assert await page.locator('#tag-settings-palette button').count() == 12
        await page.screenshot(path=str(out / 'editor.png'))
        await page.locator('#kb-submit').click()
        await page.locator('#tag-settings-list').get_by_text('custom', exact=True).wait_for()
        await page.locator('#tag-settings-list').get_by_text('custom', exact=True).click()
        await page.locator('#kb-hex').fill('#123456')
        async with page.expect_response(lambda r: r.url.endswith('/card-tags/custom') and r.status == 200):
            await page.locator('#kb-hex').blur()
        await page.locator('#tag-settings-cancel').click()
        await run.locator('.kb-more').click()
        await run.locator('.kb-copy').wait_for()
        await page.keyboard.press('Escape')
        assert await page.locator('#kanban-modal').is_visible()
        legacy = done.locator('[data-card-id="legacy"] .card-favorite')
        assert await legacy.get_attribute('aria-pressed') == 'true'

        star = board.locator('[data-card-id="plain"] .card-favorite')
        await star.focus()
        await page.keyboard.press('Space')
        await page.wait_for_function("document.querySelector('#kanban-board [data-card-id=plain] .card-favorite')?.getAttribute('aria-pressed') === 'true'")
        assert await star.evaluate('(el) => el === document.activeElement')
        await star.click()
        await page.wait_for_function("document.querySelector('#kanban-board [data-card-id=plain] .card-favorite')?.getAttribute('aria-pressed') === 'false'")

        await page.locator('#kanban-filters-toggle').click()
        favorites = page.locator('#kanban-favorites-filter')
        await favorites.click()
        assert await favorites.is_checked()
        assert await done.locator('.kanban-card').count() == 1
        assert await done.locator('.col-count-inline').inner_text() == '1/2'
        for column in ('backlog', 'running'):
            assert await board.locator(f'[data-col="{column}"]').count() == 0
        assert await page.locator('#kanban-filter-count').inner_text() == '1'
        await page.keyboard.press('Escape')

        out = ROOT / '.run/ui-screenshots/kanban-favorites'
        out.mkdir(parents=True, exist_ok=True)
        for theme in ('light', 'dark'):
            await page.evaluate('(theme) => document.documentElement.dataset.theme = theme', theme)
            await page.wait_for_timeout(250)  # let the existing theme transitions finish
            await page.screenshot(path=str(out / f'{theme}.png'))
            await page.locator('#kanban-filters-toggle').click()
            await page.screenshot(path=str(out / f'{theme}-filters.png'))
            await page.keyboard.press('Escape')

        await page.reload(wait_until='domcontentloaded')
        await open_board()
        assert await done.locator('.kanban-card').count() == 1
        assert await legacy.get_attribute('aria-pressed') == 'true'
        await legacy.click()
        await done.locator('.kanban-card').wait_for(state='detached')
        assert await page.locator('#kanban-filters-toggle').evaluate('(el) => el === document.activeElement')
        await page.locator('#kanban-filters-toggle').click()
        await page.locator('#kanban-filters-clear').click()
        assert await done.locator('.kanban-card').count() == 2
        assert not await favorites.is_checked()
        assert await page.locator('#kanban-filter-count').is_hidden()
        # Tasks from a report survive a view change while the report reloads.
        ready = asyncio.Event()
        async def report_only(route):
            await ready.wait()
            await route.fulfill(json={'source':'saved', 'content':'## 3. Подзадачи\n- [ ] Проверка отчёта'})
        await page.route('**/cards/run/report', report_only)
        await page.locator('#kb-views [data-view="full"]').click()
        ready.set()
        await run.get_by_text('3/5', exact=True).wait_for()
        await page.locator('#kb-views [data-view="normal"]').click()
        assert await run.locator('.kanban-card-todo-meta').inner_text() == '3/5'
        assert not errors, errors
        await browser.close()


def check() -> None:
    with tempfile.TemporaryDirectory(prefix='researcheros-favorites-') as directory:
        root = Path(directory)
        os.environ.update(KOI_DATA_DIR=str(root / 'runtime'),
                          KOI_DESKTOP_CONFIG_DIR=str(root / 'config'),
                          KOI_WORKSPACE=str(root), KOI_SCAN_ROOTS=str(root))
        from koi.adapters import project_mount
        project_mount.ENGINE_ROOT = root / 'engine'
        project_mount.ENGINE_ROOT.mkdir()
        from koi.adapters.desktop_workspace import set_workspace_root
        set_workspace_root(root)
        from koi.adapters.workspace import reset_workspace_cache
        reset_workspace_cache()
        research = root / 'demo/koi-structure'
        research.mkdir(parents=True)
        (research / 'project.md').write_text('''---
id: demo
title: Проверка избранного
---
# problem: root

Проверка избранного

#### method: method

Цикл дообучения по разметке эксперта

<!-- koi:kanban board-method -->
| backlog | running | done | successful |
| --- | --- | --- | --- |
| План <!-- id:plan tags:planning desc:Проверяем новую гипотезу --> | Обучение <!-- id:run updated:2026-12-11T07:38:00Z tags:operator,infrastructure,eval,Qwen,visual_reasoning,experiment,training,validation,baseline,metrics desc:Измеряем качество модели\\n- [x] Сбор данных\\n- [x] Обучение\\n- [ ] Проверка модели --> | Связь слов с картой <!-- id:plain created:2026-12-14T08:06:00Z --> | Сильный прогон <!-- id:legacy updated:2026-12-12T10:01:00Z desc:Модель устойчиво проходит проверку на новых картах. На незнакомых маршрутах она чаще выбирает короткий путь, но по-прежнему ошибается при обходе препятствий. --> |
''')
        (research / 'research.json').write_text('{"version":1,"questions":[]}')
        project_mount.rescan_projects()
        from koi.desktop.server import DesktopServer
        server = DesktopServer()
        try:
            asyncio.run(smoke(server.start(), server.session_token))
            saved = (research / 'project.md').read_text()
            assert '#7e8600' in saved
            assert 'custom' in saved and '#123456' in saved
            assert '[x] Контрольный запуск' in saved
            assert 'successful' not in saved
            assert 'favorite:1' not in saved  # both stars were removed in the UI
            print('PASS: migration, star toggle, keyboard focus, Done filter, reload, reset, both themes')
        finally:
            server.stop()


if __name__ == '__main__':
    check()
