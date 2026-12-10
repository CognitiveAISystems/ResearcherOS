"""Switch the active tree within all five beta workspaces."""
import json
import os
from pathlib import Path

from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


def seed_workspace_materials():
    for project in ('demo', 'comparison'):
        docs = Path(os.environ['KOI_WORKSPACE']) / project / 'koi-structure' / 'knowledge'
        docs.mkdir(exist_ok=True)
        (docs / f'{project}.md').write_text(f'# Материалы {project}\n\nДокумент дерева.')

        root = docs.parent
        literature = root / 'literature'
        literature.mkdir(exist_ok=True)
        (literature / 'selection.json').write_text(json.dumps({'papers': [{
            'url': f'https://example.org/{project}', 'title': f'Источник {project}',
        }]}))
    paper = Path(os.environ['KOI_WORKSPACE']) / 'comparison/koi-structure/paper'
    paper.mkdir(exist_ok=True)
    (paper / 'paper.json').write_text(json.dumps({'title': 'Статья comparison'}))
    (paper / 'main.tex').write_text('Текст статьи comparison')


async def smoke(url):
    seed_workspace_materials()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 1360, 'height': 820})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        await page.route('https://**/*', lambda route: route.abort())
        await page.goto(url + '?desktop=1&project=demo', wait_until='networkidle')
        select = page.get_by_role('combobox', name='Выбрать дерево')
        await expect(select).to_have_value('demo')
        label = page.locator('.tree-context__name')
        path = page.get_by_role('navigation', name='Путь к дереву')
        await expect(path.locator('.tree-context__program')).to_have_text('Исследования агентов')
        anchor = await path.bounding_box()
        rail = await page.locator('#agent-chat-panel .conversation-rail').bounding_box()
        header = await page.locator('.topbar').bounding_box()
        assert abs(anchor['x'] - (rail['x'] + rail['width'])) <= 1
        assert abs(anchor['y'] - (header['y'] + header['height'])) <= 1

        async def check_path():
            await expect(path).to_be_visible()
            box = await path.bounding_box()
            assert abs(box['x'] - anchor['x']) <= 1 and abs(box['y'] - anchor['y']) <= 1
            await expect(path.locator('.tree-context__divider')).to_have_text('/')
        await expect(page.locator('[data-crumb="tree"]')).to_be_hidden()
        await page.get_by_role('button', name='Свернуть чат', exact=True).click()
        program = path.get_by_role('button', name='Исследования агентов', exact=True)
        await program.click()
        await expect(program).to_have_attribute('aria-current', 'location')
        home = path.get_by_role('button', name='Все проекты', exact=True)
        await home.click()
        await expect(home).to_have_attribute('aria-current', 'location')
        await page.get_by_role('button', name='Развернуть чат', exact=True).click()
        await expect(label).to_have_text('дерево 2')
        await select.select_option('comparison')
        await expect(label).to_have_text('дерево 1')
        await expect(page.locator('.lab-project-frame.is-active')).to_have_attribute('data-project-id', 'comparison')

        await page.locator('#btn-knowledge').click()
        await check_path()
        await page.locator('[data-knowledge-path="knowledge/comparison.md"]').click()
        await check_path()
        await select.select_option('demo')
        await expect(page.locator('#knowledge-document-page')).to_be_hidden()
        await expect(page.locator('#btn-knowledge')).to_have_attribute('aria-current', 'page')
        await expect(page.locator('[data-knowledge-path="knowledge/demo.md"]')).to_be_visible()
        await expect(page.locator('[data-knowledge-path="knowledge/comparison.md"]')).to_have_count(0)
        out = fixture.ROOT / '.run/ui-screenshots/tree-context'
        out.mkdir(parents=True, exist_ok=True)
        await page.screenshot(path=str(out / 'knowledge.png'))

        await page.locator('#btn-related-work').click()
        sources = page.frame_locator('#literature-workspace').locator('#literature-results')
        await expect(sources).to_contain_text('Источник demo')
        await select.select_option('comparison')
        await expect(sources).to_contain_text('Источник comparison')
        await expect(sources).not_to_contain_text('Источник demo')
        frame = page.locator('#literature-workspace')
        await expect(frame).to_be_visible()
        await check_path()
        assert 'project=comparison' in await frame.get_attribute('src')
        fold = page.get_by_role('button', name='Свернуть чат', exact=True)
        await expect(fold).to_be_visible()
        # The opaque header above the iframe must start beyond the chat button.
        background_left = await page.locator('#workspace').evaluate(
            "el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el, '::after').left)"
        )
        bounds = await fold.bounding_box()
        assert bounds['x'] + bounds['width'] <= background_left + 1
        await fold.click()
        await expect(page.locator('#agent-chat-conversations')).to_be_hidden()
        await expect(sources).to_contain_text('Источник comparison')
        await page.get_by_role('button', name='Развернуть чат', exact=True).click()
        await expect(fold).to_be_visible()


        await page.locator('#btn-paper').click()
        await expect(page.locator('#paper-tex-input')).to_have_value('Текст статьи comparison')
        await expect(page.locator('#paper-split')).to_be_visible()
        async with page.expect_request(lambda req: '/projects/demo/papers' in req.url):
            await select.select_option('demo')
        await expect(page.locator('#paper-modal-title')).to_have_text('Проверка чатов')
        await expect(page.locator('#paper-empty')).to_have_text('В этом дереве пока нет статьи.')
        await expect(page.locator('#paper-empty')).to_be_visible()
        await expect(page.locator('#paper-split')).to_be_visible()
        await expect(page.locator('#paper-tex-input')).to_be_hidden()
        await expect(page.locator('#paper-files-list [data-file]')).to_have_count(0)
        await expect(page.locator('#btn-paper-generate')).to_be_enabled()
        await expect(page.locator('#paper-modal')).to_be_visible()
        await check_path()
        await expect(page.locator('#btn-paper')).to_have_attribute('aria-current', 'page')

        await page.locator('#btn-project-canvas').click()
        await expect(page.locator('.project-canvas[open]')).to_be_visible()
        await select.select_option('comparison')
        await expect(page.locator('#project-canvas-title')).to_contain_text('Языковые')
        await expect(page.locator('.project-canvas[open]')).to_have_count(1)
        await check_path()
        await expect(page.locator('#btn-project-canvas')).to_have_attribute('aria-current', 'page')

        await page.set_viewport_size({'width': 390, 'height': 780})
        await page.screenshot(path=str(out / 'narrow.png'))
        assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        await browser.close()


if __name__ == '__main__':
    fixture.smoke = smoke
    fixture.check()
