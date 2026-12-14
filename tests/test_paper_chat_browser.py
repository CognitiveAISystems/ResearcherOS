"""Article conversations stay with their manuscript across tab switches."""
import os
from pathlib import Path
from unittest.mock import patch

from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    from koi.agent_chat.cli import build_context

    root = Path(os.environ["KOI_WORKSPACE"]) / "demo/koi-structure/paper"
    for slug in ("arxiv", "iclr"):
        slot = root / slug
        slot.mkdir(parents=True)
        (slot / "main.tex").write_text(f"% Manuscript {slug}")
        (slot / "paper.json").write_text('{"title":"ZeroHero"}')
    existing = conversations.create("demo", kind="paper", paper_slug="iclr", title="Рецензия ICLR")
    from koi.adapters.agent_chat_queue import submit_answer

    def answer(item_id):
        context = build_context(item_id)
        submit_answer(item_id, "Открыт исходник: " + context["paper"]["source_excerpt"])

    with patch("api.routers.agents._run_agent_chat_item", side_effect=answer):
        await check_ui(url, existing, root)


async def check_ui(url, existing, root):
    from koi.agent_chat import conversations
    from koi.agent_chat.cli import build_context

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale='ru-RU', viewport={"width": 1440, "height": 900})
        await page.route("https://**/*", lambda route: route.abort())
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        await page.locator("#btn-paper").click()
        entries = page.locator(".research-chat-entries [data-conversation]")
        await expect(page.get_by_role("tab", name="ZeroHero arxiv")).to_be_visible()
        await expect(page.locator('#agent-chat-conversations')).to_be_hidden()
        await page.locator('.conversation-rail .program-folder[data-program-id="agents"]').click()
        await expect(entries).to_have_count(0)
        await page.get_by_role("button", name="Новый чат статьи", exact=True).click()
        await page.locator("#agent-chat-input").fill("Какая версия рукописи открыта?")
        await page.locator("#btn-agent-chat-send").click()
        await expect(page.locator("#agent-chat-log")).to_contain_text("Открыт исходник: % Manuscript arxiv", timeout=20000)
        chat = next(row for row in conversations.list_conversations("demo") if row.get("paper_slug") == "arxiv")
        message, = conversations.messages(chat["id"])
        context = build_context(message["id"])
        assert context["paper"]["source_excerpt"] == "% Manuscript arxiv"
        assert Path(context["paper"]["directory"]).resolve() == (root / "arxiv").resolve()
        await page.locator("#agent-chat-input").fill("Черновик для arxiv")
        hide_chat = page.get_by_role("button", name="Свернуть чат", exact=True)
        show_chat = page.locator('.conversation-rail .program-folder[data-program-id="agents"]')
        await expect(page.locator(".agent-chat-header #workspace-chat-fold")).to_be_visible()
        await hide_chat.click()
        await expect(page.locator("#agent-chat-input")).to_be_hidden()
        await expect(page.get_by_role("combobox", name="Выбрать дерево")).to_be_visible()
        path = await page.locator("#tree-context").bounding_box()
        tab = await page.get_by_role("tab", name="ZeroHero arxiv").bounding_box()
        assert path["x"] + path["width"] <= tab["x"] + 1
        assert abs((path["y"] + path["height"]/2) - (tab["y"] + tab["height"]/2)) < 4
        await show_chat.click()
        await page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]').click()
        await expect(page.locator("#agent-chat-input")).to_have_value("Черновик для arxiv")
        await hide_chat.click()
        await page.get_by_role("tab", name="ZeroHero iclr").click()
        await expect(show_chat).to_be_visible()
        await show_chat.click()
        await expect(entries).to_have_count(1)
        await expect(entries).to_have_attribute("data-conversation", existing["id"])
        await entries.click()
        await expect(page.locator("#agent-chat-input")).to_have_value("")
        await expect(page.locator("#agent-chat-log")).not_to_contain_text(message["question"])
        await page.get_by_role("tab", name="ZeroHero arxiv").click()
        await page.locator('.conversation-rail .program-folder[data-program-id="agents"]').click()
        await expect(entries).to_have_count(1)
        await entries.click()
        await expect(page.locator("#agent-chat-input")).to_have_value("Черновик для arxiv")
        await expect(page.locator("#agent-chat-log")).to_contain_text(message["question"])
        editor = page.get_by_role("textbox", name="Редактор main.tex")
        await editor.focus()
        await editor.press("Home")
        quote = page.get_by_role("button", name="Цитату в чат")
        await page.keyboard.down("Shift")
        await page.keyboard.press("ArrowRight")
        await page.wait_for_timeout(250)  # A pause mid-gesture must keep the actions hidden.
        await expect(quote).to_be_hidden()
        await page.keyboard.up("Shift")
        await expect(quote).to_be_visible()
        await quote.click()
        composer = page.locator("#agent-chat-input")
        assert (await composer.input_value()).startswith("Черновик для arxiv")
        assert "> %" in await composer.input_value()
        await expect(page.locator("#agent-chat-log")).not_to_contain_text("main.tex · L1")
        await page.locator("#btn-agent-chat-send").click()
        await page.get_by_role("link", name="main.tex · L1").click()
        assert await editor.evaluate("e => e.value.slice(e.selectionStart, e.selectionEnd)") == "%"
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
