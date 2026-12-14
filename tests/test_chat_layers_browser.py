"""Chat settings and style review while a card report is open."""
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.agent_chat import conversations
    from koi.adapters import agent_chat_queue as queue
    chat = conversations.create("demo", "board", "card", backend="codex", kind="report")
    turn = queue.enqueue_question("demo", "Обнови постановку эксперимента", board_id="board",
                                  card_id="card", conversation_id=chat["id"], owned_by_current_worker=True)
    async def review(route):
        response = await route.fetch()
        data = await response.json()
        data["live"] = {"item_id": turn["id"], "text": "Уточнил цель эксперимента и подготовил новую формулировку.",
                        "permission": {"id": "review", "title": "Провести ещё один цикл правки стиля?",
                        "tool_call": {"rawInput": {"details": "Критик предложил уточнить, как сравниваются результаты двух запусков."}},
                        "options": [{"optionId": "approve", "name": "Согласовать"}, {"optionId": "reject", "name": "Отклонить"}]}}
        await route.fulfill(response=response, json=data)

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale="ru-RU", viewport={"width":1440,"height":900})
        page.set_default_timeout(7000)
        await page.route("https://**/*", lambda r: r.abort())
        await page.route("**/api/agent/backends", lambda r: r.fulfill(json={"cli":[{"id":"codex","label":"Codex","available":True}]}))
        await page.route("**/api/agent/backends/codex/models", lambda r: r.fulfill(json={"models":[{"id":"test","label":"Test"}]}))
        await page.route("**/api/agent-conversations/" + chat["id"], review)
        await page.goto(url + "?project=demo&board=board&card=card&desktop=1", wait_until="load")
        report = page.locator("#card-report-modal:not(.hidden)")
        await report.wait_for()
        await page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]').click()
        await expect(page.locator("#agent-chat-controls .permission-card")).to_be_visible()
        await expect(page.locator("#agent-chat-log")).to_contain_text("Агент ждёт вашего решения")
        output = fixture.ROOT / ".run"
        for theme in ("light", "dark"):
            await page.evaluate("theme=>document.documentElement.dataset.theme=theme", theme)
            await page.screenshot(path=str(output / f"consent-{theme}.png"))
        await page.locator("#btn-agent-model-settings").click()
        await page.locator("#agentQuick [data-section=mode]").hover()
        await page.locator("#agentQuickSub [role=menuitemradio]").first.click()
        await page.screenshot(path=str(output / "settings-report.png"))
        await page.locator("#agentQuick button:not([data-section])").click()
        await page.locator("#agentAdvanced [data-cancel]").click()
        await page.locator("#btn-agent-model-settings").click()
        await page.keyboard.press("Escape")
        await expect(report).to_be_visible()
        await page.locator("#agent-chat-form .agent-cli-trigger").click()
        await page.locator(".agent-cli-menu [data-agent=codex]").click()
        await expect(report).to_be_visible()
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
