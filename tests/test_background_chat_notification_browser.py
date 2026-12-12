"""A background answer stays unread with the chat folded and opens from the bell."""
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
        old = queue.enqueue_question("archived", "Git", conversation_id=archived["id"],
                                     owned_by_current_worker=True, purpose="git_chat")
        queue.submit_answer(old["id"], "Архивное сообщение Git")
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        workspace = page.locator("#workspace")
        assert not await workspace.evaluate("el => el.classList.contains('is-chat-open')")
        await page.locator("#btn-project-canvas").click()
        canvas = page.locator(".project-canvas[open]")
        await expect(canvas).to_be_visible()
        chat = conversations.create("comparison", kind="paper", paper_slug="arxiv", title="Замечание к статье")
        item = queue.enqueue_question("comparison", "Уточнить формулировку", conversation_id=chat["id"],
                                      owned_by_current_worker=True, purpose="paper_edit")
        queue.submit_answer(item["id"], "Предложение готово к проверке.")
        await page.locator("#btn-rq-bell").click()
        message = page.locator("#rq-bell-list li").filter(has_text="Предложение готово к проверке.")
        await expect(message).to_be_visible()
        await expect(page.locator("#rq-bell-list li")).to_have_count(1)
        await expect(page.locator("#rq-bell-badge")).to_have_text("+1")
        assert conversations.find(archived["id"])["unread"]
        assert conversations.find(chat["id"])["unread"]
        assert not await workspace.evaluate("el => el.classList.contains('is-chat-open')")
        await expect(message).to_contain_text("Статья")
        await message.locator(".research-message-text").click()
        await expect(canvas).to_be_visible()
        await expect(page.locator("#agent-chat-log")).to_contain_text("Предложение готово к проверке.")
        await expect(page.locator("#agent-chat-input")).to_be_editable()
        source = page.locator("#agent-chat-log").get_by_role("link", name="Открыть статью")
        assert "project=comparison" in await source.get_attribute("href")
        await page.locator("#btn-chat-collapse").click()
        await expect(canvas).to_be_visible()
        await expect(page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]')).to_have_count(0)
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
