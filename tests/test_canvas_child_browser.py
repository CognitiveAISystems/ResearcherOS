"""Exercise both canvas insertion gestures against the node handler and project.md."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from fastapi import HTTPException
from playwright.sync_api import expect, sync_playwright

from api.routers.projects import post_node
from api.schemas import CreateNodeBody
from koi.core.md_io import parse_project_md, serialize_project_md
from koi.core.models import Node, Project
from koi.projects import commands
from koi.projects.views import project_to_client


def test_canvas_child_round_trip(tmp_path, monkeypatch):
    path = tmp_path / "project.md"
    root = Node(id="root", node_type="topic", title="Тестовое дерево", project_id="demo")
    problem = Node(id="p", parent_id=root.id, node_type="problem", title="Проблема", project_id="demo")
    path.write_text(serialize_project_md(Project(id="demo", title=root.title, nodes=[root, problem])))

    def load(project_id):
        return parse_project_md(path.read_text(), project_id=project_id)

    monkeypatch.setattr(commands, "_require_project", load)
    monkeypatch.setattr(commands.repository, "save_project", lambda project: path.write_text(serialize_project_md(project)))
    monkeypatch.setattr(commands, "_enqueue_sync", lambda *args: None)

    def api(route):
        endpoint = urlparse(route.request.url).path
        project = project_to_client(load("demo"))
        if endpoint == "/projects/demo/nodes" and route.request.method == "POST":
            try:
                data = post_node("demo", CreateNodeBody(**route.request.post_data_json))
            except HTTPException as exc:
                route.fulfill(status=exc.status_code, json={"detail": exc.detail})
                return
        else:
            data = {"/projects/grouped": {"groups": [], "ungrouped": [project]},
                    "/projects/demo": project, "/projects": [project],
                    "/desktop/archived-trees": {"ids": []}}.get(endpoint, {})
        route.fulfill(json=data)

    web = Path(__file__).resolve().parents[1] / "web"
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(web)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page(locale="ru-RU", viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("http://127.0.0.1:8010/**", api)
            page.add_init_script("localStorage.setItem('koi-app-variant','quick')")
            page.goto(f"http://127.0.0.1:{server.server_port}/?project=demo")
            parent = page.locator('.node-wrap[data-node-id="p"]')
            actions = page.locator(".node-action-menu:popover-open")
            for dismiss in ("keyboard", "outside"):
                parent.locator(".map-node").click(button="right")
                page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                expect(actions).to_be_visible(timeout=1500)
                if dismiss == "keyboard":
                    page.keyboard.press("Escape")
                else:
                    page.mouse.click(620, 250)
                expect(actions).to_have_count(0)
            parent.locator(".map-node").click()
            plus = parent.get_by_role("button", name="Добавить узел")
            plus.click()
            menu = page.locator("#canvas-child-type-menu")
            option = menu.get_by_role("button", name="Метод", exact=True)
            option.hover()
            expect(page.locator(".canvas-child-ghost")).to_be_visible()
            option.click()
            title = page.get_by_role("textbox", name="Содержимое узла")
            expect(title).to_be_focused()
            title.press("Escape")
            expect(title).to_have_count(0)
            assert len(load("demo").nodes) == 2

            handle = parent.get_by_role("button", name="Создать связанный узел")
            bounds = handle.bounding_box()
            x = bounds["x"] + bounds["width"] / 2
            y = bounds["y"] + bounds["height"] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x - 95, y + 50, steps=5)
            expect(page.locator(".canvas-pending-link")).to_be_visible()
            page.mouse.up()
            expect(menu.get_by_text("Создать связанный узел")).to_be_visible()
            option.click()
            expect(page.locator(".canvas-pending-link")).to_have_count(0)
            title.fill("Проверка выборки")
            form = page.locator(".canvas-inline-child")
            form.get_by_label("Тип связи").select_option("hypothesis")
            form.get_by_label("Подпись связи").fill("Больше примеров снизят ошибку")
            form.get_by_role("button", name="Сохранить").click()
            expect(form).to_have_count(0)
            page.reload()
            expect(page.locator(".map-node.method")).to_contain_text("Проверка выборки")
            added = load("demo").nodes[-1]
            assert (added.parent_id, added.edge_type.value, added.edge_label) == (
                "p", "hypothesis", "Больше примеров снизят ошибку")
            assert len(load("demo").nodes) == 3
            method = page.locator(".node-wrap", has=page.locator(".map-node.method"))
            method.locator(".map-node").click()
            expect(method.get_by_role("button", name="Добавить узел")).to_have_count(0)
            parent.locator(".map-node").click()
            plus.click()
            menu.get_by_role("button", name="Причина", exact=True).click()
            title.fill("Новая причина")
            title.press("Control+Enter")
            expect(form).to_have_count(0)
            page.reload()
            expect(page.locator(".map-node.cause")).to_contain_text("Новая причина")
            assert not errors
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
