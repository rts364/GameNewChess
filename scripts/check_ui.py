"""Run from the project root with Python Playwright and Chromium."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright


def check(browser, url, width, height, touch):
    page = browser.new_page(viewport={"width": width, "height": height},
                            has_touch=touch, is_mobile=touch)
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("requestfailed", lambda req: errors.append(f"{req.url} {req.failure}"))
    find = page.locator

    def press(selector):
        button = find(selector)
        if touch:
            button.tap()
        else:
            button.click()

    def check_blocked_pawn(white):
        marker = find(".launch-arrow.blocked")
        expect(marker).to_have_css("border-top-color", "rgb(255, 102, 86)")
        expect(marker).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        # Sample the head of the pawn facing north on C8 or east on A5.
        rgb = marker.evaluate("""(button, white) => {
            const canvas = document.querySelector("#board");
            const box = canvas.getBoundingClientRect();
            const cell = button.getBoundingClientRect();
            const x = cell.left - box.left + cell.width * (white ? .5 : .67);
            const y = cell.top - box.top + cell.height * (white ? .22 : .5);
            return Array.from(canvas.getContext("2d").getImageData(
                x * canvas.width / box.width, y * canvas.height / box.height, 1, 1
            ).data).slice(0, 3);
        }""", white)
        assert (min(rgb) > 160 if white else max(rgb) < 120), rgb

    page.goto(url)
    expect(find("#turn")).to_contain_text("Ход 1")
    expect(find("#goal")).to_be_hidden()
    expect(find(".instruction .cue")).to_have_text(["C12", "2 или 3 шага"])
    board = find("#board")
    expect(board).to_be_visible()
    if page.evaluate("document.documentElement.scrollWidth > innerWidth"):
        raise AssertionError(f"Horizontal overflow at {width}px")
    expect(find("#rotate-left, #rotate-right")).to_have_count(0)
    def square_position(square, offset=0):
        # Centre of a square on the full board with the current legend layout.
        box = board.bounding_box()
        margin = 32 if find(".arena.side-key").count() else 62
        space = box["height"] - margin
        unit = min((box["width"] - 44) / 8, space / (12 * .58 + .43 + .15))
        row = min(unit * .86, (space - unit * .58) / 12)
        center_y = 6 + space / 2 + unit * (.43 - .15) / 2
        x = box["width"] / 2 + (ord(square[0]) - ord("A") - 3.5 + offset) * unit
        y = center_y + (int(square[1:]) - 6.5) * row
        return {"x": x, "y": y}

    def click_square(square, offset=0):
        (board.tap if touch else board.click)(position=square_position(square, offset))

    click_square("C10")
    expect(find("#undo")).to_be_enabled()
    press("#undo")
    expect(find("#action-cards")).to_be_hidden()
    expect(find("#current-cards")).to_be_hidden()
    expect(find("#game-goal")).to_have_text("Уничтожьте вражеского короля")
    press("#toggle-current")
    expect(find(".current-card")).to_be_visible()
    press("#toggle-current")
    expect(find(".current-card")).to_be_hidden()
    press("#toggle-current")
    press("#toggle-cards")
    press(".rule-card[data-id=split]")
    expect(find("#rule-detail strong")).to_have_text("Разлёт")
    expect(find("#rule-detail b")).to_contain_text("пару одного цвета")
    press("#toggle-cards")
    expect(find("#action-cards")).to_be_hidden()
    expect(find(".current-card strong")).to_have_text("Движение")
    expect(find(".current-card .card-rule")).to_be_visible()
    press("#toggle-cards")
    expect(find("#action-cards")).to_be_visible()
    press("#help")
    expect(find("#quick")).to_be_visible()
    press("button[aria-controls=reference]")
    find("#rule-search").fill("C10")
    expect(find("#topics details[open]").first).to_contain_text("C10")
    press("button[aria-controls=ask-rules]")
    expect(find("#ask-rules")).to_be_visible()
    press("#handbook form button")
    press("#puzzles")
    expect(find("[data-puzzle]").first).to_be_visible()
    press("#resume")
    press("#restart")
    for key, cells in [(".key-land", "i:not(.gap)"), (".key-gap", ".gap")]:
        color = find(key).evaluate("key => getComputedStyle(key).backgroundColor")
        colors = find(".field-preview " + cells).evaluate_all(
            "cells => cells.map(cell => getComputedStyle(cell).backgroundColor)")
        assert set(colors) == {color}
    expect(find("#setup-goal")).to_have_text("Уничтожьте вражеского короля")
    press("#confirm-restart")
    expect(find("#dialog")).to_be_hidden()
    expect(find("#turn")).to_contain_text("Ход 1")
    expect(find("#goal")).to_be_hidden()
    expect(find("#undo")).to_be_disabled()
    if not touch:
        # Keyboard selection starts at D6. Move the white king from C12 to C10.
        for key in ["ArrowLeft", *["ArrowDown"] * 4, "Enter"]:
            board.press(key)
        expect(find("#undo")).to_be_enabled()
        press("#undo")
        expect(find("#undo")).to_be_disabled()
    # Normal game: C10–C8 blocks the black rook on C3, but not the king on F3.
    page.reload()

    def card_top():
        return find(".current-card").evaluate("card => card.getBoundingClientRect().top + scrollY")

    start_top = card_top()
    for key in ["ArrowLeft", *["ArrowDown"] * 4, "Enter", *["ArrowRight"] * 3, "Enter"]:
        board.press(key)
        if width >= 821 and key == "Enter":
            assert card_top() == start_top
    expect(find("#controls h2")).to_have_text("Запуск")
    expect(find("#controls .actions button")).to_have_count(0)
    expect(find(".instruction")).to_contain_text("C10")
    expect(find(".current-card strong")).to_have_text("Запуск")
    opening = "В первый ход белые запускают только одну пешку."
    expect(find(".instruction")).to_contain_text(opening)
    expect(find(".current-card .card-rule")).to_contain_text("первый ход")
    expect(find(".current-card .card-rule b")).to_have_text("Пешка летит до 2 клеток.")
    expect(find(".current-card .card-rule b")).to_have_css("display", "block")
    expect(find(".current-card li")).to_have_text([
        opening,
        "Встречный запуск запрещён.",
    ])
    expect(find(".current-card .card-rule")).to_be_visible()
    press('.launch-arrow[title$="Север"]')
    expect(find("#board-skip button")).to_have_text("Передать ход чёрным")
    expect(find(".rule-card.available[data-id=turn]")).to_be_visible()
    expect(find(".current-card strong")).to_have_text("Манёвр")
    if width >= 821:
        assert card_top() == start_top
    expect(find(".current-card .card-rule")).to_be_visible()
    expect(find("#players .player")).to_have_count(0)
    press(".sidebar details:has(#players) summary")
    expect(find("#players .shared-reserve")).to_be_visible()
    # Check before clicking. Playwright would scroll an offscreen button into view.
    if not touch:
        page.set_viewport_size({"width": 1256, "height": 540})
    page.evaluate("window.scrollTo(0, 0)")
    undo = find("#undo")
    skip = find("#board-skip button")
    expect(skip).to_have_css("animation-name", "turn-pulse")
    expect(skip).to_have_css("animation-iteration-count", "2")
    page.emulate_media(reduced_motion="reduce")
    expect(skip).to_have_css("animation-name", "none")
    page.emulate_media(reduced_motion="no-preference")
    for button in (undo, skip):
        expect(button).to_be_in_viewport(ratio=1)
        assert button.bounding_box()["height"] >= 44
    expect(find("#active-side + #undo")).to_be_visible()
    if not touch:
        assert find("#active-side").bounding_box()["x"] < undo.bounding_box()["x"] < find(".forecast").bounding_box()["x"]
        undo.focus()
        expect(undo).to_be_focused()
        page.set_viewport_size({"width": width, "height": height})
    pawn_log = find("#history").text_content()
    for n in (1, 2):
        press(f'.forecast button[data-turns="{n}"]')
        expect(find("#forecast-status")).to_contain_text(f"Прогноз +{n}")
        expect(find("#undo")).to_be_disabled()
        expect(find(".instruction")).to_be_hidden()
    page.keyboard.press("Escape")
    expect(find("#history")).to_have_text(pawn_log)
    expect(find("#undo")).to_be_enabled()
    press(".maneuver-arrow[title$='вправо']")
    expect(find("#active-side")).to_contain_text("Чёрные")
    expect(find("#turn")).to_contain_text("Ход 2")
    expect(find("#board-skip button")).to_have_count(0)
    press("#undo")
    expect(find("#history")).to_have_text(pawn_log)
    expect(find(".maneuver-arrow")).to_have_count(2)
    press("#board-skip button")
    for key in ["ArrowRight", "ArrowRight", *["ArrowUp"] * 3, "Enter", *["ArrowLeft"] * 3, "Enter"]:
        board.press(key)
    expect(find(".launch-arrow.blocked")).to_have_count(0)
    expect(find("#controls h2")).to_have_text("Запуск")
    expect(find(".instruction")).to_contain_text("F3")
    expect(find(".instruction")).not_to_contain_text(opening)
    press('.launch-arrow[title$="Юг"]')
    expect(find(".instruction")).to_contain_text("C3")
    expect(find(".launch-arrow:not(.blocked)")).to_have_count(3)
    history = find("#history").text_content()
    check_blocked_pawn(white=True)
    press('.launch-arrow.blocked[title$="Юг"]')
    note = find("#launch-explanation")
    expect(note).to_be_visible()
    expect(note).to_have_text("Пешка на C8 летит прямо к вам, поэтому встречный запуск с C3 запрещён.")
    press("#undo")
    expect(note).to_be_hidden()
    expect(find(".instruction")).to_contain_text("F3")
    expect(find(".instruction")).not_to_contain_text(opening)
    press('.launch-arrow[title$="Юг"]')
    board.press("ArrowDown")
    expect(note).to_be_visible()
    expect(note).to_contain_text("Пешка на C8")
    assert find("#history").text_content() == history
    press('.launch-arrow:not(.blocked)[title$="Восток"]')
    expect(note).to_be_hidden()
    press("#undo")
    expect(find("#history")).to_have_text(history)
    # Keep completion marks earned before the tutorial was added.
    page.evaluate("['0','1','pendulum','blast27','last-salvo'].forEach(id => localStorage.setItem('chess.puzzle.' + id, '1'))")
    page.reload()
    press("#puzzles")
    expect(find(".puzzle-tabs button").last).to_contain_text("1/6")
    rows = find("[data-puzzle]")
    expect(rows).to_have_count(8)
    expect(rows.first).to_contain_text("Стандартный ход")
    if not rows.evaluate_all("rows => rows.every(b => b.scrollHeight <= b.clientHeight + 1)"):
        raise AssertionError(f"Puzzle text clipped at {width}px")
    intro = find("#turn-intro")
    expect(find("#puzzle-list button").first).to_contain_text("Интро")
    expect(find("#open-intro")).to_be_in_viewport()
    press("#open-intro")
    expect(intro.locator(".eyebrow")).to_have_text("Интро")
    press("#turn-intro .quiet")
    expect(find("#puzzle-list")).to_be_visible()
    press('[data-puzzle]:has-text("Стандартный ход")')
    expect(intro).to_be_hidden()
    expect(find("#goal")).to_have_text("Стандартный ход")
    press("#puzzles")
    press("#open-intro")
    expect(intro).to_be_visible()
    expect(find("#intro-colors")).to_be_visible()
    expect(find("#intro-overview")).to_have_text("Некоторые карты играют раз за партию.")
    deck = find("#intro-cards")
    expect(deck.locator(".rule-card")).to_have_count(9)
    expect(deck.locator('[data-id="bridge"]')).to_have_count(0)
    expect(deck.locator("h3")).to_have_text(["Фигуры", "Пешки", "Столкновения"])
    expect(deck.locator(".mandatory strong")).to_have_text(["Движение", "Катаклизм", "Марш", "Запуск"])
    launch = deck.locator('[data-id="launch"]')
    if touch:
        launch.tap()
    else:
        launch.hover()
    expect(find("#intro-detail li:last-child")).to_contain_text("Встречный запуск запрещён.")
    expect(find("#intro-detail")).to_be_in_viewport(ratio=0.99)
    for card, action in [("split", "Разведите пару одного цвета"), ("blast", "Взорвите клетку"), ("resonance", "Уберите с клетки")]:
        deck.locator(f'.rule-card[data-id="{card}"]').focus()
        expect(find("#intro-detail b")).to_contain_text(action)
        expect(find("#intro-detail li:first-child")).to_have_text("Раз за ход.")
    page.keyboard.press("Escape")
    expect(find("#intro-detail")).to_be_hidden()
    expect(intro).to_be_visible()
    press("#intro-next")
    expect(find("#intro-basics")).to_contain_text("трёх основных")
    expect(find(".basics .rule-card.basic strong")).to_have_text(["Движение", "Марш", "Запуск"])
    expect(find(".step-number")).to_have_text(["1", "2", "3"])
    press("#intro-cards [data-id=march]")
    expect(find("#intro-detail")).to_contain_text("Ваши свободные пешки")
    expect(find("#intro-detail")).to_be_in_viewport(ratio=0.99)
    press("#intro-back")
    expect(find("#intro-colors")).to_be_visible()
    press("#intro-next")
    press("#intro-next")
    expect(intro).to_be_hidden()
    expect(find(".puzzle-note")).to_contain_text("Передвиньте короля и ладью")
    expect(find(".puzzle-note .puzzle-label")).to_have_text("Условие задачи")
    expect(find(".current-action")).to_have_text("Сейчас")
    expect(find(".current-card strong")).to_have_text("Движение")
    assert find(".current-card").bounding_box()["y"] > find(".instruction").bounding_box()["y"]
    for key in [*["ArrowLeft"] * 3, "Enter", *["ArrowRight"] * 7, *["ArrowDown"] * 4, "Enter"]:
        board.press(key)
    press('.launch-arrow[title$="Север"]')
    press('.launch-arrow[title$="Север"]')
    expect(find("#active-side")).to_have_text("Решено")
    expect(find("#current-cards")).to_be_hidden()
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Закройте ответный огонь")
    press('.launch-arrow[title$="Север"]')
    expect(find("#active-side")).to_have_text("Решено")
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Что означает красная рамка?")
    expect(find("#deck-open")).to_be_hidden()
    north, south, east, west = [find(f'.launch-arrow[title$="{direction}"]').bounding_box()
                                for direction in ("Север", "Юг", "Восток", "Запад")]
    for direction, cell in zip(("Север", "Юг", "Восток", "Запад"), ("C4", "C7", "E5", "A5")):
        selector = ".blocked" if cell == "A5" else ":not(.blocked)"
        expect(find(f'.launch-arrow{selector}[title$="· {cell} · {direction}"]')).to_have_count(1)
    assert abs(north["x"] - south["x"]) < 1
    assert abs(2 * north["y"] + south["y"] - 3 * east["y"]) < 1
    assert abs(east["x"] + west["x"] - 2 * north["x"]) < 1
    expect(find(".puzzle-note p")).to_contain_text("Запустить пешку")
    expect(note).to_be_hidden()
    check_blocked_pawn(white=False)
    press(".launch-arrow.blocked")
    expect(note).to_contain_text("E5")
    expect(find("#launch-explanation")).to_contain_text("встречный запуск")
    expect(note).to_be_in_viewport(ratio=0.99)
    box = board.bounding_box()
    popup = note.bounding_box()
    if popup["y"] < box["y"] + box["height"]:
        assert popup["x"] > box["x"] + box["width"] / 2
    for cell in ("C2", "C4", "C8"):
        expect(note).to_contain_text(cell)
    expect(find("#undo")).to_be_disabled()
    press('.launch-arrow[title$="Север"]')
    expect(find("#active-side")).to_have_text("Решено")
    expect(note).to_be_hidden()
    press("#undo")
    expect(note).to_be_hidden()
    press('.launch-arrow[title$="Восток"]')
    expect(find("#active-side")).to_have_text("Решено")
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Дорогу пешке")
    press("#puzzles")
    expect(find(".puzzle-tabs button").first).to_contain_text("3/8")
    press(".puzzle-tabs button:last-child")
    expect(rows).to_have_count(6)
    expect(rows.first).to_contain_text("Мат за два хода")
    press('[data-puzzle]:has-text("Мат за два хода")')
    expect(find("#controls h2")).to_have_text("Ход короля")
    for key in ["ArrowLeft", "ArrowLeft", "ArrowUp", "Enter"]:
        board.press(key)
    press('.launch-arrow[title$="Север"]')
    expect(find(".puzzle-note")).to_contain_text("Ваш второй ход")
    for key in [*["ArrowLeft"] * 3, "ArrowUp", "ArrowUp", "Enter"]:
        board.press(key)
    press('.launch-arrow[title$="Север"]')

    def move_to(square, start="B4"):
        # Blurring resets the cursor to B4 on a duel board, D6 on a full board.
        dx, dy = ord(square[0]) - ord(start[0]), int(square[1:]) - int(start[1:])
        for _ in range(abs(dx)):
            board.press("ArrowRight" if dx > 0 else "ArrowLeft")
        for _ in range(abs(dy)):
            board.press("ArrowDown" if dy > 0 else "ArrowUp")
        board.press("Enter")

    def play_cell(square, start="D6"):
        expect(find("#controls .action")).to_have_count(0)
        if start == "D6":
            click_square(square)
            return
        board.blur()
        move_to(square, start)
        board.blur()

    play_cell("B2")
    expect(find("#active-side")).to_have_text("Решено")
    press("#puzzles")
    press('[data-puzzle]:has-text("Двойное дно")')
    expect(find("#goal")).to_have_text("Двойное дно")
    expect(find(".puzzle-note")).to_contain_text("D2 направлена к C2")
    # Keyboard starts at B4 on the duel board and resets on blur.
    for key in ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "Enter"]:
        board.press(key)
    play_cell("D2", "B4")
    expect(find(".split-pair")).to_have_count(1)
    play_cell("D1", "B4")
    expect(find("#active-side")).to_have_text("Ещё раз")
    press("#undo")
    play_cell("D2", "B4")
    play_cell("D3", "B4")
    expect(find(".puzzle-note")).to_contain_text("Ваш второй ход")
    board.press("ArrowUp")
    board.press("Enter")
    press('.launch-arrow[title$="Север"]')
    play_cell("B1", "B4")
    play_cell("A1", "B4")
    play_cell("A1", "B4")
    expect(find("#active-side")).to_have_text("Решено")
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Дальний берег")

    move_to("A8")
    press('.launch-arrow[title$="Север"]')
    expect(find(".puzzle-note")).to_contain_text("Ваш второй ход")
    move_to("D8")
    press('.launch-arrow[title$="Север"]')
    play_cell("D7", "B4")
    expect(find("#active-side")).to_have_text("Решено")
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Маятник")
    move_to("A4")
    press('.launch-arrow[title$="Восток"]')
    expect(find(".puzzle-note")).to_contain_text("Ваш второй ход")
    move_to("B3")
    press('.launch-arrow[title$="Восток"]')
    play_cell("C3", "B4")
    expect(find("#active-side")).to_have_text("Решено")
    press("#controls .primary")
    expect(find("#goal")).to_have_text("Последний залп")
    expect(find(".instruction")).to_contain_text("король на C5")
    press('.launch-arrow[title$="Север"]')
    expect(find(".instruction")).to_contain_text("ладья на B5")
    press('.launch-arrow[title$="Юг"]')
    expect(find("#active-side")).to_have_text("Ещё раз")
    expect(find(".instruction")).to_contain_text("B1")
    press("#undo")
    press('.launch-arrow[title$="Север"]')
    expect(find(".puzzle-note")).to_contain_text("Ваш второй ход")
    move_to("E5", "D6")
    move_to("D5", "E5")
    press('.launch-arrow[title$="Север"]')
    press('.launch-arrow[title$="Север"]')
    play_cell("B1")
    expect(find("#active-side")).to_have_text("Решено")
    press("#puzzles")
    expect(find(".puzzle-tabs button").last).to_contain_text("6/6")
    press("#resume")
    expect(find("#turn")).to_contain_text("Ход 1")
    expect(find("#goal")).to_be_hidden()
    expect(find("#undo")).to_be_disabled()
    for key, title in [("far-bank", "Дальний берег"), ("pendulum", "Маятник"), ("last-salvo", "Последний залп")]:
        page.goto(url + "?puzzle=" + key)
        expect(find("#goal")).to_have_text(title)
        expect(find(".puzzle-note details[open]")).to_have_count(0)
    page.goto(url + "?puzzle=march")
    board.press("ArrowLeft")
    board.press("Enter")
    expect(find("#active-side")).to_have_text("Ещё раз")
    expect(find("#controls")).to_contain_text("он и пешка замирают")
    press("#undo")
    for key in ["ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowUp", "Enter"]:
        board.press(key)
    expect(find("#active-side")).to_have_text("Решено")
    expect(find("#controls")).to_contain_text("Все три белые пешки")
    expect(find('#current-cards [data-id="march"]')).to_be_visible()
    expect(find(".launch-arrow")).to_have_count(0)
    press("#undo")
    expect(find('#current-cards [data-id="march"]')).to_have_count(0)
    play_cell("C4")
    expect(find("#controls")).to_contain_text("под удар")
    page.goto(url + "?puzzle=turn")
    press('.maneuver-arrow[title$="вправо"]')
    expect(find("#active-side")).to_have_text("Ещё раз")
    expect(find('#current-cards [data-id="march"]')).to_have_count(0)
    press("#undo")
    press('.maneuver-arrow[title$="влево"]')
    expect(find(".puzzle-note")).to_contain_text("Король ушёл на B2")
    play_cell("G5")
    expect(find("#active-side")).to_have_text("Решено")
    expect(find('#current-cards [data-id="march"]')).to_be_visible()
    expect(find(".launch-arrow")).to_have_count(0)
    press("#undo")
    expect(find(".puzzle-note")).to_contain_text("Король ушёл на B2")
    play_cell("G5")
    expect(find("#active-side")).to_have_text("Решено")
    page.goto(url + "?puzzle=split")
    expect(skip).to_have_text("Завершить без решения")
    expect(skip).to_have_css("animation-name", "none")
    play_cell("C9")
    expect(find(".split-pair")).to_have_count(0)
    # Each whole square selects the destination of the rook.
    for square, offset in [("C8", -.25), ("B9", -.25), ("D9", .25)]:
        click_square(square, offset)
        expect(find(".instruction")).to_contain_text("Сыграно 1 из 3. Сыграйте «Взрыв», «Размен».")
        press("#undo")
        play_cell("C9")
    click_square("C10", .25)
    play_cell("C5")
    play_cell("F9")
    expect(find("#active-side")).to_have_text("Решено")
    if not touch:
        # Give the white king a black rook on F8 as a second exchange.
        page.evaluate("""ChessPuzzles.list.find(p => p.key === 'split').pieces.push([1, 'rook', 'F8'])""")
        press("#undo")
        press('button:has-text("Начать заново")')
        coord = find("#coordinate")
        board.hover(position=square_position("F8"))
        expect(coord).to_have_text("F8")
        click_square("F9")
        board.hover(position=square_position("F8"))
        expect(coord).to_be_visible()
        expect(coord).to_have_text("F8 · «Размен» уже сыгран в этом ходу.")
        board.hover(position=square_position("C9"))
        expect(coord).to_have_text("C9")
        press("#undo")
        board.hover(position=square_position("F8"))
        expect(coord).to_have_text("F8")
        page.goto(url + "?puzzle=blast")
        expect(find("#controls .action")).to_have_count(0)
        def frame():
            return board.evaluate("canvas => canvas.toDataURL()")
        find("#goal").hover()
        before = frame()
        board.press("ArrowLeft")
        board.press("ArrowUp")
        first = frame()
        assert first != before
        for _ in range(3):
            board.press("ArrowRight")
        assert frame() not in (before, first)
        board.blur()
        assert frame() == before
        expect(find("#undo")).to_be_disabled()
        play_cell("F5")
        play_cell("F9")
        play_cell("C9")
        click_square("C8", -.25)
        expect(find("#active-side")).to_have_text("Решено")
    page.goto(url + "?puzzle=collapse")
    play_cell("H3")
    expect(find("#controls .primary")).to_have_text("Итоги обучения")
    press("#controls .primary")
    expect(find("#recap")).to_be_visible()
    assert find("#recap").evaluate("el => el.scrollWidth <= el.clientWidth")
    press("#recap-tactics")
    expect(find("#recap")).to_be_hidden()
    press("#puzzles")
    press(".puzzle-tabs button:first-child")
    press("#open-recap")
    press("#recap .quiet")
    expect(find("#puzzle-list")).to_be_visible()
    press("#open-recap")
    press("#recap-game")
    expect(find("#dialog")).to_be_hidden()
    expect(find("#backGame")).to_be_hidden()
    page.goto(url + "?puzzle=intro")
    expect(find("#intro-colors")).to_be_visible()
    page.goto(url + "?puzzle=standard-turn")
    expect(intro).to_be_hidden()
    expect(find("#goal")).to_have_text("Стандартный ход")
    page.goto(url + "?puzzle=double-bottom")
    expect(find("#goal")).to_have_text("Двойное дно")
    expect(find(".puzzle-note")).to_contain_text("D2 направлена к C2")
    expect(find(".puzzle-note details[open]")).to_have_count(0)
    if errors:
        raise AssertionError(errors)
    page.close()
    print(f"OK {width}x{height}, touch={touch}")


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as playwright:
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for size in [(1280, 790, False), (768, 1024, True), (390, 844, True), (320, 640, True)]:
        check(browser, url, *size)
    browser.close()
    server.shutdown()
