"""Check the self-contained review copy in Chromium. Run from the repository root."""
import os
import sys
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright, expect

document = Path(sys.argv[1]).read_bytes()
out = Path(sys.argv[2]) if len(sys.argv)>2 else None
if out:
    out.mkdir(exist_ok=True, parents=True)

class LocalPage(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/":
            self.send_response(204)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(document)

    def log_message(self, *args):
        pass

def check(browser, url, w, h):
    p = browser.new_page(viewport=dict(width=w,height=h),is_mobile=w<600,has_touch=w<600)
    p.set_default_timeout(3000)
    errors = []
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("requestfailed",lambda r: errors.append(r.url[:70]))
    p.goto(url)
    find = p.locator
    board = find("#board")
    def shot(name):
        if out and w in (1280,390,320):
            p.wait_for_timeout(170)
            p.screenshot(path=out / f"{name}-{w}.png")
    def click(selector):
        item = find(selector)
        item.tap() if w<600 else item.click()
    def scene(key):
        find("#scene").select_option(key)
    def theme(key):
        click(f"[data-look={key}]")
        expect(find("body")).to_have_attribute("data-theme",key)
    def layout(label):
        overflow = p.evaluate("document.documentElement.scrollWidth - innerWidth")
        assert overflow <= 0,(label,w,overflow)
        assert not errors,errors
    for name in ("focus","atlas","pulse"):
        theme(name)
        layout(name)
        hint = find(".instruction").bounding_box()
        assert hint["y"]+hint["height"] <= h,(name,w,hint)
        if name == "focus":
            assert board.bounding_box()["y"]+board.bounding_box()["height"] <= h,(w,h)
            cover = find("#banner .card-art").evaluate(
                "el => getComputedStyle(el, '::before').backgroundImage.startsWith('url(')")
            assert cover
        shot(name)
    theme("focus")
    click(".alternative")
    click('.choice:has-text("Назад")')
    for key in ["ArrowLeft"]+["ArrowDown"]*4+["Enter"]+["ArrowRight"]*3+["Enter"]:
        board.press(key)
    expect(find("#controls")).to_have_attribute("data-phase","launch")
    click('.launch-arrow[title$="Север"]')
    expect(find("#controls .primary")).to_have_text("Передать ход")
    click("#controls .primary")
    expect(find("#active-side")).to_contain_text("Чёрные")
    click("#undo")
    click("[data-turns='1']")
    expect(find("#forecast-status")).to_be_visible()
    click("#leavePreview")
    expect(find("#forecast-status")).to_be_hidden()
    log = find("#history").inner_text()
    scene("head-on")
    shot("launch")
    click(".launch-arrow.blocked")
    theme("atlas")
    expect(find("#launch-explanation")).to_contain_text("встречный запуск")
    click('.launch-arrow[title$="Восток"]')
    click("#controls .action")
    expect(find("#active-side")).to_have_text("Решено")
    theme("pulse")
    scene("split")
    click("#controls .action")
    layout("split")
    if w < 600:
        assert board.bounding_box()["y"] < find(".split-pair").first.bounding_box()["y"]
    shot("split")
    click('.choice:has(.split-pair):has-text("ладья C6")')
    expect(find("#active-side")).to_have_text("Решено")
    scene("blast")
    click('#controls .action:has-text("Взрыв · C5")')
    expect(find("#active-side")).to_have_text("Решено")
    scene("collapse")
    click('#controls .choice:has-text("Обрушить H")')
    expect(find("#active-side")).to_have_text("Решено")
    scene("turn")
    expect(find(".maneuver-arrow").first).to_be_visible()
    scene("finish")
    for key in ["ArrowLeft"]+["ArrowDown"]*4+["Enter"]+["ArrowRight"]*3+["Enter"]:
        board.press(key)
    for _ in range(2):
        click('.launch-arrow[title$="Север"]')
    if find("#controls").get_attribute("data-phase") == "pawns":
        click("#controls > .primary")
    click('#controls .action:has-text("Размен")')
    expect(find("#active-side")).to_have_text("Решено")
    scene("game")
    assert find("#history").inner_text()==log
    theme("focus")
    click("#rotate-left")
    click("#rotate-right")
    click("#toggle-cards")
    click('[data-id="move"]')
    expect(find("#rule-detail")).to_be_visible()
    click("#help")
    expect(find("#quick")).to_be_visible()
    click("#handbook form button")
    click("#restart")
    click("#confirm-restart")
    expect(find("#undo")).to_be_disabled()
    layout("reset")
    print("OK",w,h,flush=True)
    p.close()

with ThreadingHTTPServer(("127.0.0.1",0),LocalPage) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for size in [(1280,790),(320,568),(390,844),(768,1024),(1366,768)]:
        check(b,f"http://127.0.0.1:{server.server_port}/",*size)
    b.close()
    server.shutdown()
