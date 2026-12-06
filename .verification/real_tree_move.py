from pathlib import Path
import os
from playwright.sync_api import sync_playwright

url = os.environ.get('RESEARCHOS_AUDIT_URL', 'http://127.0.0.1:49808/')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.add_init_script("localStorage.setItem('koi-view-mode', 'chief')")
    page.goto(url + '?desktop=1&project=demo2')
    try:
        page.wait_for_selector('.lab-project-frame[data-project-id="demo2"]', timeout=7000)
    except Exception:
        page.screenshot(path='.verification/isolated/move-debug.png')
        print('PAGE', page.title(), page.locator('body').inner_text()[:1000])
        raise
    response = page.request.get(url + 'api/projects/demo2/tree-order').json()
    ids = response['ids']
    assert len(ids) == 2, ids
    source = page.locator(f'.lab-project-frame[data-project-id="{ids[0]}"]')
    target = page.locator(f'.lab-project-frame[data-project-id="{ids[1]}"]')
    source.evaluate("e => e.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2,clientX:700,clientY:200}))")
    page.get_by_role('menuitem', name='Переместить').click()
    a, b = source.bounding_box(), target.bounding_box()
    page.mouse.move(a['x'] + 12, a['y'] + 12); page.mouse.down()
    page.mouse.move(b['x'] + b['width'] * .75, b['y'] + 12, steps=8)
    assert page.locator('.tree-move-ghost').count() == 1
    page.screenshot(path=str(Path('.verification/isolated/demo-tree-move.png')))
    page.mouse.up()
    page.wait_for_function("ids => fetch('/api/projects/demo2/tree-order').then(r => r.json()).then(o => o.ids[0] === ids[1])", arg=ids)
    page.reload()
    page.wait_for_selector('.lab-project-frame[data-project-id="demo2"]')
    assert page.request.get(url + 'api/projects/demo2/tree-order').json()['ids'] == ids[::-1]
    current = page.request.get(url + 'api/projects/demo2/tree-order').json()
    assert page.request.put(url + 'api/projects/demo2/tree-order', data={'revision':current['revision'], 'ids':ids}).ok
    project = page.request.get(url + 'api/projects/demo2').json()
    node = project['nodes'][0]
    endpoint = url + f"api/projects/demo2/nodes/{node['id']}"
    try:
        assert page.request.patch(endpoint, data={'title':'Проверка сохранения'}).ok
        reloaded = page.request.get(url + 'api/projects/demo2').json()
        assert next(item for item in reloaded['nodes'] if item['id'] == node['id'])['title'] == 'Проверка сохранения'
    finally:
        assert page.request.patch(endpoint, data={'title':node['title']}).ok
    payload = {'title':'Проверка дерева', 'statements':['Проверка дерева', 'Проблема', 'Причина', 'Доказательство'], 'request_id':'c' * 32}
    created = page.request.post(url + 'api/projects/demo/trees', data=payload)
    assert created.ok, created.text()
    tree = created.json()
    assert all(item['id'].startswith(tree['id'] + '-') for item in tree['nodes'])
    retry = page.request.post(url + 'api/projects/demo/trees', data=payload)
    assert retry.ok and retry.json()['id'] == tree['id']
    assert page.request.get(url + 'api/projects/' + tree['id']).ok
    print('Real server: move, reload, node save, new tree and retry passed')
    browser.close()
