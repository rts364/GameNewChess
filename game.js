(() => {
  const R = ChessRules;
  const $ = id => document.getElementById(id);
  const controls = $("controls");
  const dialog = $("dialog");
  const drawBoard = createChessBoard($("board"), onCell, (id, dir) => commit(R.launch, id, dir));
  const symbols = { king: "♚", rook: "♜", pawn: "♟" };
  const cardNames = { split: "Разлёт", blast: "Взрыв", resonance: "Размен" };
  function savedDeck() {
    try {
      const ids = JSON.parse(localStorage.getItem("chess.disabled"));
      if (Array.isArray(ids)) return ids;
    } catch {}
    return R.demo;
  }
  function savedField() {
    try { return localStorage.getItem("chess.field"); } catch { return null; }
  }
  let state = R.start(savedDeck(), savedField());
  let undo = [];
  let bindings = new Map();
  let selected, draftKind, mode, clash, maneuverIds, message;

  const cards = $("action-cards");
  const toggleCards = $("toggle-cards");
  try { cards.hidden = localStorage.getItem("chess.cardsHidden") === "true"; } catch {}

  let previewCard = null;
  let opening = null;
  let forecastTurns = 0;
  const forecastButtons = document.querySelectorAll(".forecast button");
  for (const button of forecastButtons) {
    button.addEventListener("click", () => {
      const turns = Number(button.dataset.turns);
      forecastTurns = forecastTurns === turns ? 0 : turns;
      renderBoard();
    });
  }

  function closeForecast() {
    forecastTurns = 0;
    renderBoard();
  }

  document.addEventListener("keydown", event => {
    if (forecastTurns && event.key === "Escape" && !dialog.open) closeForecast();
  });

  function clearSelection() {
    forecastTurns = 0;
    selected = null;
    draftKind = null;
    mode = R.maneuverTargets(state).length ? "maneuver" : null;
    clash = null;
    maneuverIds = [];
    message = "";
  }

  let puzzle = null, savedGame = null, hintOpen = false;
  const solved = new Set();
  for (const [i] of ChessPuzzles.list.entries()) {
    try { if (localStorage.getItem("chess.puzzle." + i)) solved.add(i); } catch {}
  }

  function puzzleMenu() {
    const box = $("dialog-content");
    box.innerHTML = `<h2>Задачи</h2><p>Вы играете за белых. Решено ${solved.size} из ${ChessPuzzles.list.length}.</p>
      <div class="puzzle-list">${ChessPuzzles.list.map((item, i) =>
        `<button class="choice" data-puzzle="${i}"><b>${i + 1}. ${item.title}${solved.has(i) ? " ✓" : ""}</b><small>${item.goal}</small></button>`).join("")}
        <button class="outline" id="resume">Вернуться к партии</button></div>`;
    for (const button of box.querySelectorAll("[data-puzzle]")) {
      button.onclick = () => startPuzzle(Number(button.dataset.puzzle));
    }
    $("resume").onclick = () => {
      dialog.close();
      if (!savedGame) return;
      ({ state, undo } = savedGame);
      savedGame = puzzle = null;
      refreshMode();
    };
    dialog.showModal();
  }

  function refreshMode() {
    previewCard = null;
    cards.replaceChildren();
    clearSelection();
    render();
  }

  function startPuzzle(index) {
    if (dialog.open) dialog.close();
    savedGame ??= { state, undo };
    puzzle = index;
    hintOpen = false;
    state = ChessPuzzles.start(index);
    undo = [];
    refreshMode();
    window.scrollTo(0, 0);
  }

  function puzzlePanel(outcome) {
    const item = ChessPuzzles.list[puzzle];
    if (outcome === null) {
      const current = panel();
      const reply = puzzle === 1 && state.turn === 7 ? "<p>Чёрные ушли на B2 и запустили пешку на D2. Ваш второй ход.</p>" : "";
      current.note = `<div class="puzzle-note"><p>${item.goal}</p>${reply}
        <details ${hintOpen ? "open" : ""}><summary>Подсказка</summary>${item.hint}</details>
        ${choice("Начать заново", () => startPuzzle(puzzle))}</div>`;
      return current;
    }
    const last = puzzle === ChessPuzzles.list.length - 1;
    return {
      title: outcome ? "Задача решена" : "Попробуйте ещё раз",
      hint: outcome ? item.lesson : state.winner === 1
        ? (puzzle === 1 ? "С B3 чёрные достали вашего короля на B5. Перекройте им путь." : "Ваш король погиб при столкновении.")
        : "Ход окончен, а цель ещё не достигнута. Можно отменить последнее действие.",
      actions: choice("К списку задач", puzzleMenu),
      next: !outcome ? primary("Повторить", () => startPuzzle(puzzle))
        : last ? primary("Полная партия", setup) : primary("Следующая задача", () => startPuzzle(puzzle + 1))
    };
  }

  function commit(action, ...args) {
    const snapshot = structuredClone(state);
    if (!action(state, ...args)) return fail("Это действие сейчас недоступно.");
    undo.push(snapshot);
    if (puzzle === 1) ChessPuzzles.reply(state);
    if (puzzle !== null && ChessPuzzles.result(puzzle, state)) {
      solved.add(puzzle);
      try { localStorage.setItem("chess.puzzle." + puzzle, "1"); } catch {}
    }
    clearSelection();
    if (action === R.moveFigure && state.phase === "move") mode = "step";
    $("announce").textContent = state.log.at(-1);
    render();
  }

  function stepBack() {
    if (!undo.length) return;
    state = undo.pop();
    clearSelection();
    $("announce").textContent = "Предыдущее действие отменено.";
    render();
  }

  function fail(text) {
    message = text;
    $("announce").textContent = text;
    render();
  }

  function select(kind, id = null) {
    mode = kind;
    selected = id;
    maneuverIds = [];
    message = "";
    render();
  }

  function activeClash() {
    return clash && R.playableClashes(state).find(item => item.x === clash[0] && item.y === clash[1]);
  }

  function splitOutcome(p, cell) {
    if (!R.inside(state, ...cell)) return p.kind === "pawn" ? "за край" : "за край · гибель";
    if (p.kind !== "pawn" && !R.land(state, ...cell)) return "падение";
    return R.at(state, ...cell).length ? "столкновение" : "";
  }

  function splitPreview() {
    const item = activeClash();
    if (item?.type !== "split") return null;
    const colors = ["#ffda88", "#9edbff", "#83f1bf", "#e0b3ff"];
    const options = R.splitOptions(state, item).map((o, i) => ({
      ...o, number: i + 1, color: colors[i]
    }));
    return { item, options, play: dir => commit(R.resolve, item.x, item.y, dir) };
  }

  function targets(routes) {
    const s = state;
    if (mode === "clone") return R.cloneTargets(s, selected);
    switch (s.phase) {
      case "draft": {
        const cells = [];
        for (const y of [0, s.board.length - 1]) for (let x = 0; x < s.board[0].length; x++) {
          if (R.canPlace(s, x, y)) cells.push([x, y]);
        }
        return cells;
      }
      case "clashes":
        return R.playableClashes(s).map(c => [c.x, c.y]);
      case "choose":
      case "move":
        return routes ? [...routes.values()].map(path => path.at(-1)) : R.moveTargets(s, selected);
      case "pawns":
        if (mode === "build") return R.buildTargets(s).map(p => [p.x, p.y]);
        return maneuverCandidates().map(p => [p.x, p.y]);
      default:
        return [];
    }
  }

  function maneuverCandidates() {
    const reference = R.piece(state, maneuverIds[0]);
    return R.maneuverTargets(state).filter(p => !reference || (Math.floor(reference.x / 4) === Math.floor(p.x / 4)
      && Math.floor(reference.y / 4) === Math.floor(p.y / 4)));
  }

  function onCell(x, y) {
    if (forecastTurns) return closeForecast();
    if (puzzle !== null && ChessPuzzles.result(puzzle, state) !== null) return;
    const s = state;
    const pieces = R.at(s, x, y);
    if (mode === "clone") return commit(R.clone, selected, x, y);
    switch (s.phase) {
      case "cataclysm":
        return R.cataclysmTargets(s).includes(x) ? commit(R.cataclysm, x) : fail("Выберите подсвеченную крайнюю вертикаль.");
      case "draft":
        if (!R.canPlace(s, x, y)) return fail("Выберите подсвеченную стартовую клетку. На каждом тайле 4×4 может стоять только одна стартовая фигура.");
        return commit(R.place, draftKind, x, y);
      case "pawns": {
        if (mode === "build") {
          const target = R.buildTargets(s).find(p => p.x === x && p.y === y);
          return target ? commit(R.build, target.id) : fail("Выберите свою пешку над подсвеченной пропастью.");
        }
        const target = maneuverCandidates().find(p => p.x === x && p.y === y);
        if (!target) return fail("Для манёвра выберите подсвеченную пешку.");
        mode = "maneuver";
        maneuverIds = maneuverIds.includes(target.id) ? maneuverIds.filter(id => id !== target.id) : [...maneuverIds, target.id];
        message = "";
        return render();
      }
      case "clashes": {
        const item = R.playableClashes(s).find(c => c.x === x && c.y === y);
        if (!item) return fail("Выберите подсвеченное столкновение.");
        if (item.type !== "split") return commit(R.resolve, x, y);
        const options = R.splitOptions(s, item);
        if (options.length === 1) return commit(R.resolve, x, y, options[0].dir);
        clash = [x, y];
        message = "";
        return render();
      }
      case "choose": {
        const options = opening.get(R.key(x, y));
        if (!options) return fail("Выберите подсвеченную конечную клетку.");
        return commit(R.startAt, x, y);
      }
      case "move": {
        if (mode !== "step") return commit(R.moveTo, selected, x, y);
        if (R.moveTargets(s, selected).some(([tx, ty]) => tx === x && ty === y)) return commit(R.moveFigure, selected, x, y);
        return fail("Выберите подсвеченную клетку для следующего шага.");
      }
      case "launch": {
        const p = pieces.find(item => R.launchOptions(s, item.id).length);
        if (p) return select(null, p.id);
        return;
      }
    }
    if (pieces.length) return select(null, pieces.find(p => p.kind === "pawn")?.id ?? pieces[0].id);
  }

  function action(label, detail, icon, handler, options = {}) {
    const id = bindings.size;
    bindings.set(id, handler);
    const classes = ["action", options.red ? "red" : "", options.chosen ? "chosen" : ""].join(" ");
    return `<button type="button" class="${classes}" data-action="${id}" ${options.disabled ? "disabled" : ""}>
      <span class="action-icon" aria-hidden="true">${icon}</span><span><strong>${label}</strong>${detail ? `<small>${detail}</small>` : ""}</span></button>`;
  }

  function choice(label, handler, options = {}) {
    const id = bindings.size;
    bindings.set(id, handler);
    return `<button type="button" class="choice${options.chosen ? " chosen" : ""}" data-action="${id}" ${options.disabled ? "disabled" : ""}>${label}</button>`;
  }

  function primary(label, handler) {
    const id = bindings.size;
    bindings.set(id, handler);
    return `<button type="button" class="primary" data-action="${id}">${label}</button>`;
  }

  function cloneControls() {
    if (mode === "clone") return primary("Вернуться к этапу", () => select(null));
    return state.clones.filter(id => R.cloneTargets(state, id).length).map(id => {
      const p = R.piece(state, id);
      return action("Подкрепление", `${R.kinds[p.kind]} · ${R.coordinate(p.x, p.y)}`, symbols[p.kind], () => select("clone", id));
    }).join("");
  }

  function draftControls() {
    const available = R.draftKinds(state);
    if (!available.includes(draftKind)) draftKind = available[0];
    return {
      title: "Расстановка", hint: state.field === "duel" ? `Поставьте своего короля на стартовую клетку · ${state.draft + 1}/2` : `Поставьте ${state.active === 0 ? "белую" : "чёрную"} фигуру ${available.length === 1 ? "на другой тайл" : "на стартовую клетку"} · ${state.draft + 1}/4`,
      actions: available.map(kind => action(kind === "king" ? "Король" : "Ладья", "", symbols[kind], () => {
        draftKind = kind; message = ""; render();
      }, { chosen: draftKind === kind })).join("")
    };
  }

  function pawnControls() {
    const build = R.buildTargets(state).length;
    const maneuver = R.maneuverTargets(state).length;
    const directions = R.maneuverDirections(state);
    const lockedDirection = state.maneuverDirection;
    const side = dir => dir < 0 ? "влево" : "вправо";
    const menu = (R.enabled(state, "bridge") ? action("Мост", `Земля в запасе: ${state.stock[state.active]} из 2`, "▧", () => mode === "build" ? select(maneuver ? "maneuver" : null) : select("build"), { chosen: mode === "build", disabled: !build }) : "")
      + (R.enabled(state, "turn") ? action("Манёвр", "Поворот пешек на 90°", "↶", () => select(mode === "maneuver" ? null : "maneuver"), { chosen: mode === "maneuver", disabled: !maneuver }) : "");
    const options = mode === "maneuver" && maneuverIds.length ? `<div class="choice-grid">${directions.map(dir => choice(dir < 0 ? "Влево" : "Вправо", () => commit(R.maneuver, maneuverIds, dir), { disabled: !maneuverIds.length })).join("")}</div>` : "";
    let hint = "Запуски завершены. Можно перейти дальше.";
    if (build) hint = "Под пешкой над пропастью можно построить мост.";
    if (mode === "build") hint = "Выберите подсвеченную пешку над пропастью.";
    else if (lockedDirection != null && maneuver) hint = `В этом ходу оставшиеся подсвеченные пешки можно повернуть только ${side(lockedDirection)}.`;
    else if (mode === "maneuver") hint = maneuverIds.length
      ? "Кнопки в панели поворачивают выбранные пешки, стрелка на поле — одну пешку."
      : "Нажмите стрелку у пешки, чтобы повернуть её на 90°.";
    else if (maneuver) hint = "Можно повернуть подсвеченные пешки.";
    return { title: "Действия пешек", hint, actions: menu + options, next: primary("Завершить этап", () => commit(R.endPawns)) };
  }

  function clashControls() {
    const split = splitPreview();
    if (!split) {
      const cells = R.playableClashes(state);
      return {
        title: "Столкновения",
        hint: cells.length ? "Нажмите на подсвеченную клетку, чтобы разыграть столкновение. Если есть выбор разлёта, появятся пары." : "Нет доступных столкновений.",
        actions: cells.map(c => action(`${cardNames[c.type]} · ${R.coordinate(c.x, c.y)}`, `${c.group.length} объекта на клетке`, "✦", () => onCell(c.x, c.y))).join(""),
        next: primary("Завершить ход", () => commit(R.endClashes))
      };
    }
    const { item, options, play } = split;
    const [a, b] = item.group;
    const label = (p, cell) => {
      const inside = R.inside(state, ...cell);
      const warning = splitOutcome(p, cell);
      const pawn = p.kind === "pawn" ? `<i style="--dir:${p.dir * 90}deg" aria-hidden="true"></i>` : "";
      return `<span>${pawn}${R.kinds[p.kind]} ${inside ? R.coordinate(...cell) : ""}${warning ? `<small>${warning}</small>` : ""}</span>`;
    };
    return {
      title: `Разлёт · ${R.coordinate(item.x, item.y)} · ${R.sides[a.owner]}`,
      hint: "Выберите номер на поле или строку ниже. При вылете за край на поле показан только оставшийся участник пары.",
      actions: options.map(o => choice(
        `<span class="split-pair" style="--pair:${o.color}"><b>${o.number}</b>${label(a, o.a)}${label(b, o.b)}</span>`,
        () => play(o.dir))).join("") + choice("Другие клетки", () => { clash = null; message = ""; render(); })
    };
  }

  function figureControls() {
    if (state.phase === "choose") {
      const p = R.movingFigure(state);
      const title = !p ? "Движение" : p.kind === "king" ? "Ход короля" : "Ход ладьи";
      if (!p) return { title, hint: "Нет свободных фигур.", actions: "",
        next: primary("Продолжить", () => commit(R.startsMove, R.distances[0])) };
      if (mode === "manual") {
        return { title,
          hint: "Выберите дистанцию для пошагового движения.",
          actions: R.distances.map(d => choice(d + " шага", () => {
            commit(R.startsMove, d);
            select("step", p.id);
          })).join("") + choice("Назад", () => select(null))
        };
      }
      const fall = [...opening.values()].some(options => !R.land(state, ...options.values().next().value.at(-1)));
      return { title,
        hint: `Выберите клетку в 2 или 3 шагах от ${R.coordinate(p.x, p.y)}. ${[...opening.values()].some(o => o.size > 1) ? "На клетке «2/3» дистанцию задаст следующая фигура." : "Дистанция общая для всех ваших фигур."}`
          + (fall ? " На клетке пропасти фигура погибнет." : ""),
        actions: choice("Идти по шагам", () => select("manual"))
      };
    }
    if (state.phase === "move") {
      const p = R.piece(state, selected);
      const left = state.move.distance - state.move.visited.length;
      const manual = mode === "step";
      const forced = R.moveTargets(state, p.id).every(([x, y]) => !R.land(state, x, y));
      return {
        title: p.kind === "rook" ? "Ход ладьи" : "Ход короля",
        hint: `Ходит ${R.kinds[p.kind]} с ${R.coordinate(p.x, p.y)}. Осталось шагов: ${left}. `
          + (forced ? "Нет хода по земле. Выберите пропасть — фигура погибнет." : manual ? "Выберите следующий шаг." : "Выберите конечную клетку. Кольцо — ход, ромб — столкновение."),
        actions: choice(manual ? "Показать конечные клетки" : "Идти по шагам", () => select(manual ? null : "step", p.id))
      };
    }
    if (state.phase === "reinforce") {
      return {
        title: "Подкрепление",
        hint: mode === "clone" ? "Поставьте клон на подсвеченную клетку земли." : "Выберите клона из общего резерва или завершите этап. Второго клона того же типа за партию получить нельзя.",
        actions: cloneControls(),
        next: mode === "clone" ? "" : primary("Завершить этап", () => commit(R.endTurn))
      };
    }
  }

  function launchControls() {
    const launchers = R.figures(state, state.active).filter(p => R.launchOptions(state, p.id).length);
    const p = launchers.find(item => item.id === selected);
    return {
      title: R.singleLaunch(state) ? "Первый ход · одна пешка" : "Запуск после марша",
      hint: R.singleLaunch(state) && launchers.length > 1
        ? `Выберите короля или ладью и нажмите стрелку. Сейчас выбрана ${R.coordinate(p.x, p.y)}.`
        : `Выберите стрелку на ${R.coordinate(p.x, p.y)}. Пешка сразу летит на две клетки. Столкновение на первой клетке останавливает её.`,
      actions: launchers.map(q => choice(`${symbols[q.kind]} ${R.coordinate(q.x, q.y)}`, () => select(null, q.id), { chosen: selected === q.id })).join("")
    };
  }

  function panel() {
    switch (state.phase) {
      case "cataclysm": {
        return {
          title: "Катаклизм",
          hint: `${R.launchLimit} запусков. Обрушьте крайнюю вертикаль. Все фигуры на ней погибнут, пешки останутся.`,
          actions: R.cataclysmTargets(state).map(x => {
            const victims = state.pieces.filter(p => p.x === x && p.kind !== "pawn");
            const label = victims.map(p => (p.owner ? "чёрн" : "бел") + (p.kind === "rook" ? "ая ладья" : "ый король")).join(", ");
            return choice(`Обрушить ${R.coordinate(x, 0)[0]}<small>${label || "Нет фигур"}</small>`, () => commit(R.cataclysm, x));
          }).join("")
        };
      }
      case "draft": return draftControls();
      case "launch": return launchControls();
      case "air": case "pawns": return pawnControls();
      case "clashes": return clashControls();
      case "end": return { title: state.winner === "draw" ? "Ничья" : `${R.sides[state.winner]} победили`, hint: state.winner === "draw" ? "Последние короли обеих сторон погибли." : "Последний король соперника погиб.", actions: "", next: primary("Новая партия", setup) };
      default: return figureControls();
    }
  }

  function renderCards() {
    toggleCards.setAttribute("aria-expanded", String(!cards.hidden));
    toggleCards.textContent = cards.hidden ? "Показать карты" : "Скрыть карты";
    const count = $("launch-count");
    count.hidden = !cards.hidden || !R.enabled(state, "cataclysm");
    if (!count.hidden) count.textContent = `Катаклизм · ${state.cataclysm.launches}/${R.launchLimit}`;
    if (!cards.hidden) ChessCards.render(cards, state);
  }

  function render() {
    const s = state;
    const outcome = puzzle === null ? null : ChessPuzzles.result(puzzle, s);
    $("deck-open").hidden = puzzle !== null;
    opening = outcome === null && s.phase === "choose" ? R.openingRoutes(s) : null;
    if (opening) selected = R.movingFigure(s)?.id;
    if (s.phase === "move" && mode !== "clone") selected = R.movingFigure(s).id;
    if (s.phase === "launch" && mode !== "clone" && !R.launchOptions(s, selected).length) {
      selected = R.figures(s, s.active).find(p => R.launchOptions(s, p.id).length)?.id ?? null;
    }
    $("goal").textContent = R.enabled(s, "clone") ? "Уничтожьте последнего короля соперника" : "Уничтожьте короля соперника";
    const turn = s.phase === "draft" ? "Расстановка" : s.phase === "end" ? "Партия завершена" : `Ход ${s.turn}`;
    $("turn").textContent = R.fields[s.field].name + "  ·  " + turn;
    const badge = $("active-side");
    badge.dataset.side = s.phase === "end" ? "end" : String(s.active);
    badge.textContent = s.phase === "end"
      ? (s.winner === "draw" ? "Ничья" : R.sides[s.winner] + " победили")
      : (s.phase === "draft" ? "Ставят " : "Ходят ") + R.sides[s.active];
    $("players").innerHTML = R.sides.map((name, side) => {
      const reserve = R.enabled(s, "bridge") ? `Земля ${s.stock[side]}/2` : "";
      return `<div class="player${side === 1 ? " black" : ""}${s.active === side && s.phase !== "end" ? " active" : ""}"><span class="identity"><i class="mark"></i>${name}</span><span class="reserve">${reserve}</span></div>`;
    }).join("") + (R.enabled(s, "clone") ? chessReserve(s) : "");
    bindings = new Map();
    if (puzzle !== null) {
      $("goal").textContent = ChessPuzzles.list[puzzle].title;
      $("turn").textContent = `Задача ${puzzle + 1} из ${ChessPuzzles.list.length} · ${R.fields[s.field].name}`;
      if (outcome !== null) {
        badge.dataset.side = "end";
        badge.textContent = outcome ? "Решено" : "Ход окончен";
      }
    }
    const current = puzzle === null ? panel() : puzzlePanel(outcome);
    controls.dataset.phase = s.phase;
    controls.innerHTML = `${current.note || ""}<h2>${current.title}</h2><p class="instruction">${current.hint}</p><div class="actions">${current.actions}</div>${current.next || ""}`;
    const hint = controls.querySelector("details");
    if (hint) hint.ontoggle = () => { if (hint.isConnected) hintOpen = hint.open; };
    renderCards();
    if (message) {
      const notice = document.createElement("p");
      notice.className = "message";
      notice.textContent = message;
      controls.append(notice);
    }
    $("history").replaceChildren(...s.log.slice(-24).reverse().map(text => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    $("undo").disabled = !undo.length;
    renderBoard();
  }

  function renderBoard() {
    const s = state;
    if (puzzle !== null && ChessPuzzles.result(puzzle, s) !== null) {
      for (const button of forecastButtons) button.disabled = true;
      $("tile-key").hidden = $("forecast-status").hidden = true;
      drawBoard(s, { targets: [], danger: [], marked: [] });
      return;
    }
    const zone = previewCard || (s.phase === "pawns" && mode !== "build" && R.enabled(s, "turn") ? "turn"
      : s.phase === "clashes" && R.playableClashes(s).some(c => c.type === "split") ? "split" : null);
    const key = $("tile-key");
    const status = $("forecast-status");
    const available = s.phase !== "end" && s.pieces.some(p => p.kind === "pawn");
    for (const button of forecastButtons) {
      button.disabled = !available;
      button.setAttribute("aria-pressed", Number(button.dataset.turns) === forecastTurns);
    }
    status.hidden = !forecastTurns;
    if (forecastTurns) {
      const future = R.forecastPawns(s, forecastTurns);
      key.hidden = true;
      status.textContent = `Ход ${future.turn} · ${R.sides[future.active]} · Без новых запусков и поворотов`;
      drawBoard(future, { forecast: true });
      return;
    }
    key.hidden = !zone || ["draft", "end"].includes(s.phase);
    key.textContent = zone ? (zone === "turn" ? "Манёвр" : "Разлёт") + " · свой король или ладья" : "";
    const routes = opening ? new Map([...opening].map(([cell, options]) => [cell, options.values().next().value]))
      : s.phase === "move" && mode !== "step" ? R.moveRoutes(s, selected) : null;
    const cells = targets(routes);
    const danger = (opening || s.phase === "move") && selected != null && mode !== "clone"
      ? cells.filter(([x, y]) => !R.land(s, x, y) || R.at(s, x, y).length) : [];
    const launchOptions = mode !== "clone" ? R.launchOptions(s, selected) : [];
    const currentPiece = R.piece(s, selected);
    drawBoard(s, { showTiles: !key.hidden, split: splitPreview(), selected: currentPiece, targets: cells, danger, routes, opening,
      launch: launchOptions.length ? { piece: currentPiece, options: launchOptions } : null,
      maneuver: mode === "maneuver" ? {
        pieces: R.maneuverTargets(s), directions: R.maneuverDirections(s),
        turn: (id, dir) => commit(R.maneuver, [id], dir)
      } : null,
      marked: maneuverIds.map(id => R.piece(s, id)).filter(Boolean).map(p => [p.x, p.y]) });
  }

  function fieldOption([id, field]) {
    const cells = [...field.rows.join("")];
    const holes = cells.filter(c => c === ".").length;
    return `<label class="field-option">
      <input type="radio" name="field" value="${id}" ${(savedGame?.state ?? state).field === id ? "checked" : ""}>
      <span class="field-preview" style="--cols:${field.rows[0].length};--rows:${field.rows.length}" aria-hidden="true">${cells.map(c => `<i class="${c === "." ? "gap" : c}"></i>`).join("")}</span>
      <b>${field.name}</b><small>${holes} из ${cells.length}</small>
    </label>`;
  }

  function setup() {
    const box = $("dialog-content");
    const restarting = (savedGame?.undo ?? undo).length && (savedGame?.state ?? state).phase !== "end";
    box.innerHTML = `<h2>Новая партия</h2>
      <div class="field-heading">Поле <small>Пропасти отмечены тёмным</small></div>
      <div class="field-list" role="radiogroup" aria-label="Поле">${Object.entries(R.fields).map(fieldOption).join("")}</div>
      <p class="deck-note" id="duel-note">1×1 · Два тайла, по одному королю. Без ладей и подкреплений.</p>
      <label class="manual-setup"><input type="checkbox" id="manual-draft"> Расставить фигуры вручную</label>
      <div class="field-heading">Карты партии</div>
      <div class="deck-presets"><button class="choice" id="demo">Демо · без моста</button><button class="choice" id="full">Все карты</button></div>
      ${ChessCards.rows.map(([name, cards]) => `<fieldset class="deck-group"><legend>${name}</legend>
        ${cards.map(([id,title,caption]) => `<label><input type="checkbox" value="${id}" ${id === "move" ? "disabled" : ""}>
          <b>${title}</b><small>${id === "move" ? "Основа игры" : caption}</small></label>`).join("")}</fieldset>`).join("")}
      <p class="deck-note">«Марш» и «Запуск» работают вместе. Без пешек «Мост» и «Манёвр» недоступны.</p>
      <p class="deck-note" id="freeze" hidden>Без карты столкновения его участники останутся замороженными. Это может заблокировать партию.</p>
      ${restarting ? "<p>Новая партия заменит текущую и её журнал.</p>" : ""}
      <button class="primary" id="confirm-restart"></button>`;
    const inputs = [...box.querySelectorAll(".deck-group input[type=checkbox]")];
    const byId = Object.fromEntries(inputs.map(input => [input.value, input]));
    for (const radio of box.querySelectorAll("input[name=field]")) radio.onchange = refresh;
    function refresh() {
      const duel = box.querySelector("input[name=field]:checked").value === "duel";
      $("duel-note").hidden = !duel;
      byId.clone.disabled = duel;
      byId.clone.closest("label").hidden = duel;
      const pawns = byId.launch.checked;
      byId.turn.disabled = byId.bridge.disabled = !pawns;
      $("freeze").hidden = ["split","blast","resonance"].every(id => byId[id].checked);
      const count = inputs.filter(input => input.checked && (!input.disabled || input === byId.move)).length;
      $("confirm-restart").textContent = (restarting ? "Начать заново" : "Начать партию") + " · " + count + " из " + (inputs.length - Number(duel));
    }
    function preset(disabled) {
      for (const input of inputs) input.checked = !disabled.includes(input.value);
      refresh();
    }
    preset((savedGame?.state ?? state).disabled);
    $("demo").onclick = () => preset(R.demo);
    $("full").onclick = () => preset([]);
    for (const input of inputs) input.onchange = () => {
      if (input === byId.launch || input === byId.march) {
        byId.launch.checked = byId.march.checked = input.checked;
        for (const option of [byId.turn, byId.bridge]) {
          if (!input.checked) option.dataset.restore = String(option.checked);
          option.checked = input.checked && option.dataset.restore !== "false";
        }
      }
      refresh();
    };
    $("confirm-restart").onclick = () => reset(inputs.filter(input => !input.checked).map(input => input.value),
      box.querySelector("input[name=field]:checked").value, $("manual-draft").checked);
    dialog.showModal();
  }

  function reset(disabled, field, manual) {
    if (dialog.open) dialog.close();
    previewCard = null;
    savedGame = puzzle = null;
    state = R.start(disabled, field, manual); undo = [];
    try { localStorage.setItem("chess.field", state.field); } catch {}
    try { localStorage.setItem("chess.disabled", JSON.stringify(state.disabled)); } catch {}
    cards.replaceChildren();
    clearSelection(); render();
  }

  controls.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (button && !button.disabled) {
      if (forecastTurns) return closeForecast();
      bindings.get(Number(button.dataset.action))();
    }
  });
  $("undo").addEventListener("click", stepBack);
  $("puzzles").addEventListener("click", puzzleMenu);
  $("restart").addEventListener("click", setup);
  cards.addEventListener("cardpreview", event => {
    const card = event.detail;
    if (previewCard === card) return;
    previewCard = card;
    renderBoard();
  });
  $("deck-open").addEventListener("click", setup);
  toggleCards.addEventListener("click", () => {
    cards.hidden = !cards.hidden;
    try { localStorage.setItem("chess.cardsHidden", String(cards.hidden)); } catch {}
    if (cards.hidden) {
      cards.replaceChildren();
      previewCard = null;
      renderBoard();
    }
    renderCards();
  });
  $("help").addEventListener("click", () => {
    $("dialog-content").innerHTML = `<h2>Как играть</h2>
      <p>Побеждает игрок, у которого остаётся хотя бы один король после гибели всех королей соперника.</p>
      ${state.field === "duel" ? "<p><strong>1×1.</strong> Белый король начинает на A8, чёрный на D1. При ручной расстановке сначала белые ставят короля на 8-й ряд, затем чёрные на 1-й. Белые ходят первыми.</p>" : `
      <p><strong>Расстановка.</strong> В начале партии фигуры уже на доске. Для ручной расстановки отметьте флажок в окне «Новая партия». Тогда сначала белые ставят своего короля и ладью, затем чёрные ставят своих. Выбирайте фигуры в любом порядке. Ставьте их на стартовые клетки своего края на разных тайлах 4×4. Первый ход делают белые.</p>`}
      <p>Сначала ходят фигуры, затем пешки. Завершают ход столкновения. Красные карты обязательны, синие можно пропустить. «Марш» выполняется автоматически. Золотая рамка отмечает доступное действие. Чтобы прочитать правило, наведите курсор на карту или нажмите на неё. Кнопка «Скрыть карты» убирает памятку до нажатия «Показать карты».</p>
      <p><strong>Фигуры.</strong> Выберите конечную клетку первой фигуры. Цифра на ней задаёт дистанцию для всех фигур в этом ходу. Клетка «2/3» оставляет следующей фигуре обе дистанции. Сначала ходят короли, затем ладьи. Наведите курсор на конечную клетку, чтобы увидеть путь. Нажмите на неё, чтобы пройти весь маршрут. Для ручного выбора поворотов нажмите «Идти по шагам». Если на выбранную дистанцию есть путь по земле, в том числе до столкновения, идти в пропасть нельзя. Когда шага по земле нет, фигура падает и погибает.</p>
      ${R.enabled(state,"cataclysm") ? "<p><strong>Катаклизм.</strong> Если после движения фигур на счётчике хотя бы 30 запусков, обрушьте одну крайнюю вертикаль. Фигуры погибнут, пешки продолжат полёт. Мосты здесь строить нельзя. Гибель каждого короля или ладьи, включая клона, уменьшает общий счётчик вдвое с округлением вниз.</p>" : ""}
      ${R.enabled(state,"clone") ? "<p><strong>Подкрепление.</strong> В конце этапа фигур можно выставить клона рядом с исходной фигурой, завершившей движение на старте соперника. На двоих один клон короля и один клон ладьи за партию. Если белые клонировали ладью, чёрные уже не смогут клонировать свою, даже если белый клон погибнет. Пропуск сохраняет возможность для обоих игроков.</p>" : ""}
      ${R.enabled(state,"march") ? '<p><strong>Пешки.</strong> Сначала ранее запущенные пешки летят до двух клеток. При попадании своей пешки фигура замораживается и пропускает запуск. В первый ход белые запускают только одну пешку с короля или ладьи на выбор. Начиная с первого хода чёрных, запускайте по пешке с каждой свободной фигуры, кроме только что выставленных клонов. Каждая новая пешка сразу летит до двух клеток.' + (R.enabled(state,"bridge") ? ' Над пропастью можно построить мост.' : '') + (R.enabled(state,"turn") ? ' Пешку можно повернуть навстречу другой. Запрет на встречный полёт по свободной линии действует только при запуске.' : '') + '</p>' : ''}
      ${R.enabled(state,"march") ? "<p><strong>Прогноз.</strong> Кнопки над полем показывают положение известных пешек после марша через один, два или три хода. Один ход — очередь одной стороны. Учитываются уже выбранные направления. Будущие запуски, повороты и передвижения фигур могут изменить результат.</p>" : ""}
      <p><strong>Бирюзовая рамка</strong> со знаками ♚♜ на карте означает, что на тайле нужна ваша фигура. На поле рамка отмечает тайлы 4×4 с вашим королём или ладьёй. Только там работают «Манёвр» и «Разлёт». Для проверки наведите курсор на карту. Разделить можно и чужую пару. Нажатие на подсвеченное столкновение сразу разыгрывает его. Если есть несколько вариантов разлёта, нажмите на любую фигуру нужной пары. При «Разлёте» можно вытолкнуть за край любого участника пары, в том числе чужого. Пешка покинет поле, король или ладья погибнет. Фигура над пропастью погибнет.</p>
      <p><strong>Столкновения.</strong> Объекты на одной клетке замораживаются. В конце хода можно разыграть любую доступную карту столкновения. Если ладья вошла на клетку чужого короля, можно сразу сыграть «Размен». Освобождённая фигура в этот ход больше не движется.</p>`;
    dialog.showModal();
  });
  clearSelection();
  render();
})();
