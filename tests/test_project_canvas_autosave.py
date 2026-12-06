from pathlib import Path

from playwright.sync_api import sync_playwright


def test_canvas_autosaves_and_blocks_switch_on_failure():
    root = Path(__file__).resolve().parents[1]
    chrome = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
        page = browser.new_page()

        def serve(route):
            path = route.request.url.split("/", 3)[-1]
            if path == "index.html":
                route.fulfill(content_type="text/html", body='<div class="canvas-wrap"></div>')
            elif path == "excalidraw-frame.html":
                route.fulfill(content_type="text/html", body="""<script>
                  parent.postMessage({type:'canvas-load'}, '*');
                  onmessage = e => {
                    if(e.data.type === 'canvas-init') parent.postMessage({type:'canvas-ready'}, '*');
                    if(e.data.type === 'canvas-save') parent.postMessage({type:'canvas-snapshot',scene:'{}',version:'v1'}, '*');
                    if(e.data.type === 'canvas-saved') parent.postMessage({type:'canvas-dirty',dirty:false}, '*');
                  };
                  function edit(){parent.postMessage({type:'canvas-dirty',dirty:true}, '*')}
                </script>""")
            else:
                file = root / "web" / path
                route.fulfill(content_type="text/javascript", body=file.read_text(encoding="utf-8"))

        page.route("http://research.test/**", serve)
        page.goto("http://research.test/index.html")
        page.evaluate("""async () => {
          const {KoiApi} = await import('./api.js');
          KoiApi.getCanvas = async () => ({revision:'r0', scene:null});
          window.saves = [];
          KoiApi.saveCanvas = async (id, revision, scene) => {
            saves.push({id, revision, scene});
            if (window.failSave) throw new Error('save failed');
            return {revision:'r1'};
          };
          const {openProjectCanvas} = await import('./project-canvas.js');
          openProjectCanvas('demo', 'Demo');
        }""")
        frame = page.frame_locator("iframe")
        page.wait_for_function("document.querySelector('[role=status]').textContent === ''")
        frame.locator("body").evaluate("() => edit()")
        page.wait_for_function("saves.length === 1")
        page.wait_for_function("document.querySelector('[role=status]').textContent === 'Сохранено'")
        assert page.evaluate("saves[0].revision") == "r0"
        page.evaluate("window.failSave = true")
        frame.locator("body").evaluate("() => edit()")
        page.wait_for_function("document.querySelector('[role=status]').textContent === 'save failed'")
        assert not page.evaluate("document.querySelector('.project-canvas').requestSectionClose()")
        assert page.locator(".project-canvas").is_visible()
        browser.close()
