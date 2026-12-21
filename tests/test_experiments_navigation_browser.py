"""Run directly against a disposable desktop workspace."""
from pathlib import Path
from playwright.async_api import async_playwright, expect
import test_chat_conversations_e2e as fixture


async def smoke(url):
    from koi import experiments
    run, = experiments.attach("demo", "card", "Сбор демонстраций", None)
    prior, = experiments.attach("demo", "card", "Проверка покрытия", None)
    experiments.journal("demo", run["id"], actor="Дебагер", note="Проверил конфигурацию. Не хватает 90 инструкций.\nСледующий шаг — сверить исходную выборку.")
    with experiments.database() as db:
        db.execute("UPDATE runs SET host='demo-host', status='ssh_error', updated=1700000000 WHERE id=?", (run["id"],))
        db.execute("UPDATE runs SET status='archived' WHERE id=?", (prior["id"],))
        db.execute("INSERT INTO training_state VALUES (?, 'failed', 1)", (prior["id"],))
        db.executemany("INSERT INTO points VALUES(?,?,?,?)", [(run["id"], "loss", 1, 2.), (run["id"], "loss", 2, 1.)])
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page(viewport={"width": 1440, "height": 900}, locale="ru-RU")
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
        await expect(page.locator(".exp-runs")).to_contain_text("Данные сохранены")
        await expect(page.locator(".exp-runs")).to_contain_text("Архив")
        await expect(page.locator(".exp-plots canvas").first).to_be_visible()
        await page.screenshot(animations="disabled", path=str(output / "report-to-experiments.png"))
        trigger = page.get_by_role("button", name="Отчёт · Сбор демонстраций")
        await expect(page.locator(".exp-report")).to_have_count(2)
        await trigger.click()
        journal = page.locator(".exp-journal")
        await expect(journal.locator("article")).to_have_count(2)
        await expect(journal.locator("article").first).to_contain_text("90 инструкций")
        await page.screenshot(path=output/"run-journal.png")
        await page.set_viewport_size({"width":390,"height":800})
        await page.evaluate("document.documentElement.dataset.theme = 'dark'")
        await page.screenshot(path=output/"run-journal-narrow.png")
        await page.keyboard.press("Escape")
        await expect(journal).to_have_count(0)
        await expect(trigger).to_be_focused()
        await expect(page.locator(".exp-runs input").first).to_be_checked()
        await browser.close()


if __name__ == "__main__":
    fixture.smoke = smoke
    fixture.check()
