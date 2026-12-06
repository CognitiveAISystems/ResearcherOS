from pathlib import Path

from playwright.sync_api import sync_playwright


def test_wheel_zoom_pan_and_embedded_scroll():
    root = Path(__file__).resolve().parents[1]
    chrome = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
        page = browser.new_page()
        page.route("http://camera.test/**", lambda route: route.fulfill(
            content_type="text/javascript" if route.request.url.endswith(".js") else "text/html",
            body=(root / "web/lab-canvas.js").read_text(encoding="utf-8") if route.request.url.endswith(".js")
            else '<div id="view" style="width:800px;height:600px"><div id="canvas"><textarea></textarea><button class="map-node">node</button></div></div>',
        ))
        page.goto("http://camera.test/")
        page.evaluate("""async () => {
          const {MindmapCamera} = await import('./lab-canvas.js');
          window.camera = new MindmapCamera(document.querySelector('#view'), document.querySelector('#canvas'));
          window.clicks = 0;
          document.querySelector('.map-node').addEventListener('click', () => clicks++);
          window.fire = (target, options) => target.dispatchEvent(new WheelEvent('wheel', {bubbles:true, cancelable:true, ...options}));
        }""")
        page.locator('.map-node').click()
        assert page.evaluate('clicks') == 1
        box = page.locator('.map-node').bounding_box()
        page.mouse.move(box['x'] + 10, box['y'] + 10)
        page.mouse.down()
        page.mouse.move(box['x'] + 30, box['y'] + 10, steps=3)
        page.mouse.up()
        assert page.evaluate('clicks') == 1
        assert page.evaluate('camera.x') == 20
        page.evaluate('camera.world = {x:0,y:0,width:800,height:600}; camera.x = 400; camera.y = 0; camera._apply()')
        page.mouse.move(400, 300); page.mouse.down()
        page.mouse.move(600, 300, steps=4); page.mouse.up()
        assert page.evaluate('camera.x') == 400
        page.evaluate('camera.x = 0; camera.y = 0; camera._apply()')
        page.evaluate("fire(document.querySelector('#view'), {deltaY:100, clientX:100, clientY:100})")
        assert abs(page.evaluate("camera.scale") - 0.8607079764) < 1e-8
        before = page.evaluate("camera.x")
        page.evaluate("fire(document.querySelector('#view'), {deltaY:40, shiftKey:true})")
        assert abs(page.evaluate("camera.x") - (before - 40)) < 1e-8
        scale = page.evaluate("camera.scale")
        page.evaluate("fire(document.querySelector('textarea'), {deltaY:100})")
        assert page.evaluate("camera.scale") == scale
        page.evaluate("camera.world = {x:-200,y:100,width:400,height:200}; camera.fitWorld()")
        assert abs(page.evaluate("camera.x + (camera.world.x + camera.world.width / 2) * camera.scale") - 400) < 1e-8
        assert abs(page.evaluate("camera.y + (camera.world.y + camera.world.height / 2) * camera.scale") - 300) < 1e-8
        page.evaluate("""() => {
          camera.x = 0; camera.y = 0; camera.scale = 1; camera._apply();
          camera.getPanContext = () => ({rowTop:0,rowBottom:1000,hasAbove:true,hasBelow:true});
          window.transitions = [];
          camera.onPanTransition = direction => { transitions.push(direction); return true; };
        }""")
        page.mouse.move(400, 200)
        page.mouse.down()
        page.mouse.move(400, 480, steps=4)
        page.mouse.up()
        page.wait_for_timeout(700)
        assert page.evaluate("transitions.length") == 0
        assert abs(page.evaluate("(300-camera.y)/camera.scale") - 180) < 1
        page.mouse.move(400, 100)
        page.mouse.down()
        page.mouse.move(400, 500, steps=5)
        page.mouse.up()
        assert page.evaluate("transitions") == ['up']
        page.emulate_media(reduced_motion='reduce')
        page.evaluate('camera._animateTo(100, 200, 1.3, 600)')
        assert page.evaluate('[camera.x, camera.y, camera.scale, camera._anim]') == [100, 200, 1.3, None]
        browser.close()
