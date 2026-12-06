from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def test_matrix_visibility_navigation_and_scientific_nodes():
    projects = {
        name: {"id": name, "title": name, "workspace_project_id":"alpha", "boards": {}, "nodes": [
            {"id": "root", "parent_id": None, "node_type": "problem", "title": name},
            {"id": "cause", "parent_id": "root", "node_type": "cause", "title": "Причина"},
            {"id": "proof", "parent_id": "cause", "node_type": "cause_evidence", "title": "Доказательство"},
        ]} for name in ("alpha", "beta")
    }
    layouts = {name: {"revision": "r0", "positions": {}} for name in projects}
    subgraphs = {name: {"revision": "r0", "groups": []} for name in projects}
    layout_writes = []
    link_writes = []
    created_nodes = []
    tree_order = {'ids':['alpha', 'beta'], 'revision':'r0'}
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "web")))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            chrome = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
            browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            def api(route):
                path = urlparse(route.request.url).path
                if path.endswith('/tree-order'):
                    if route.request.method == 'PUT':
                        payload = route.request.post_data_json
                        assert payload['revision'] == tree_order['revision']
                        tree_order.update(ids=payload['ids'], revision='r1')
                        route.fulfill(json={'revision':'r1'}, headers={'Access-Control-Allow-Origin':'*'})
                    else:
                        route.fulfill(json=tree_order, headers={'Access-Control-Allow-Origin':'*'})
                    return
                if path.endswith('/graph-nodes') and route.request.method == 'POST':
                    project_id = path.split('/')[2]
                    payload = route.request.post_data_json
                    created_nodes.append(payload)
                    node_id = 'created' if len(created_nodes) == 1 else 'created-left'
                    node = {"id":node_id, "parent_id":payload['parent_id'], "node_type":payload['node_type'], "title":payload['title']}
                    siblings = projects[project_id]['nodes']
                    if payload.get('insertion_side') == 'left' and payload['parent_id']:
                        index = next((i for i, item in enumerate(siblings) if item['parent_id'] == payload['parent_id']), len(siblings))
                        siblings.insert(index, node)
                    else:
                        siblings.append(node)
                    route.fulfill(json={"project":projects[project_id], "node_id":node_id}, headers={"Access-Control-Allow-Origin": "*"})
                    return
                if path.endswith('/subgraphs'):
                    project_id = path.split('/')[2]
                    if route.request.method == 'PUT':
                        payload = route.request.post_data_json
                        subgraphs[project_id] = {"groups": payload['groups'], "revision": "r1"}
                        route.fulfill(json={"revision": "r1"}, headers={"Access-Control-Allow-Origin": "*"})
                    else:
                        route.fulfill(json=subgraphs[project_id], headers={"Access-Control-Allow-Origin": "*"})
                    return
                if path.endswith('/parent') and route.request.method == 'PUT':
                    project_id, node_id = path.split('/')[2], path.split('/')[4]
                    payload = route.request.post_data_json
                    link_writes.append((node_id, payload['parent_id']))
                    next(node for node in projects[project_id]['nodes'] if node['id'] == node_id)['parent_id'] = payload['parent_id']
                    route.fulfill(json=projects[project_id], headers={"Access-Control-Allow-Origin": "*"})
                    return
                if path.endswith('/tree-layout'):
                    project_id = path.split('/')[2]
                    if route.request.method == 'PUT':
                        payload = route.request.post_data_json
                        layout_writes.append(payload)
                        layouts[project_id] = {"positions": payload['positions'], "revision": "r1"}
                        route.fulfill(json={"revision": "r1"}, headers={"Access-Control-Allow-Origin": "*"})
                    else:
                        route.fulfill(json=layouts[project_id], headers={"Access-Control-Allow-Origin": "*"})
                    return
                data = {
                    "/projects/grouped": {"groups": [], "ungrouped": list(projects.values())},
                    "/projects": list(projects.values()),
                    "/desktop/archived-trees": {"ids": []},
                    "/desktop/hidden-trees": {"ids": []},
                    **{f"/projects/{key}": value for key, value in projects.items()},
                }.get(path, {})
                route.fulfill(json=data, headers={"Access-Control-Allow-Origin": "*"})
            page.route("http://127.0.0.1:8010/**", api)
            page.add_init_script("localStorage.setItem('koi-view-mode', 'chief')")
            page.goto(f"http://127.0.0.1:{server.server_port}/?project=alpha")
            page.wait_for_selector('.lab-project-frame[data-project-id="beta"]')
            assert page.evaluate("""() => {
              const v = document.querySelector('#mindmap-viewport').getBoundingClientRect();
              const c = document.querySelector('#mindmap-canvas');
              const expected = Math.min(v.width / parseFloat(c.style.width), v.height / parseFloat(c.style.height)) * .85;
              return Math.abs(new DOMMatrix(getComputedStyle(c).transform).a - expected) < .001;
            }""")
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            assert page.locator('#mindmap-viewport').evaluate("e => getComputedStyle(e).backgroundColor") == 'rgb(21, 22, 28)'
            page.evaluate("document.documentElement.dataset.theme = 'light'")
            page.locator('[data-view-mode="teamlead"]').first.click()
            page.wait_for_timeout(700)
            assert page.evaluate("""() => {
              const v = document.querySelector('#mindmap-viewport').getBoundingClientRect();
              const frames = [...document.querySelectorAll('.lab-project-frame')];
              const left = Math.min(...frames.map(e => parseFloat(e.style.left)));
              const right = Math.max(...frames.map(e => parseFloat(e.style.left) + parseFloat(e.style.width)));
              const height = parseFloat(frames[0].style.height) + 8;
              const expected = Math.min(v.width / (right - left + 8), v.height / height) * .8;
              const actual = new DOMMatrix(getComputedStyle(document.querySelector('#mindmap-canvas')).transform).a;
              return Math.abs(actual - expected) < .001;
            }""")
            page.locator('[data-view-mode="chief"]').first.click()
            page.wait_for_timeout(700)
            alpha = page.locator('.lab-project-frame[data-project-id="alpha"]')
            beta = page.locator('.lab-project-frame[data-project-id="beta"]')
            active_before = page.locator('.lab-project-frame.is-active').get_attribute('data-project-id')
            beta.evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
            assert page.locator('.lab-project-frame.is-active').get_attribute('data-project-id') == active_before
            page.keyboard.press('Escape')
            alpha.evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
            assert page.locator('.tree-selection-toolbar').is_visible()
            assert alpha.evaluate("e => e.classList.contains('is-tree-selected')")
            assert alpha.get_attribute('aria-pressed') == 'true'
            page.get_by_role('menuitem', name='Переместить').click()
            move_tool = page.get_by_role('button', name='Переместить дерево', exact=True)
            assert move_tool.get_attribute('aria-pressed') == 'true'
            move_tool.click()
            assert move_tool.get_attribute('aria-pressed') == 'false'
            move_tool.click()
            assert move_tool.get_attribute('aria-pressed') == 'true'
            a, b = alpha.bounding_box(), beta.bounding_box()
            page.mouse.move(a['x'] + 20, a['y'] + 20)
            page.mouse.down()
            page.mouse.move(b['x'] + b['width'] * .75, b['y'] + 20, steps=8)
            assert page.locator('.tree-move-ghost').count() == 1, (a, b)
            assert page.locator('.tree-move-ghost .node-wrap').count() == 3
            page.keyboard.press('Escape')
            page.mouse.up()
            assert page.locator('.tree-move-ghost').count() == 0
            assert tree_order['ids'] == ['alpha', 'beta']
            alpha.evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
            page.get_by_role('button', name='Переместить дерево', exact=True).click()
            page.mouse.move(a['x'] + 20, a['y'] + 20); page.mouse.down()
            page.mouse.move(b['x'] + b['width'] * .75, b['y'] + 20, steps=8)
            page.mouse.up()
            page.wait_for_function("parseFloat(document.querySelector('.lab-project-frame[data-project-id=alpha]').style.left) > parseFloat(document.querySelector('.lab-project-frame[data-project-id=beta]').style.left)", timeout=3000)
            assert tree_order['ids'] == ['beta', 'alpha']
            # Restore the original order for the remaining independent assertions.
            beta = page.locator('.lab-project-frame[data-project-id="beta"]')
            alpha = page.locator('.lab-project-frame[data-project-id="alpha"]')
            beta.evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
            page.get_by_role('menuitem', name='Переместить').click()
            a, b = alpha.bounding_box(), beta.bounding_box()
            page.mouse.move(b['x'] + 20, b['y'] + 20); page.mouse.down()
            page.mouse.move(a['x'] + a['width'] * .75, a['y'] + 20, steps=8); page.mouse.up()
            page.wait_for_function("parseFloat(document.querySelector('.lab-project-frame[data-project-id=beta]').style.left) > parseFloat(document.querySelector('.lab-project-frame[data-project-id=alpha]').style.left)")
            assert tree_order['ids'] == ['alpha', 'beta']
            assert page.locator('.canvas-navigation__crumbs button').count() == 3
            assert page.locator('.canvas-navigation__columns button').count() == 2
            page.locator('.tree-structure__toggle').click()
            page.get_by_role('button', name='Скрыть: alpha', exact=True).click()
            assert page.locator('.tree-structure__row button.is-mixed').count() == 1
            assert page.get_by_role('button', name='Центрировать: alpha', exact=True).is_disabled()
            page.get_by_role('button', name='Показать: alpha', exact=True).click()
            page.locator('.tree-structure__toggle').click()
            assert page.locator('.node-wrap[data-project-id="alpha"] .map-node').count() == 3
            edges = page.locator('.lab-tree-edges[data-project-id="alpha"] .tree-edge')
            assert all(' L' in path for path in edges.evaluate_all("es => es.map(e => e.getAttribute('d'))"))
            assert set(edges.evaluate_all("es => es.map(e => getComputedStyle(e).stroke)")) == {
                'rgb(22, 169, 154)', 'rgb(27, 150, 184)'}
            geometry = page.locator('.lab-project-frame[data-project-id="beta"]').evaluate("e => [e.style.left, e.style.width, e.style.height]")
            assert geometry[1:] == ["992px", "692px"]
            card = page.locator('.node-wrap[data-project-id="alpha"] .map-node').first
            assert card.evaluate("e => [e.style.width, e.style.height]") == ["300px", "84px"]
            page.locator('.lab-project-hide').first.evaluate("e => e.click()")
            assert page.locator('.lab-project-frame').count() == 1
            assert page.locator('.lab-project-frame[data-project-id="beta"]').evaluate("e => e.style.left") == geometry[0]
            page.locator('.tree-overview__toggle').click()
            assert page.locator('.tree-overview__tree').count() == 1
            page.locator('.tree-overview__hidden').click()
            page.locator('.tree-overview__hidden-list button').first.click()
            assert page.locator('.lab-project-frame').count() == 2
            assert not page.locator('.canvas-navigation__columns button').first.is_disabled()
            page.locator('body').click(position={"x": 700, "y": 800})
            page.keyboard.press('ArrowRight')
            page.wait_for_function("document.querySelector('.lab-project-frame.is-active')?.dataset.projectId === 'beta'")
            assert page.locator('.tree-overview__tree[data-project-id="beta"]').get_attribute('aria-current') == 'location'
            assert 'дерево 2' in page.locator('.tree-overview__status').inner_text()
            page.locator('[data-view-mode="researcher"]').first.click()
            page.wait_for_timeout(700)
            assert page.locator('#mindmap-canvas').evaluate("e => new DOMMatrix(getComputedStyle(e).transform).a") <= 1.1
            node = page.locator('.node-wrap[data-project-id="beta"][data-node-id="cause"] .map-node')
            node.click()
            assert node.locator('xpath=..').evaluate("e => e.classList.contains('is-selected-node')")
            box = node.bounding_box()
            page.evaluate('document.activeElement.blur()')
            camera_before_space = page.locator('#mindmap-canvas').evaluate('e => e.style.transform')
            page.keyboard.down('Space')
            page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width']/2 + 25, box['y'] + box['height']/2, steps=4)
            page.mouse.up()
            page.keyboard.up('Space')
            assert page.locator('#mindmap-canvas').evaluate('e => e.style.transform') != camera_before_space
            assert not layout_writes
            box = node.bounding_box()
            page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width']/2 + 5, box['y'] + box['height']/2)
            page.mouse.up()
            assert not layout_writes
            original_left = node.locator('xpath=..').evaluate("e => e.style.left")
            page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width']/2 + 35, box['y'] + box['height']/2, steps=4)
            page.keyboard.press('Escape')
            page.mouse.up()
            assert not layout_writes
            assert node.locator('xpath=..').evaluate("e => e.style.left") == original_left
            page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width']/2 + 35, box['y'] + box['height']/2, steps=4)
            page.mouse.up()
            page.wait_for_function("document.querySelector('.node-wrap.is-selected-node') !== null")
            page.wait_for_timeout(200)
            assert len(layout_writes) == 1
            assert layout_writes[0]['positions']['cause']['x'] > 0
            offset = page.locator('.node-wrap[data-project-id="beta"][data-node-id="cause"]').evaluate("e => parseFloat(e.style.left)") - page.locator('.node-wrap[data-project-id="beta"][data-node-id="root"]').evaluate("e => parseFloat(e.style.left)")
            mini = page.locator('.tree-overview__map')
            tile = page.locator('.tree-overview__tree').first
            width = tile.evaluate("e => parseFloat(e.style.width)")
            camera = page.locator('#mindmap-canvas').evaluate("e => e.style.transform")
            box = mini.bounding_box()
            page.mouse.move(box['x'] + 10, box['y'] + 10)
            page.mouse.wheel(0, -100)
            page.wait_for_timeout(100)
            assert page.locator('.tree-overview__tree').first.evaluate("e => parseFloat(e.style.width)") > width
            assert page.locator('#mindmap-canvas').evaluate("e => e.style.transform") == camera
            page.mouse.move(box['x'] + 40, box['y'] + 40)
            page.mouse.down()
            page.mouse.move(box['x'] + 100, box['y'] + 80, steps=4)
            page.mouse.up()
            assert page.locator('#mindmap-canvas').evaluate("e => e.style.transform") != camera
            old_scale = page.locator('#mindmap-canvas').evaluate("e => new DOMMatrix(getComputedStyle(e).transform).a")
            page.locator('.tree-overview__zoom [data-zoom-in]').click()
            new_scale = page.locator('#mindmap-canvas').evaluate("e => new DOMMatrix(getComputedStyle(e).transform).a")
            assert abs(new_scale - min(3, old_scale * 1.25)) < .001
            page.reload()
            page.wait_for_selector('.node-wrap[data-project-id="beta"][data-node-id="cause"]')
            restored_offset = page.locator('.node-wrap[data-project-id="beta"][data-node-id="cause"]').evaluate("e => parseFloat(e.style.left)") - page.locator('.node-wrap[data-project-id="beta"][data-node-id="root"]').evaluate("e => parseFloat(e.style.left)")
            assert abs(offset - restored_offset) < .01
            page.locator('[data-view-mode="researcher"]').first.click()
            page.wait_for_timeout(700)
            root = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"]')
            root.locator('.map-node').hover()
            handle = root.locator('.node-link-handle').bounding_box()
            proof = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="proof"] .map-node').bounding_box()
            page.mouse.move(handle['x'] + handle['width']/2, handle['y'] + handle['height']/2)
            page.mouse.down()
            page.mouse.move(proof['x'] + proof['width']/2, proof['y'] + proof['height']/2, steps=4)
            page.keyboard.press('Escape')
            page.mouse.up()
            assert not link_writes
            root.locator('.map-node').hover()
            page.mouse.move(handle['x'] + handle['width']/2, handle['y'] + handle['height']/2)
            page.mouse.down()
            page.mouse.move(handle['x'] + 100, handle['y'] + 70, steps=4)
            page.mouse.up()
            assert page.locator('.subgraph-dialog[open] select[name="type"]').count() == 1
            page.keyboard.press('Escape')
            assert not created_nodes
            root.locator('.map-node').hover()
            page.mouse.move(handle['x'] + handle['width']/2, handle['y'] + handle['height']/2)
            page.mouse.down()
            page.mouse.move(proof['x'] + proof['width']/2, proof['y'] + proof['height']/2, steps=4)
            page.mouse.up()
            page.wait_for_timeout(200)
            assert link_writes == [('proof', 'root')]
            proof_wrap = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="proof"]')
            proof_wrap.locator('.map-node').hover()
            incoming = proof_wrap.locator('.node-link-handle--incoming').bounding_box()
            cause = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="cause"] .map-node').bounding_box()
            page.mouse.move(incoming['x'] + incoming['width']/2, incoming['y'] + incoming['height']/2)
            page.mouse.down()
            page.mouse.move(cause['x'] + cause['width']/2, cause['y'] + cause['height']/2, steps=4)
            page.mouse.up()
            page.wait_for_timeout(200)
            assert link_writes == [('proof', 'root'), ('proof', 'cause')]
            page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"] .map-node').click()
            page.locator('.node-wrap[data-project-id="alpha"][data-node-id="cause"] .map-node').click(modifiers=['Shift'])
            page.locator('.subgraph-toolbar [data-group]').click()
            page.locator('.subgraph-dialog[open] input').fill('Группа')
            page.locator('.subgraph-dialog[open] button[type="submit"]').click()
            group = page.locator('.node-wrap[data-project-id="alpha"] .map-node.sub')
            group.wait_for()
            assert page.locator('.node-wrap[data-project-id="alpha"] .map-node').count() == 2
            group.click(button='right')
            page.get_by_role('menuitem', name='Редактировать', exact=True).click()
            page.locator('.subgraph-dialog[open] input').fill('Группа 2')
            page.locator('.subgraph-dialog[open] button[type="submit"]').click()
            page.wait_for_timeout(100)
            box = group.bounding_box()
            x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
            page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 25, y, steps=4); page.mouse.up()
            page.wait_for_timeout(200)
            assert abs(layout_writes[-1]['positions']['root']['x'] - layout_writes[-1]['positions']['cause']['x']) < .01
            group.dblclick()
            page.wait_for_timeout(700)
            assert page.locator('.node-wrap[data-project-id="alpha"] .map-node').count() == 2
            assert page.locator('.node-wrap[data-project-id="alpha"][data-node-id="proof"]').count() == 0
            assert page.locator('.canvas-navigation__crumbs button').last.inner_text() == 'Группа 2'
            page.locator('.node-wrap[data-project-id="alpha"][data-node-id="cause"] .map-node').click()
            page.locator('.subgraph-toolbar [data-group]').click()
            page.locator('.subgraph-dialog[open] input').fill('Вложенный')
            page.locator('.subgraph-dialog[open] button[type="submit"]').click()
            nested = page.locator('.node-wrap[data-project-id="alpha"] .map-node.sub')
            nested.wait_for()
            nested.dblclick()
            page.wait_for_timeout(700)
            assert page.locator('.canvas-navigation__crumbs button').last.inner_text() == 'Вложенный'
            assert page.locator('.node-wrap[data-project-id="alpha"][data-node-id="cause"]').count() == 1
            page.locator('.subgraph-toolbar [data-ungroup]').click()
            page.wait_for_timeout(300)
            assert page.locator('.canvas-navigation__crumbs button').last.inner_text() == 'Группа 2'
            page.locator('.subgraph-toolbar [data-back]').click()
            page.locator('.node-wrap[data-project-id="alpha"] .map-node.sub').click()
            page.locator('.subgraph-toolbar [data-ungroup]').click()
            page.wait_for_function("document.querySelectorAll('.node-wrap[data-project-id=alpha] .map-node').length === 3")
            assert not subgraphs['alpha']['groups']
            transform = page.locator('#mindmap-canvas').evaluate('e => e.style.transform')
            page.locator('.lab-project-frame[data-project-id="alpha"]').evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
            assert page.locator('#mindmap-canvas').evaluate('e => e.style.transform') == transform
            page.locator('.canvas-node-context [data-create]').click(timeout=3000)
            page.keyboard.press('Escape')
            assert not created_nodes
            page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"] .map-node').click()
            page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"] .node-create-child').click()
            dialog_box = page.locator('.subgraph-dialog[open]').bounding_box()
            assert abs(dialog_box['x'] + dialog_box['width'] / 2 - 720) < 2
            assert abs(dialog_box['y'] + dialog_box['height'] / 2 - 450) < 2
            page.locator('.subgraph-dialog[open] input[name="title"]').fill('Черновик')
            page.keyboard.press('Escape')
            assert not created_nodes
            page.locator('.subgraph-toolbar [data-add]').click()
            page.locator('.subgraph-dialog[open] input[name="title"]').fill('Новая причина')
            page.locator('.subgraph-dialog[open] select[name="type"]').select_option('cause')
            page.locator('.subgraph-dialog[open] button[type="submit"]').click()
            page.wait_for_selector('.node-wrap[data-project-id="alpha"][data-node-id="created"]')
            assert len(created_nodes) == 1
            child_y = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="created"]').evaluate("e => parseFloat(e.style.top)")
            parent_y = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"]').evaluate("e => parseFloat(e.style.top)")
            assert child_y - parent_y >= 172
            assert {key:created_nodes[0][key] for key in ('parent_id', 'node_type', 'title')} == {
                "parent_id":"root", "node_type":"cause", "title":"Новая причина"}
            assert len(created_nodes[0]['request_id']) == 32
            assert created_nodes[0]['insertion_side'] == 'right'
            parent = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="root"]')
            parent.locator('.map-node').hover()
            handle = parent.locator('.node-link-handle').bounding_box()
            parent_box = parent.locator('.map-node').bounding_box()
            page.mouse.move(handle['x'] + handle['width']/2, handle['y'] + handle['height']/2)
            page.mouse.down()
            page.mouse.move(parent_box['x'] - 35, parent_box['y'] + parent_box['height']/2, steps=5)
            page.mouse.up()
            page.locator('.subgraph-dialog[open] input[name="title"]').fill('Слева')
            page.locator('.subgraph-dialog[open] button[type="submit"]').click()
            page.wait_for_selector('.node-wrap[data-project-id="alpha"][data-node-id="created-left"]')
            assert created_nodes[-1]['insertion_side'] == 'left'
            left = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="created-left"]').evaluate("e => parseFloat(e.style.left)")
            right = page.locator('.node-wrap[data-project-id="alpha"][data-node-id="created"]').evaluate("e => parseFloat(e.style.left)")
            assert left < right
            if page.locator('.tree-overview__panel').is_hidden():
                page.locator('.tree-overview__toggle').click()
            page.set_viewport_size({'width':320, 'height':700})
            page.wait_for_function("() => { const w = document.querySelector('.tree-overview__map').clientWidth; return w > 0 && w <= 214; }", timeout=3000)
            assert page.locator('.tree-overview__map').bounding_box()['x'] >= 0
            assert abs(page.locator('#agent-chat-panel .conversation-rail').bounding_box()['width'] - 68) < 1
            page.locator('#btn-agent-chat').click()
            assert page.locator('#workspace').evaluate("e => e.classList.contains('is-chat-list-hidden')")
            assert abs(page.locator('#agent-chat-panel').bounding_box()['width'] - 68) < 1
            assert page.locator('#mindmap-viewport').is_visible()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


def test_elastic_drag_switches_to_next_project_row():
    projects = {name: {"id": name, "title": name, "boards": {}, "nodes": [
        {"id": "root", "parent_id": None, "node_type": "problem", "title": name},
    ]} for name in ("alpha", "beta")}

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "web")))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            chrome = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
            browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            def api(route):
                path = urlparse(route.request.url).path
                data = {
                    "/projects/grouped": {"groups": [
                        {"id": "row1", "title": "Row 1", "projects": [projects["alpha"]]},
                        {"id": "row2", "title": "Row 2", "projects": [projects["beta"]]},
                    ], "ungrouped": []},
                    "/projects": list(projects.values()),
                    "/desktop/archived-trees": {"ids": []},
                    "/desktop/hidden-trees": {"ids": []},
                    **{f"/projects/{key}": value for key, value in projects.items()},
                }.get(path, {})
                route.fulfill(json=data, headers={"Access-Control-Allow-Origin": "*"})
            page.route("http://127.0.0.1:8010/**", api)
            page.add_init_script("localStorage.setItem('koi-view-mode', 'chief')")
            page.goto(f"http://127.0.0.1:{server.server_port}/?project=alpha")
            page.wait_for_selector('.lab-project-frame[data-project-id="beta"]')
            page.locator('[data-view-mode="teamlead"]').first.click()
            page.wait_for_timeout(700)
            viewport = page.locator('#mindmap-viewport').bounding_box()
            x = viewport['x'] + 100
            start = viewport['y'] + viewport['height'] - 50
            page.mouse.move(x, start)
            page.mouse.down()
            page.mouse.move(x, viewport['y'] + 30, steps=12)
            page.mouse.up()
            page.wait_for_function("document.querySelector('.lab-project-frame.is-active')?.dataset.projectId === 'beta'", timeout=5000)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
