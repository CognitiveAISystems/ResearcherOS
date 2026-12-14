"""Standalone smoke test with real Excalidraw and a deterministic agent response."""
import json
from pathlib import Path

from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from api.routers import agents
    from koi.adapters.agent_chat_queue import submit_answer
    from koi.agent_chat.cli import build_context
    from koi.agent_chat.runner import _sdk_prompt

    def reply(item_id):
        context = build_context(item_id)
        assert "```canvas" in _sdk_prompt(item_id)
        png, data = context["attachments"]
        assert Path(png["path"]).read_bytes().startswith(b"\x89PNG")
        box, label = json.loads(Path(data["path"]).read_text())
        assert label["text"] == "Вход"
        patch = {"update": [{"id": box["id"], "version": box["version"], "strokeColor": "#335577"}],
                 "create": [{"type": "arrow", "x": 180, "y": 40, "points": [[0, 0], [100, 0]]}]}
        submit_answer(item_id, "Добавляю стрелку.\n```canvas\n" + json.dumps(patch) + "\n```")

    agents._run_agent_chat_item = reply
    agents.is_cursor_inbox_agent_mode = lambda: False
    agents.get_agent_chat_mode = lambda: "local"
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(locale="ru-RU", viewport={"width": 1500, "height": 920})
        await page.add_init_script("if(window===top){localStorage.setItem('koi-app-variant','quick')}")
        await page.goto(url + "?desktop=1&project=demo", wait_until="domcontentloaded")
        await page.locator("#btn-project-canvas").click()
        frame = page.frame_locator(".project-canvas iframe")
        canvas = frame.locator("canvas.interactive")
        await canvas.wait_for()
        await page.evaluate("""()=>document.querySelector('.project-canvas iframe').contentWindow.postMessage({
            type:'canvas-draw',patch:{create:[{type:'rectangle',x:0,y:0,width:180,height:80},
            {type:'text',x:24,y:25,text:'Вход'}]}},'*')""")
        await expect(page.locator(".project-canvas header")).to_contain_text("Сохранено")
        await canvas.click(position={"x": 350, "y": 240})
        await page.keyboard.press("ControlOrMeta+a")
        await page.get_by_role("button", name="Прикрепить к чату · 2").click()
        await expect(page.locator("#agent-chat-form .agent-chat-attachments li")).to_have_count(1)
        await expect(page.locator("#agent-chat-form .agent-chat-attachments img")).to_be_visible()
        await page.locator("#agent-chat-input").fill("Перекрась блок и добавь стрелку")

        def saved(response):
            return response.url.endswith("/demo/canvas") and response.request.method == "PUT"

        async with page.expect_response(saved, timeout=12000):
            await page.locator("#btn-agent-chat-send").click()
        await expect(page.locator("#agent-chat-log")).to_contain_text("Добавляю стрелку", timeout=12000)
        scene = """async()=>JSON.parse((await (await fetch('/api/projects/demo/canvas')).json()).scene).elements"""
        elements = await page.evaluate(scene)
        assert elements[0]["strokeColor"] == "#335577" and elements[2]["type"] == "arrow"
        await canvas.click(position={"x": 350, "y": 240})
        async with page.expect_response(saved, timeout=5000):
            await page.keyboard.press("ControlOrMeta+z")
        assert (await page.evaluate(scene))[0]["strokeColor"] != "#335577"
        await page.evaluate("""box => document.querySelector('.project-canvas iframe').contentWindow.postMessage({
            type:'canvas-draw',patch:{update:[{id:box.id,version:0,x:350}],
            create:[{type:'ellipse',x:100,y:100}]}},'*')""", elements[0])
        await expect(page.locator(".project-canvas header")).to_contain_text("Объект изменился")
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
