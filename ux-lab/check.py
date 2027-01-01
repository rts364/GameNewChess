"""Check the self-contained review copy in Chromium. Run from the repository root."""
import math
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
    def cell(square):
        # Centre of a square in the initial 8 by 12 projection, in CSS pixels.
        box = board.bounding_box()
        width,height = box["width"],box["height"]
        limit = (height-100)/(12*.58+.2)
        top = max(56 if width-8*limit<200 else 40, math.ceil(limit*.42+7))
        space = height-top-60
        unit = min((width-56)/8,space/(12*.58+.2))
        row = min(unit*.86,(space-unit*.2)/12)
        x = width/2 + (ord(square[0])-ord("A")-3.5)*unit
        y = top + (space-unit*.2)/2 + (int(square[1:])-6.5)*row
        (board.tap if w<600 else board.click)(position={"x":x, "y":y})
    def scene(title):
        click("#puzzles")
        click(f'[data-puzzle]:has-text("{title}")')
    def phase(name):
        expect(find("#controls")).to_have_attribute("data-phase",name)
    def layout(label):
        overflow = p.evaluate("document.documentElement.scrollWidth - innerWidth")
        assert overflow <= 0,(label,w,overflow)
        assert not errors,errors
    layout("start")
    hint = find(".instruction").bounding_box()
    assert hint["y"]+hint["height"] <= h,(w,hint)
    assert board.bounding_box()["y"]+board.bounding_box()["height"] <= h,(w,h)
    assert not find("#controls button[data-action]").count()
    assert find(".rule-card.available .card-art").first.evaluate(
        "el => getComputedStyle(el, '::before').backgroundImage.startsWith('url(')")
    shot("atlas")
    cell("C10")
    phase("move")
    assert not find("#controls button[data-action]").count()
    cell("F10")
    phase("launch")
    click('.launch-arrow[title$="Север"]')
    shot("turn")
    click(".maneuver-arrow[title$='вправо']")
    expect(find("#active-side")).to_contain_text("Чёрные")
    click("#undo")
    phase("pawns")
    click("[data-turns='1']")
    expect(find("#forecast-status")).to_be_visible()
    expect(find("#board-skip button")).to_be_hidden()
    click("#leavePreview")
    expect(find("#forecast-status")).to_be_hidden()
    click("#board-skip button")
    cell("F3")
    cell("C3")
    click('.launch-arrow[title$="Юг"]')
    click('.launch-arrow[title$="Восток"]')
    click("#board-skip button")
    cell("C8")
    cell("F8")
    click('.launch-arrow[title$="Восток"]')
    phase("pawns")
    click(".maneuver-arrow[title$='вправо']")
    phase("clashes")
    expect(find("#turn")).to_contain_text("Ход 3")
    skip = find("#board-skip button")
    expect(skip).to_have_text("Оставить столкновения")
    assert skip.bounding_box()["y"] == find("#undo").bounding_box()["y"]
    assert skip.bounding_box()["y"] < find("#controls .action").first.bounding_box()["y"]
    shot("clashes")
    click("#board-skip button")
    expect(find("#turn")).to_contain_text("Ход 4")
    click("#undo")
    phase("clashes")
    click("#undo")
    phase("pawns")
    click(".maneuver-arrow[title$='влево']")
    phase("clashes")
    cell("C8")
    expect(find(".split-pair").first).to_be_visible()
    log = find("#history").inner_text()
    scene("Почему нет стрелки")
    shot("launch")
    click(".launch-arrow.blocked")
    expect(find("#launch-explanation")).to_contain_text("встречный запуск")
    click('.launch-arrow[title$="Восток"]')
    cell("E8")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Освободите ладью")
    cell("C5")
    layout("split")
    if w < 600:
        assert board.bounding_box()["y"] < find(".split-pair").first.bounding_box()["y"]
    shot("split")
    cell("C6")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Линия взрыва")
    cell("C5")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Какой край обрушить")
    cell("H5")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Поворот на 90")
    click(".maneuver-arrow[title$='вправо']")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Второй король")
    cell("C1")
    cell("B1")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Мост над пропастью")
    cell("B3")
    expect(find("#active-side")).to_have_text("Решено")
    scene("Победный ход")
    cell("C10")
    cell("F10")
    for _ in range(2):
        click('.launch-arrow[title$="Север"]')
    cell("F8")
    expect(find("#active-side")).to_have_text("Решено")
    click("#backGame")
    assert find("#history").inner_text()==log
    click("#rotate-left")
    click("#rotate-right")
    click("#toggle-cards")
    click("#toggle-cards")
    click('[data-id="move"]')
    expect(find("#rule-detail")).to_be_visible()
    click("#help")
    expect(find("#quick")).to_be_visible()
    click("#handbook form button")
    click("#restart")
    click("#full")
    click('input[value="passes"]')
    click("#confirm-restart")
    expect(find("#undo")).to_be_disabled()
    expect(find("#players .player .reserve")).to_have_text(["Земля 2/2", "Земля 2/2"])
    cell("C10")
    cell("F10")
    click('.launch-arrow[title$="Запад"]')
    click(".maneuver-arrow[title$='вправо']")
    phase("pawns")
    expect(find("#board-skip button")).to_have_text("Пропустить мост")
    cell("A10")
    expect(find("#active-side")).to_contain_text("Чёрные")
    click("#undo")
    phase("pawns")
    click("#undo")
    cell("A10")
    phase("pawns")
    click(".maneuver-arrow[title$='вправо']")
    expect(find("#active-side")).to_contain_text("Чёрные")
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
