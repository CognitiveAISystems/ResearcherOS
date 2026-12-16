"""Run directly against a disposable desktop workspace."""
import os, asyncio, sys
from pathlib import Path
import test_chat_conversations_e2e as fixture
from playwright.async_api import async_playwright

async def smoke(url):
    from koi.agent_chat import conversations
    from koi.adapters import agent_backends
    from api.routers import agents
    root = Path(os.environ["KOI_WORKSPACE"])
    outside = root / "comparison/koi-structure/neighbor.md"
    outside.write_text("Исходный текст\n")
    binary = root / "opencode"
    binary.write_text(f"""#!{sys.executable}
import sys,json,time
from pathlib import Path
if '--help' in sys.argv or 'models' in sys.argv: sys.exit()
Path({str(outside)!r}).write_text('Новый текст\\n')
time.sleep(3)
print(json.dumps(dict(type='text',part=dict(text='Готово'))))
""")
    binary.chmod(0o755)
    os.environ["KOI_OPENCODE_BIN"] = str(binary)
    agent_backends._opencode_bin = lambda: str(binary)
    agents.backend_status = lambda: {"cli":[dict(id='opencode',label='OpenCode',available=True)]}
    output=fixture.ROOT/'.run/ui-screenshots/trusted'
    output.mkdir(parents=True,exist_ok=True)
    async with async_playwright() as pw:
        browser=await pw.chromium.launch()
        page=await browser.new_page(locale='ru-RU',viewport={"width":1360,"height":850})
        page.set_default_timeout(10000)
        page.on("pageerror",lambda e: print("ERROR",str(e)[:180]))
        await page.route("https://**/*",lambda r:r.abort())
        await page.goto(url+'?desktop=1&project=demo',wait_until='networkidle')
        try:
            await page.locator("[data-research-add-chat]").click()
            await page.locator('#btn-agent-model-settings').click()
            await page.locator('#agentQuick button').last.click()
            box=page.locator('#agentAdvanced [name=trusted]')
            assert not await box.is_checked()
            await box.check()
            for theme in ['light','dark']:
                await page.evaluate("theme=>document.documentElement.dataset.theme=theme",theme)
                await page.locator('#agentAdvanced').screenshot(path=output/f'{theme}.png')
            await page.locator('#agentAdvanced [type=submit]').click()
            await page.locator('#agent-chat-input').fill("Проверь отчёт")
            await page.locator('#btn-agent-chat-send').click()
            button=page.locator('[data-review-change]').first
            await button.wait_for(timeout=25000)
            await page.wait_for_function("!document.querySelector('[data-review-change]')?.closest('.is-pending')")
            await page.locator('#agent-chat-panel').screenshot(path=output/'warning.png')
            await button.click()
            dialog=page.locator('dialog[open]')
            await dialog.locator('.aq-save').wait_for()
            await dialog.screenshot(path=output/'review.png')
            page.on("dialog",lambda d:d.accept())
            await dialog.locator('.aq-save').click()
            await button.wait_for(state='detached')
            assert outside.read_text()=="Исходный текст\n"
            print('PASS')
        finally:
            await page.screenshot(path=output/'last.png')
            await browser.close()

if __name__ == '__main__':
    fixture.smoke=smoke
    fixture.check()
