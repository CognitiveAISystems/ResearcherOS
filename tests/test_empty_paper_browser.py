"""The empty paper workspace has no tree chats and creates a local NeurIPS draft."""
from playwright.async_api import async_playwright, expect

import test_chat_conversations_e2e as fixture


async def smoke(url):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page()
        await page.add_init_script("localStorage.setItem('koi-app-variant','quick')")
        await page.goto(url + "?desktop=1&project=demo", wait_until="networkidle")
        entries = page.locator(".research-chat-entries [data-conversation]")
        await expect(entries.first).to_be_visible()
        await page.route("**/projects/demo/papers/default/files", lambda route: route.fulfill(
            json={"files": ["neurips_2025.sty"], "folders": []}
        ))
        await page.locator("#btn-paper").click()
        style = page.locator('[data-file="neurips_2025.sty"]')
        await expect(style).to_be_disabled()
        await style.evaluate("el => el.click()")
        await expect(page.locator("#btn-paper-generate")).to_be_visible()
        await expect(page.locator("#btn-paper-generate")).to_be_enabled()
        await expect(entries).to_have_count(0)
        await expect(page.locator("[data-research-add-chat]")).to_be_disabled()
        await page.route("**/projects/demo/paper?*", lambda route: route.abort())
        async with page.expect_response(lambda r: r.url.endswith("/compile")) as response:
            await page.locator("#btn-paper-generate").click()
        assert (await response.value).ok
        await expect(page.locator("#paper-frame canvas").first).to_be_visible(timeout=15000)
        await expect(style).to_be_enabled()
        await style.click()
        await expect(page.locator("#paper-source-preview")).to_be_visible()
        assert "neurips_2025" in await page.locator("#paper-tex-input").input_value()
        await expect(page.locator("[data-research-add-chat]")).to_be_enabled()
        await expect(entries).to_have_count(0)
        await page.locator("#paper-modal .modal-close").evaluate("el => el.click()")
        await expect(entries.first).to_be_visible()
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
