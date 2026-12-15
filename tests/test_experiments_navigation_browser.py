"""Run directly against a disposable desktop workspace."""
from pathlib import Path
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(7000)
        await page.route("https://**/*", lambda route: route.abort())
        await page.goto(url + "?desktop=1&project=demo&board=board&card=card", wait_until="networkidle")
        report = page.locator("#card-report-modal")
        await expect(report).to_be_visible()
        await page.locator("#card-report-preview .report-block-placeholder").last.click()
        await page.locator("#card-report-preview textarea.report-block-input").fill("Проверка сохранения")
        await page.route("**/cards/card/report", lambda route: route.fulfill(
            status=409, json={"detail": "Save failed"}) if route.request.method == "PUT" else route.continue_())
        await page.locator("#btn-experiments").click()
        await expect(page.locator("#report-save-status")).to_contain_text("Save failed")
        await expect(report).to_be_visible()
        await expect(page.locator("#experiments-workspace")).to_be_hidden()
        await page.unroute("**/cards/card/report")
        await page.locator("#btn-experiments").click()
        await expect(report).to_be_hidden(timeout=2500)
        await expect(page.locator("#kanban-modal")).to_be_hidden()
        await expect(page.locator("#experiments-workspace")).to_be_visible()
        await expect(page.locator("#btn-experiments")).to_have_attribute("aria-current", "page")
        from koi.projects.reports import read_card_report
        assert "Проверка сохранения" in read_card_report("demo", "board", "card")["content"]
        assert "card=" not in page.url and "board=" not in page.url
        output = Path(__file__).resolve().parents[1] / ".run/ui-screenshots"
        output.mkdir(exist_ok=True, parents=True)
        await expect(page.locator(".workspace-dock [aria-current=page]")).to_have_count(1)
        await page.screenshot(animations="disabled", path=str(output / "report-to-experiments.png"))
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
