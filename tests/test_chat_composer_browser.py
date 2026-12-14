"""Run directly to check the chat composer with a local test agent."""
import os
import sys
from pathlib import Path

import pytest
from playwright.async_api import async_playwright
import test_chat_conversations_e2e as fixture

MODEL = {"id": "test-model", "label": "Тестовая модель"}
FILE = {"name": "данные.txt", "mimeType": "text/plain", "buffer": b"test file content"}


async def smoke(url):
    from test_agent_chat_streaming import SCRIPT
    from koi.adapters import agent_backends, agent_chat_queue as queue
    from koi.agent_chat import conversations, runner
    from koi.literature import cursor_agent_terminal

    assert queue.QUEUE_PATH.parent == conversations.PATH.parent == Path(os.environ["KOI_DATA_DIR"]).resolve() / ".run"
    workdir = Path(os.environ["KOI_WORKSPACE"]).resolve()
    script = workdir / "cursor"
    script.write_text(f"#!{sys.executable}\n" + SCRIPT)
    script.chmod(0o755)
    (workdir / "finish").touch()
    original_prompt = runner._sdk_prompt
    checked = []

    def prompt(item_id):
        item = queue.find_item(item_id)
        if item["question"] == "Проверка остановки":
            return "wait"
        files = queue.attachment_context(item)
        text = original_prompt(item_id)
        assert item.get("cli_model") == MODEL["id"]
        assert files[0]["name"] == FILE["name"]
        assert Path(files[0]["path"]).read_bytes() == FILE["buffer"]
        assert files[0]["path"] in text
        checked.append(files[0])
        return "finish\n\n" + text

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(runner, "find_agent_bin", lambda: script)
        patch.setattr(cursor_agent_terminal, "find_agent_bin", lambda: script)
        patch.setattr(agent_backends, "_codex_bin", lambda: None)
        patch.setattr(agent_backends, "_claude_bin", lambda: None)
        patch.setattr(runner, "_sdk_prompt", prompt)
        patch.setattr(runner, "_artifact_task_cwd", lambda _item_id: workdir)
        patch.setitem(agent_backends._MODEL_CACHE, "cursor", [MODEL])

        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch()
            page = await browser.new_page(locale="ru-RU", viewport={"width": 1440, "height": 900})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            await page.route("https://**/*", lambda route: route.abort())
            await page.goto(url + "?desktop=1", wait_until="load")
            await page.get_by_role("button", name="Общие чаты").click()
            await page.locator("[data-research-add-chat]").click()

            form = page.locator("#agent-chat-form")
            field = form.locator("textarea")
            send = form.locator(".agent-chat-send")
            await form.get_by_role("button", name="Выбрать агента", exact=True).click()
            await page.locator('.agent-cli-menu [data-agent="cursor"]').click()
            assert not await page.locator(".agent-cli-menu").count()

            settings = form.get_by_role("button", name="Параметры модели")
            output = fixture.ROOT / ".run/ui-screenshots/chat-composer"
            output.mkdir(parents=True, exist_ok=True)
            await settings.click()
            menu = page.locator("#agentQuick")
            sub = page.locator("#agentQuickSub")
            await menu.locator("[data-section=model]").hover()
            await sub.get_by_role("menuitemradio", name=MODEL["label"]).click()
            await menu.locator("[data-section=mode]").click()
            await sub.get_by_role("menuitemradio", name="По запросу").click()
            await sub.get_by_role("slider").press("End")
            assert await sub.get_by_role("slider").get_attribute("aria-valuetext") == "Максимальный"
            await page.screenshot(path=str(output / "model-settings.png"))
            await menu.locator("[data-section=limits]").hover()
            assert await sub.get_by_text("Лимит токенов — нет данных").is_visible()
            await menu.get_by_role("button", name="Расширенные настройки").click()
            await page.get_by_role("dialog").get_by_role("button", name="Отмена").click()

            async with page.expect_file_chooser() as picker:
                await form.get_by_role("button", name="Прикрепить файлы").click()
            await (await picker.value).set_files(FILE)
            await form.get_by_role("button", name=f"Убрать вложение {FILE['name']}").click()
            assert not await form.get_by_text(FILE["name"], exact=True).is_visible()
            for action in ("paste", "drop"):
                await field.evaluate("""(el, action) => {
                  const data = new DataTransfer();
                  data.items.add(new File(["test file content"], "данные.txt", {type:"text/plain"}));
                  const event = action === "paste"
                    ? new ClipboardEvent(action, {clipboardData:data, bubbles:true, cancelable:true})
                    : new DragEvent(action, {dataTransfer:data, bubbles:true, cancelable:true});
                  el.dispatchEvent(event);
                }""", action)
                remove = form.get_by_role("button", name=f"Убрать вложение {FILE['name']}")
                await remove.wait_for()
                if action == "paste":
                    await remove.click()
            await page.screenshot(path=str(output / "attachment.png"))
            await field.fill("Проверь вложение")
            await field.press("Enter")

            log = page.locator("#agent-chat-log")
            await log.get_by_text("Готово.", exact=False).wait_for()
            assert len(checked) == 1
            await log.get_by_text(FILE["name"], exact=True).wait_for()
            conversation_id = await log.get_attribute("data-conversation")
            assert not await form.get_by_text(FILE["name"], exact=True).is_visible()

            await field.fill("Проверка остановки")
            await send.click()
            await page.wait_for_function("document.querySelector('#btn-agent-chat-send').dataset.action === 'stop'")
            for width, height, theme in ((1440, 900, "light"), (390, 450, "dark"), (320, 300, "light")):
                await page.set_viewport_size({"width": width, "height": height})
                await page.evaluate("theme => document.documentElement.dataset.theme = theme", theme)
                await page.wait_for_function("""() => {
                  const composer = document.querySelector('#agent-chat-form .agent-chat-composer').getBoundingClientRect();
                  const toolbar = document.querySelector('.agent-chat-composer-toolbar').getBoundingClientRect();
                  const stop = document.querySelector('#btn-agent-chat-send').getBoundingClientRect();
                  const icon = document.querySelector('#btn-agent-chat-send svg')?.getBoundingClientRect();
                  return icon && toolbar.left >= composer.left && toolbar.right <= composer.right &&
                    stop.right <= toolbar.right && stop.bottom <= innerHeight &&
                    Math.abs(icon.left + icon.right - stop.left - stop.right) <= 1 &&
                    Math.abs(icon.top + icon.bottom - stop.top - stop.bottom) <= 1;
                }""", timeout=5000)
                await page.screenshot(path=str(output / f"{theme}-{width}.png"))

            await field.fill("Сохранить черновик")
            await send.click()
            await page.wait_for_function("document.querySelector('#btn-agent-chat-send').dataset.action === 'send'")
            assert await field.input_value() == "Сохранить черновик"
            await page.set_viewport_size({"width": 1440, "height": 900})
            await page.reload(wait_until="load")
            await page.get_by_role("button", name="Общие чаты").click()
            await page.locator(f'button[data-conversation="{conversation_id}"]').click()
            await log.get_by_text(FILE["name"], exact=True).wait_for()
            assert not errors, errors
            await browser.close()
            print("PASS: provider, model, attachment bytes, narrow layout, cancellation and draft")


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
