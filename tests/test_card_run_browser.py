"""Run /run with a silent local executor and an isolated copy of the desktop UI."""
from threading import Event

from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from api.routers import agents
    from koi.adapters import repository
    from koi.agent_chat import conversations, runner
    from koi.core.models import KanbanColumn

    project = repository.load_project("demo", sync_reports=False)
    project.boards[0].columns.append(KanbanColumn(id="running", title="Running", order=1))
    repository.save_project(project)
    chat = conversations.create("demo", "board", "card", backend="codex", kind="report")
    release = Event()
    calls = []

    def execute(prompt, key, **kwargs):
        calls.append(kwargs)
        release.wait(25)
        return "Проверка завершена", "codex"

    agents.cli_agents = runner.cli_agents = lambda: [{"id":"codex", "label":"Codex", "available":True}]
    agents.cli_models = lambda _: [{"id": "test-model", "label": "Test"}]
    agents.get_agent_chat_mode = lambda: "local"
    agents.is_cursor_inbox_agent_mode = runner.is_cursor_manual_agent_mode = runner.is_api_agent_mode = lambda: False
    runner._run_local_agent = execute
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale="ru-RU")
        page.set_default_timeout(9000)
        await page.route("https://**/*", lambda route: route.abort())
        await page.route("**/api/agent/backends", lambda route: route.fulfill(json={"cli": agents.cli_agents()}))
        await page.add_init_script("localStorage.setItem('koi-chat-cli-model:codex','test-model')")
        try:
            await page.goto(url + "?project=demo&board=board&card=card&desktop=1", wait_until="load")
            await page.locator("#card-report-modal:not(.hidden)").wait_for()
            await page.locator(f'.research-chat-entries [data-conversation="{chat["id"]}"]').click()
            field = page.locator("#agent-chat-input")
            await field.fill("/run Выполни карточку")
            await page.locator("#agent-chat-form .agent-chat-send").click()
            log = page.locator("#agent-chat-log")
            await expect(log).to_contain_text("Перенёс карточку в работу", timeout=10000)
            saved = repository.load_project("demo", sync_reports=False)
            assert saved.boards[0].cards[0].column_id == "running"
            release.set()
            await expect(log).to_contain_text("Проверка завершена", timeout=10000)
            assert calls[0]["model"] == "test-model"
        finally:
            release.set()
            await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
