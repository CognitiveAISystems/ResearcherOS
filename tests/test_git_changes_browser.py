"""Run directly: done card -> short Git notice -> stale approval -> commit + push."""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def git(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=True).stdout.strip()


async def smoke(url, mount, remote):
    from playwright.async_api import async_playwright
    from koi.agent_chat import git_changes as changes
    before = git(mount.repo_root, "rev-parse", "HEAD")
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        await page.route("https://**/*", lambda route: route.abort())
        await page.add_init_script('localStorage.setItem("koi-language", "ru")')
        await page.goto(url + "?desktop=1", wait_until="networkidle")
        unlinked = mount.koi_root / "reports" / "check.md"
        unlinked.parent.mkdir(exist_ok=True)
        unlinked.write_text("Unpublished")
        report = mount.koi_root / "paper" / "check.md"
        report.parent.mkdir(exist_ok=True)
        report.write_text("# Проверка\n\nДобавлен результат проверки.\n")
        project = mount.koi_root / "project.md"
        project.write_text(project.read_text().replace("Проверка памяти", "Расход памяти"))
        response = await page.request.patch(url + 'api/projects/demo/boards/b/cards/c-memory',
                                            data={"column_id": "done"})
        assert response.ok, await response.text()
        chat = None
        for _ in range(100):
            response = await page.request.get(url + 'api/agent-conversations?project_id=demo')
            data = await response.json()
            chat = next((r for r in data.get('items', []) if r.get('kind') == 'git_sync'
                         and r.get('git_panel', {}).get('outgoing') and r.get('git_digest_version') == changes.NOTICE_VERSION and not r['pending']), None)
            if chat:
                break
            await asyncio.sleep(.1)
        assert chat, 'Git notice was not delivered to the tree chat'
        for scope in ({"kind": "experiments"}, {"kind": "knowledge", "document_path": "note.md"},
                      {"kind": "canvas"}, {"kind": "paper", "paper_slug": "draft"},
                      {"kind": "literature_chat", "review_id": "paper-review"}):
            result = await page.request.get(url + "api/agent-conversations", params={
                **scope, "include_git": "true", "project_id": "demo"})
            matches = [row for row in (await result.json())["items"] if row["kind"] == "git_sync"]
            assert [row["id"] for row in matches] == [chat["id"]]
            assert await page.evaluate("""async ([scope, chat]) => {
                const {ChatConversations} = await import('/chat-conversations.js');
                const controller = {main: true, contextScope: {...scope, project_id: 'demo'}};
                const accepts = row => ChatConversations.prototype.acceptsScope.call(controller, row);
                return accepts(chat) && !accepts({...chat, project_id:'another'});
            }""", [scope, chat])
        button = page.locator(f'button.conversation-entry[data-conversation="{chat["id"]}"]')
        await button.wait_for(state='attached')
        if not await button.is_visible():
            await page.locator('.research-chat-section-toggle').filter(has_text="Проверка Git").click()
        assert await button.locator('strong').count() == 2
        assert 'Входящие' in await button.inner_text() and 'Изменено' in await button.inner_text()
        assert 'Старая подробная сводка' not in await button.inner_text()
        await button.click()
        controls = page.locator('#agent-chat-panel .conversation-controls')
        await page.locator('#agent-chat-log').get_by_text('В отчёте добавлен результат проверки.').wait_for()
        assert await controls.locator('button').count() == 0
        assert git(mount.repo_root, "rev-parse", "HEAD") == before
        assert git(remote, "rev-parse", "koi/research") == before
        text = await page.locator('#agent-chat-log .agent-chat-thread').last.inner_text()
        assert 'Проверить сокращение памяти' in text and len(text) < 450
        assert await page.locator('#agent-chat-log .agent-chat-q').count() == 0
        assert 'Старая подробная сводка' not in await page.locator('#agent-chat-log').inner_text()
        # Stop further notices to prove that the command itself checks new edits.
        changes.stop()
        out = ROOT / '.run/ui-screenshots/git-changes'
        out.mkdir(parents=True, exist_ok=True)
        bar = page.locator('#git-chat-status')
        await bar.wait_for()
        local = {f["path"] for files in chat["git_panel"]["areas"].values() for f in files if f["direction"] == "local"}
        assert local
        assert await bar.locator("strong").all_text_contents() == ["0", "0", str(len(local))]
        top = (await bar.bounding_box())["y"]
        await page.locator("#agent-chat-log").evaluate("el => el.scrollTop = 0")
        assert (await bar.bounding_box())["y"] == top
        for theme in ('light', 'dark'):
            await page.evaluate('(theme) => document.documentElement.dataset.theme = theme', theme)
            await page.wait_for_timeout(300)
            await page.screenshot(path=str(out / f'{theme}.png'))
        panel = page.locator("#git-dock")
        assert "reports/check.md" not in local and "paper/check.md" in local
        assert "paper/check.md" not in await panel.inner_text()
        assert await panel.locator("details[open] summary").first.inner_text()
        assert await panel.locator("details:not([open]).git-new").count()
        await panel.get_by_text("Статья", exact=True).click()
        line = panel.locator('details').filter(has_text="Статья").locator('li').first
        await line.scroll_into_view_if_needed()
        await page.wait_for_timeout(1600)
        assert "git-new" not in (await line.get_attribute("class") or "")
        await panel.get_by_text("Статья", exact=True).click()
        report.write_text("# Проверка\n\nРезультат уточнён после предложения.\n")
        push = panel.locator('[data-git-action="push"]')
        assert await push.is_disabled()
        card = panel.locator('[data-git-unit="b%2Fc-memory"]')
        await card.check()
        await push.click()
        await page.wait_for_function("document.querySelector('#agent-chat-log').textContent.includes('Появились новые правки')")
        assert git(mount.repo_root, 'rev-parse', 'HEAD') == before
        await card.check()
        await push.click()
        await page.get_by_role("status").filter(has_text="Идёт синхронизация с Git").wait_for()
        await page.get_by_role('status').filter(has_text='Изменения отправлены в Git').wait_for()
        await page.locator(".git-sync-progress").wait_for(state="detached")
        assert await card.count() == 0
        assert await page.locator("#agent-chat-log .agent-chat-empty").count() == 0
        assert await page.locator(".git-operation-result").last.evaluate("""el => {
            const r = el.getBoundingClientRect(), log = el.closest('#agent-chat-log').getBoundingClientRect();
            return r.top >= log.top - 1 && r.bottom <= log.bottom + 1;
        }""")
        committed = git(mount.repo_root, 'rev-parse', 'HEAD')
        assert committed != before
        assert git(remote, 'rev-parse', 'koi/research') == committed
        assert "reports/check.md" not in git(remote, "ls-tree", "-r", "koi/research")
        assert "paper/check.md" not in git(remote, "ls-tree", "-r", "koi/research")
        assert report.exists() and unlinked.exists()
        # Remove the local fixture before testing a full pull into a clean tree.
        report.unlink()
        git(mount.repo_root, "restore", "koi-structure")
        git(mount.repo_root, "clean", "-fd", "--", "koi-structure")
        peer = mount.repo_root.parent.parent / "test-data" / "peer"
        git(mount.repo_root, "clone", "-b", "koi/research", str(remote), str(peer))
        git(peer, "config", "user.name", "Анна")
        git(peer, "config", "user.email", "peer@example.invalid")
        peer_report = peer / "koi-structure/research.json"
        peer_report.write_text('{"questions":[{"id":"q","card_id":"c-memory","narrative":"Входящий результат"}]}')
        git(peer, "commit", "-am", "review report")
        git(peer, "push")
        git(mount.repo_root, "fetch", "origin")
        incoming = changes.notify(mount, changes.snapshot(mount))
        changes.process(incoming)
        await page.reload(wait_until="networkidle")
        await page.locator(".canvas-git-alert").wait_for(state="attached")
        alert = page.locator(".canvas-git-alert")
        await page.mouse.move(0, 0)
        await page.emulate_media(reduced_motion="no-preference")
        assert await alert.evaluate("el => getComputedStyle(el).animationName") == "git-incoming-pulse"
        await page.emulate_media(reduced_motion="reduce")
        assert await alert.evaluate("el => getComputedStyle(el).animationName") == "none"
        await page.emulate_media(reduced_motion="no-preference")
        await alert.click()
        await bar.get_by_text("1", exact=True).wait_for()
        await page.mouse.move(0, 0)
        await page.wait_for_timeout(550)
        await page.screenshot(path=str(out / "incoming.png"))
        await page.get_by_role("button", name="Проверить изменения").click()
        await page.locator("#agent-chat-log").get_by_text("Проверка завершена. Входящих коммитов: 1.").wait_for()
        pull = panel
        assert await pull.get_by_text("Анна").is_visible()
        assert await pull.locator("input").count() == 0
        await pull.get_by_role("button", name="Получить все · 1").click()
        await page.get_by_role("status").filter(has_text="Идёт синхронизация с Git").wait_for()
        await page.locator("#agent-chat-log").get_by_text("Изменения получены из Git").wait_for()
        await page.locator(".canvas-git-alert").wait_for(state="detached")
        remaining = changes.snapshot(mount)["panel"]["areas"]
        paths = {f["path"] for files in remaining.values() for f in files if f["direction"] == "local"}
        assert await bar.locator("strong").all_text_contents() == ["0", "0", str(len(paths))]
        assert "Входящий результат" in (mount.koi_root / "research.json").read_text()
        assert not errors, errors
        await browser.close()


def check():
    with tempfile.TemporaryDirectory(prefix='researcheros-git-chat-') as directory:
        root = Path(directory)
        os.environ.update(KOI_DATA_DIR=str(root / 'runtime'), KOI_DESKTOP_CONFIG_DIR=str(root / 'config'),
                          KOI_WORKSPACE=str(root), KOI_SCAN_ROOTS=str(root))
        from koi.adapters import project_mount
        project_mount.ENGINE_ROOT = root / 'engine'
        project_mount.ENGINE_ROOT.mkdir()
        from koi.adapters.desktop_workspace import set_workspace_root
        set_workspace_root(root)
        remote = root / 'remote.git'
        remote.mkdir()
        git(remote, 'init', '--bare')
        repo = root / 'tree/demo'
        research = repo / 'koi-structure'
        research.mkdir(parents=True)
        (research / 'project.md').write_text('''---
id: demo
title: Проверка Git
git_repo: true
git_sync_branch: koi/research
---
# problem: root

Проверка Git

#### method: m

Проверка памяти

<!-- koi:kanban b -->
| backlog | running | done |
| --- | --- | --- |
| | Проверить сокращение памяти <!-- id:c-memory --> | |
''')
        (research / 'research.json').write_text('{"version":1,"questions":[]}')
        git(repo, 'init', '-b', 'koi/research')
        git(repo, 'config', 'user.name', 'Research test')
        git(repo, 'config', 'user.email', 'test@example.invalid')
        git(repo, 'add', '.')
        git(repo, 'commit', '-m', 'initial')
        git(repo, 'remote', 'add', 'origin', str(remote))
        git(repo, 'push', '-u', 'origin', 'koi/research')
        project_mount.rescan_projects()
        mount = project_mount.get_mount('demo')
        from koi.agent_chat import git_changes as changes
        changes.POLL_SECONDS = .2
        changes._suggest = lambda *_a: 'Завершена задача «Проверить сокращение памяти».\nВ отчёте добавлен результат проверки.'
        changes._save_schedule({"last_daily": datetime.now().astimezone().date().isoformat()})
        from koi.agent_chat import conversations
        from koi.adapters import agent_chat_queue
        chat = conversations.create('demo', title='Изменения исследования')
        conversations.update(chat['id'], kind='git_sync')
        old = agent_chat_queue.enqueue_question('demo', 'Старая сводка', purpose='git_notice', conversation_id=chat['id'])
        agent_chat_queue.submit_answer(old['id'], 'Старая подробная сводка.\n' * 200)
        from koi.projects import done_research_auto
        done_research_auto.kick_recent = lambda: None
        from koi.desktop.server import DesktopServer
        server = DesktopServer()
        try:
            asyncio.run(smoke(server.start(), mount, remote))
            print('PASS: done trigger, short tree notice, stale approval, selected push, full pull, no legacy lists, both themes')
        finally:
            server.stop()


if __name__ == '__main__':
    check()
