"""Drawing workspace follows its tree, including chats created from the sidebar."""
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    own = conversations.create("demo", kind="canvas")
    other = conversations.create("comparison", kind="canvas")
    general = conversations.create("demo")
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.add_init_script("localStorage.setItem('koi-app-variant','quick')")
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        await page.locator("#btn-project-canvas").click()
        await expect(page.locator(".project-canvas[open]")).to_be_visible()
        await page.locator('.conversation-rail .program-folder[data-program-id=agents]').click()
        entries = page.locator(".research-chat-entries")
        for row, count in [(own, 1), (other, 0), (general, 0)]:
            await expect(entries.locator(f'[data-conversation="{row["id"]}"]')).to_have_count(count)
        await page.locator("[data-research-add-chat]").click()
        await expect(entries.locator("[data-conversation]")).to_have_count(2)
        assert len([row for row in conversations.list_conversations("demo") if row.get("kind") == "canvas"]) == 2
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
