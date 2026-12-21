"""One click opens the target workspace and the exact active chat."""
import json
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    from koi.adapters import agent_chat_queue as queue
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.route("**/api/desktop/archived-trees", lambda route: route.fulfill(json={"ids": ["archived"]}))
        archived = conversations.create("archived", kind="git_sync")
        queue.enqueue_question("archived", "Git", conversation_id=archived["id"],
                                     owned_by_current_worker=True, purpose="git_chat")
        await page.route("**/api/projects/comparison/papers", lambda route: route.fulfill(json={
            "papers": [{"slug": "other", "title": "Другая статья"}, {"slug": "arxiv", "title": "Статья для проверки"}]
        }))
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        workspace = page.locator("#workspace")
        assert not await workspace.evaluate("el => el.classList.contains('is-chat-open')")
        await page.locator("#btn-project-canvas").click()
        canvas = page.locator(".project-canvas[open]")
        await expect(canvas).to_be_visible()
        chat = conversations.create("comparison", kind="paper", paper_slug="arxiv", title="Замечание к статье")
        item = queue.enqueue_question("comparison", "Уточнить формулировку", conversation_id=chat["id"],
                                      owned_by_current_worker=True, purpose="paper_edit")
        await page.locator("#btn-rq-bell").click()
        messages = page.locator("#rq-bell-list li")
        await expect(messages).to_have_count(1)
        await expect(page.locator("#rq-bell-badge")).to_have_text("1")
        await expect(messages).to_contain_text("Замечание к статье")
        badge = page.locator("#rq-bell-badge")
        await expect(badge).to_have_css("background-color", "rgb(98, 104, 117)")
        await expect(messages.locator(".chat-origin strong")).to_have_text("Статья для проверки")
        await messages.locator(".research-message-text").click()
        await expect(canvas).not_to_be_visible()
        await expect(page.locator("#paper-modal")).to_be_visible()
        await expect(page.locator('[data-paper-key="comparison:arxiv"]')).to_have_attribute("aria-selected", "true")
        await expect(page.locator(f'#agent-chat-log [data-id="{item["id"]}"]')).to_be_visible()
        queue.submit_answer(item["id"], "Готово")

        for title in ("Первый", "Второй"):
            row = conversations.create("demo", "board", "card", kind="report", title=title)
            turn = queue.enqueue_question("demo", title, conversation_id=row["id"], owned_by_current_worker=True)
            if title == "Второй":
                from koi.agent_chat import workflows
                queue.submit_answer(turn["id"], "Цикл начат")
                plan = dict(title="Проверка цикла", minutes=20, limit=2,
                            steps=[dict(role="Исследователь", task="Проверить метрики", kind="write")])
                flow = workflows.draft(turn, workflows.validate(json.dumps(plan)), "codex")
                flow.update(state="active", number=1, nodes={"0": {"state": "approval", "approval_text": "Проверить метрики?"}})
                with workflows.database(True) as db:
                    workflows.save(db, flow)
            await page.locator("#btn-rq-bell").click()
            if title == "Второй":
                await expect(badge).to_have_css("background-color", "rgb(185, 36, 97)")
                await expect(badge).to_have_text("2")
                await expect(messages.locator(".ux-note-priority")).to_have_count(1)
            await messages.filter(has_text=title).locator("button").click()
            await expect(page.locator("#paper-modal")).not_to_be_visible()
            await expect(page.locator("#card-report-modal")).to_be_visible()
            await expect(page.locator(f'#agent-chat-log [data-id="{turn["id"]}"]')).to_be_visible()
        await expect(page.locator("#agent-chat-controls .wf-requests")).to_be_visible()
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
