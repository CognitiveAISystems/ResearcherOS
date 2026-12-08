"""Run directly to check that the oldest agent message is reachable by scrolling."""
from playwright.async_api import async_playwright
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi.adapters.agent_chat_queue import enqueue_question, submit_answer
    from koi.agent_chat import conversations

    archived = conversations.create("comparison", title="Архивный чат")
    old = enqueue_question("comparison", "Старый вопрос", conversation_id=archived["id"])
    submit_answer(old["id"], "Ответ из архива")
    chat = conversations.create(None, title="Проверка прокрутки")
    for index in range(12):
        item = enqueue_question(None, f"Вопрос {index}", conversation_id=chat["id"])
        submit_answer(item["id"], f"Ответ {index}. " + "Длинное сообщение. " * 24)

    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch()
        page = await browser.new_page()
        await page.route("https://**/*", lambda route: route.abort())
        archive = await page.request.put(url.rstrip("/") + "/api/desktop/archived-trees", data={"ids": ["comparison"]})
        assert archive.ok
        await page.goto(url + "?desktop=1", wait_until="networkidle")
        await page.locator("#btn-rq-bell").click()
        feed = page.locator("#rq-bell-list")
        await page.wait_for_function("document.querySelector('#rq-bell-list').children.length === 12")
        assert not await feed.get_by_text("Ответ из архива").count()
        assert await page.locator("#btn-rq-bell").get_attribute("aria-label") == "Сообщения агентов: 12 новых"
        for width, height in [(1440, 900), (866, 600)]:
            await page.set_viewport_size({"width": width, "height": height})
            search = page.locator("#agent-bell-search")
            bounds = await search.bounding_box()
            await feed.evaluate("el => el.scrollTop = 0")
            await feed.hover()
            await page.mouse.wheel(0, 16000)
            await page.wait_for_function("""() => {
                const feed = document.querySelector('#rq-bell-list');
                const last = feed.lastElementChild.getBoundingClientRect();
                return feed.scrollTop > 0 && last.bottom <= innerHeight + 1;
            }""", timeout=3500)
            assert await search.bounding_box() == bounds
        await browser.close()
        print("PASS: oldest message reachable with mouse wheel at both window sizes")


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
