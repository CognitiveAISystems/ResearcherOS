"""Program folders must respect the selected tree even after a refresh."""
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    own = conversations.create("demo", title="Current tree")
    sibling = conversations.create("comparison", title="Sibling", program_id="agents")
    canvas = conversations.create("demo", kind="canvas")
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch()
        page = await browser.new_page()
        await page.add_init_script("localStorage.setItem('koi-app-variant','quick')")
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        await page.locator('.conversation-rail .program-folder[data-program-id=agents]').click()
        entries = page.locator(".research-chat-entries")
        for row, count in [(own, 1), (sibling, 0), (canvas, 0)]:
            await expect(entries.locator(f'[data-conversation="{row["id"]}"]')).to_have_count(count)
        selector = page.locator("#tree-context-select")
        await selector.select_option("comparison", force=True)
        await expect(entries.locator(f'[data-conversation="{sibling["id"]}"]')).to_have_count(1)
        await expect(entries.locator(f'[data-conversation="{own["id"]}"]')).to_have_count(0)
        await selector.select_option("demo", force=True)
        await expect(entries.locator(f'[data-conversation="{own["id"]}"]')).to_have_count(1)
        before = len(conversations.list_conversations("demo"))
        await page.locator("[data-research-add-chat]").click()
        await expect(page.locator("#agent-chat-input")).to_be_visible()
        assert len(conversations.list_conversations("demo")) == before + 1
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
