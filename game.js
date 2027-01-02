(() => {
  const R = ChessRules;
  const $ = id => document.getElementById(id);
  const controls = $("controls");
  const undoButton = $("undo");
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
  let state = window.chessOpponent ? R.start(R.demo) : R.start(savedDeck(), savedField());
  const opponent = window.chessOpponent?.(() => state, ([name, ...args]) => {
    if (!R[name](state, ...args)) throw Error("Действие недоступно.");
    clearSelection();
    render();
  }, render, {
    draw: drawBoard,
    restore(next) {
      state = structuredClone(next);
      clearSelection();
      render();
    }
  });
  let undo = [];
  let bindings = new Map();
  let selected, draftKind, clash, maneuverId, message;

  const cards = $("action-cards");
  const toggleCards = $("toggle-cards");
  if (opponent?.compactCards) cards.hidden = true;
  else if (!opponent) {
    cards.hidden = true;
    try { cards.hidden = localStorage.getItem("chess.cardsHidden") !== "false"; } catch {}
  }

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
    clash = null;
    maneuverId = null;
    message = "";
  }

  const puzzleKey = i => "chess.puzzle." + (ChessPuzzles.list[i].progressKey ?? ChessPuzzles.list[i].key);
  let puzzle = null, savedGame = null, hintOpen = false;
  const solved = new Set();
  for (const [i] of ChessPuzzles.list.entries()) {
    try { if (localStorage.getItem(puzzleKey(i))) solved.add(i); } catch {}
  }

  function puzzleMenu() {
    const box = $("dialog-content");
    const { list, sections, section } = ChessPuzzles;
    const complete = item => solved.has(list.indexOf(item));
    const initial = puzzle === null ? sections.find(group => !group.items.every(complete)) ?? sections[0] : section(puzzle);
    box.innerHTML = `<h2>Задачи</h2>
      <p>Вы играете за белых. Решено ${solved.size} из ${list.length}.</p>
      <div class="puzzle-tabs" role="group" aria-label="Раздел задач">${sections.map(group =>
        `<button aria-controls="puzzle-list">${group.title} <span>${group.items.filter(complete).length}/${group.items.length}</span></button>`).join("")}</div>
      <div class="puzzle-list" id="puzzle-list"></div>
      <button class="outline" id="resume">Вернуться к партии</button>`;
    const tabs = [...box.querySelectorAll(".puzzle-tabs button")];
    const rows = $("puzzle-list");
    function show(group) {
      tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", sections[i] === group));
      const next = group.items.find(item => !complete(item));
      rows.innerHTML = group.items.map((item, i) => `
        <button class="choice" data-puzzle="${list.indexOf(item)}" ${item === next ? 'aria-current="step"' : ""}>
          <span class="puzzle-number">${i + 1}</span>
          <span><b>${item.title}${complete(item) ? " ✓" : ""}</b><small>${item.goal}</small></span>
        </button>`).join("");
      if (group === sections[0]) {
        rows.insertAdjacentHTML("afterbegin", `
          <button class="choice" id="open-intro">
            <span class="puzzle-number" aria-hidden="true">i</span>
            <span><b>Интро</b><small>Карты действий и основа хода</small></span>
          </button>`);
        $("open-intro").onclick = showTurnIntro;
        rows.insertAdjacentHTML("beforeend", `
          <button class="choice" id="open-recap">
            <span class="puzzle-number" aria-hidden="true">♜</span>
            <span><b>Итоги обучения</b><small>Salvo и шахматы</small></span>
          </button>`);
        $("open-recap").onclick = showRecap;
      }
      const current = next === group.items[0] ? null : rows.querySelector("[aria-current]");
      rows.scrollTop = current ? current.offsetTop : 0;
    }
    tabs.forEach((tab, i) => tab.onclick = () => show(sections[i]));
    rows.onclick = event => {
      const row = event.target.closest("[data-puzzle]");
      if (row) startPuzzle(Number(row.dataset.puzzle));
    };
    $("resume").onclick = resumeGame;
    dialog.showModal();
    show(initial);
  }

  function resumeGame() {
    if (dialog.open) dialog.close();
    if (!savedGame) return;
    ({ state, undo } = savedGame);
    savedGame = puzzle = null;
    refreshMode();
    $("board").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function refreshMode() {
    cards.replaceChildren();
    clearSelection();
    render();
  }

  function showRecap() {
    const recap = $("recap");
    $("recap-game").onclick = () => {
      recap.close();
      resumeGame();
      window.scrollTo(0, 0);
    };
    $("recap-tactics").onclick = () => {
      recap.close();
      startPuzzle(ChessPuzzles.list.indexOf(ChessPuzzles.sections[1].items[0]));
    };
    recap.showModal();
    recap.scrollTop = 0;
  }

  function showTurnIntro() {
    const intro = $("turn-intro");
    const deck = $("intro-cards");
    ChessCards.mount(deck, R.create(R.demo), "intro-detail");
    ["move", "march", "launch"].forEach((id, i) => {
      const button = deck.querySelector(`[data-id="${id}"]`);
      button.classList.add("basic");
      button.querySelector(".card-art").insertAdjacentHTML("beforeend",
        `<span class="step-number" aria-hidden="true">${i + 1}</span>`);
    });
    intro.onclose = () => deck.replaceChildren();

    function showBasics(active) {
      intro.classList.toggle("basics", active);
      $("intro-title").textContent = active ? "Основа хода" : "Карты действий";
      $("intro-overview").hidden = $("intro-colors").hidden = active;
      $("intro-basics").hidden = $("intro-steps").hidden = $("intro-back").hidden = !active;
      $("intro-next").textContent = active ? "К уроку 1 →" : "Основа хода →";
      intro.scrollTop = 0;
      if (intro.open) $("intro-title").focus({ preventScroll: true });
    }
    $("intro-next").onclick = () => {
      if (!intro.classList.contains("basics")) return showBasics(true);
      intro.close();
      startPuzzle(ChessPuzzles.list.indexOf(ChessPuzzles.sections[0].items[0]));
    };
    $("intro-back").onclick = () => showBasics(false);
    showBasics(false);
    intro.showModal();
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

  // Static game copy only. Keep puzzle data and accessible text free of markup.
  function emphasize(text) {
    return text.replace(/\b[A-H](?:1[0-2]|[1-9])\b|2 или 3 шага|90°|«(?:Размен|Разлёт|Взрыв|Марш|Манёвр)»|Выберите полупрозрачную пешку|фигура погибнет|30 запусков/g,
      match => `<strong class="cue">${match}</strong>`);
  }

  function puzzlePanel(outcome) {
    const { list, section, sections } = ChessPuzzles;
    const item = list[puzzle];
    if (outcome === null) {
      const current = panel();
      const second = state.turn === 7 && item.secondGoal;
      const goal = second || item.goal;
      if (item.key === "head-on") current.hint = "Выстрелите с C5 по одной из трёх целей. Пешка A5 летит навстречу, влево стрелять нельзя.";
      if (item.key === "standard-turn" && state.phase === "choose")
        current.hint = "Учебный ход 5. Выберите клетку с цифрой для короля. Ладья пройдёт столько же шагов.";
      if (item.key === "split" && state.phase === "clashes" && !activeClash()) {
        const remaining = [["split","Разлёт на C9"],["blast","Взрыв на C5"],["resonance","Размен на F9"]]
          .filter(([id]) => !state.usedClashes.includes(id));
        current.hint = "Сыграно " + (3 - remaining.length) + " из 3. " + remaining.map(([,text]) => text).join(", ") + ". " + (state.usedClashes.includes("split") ? "" : "Ладью на C10, пешку на C8.");
      }
      if (item.key === "split" && activeClash())
        current.hint = "Нажмите C10 для ладьи. Пешка одновременно уйдёт на C8.";
      current.note = `<div class="puzzle-note"><p class="${["head-on","split"].includes(item.key) ? "short-goal" : ""}"><strong class="puzzle-label">Условие задачи</strong>${emphasize(goal)}</p>
        <details ${hintOpen ? "open" : ""}><summary>Подсказка</summary>${emphasize(second ? item.secondHint : item.hint)}</details>
        ${choice("Начать заново", () => startPuzzle(puzzle))}</div><span class="puzzle-label current-action">Сейчас</span>`;
      return current;
    }
    const group = section(puzzle);
    const following = group.items[group.items.indexOf(item) + 1];
    let next;
    if (!outcome) next = primary("Повторить", () => startPuzzle(puzzle));
    else if (following) next = primary("Следующая задача", () => startPuzzle(list.indexOf(following)));
    else if (group === sections[0]) next = primary("Итоги обучения", showRecap);
    else next = primary("Вернуться к партии", resumeGame);
    return {
      title: outcome ? "Задача решена" : "Попробуйте ещё раз",
      hint: outcome ? item.lesson : ChessPuzzles.failure(puzzle, state),
      actions: choice("К списку задач", puzzleMenu),
      next
    };
  }

  function commit(action, ...args) {
    if (forecastTurns) return closeForecast();
    if (opponent && (state.active || opponent.locked)) return;
    const snapshot = structuredClone(state);
    if (!action(state, ...args)) return fail("Действие недоступно.");
    if (opponent) opponent.record([Object.keys(R).find(name => R[name] === action), ...args]);
    else undo.push(snapshot);

    // Keep the command stream replayable, but undo the player's action and
    // its automatic transition together. Lessons can end mid-turn.
    if (state.phase === "pawns" && !R.maneuverTargets(state).length && !R.buildTargets(state).length
        && (puzzle === null || ChessPuzzles.result(puzzle, state) === null)) {
      if (R.endPawns(state)) opponent?.record(["endPawns"]);
    }
    // A frozen side has no distance to choose. A custom deck can freeze
    // both sides indefinitely, so do not spin through more than one round.
    if (!opponent && puzzle === null) {
      for (let i = 0; i < 2 && state.phase === "choose" && !R.movingFigure(state); i++) {
        R.startsMove(state, R.distances[0]);
      }
    }
    if (puzzle !== null && state.active === 1) {
      ChessPuzzles.list[puzzle].reply?.(state);
      hintOpen = false;
    }
    if (puzzle !== null && ChessPuzzles.result(puzzle, state)) {
      solved.add(puzzle);
      try { localStorage.setItem(puzzleKey(puzzle), "1"); } catch {}
    }
    clearSelection();
    $("announce").textContent = state.log.at(-1);
    render();
  }

  function stepBack() {
    if (forecastTurns) return closeForecast();
    if (!undo.length) return;
    state = undo.pop();
    cards.replaceChildren();
    clearSelection();
    $("announce").textContent = "Предыдущее действие отменено.";
    render();
  }

  function fail(text) {
    message = text;
    $("announce").textContent = text;
    render();
  }

  function select(id) {
    selected = id;
    maneuverId = null;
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
    const options = R.splitOptions(state, item)
      .map((o, i) => ({ ...o, number: i + 1, color: colors[i] }));
    const play = dir => commit(R.resolve, item.x, item.y, dir);
    return { item, options, play };
  }

  function targets(routes) {
    const s = state;
    if (s.phase === "reinforce") return R.cloneTargets(s, selected);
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
        return [...R.maneuverTargets(s), ...R.buildTargets(s)].map(p => [p.x, p.y]);
      default:
        return [];
    }
  }

  function onCell(x, y) {
    if (opponent && (state.active || opponent.locked)) return;
    if (forecastTurns) return closeForecast();
    if (puzzle !== null && ChessPuzzles.result(puzzle, state) !== null) return;
    const s = state;
    const pieces = R.at(s, x, y);
    if (s.phase === "reinforce") {
      const source = pieces.find(p => R.cloneTargets(s, p.id).length);
      if (source) return select(source.id);
      if (!R.cloneTargets(s, selected).some(([tx, ty]) => tx === x && ty === y)) {
        return fail("Выберите подсвеченную клетку рядом с фигурой.");
      }
      return commit(R.clone, selected, x, y);
    }
    switch (s.phase) {
      case "cataclysm":
        return R.cataclysmTargets(s).includes(x) ? commit(R.cataclysm, x) : fail("Выберите подсвеченную крайнюю вертикаль.");
      case "draft":
        if (!R.canPlace(s, x, y)) return fail("Выберите подсвеченную стартовую клетку. На тайл 4×4 можно поставить только одну фигуру.");
        return commit(R.place, draftKind, x, y);
      case "pawns": {
        const bridge = R.buildTargets(s).find(p => p.x === x && p.y === y);
        if (bridge) return commit(R.build, bridge.id);
        const target = R.maneuverTargets(s).find(p => p.x === x && p.y === y);
        if (!target) return fail("Для манёвра выберите подсвеченную пешку.");
        maneuverId = maneuverId === target.id ? null : target.id;
        message = "";
        return render();
      }
      case "clashes": {
        if (activeClash()) return fail("Нажмите на один из выходов или выберите «Другие клетки».");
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
      case "move":
        return commit(R.moveTo, selected, x, y);
      case "launch": {
        const p = pieces.find(item => R.launchOptions(s, item.id).length);
        if (p) return select(p.id);
        return;
      }
    }
    if (pieces.length) return select(pieces.find(p => p.kind === "pawn")?.id ?? pieces[0].id);
  }

  function action(label, detail, icon, handler, options = {}) {
    const id = bindings.size;
    bindings.set(id, handler);
    const classes = ["action", options.red ? "red" : "", options.chosen ? "chosen" : ""].join(" ");
    return `<button type="button" class="${classes}" ${options.blast ? `data-blast="${options.blast}"` : ""} data-action="${id}" ${options.disabled ? "disabled" : ""}>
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

  function draftControls() {
    const available = R.draftKinds(state);
    if (!available.includes(draftKind)) draftKind = available[0];
    return {
      title: "Расстановка", hint: state.field === "duel" ? `Поставьте короля на старт · ${state.draft + 1}/2` : `Поставьте ${state.active === 0 ? "белую" : "чёрную"} фигуру ${available.length === 1 ? "на другой тайл" : "на стартовую клетку"} · ${state.draft + 1}/4`,
      actions: available.map(kind => action(kind === "king" ? "Король" : "Ладья", "", symbols[kind], () => {
        draftKind = kind; message = ""; render();
      }, { chosen: draftKind === kind })).join("")
    };
  }

  function pawnControls() {
    const build = R.buildTargets(state);
    const maneuver = R.maneuverTargets(state);
    const hints = [];
    if (maneuver.length) hints.push("Нажмите стрелку, чтобы повернуть пешку на 90°.");
    if (build.length) hints.push("Для моста нажмите пешку над пропастью.");
    const next = structuredClone(state);
    R.endPawns(next);
    const label = !opponent && puzzle === null
      ? next.phase === "clashes" ? "К столкновениям" : next.active ? "Передать ход чёрным" : "Передать ход белым"
      : maneuver.length && build.length ? "Без манёвра и моста"
      : build.length ? "Пропустить мост" : "Пропустить манёвр";
    const options = !opponent || maneuverId == null ? "" : R.maneuverDirections(state).map(dir =>
      choice(dir < 0 ? "Влево" : "Вправо", () => commit(R.maneuver, [maneuverId], dir))).join("");
    return { title: build.length ? (maneuver.length ? "Манёвр и мост" : "Мост") : "Манёвр",
      hint: hints.join(" "), actions: options, next: primary(label, () => commit(R.endPawns)) };
  }

  function clashControls() {
    const split = splitPreview();
    if (!split) {
      const cells = R.playableClashes(state);
      return {
        title: "Столкновения",
        hint: cells.length ? "Выберите подсвеченную клетку. Каждую карту можно сыграть раз за ход." : "Нет доступных столкновений.",
        actions: !opponent ? "" : cells.map(c => {
          const turned = c.type === "blast" ? R.blastPawns(state, c) : [];
          const detail = c.type === "blast"
            ? "Гибель на " + [...new Set(R.clashVictims(state, c).map(p => R.coordinate(p.x, p.y)))].join(", ")
              + (turned.length ? " · Разворот на " + [...new Set(turned.map(p => R.coordinate(p.x, p.y)))].join(", ") : "")
            : "2 объекта на клетке";
          return action(`${cardNames[c.type]} · ${R.coordinate(c.x, c.y)}`, detail, "✦", () => onCell(c.x, c.y),
            { blast: c.type === "blast" ? R.coordinate(c.x, c.y) : null });
        }).join(""),
        next: primary(puzzle === null ? "Оставить столкновения" : "Завершить без решения", () => commit(R.endClashes))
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
      title: "Разлёт",
      hint: `Выберите клетку для ${a.kind === "rook" ? "ладьи" : a.kind === "king" ? "короля" : "пешки " + ["↑","→","↓","←"][a.dir]}. ${b.kind === "pawn" ? "Пешка" : b.kind === "king" ? "Король" : "Ладья"} уйдёт в противоположную сторону. Одно нажатие перемещает обоих.`,
      actions: options.filter(o => opponent || !R.inside(state, ...o.a)).map(o => choice(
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
      const fall = [...opening.values()].some(options => !R.land(state, ...options.values().next().value.at(-1)));
      return { title,
        hint: `От ${R.coordinate(p.x, p.y)} — 2 или 3 шага. Нажмите клетку с цифрой. ${[...opening.values()].some(o => o.size > 1) ? "При «2/3» дистанцию задаст следующая фигура." : R.figures(state, state.active).filter(q => !q.frozen).length > 1 ? "Все свободные фигуры идут на одну дистанцию." : ""}`
          + (fall ? " В пропасти фигура погибнет." : ""),
        actions: ""
      };
    }
    if (state.phase === "move") {
      const p = R.piece(state, selected);
      const left = state.move.distance - state.move.visited.length;
      const forced = R.moveTargets(state, p.id).every(([x, y]) => !R.land(state, x, y));
      return {
        title: p.kind === "rook" ? "Ход ладьи" : "Ход короля",
        hint: `От ${R.coordinate(p.x, p.y)} · ${left} ${left === 1 ? "шаг" : "шага"}. `
          + (forced ? "Нет хода по земле. Выберите пропасть — фигура погибнет." : "Выберите подсвеченную клетку."),
        actions: ""
      };
    }
    if (state.phase === "reinforce") {
      const sources = state.clones.filter(id => R.cloneTargets(state, id).length);
      if (!sources.includes(selected)) selected = sources[0];
      const p = R.piece(state, selected);
      return {
        title: "Подкрепление",
        hint: `Поставьте клона на подсвеченную клетку у ${R.coordinate(p.x, p.y)}.`
          + (sources.length > 1 ? " Для смены фигуры нажмите на неё." : ""),
        actions: "", next: primary(puzzle === null ? "Без подкрепления" : "Завершить без решения", () => commit(R.endTurn))
      };
    }
  }

  function launchControls() {
    const launchers = R.figures(state, state.active).filter(p => R.launchOptions(state, p.id).length);
    const p = launchers.find(item => item.id === selected);
    return {
      title: "Запуск",
      hint: (R.singleLaunch(state) ? "В первый ход белые запускают только одну пешку. " : "")
        + `Стреляет ${R.kinds[p.kind]} на ${R.coordinate(p.x, p.y)}. Выберите полупрозрачную пешку.`,
      actions: !opponent ? "" : launchers.map(q => choice(`${symbols[q.kind]} ${R.coordinate(q.x, q.y)}`, () => select(q.id), { chosen: selected === q.id })).join("")
    };
  }

  function panel() {
    switch (state.phase) {
      case "cataclysm": {
        return {
          title: "Катаклизм",
          hint: `${R.launchLimit} запусков. Обрушьте крайнюю вертикаль. Все фигуры на ней погибнут, пешки останутся.`,
          actions: !opponent ? "" : R.cataclysmTargets(state).map(x => {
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
      case "end": return { title: state.winner === "draw" ? "Ничья" : `${R.sides[state.winner]} победили`, hint: state.winner === "draw" ? "Обе стороны потеряли короля." : "Вражеский король погиб.", actions: "", next: primary("Новая партия", setup) };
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
    if (s.phase === "move") selected = R.movingFigure(s).id;
    if (s.phase === "launch" && !R.launchOptions(s, selected).length) {
      selected = R.figures(s, s.active).find(p => R.launchOptions(s, p.id).length)?.id ?? null;
    }
    $("goal").hidden = !opponent && puzzle === null;
    if (opponent) $("goal").textContent = "Уничтожьте вражеского короля";
    const turn = s.phase === "draft" ? "Расстановка" : s.phase === "end" ? "Партия завершена" : `Ход ${s.turn}`;
    $("turn").textContent = R.fields[s.field].name + "  ·  " + turn;
    const badge = $("active-side");
    badge.dataset.side = s.phase === "end" ? "end" : String(s.active);
    badge.textContent = s.phase === "end"
      ? (s.winner === "draw" ? "Ничья" : R.sides[s.winner] + " победили")
      : (s.phase === "draft" ? "Ставят " : "Ходят ") + R.sides[s.active];
    const hasBridge = R.enabled(s, "bridge");
    const players = (opponent || hasBridge) ? R.sides.map((name, side) => {
      const reserve = hasBridge ? `Земля ${s.stock[side]}/2` : "";
      return `<div class="player${side === 1 ? " black" : ""}${s.active === side && s.phase !== "end" ? " active" : ""}"><span class="identity"><i class="mark"></i>${name}</span><span class="reserve">${reserve}</span></div>`;
    }).join("") : "";
    $("players").innerHTML = players + (R.enabled(s, "clone") ? chessReserve(s) : "");
    bindings = new Map();
    if (puzzle !== null) {
      const item = ChessPuzzles.list[puzzle];
      const group = ChessPuzzles.section(puzzle);
      $("goal").textContent = item.title;
      $("turn").textContent = `${group.title} · ${group.items.indexOf(item) + 1} из ${group.items.length} · ${R.fields[s.field].name}`;
      if (outcome !== null) {
        badge.dataset.side = "end";
        badge.textContent = outcome ? "Решено" : "Ещё раз";
      }
    }
    const current = puzzle === null ? panel() : puzzlePanel(outcome);
    if (!opponent && puzzle === null && s.turn === 1 && s.phase === "pawns" && !R.buildTargets(s).length) {
      const pawn = R.maneuverTargets(s)[0];
      if (pawn) current.hint = `Пешка на ${R.coordinate(pawn.x, pawn.y)}. Поверните её стрелкой или передайте ход. Пешка продолжит полёт в следующий ход белых.`;
    }
    controls.dataset.phase = s.phase;
    controls.innerHTML = `${current.note || ""}<h2>${current.title}</h2><p class="instruction">${emphasize(current.hint)}</p><div class="actions">${current.actions}</div>${current.next || ""}`;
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
    undoButton.disabled = !undo.length;
    if (!opponent) atlas.update(s, puzzle, outcome, maneuverId != null ? "turn" : activeClash()?.type);
    if (s.phase === "clashes" && outcome === null) {
      const buttons = [...controls.querySelectorAll("[data-blast]"), cards.querySelector('[data-id="blast"]')];
      for (const button of buttons) {
        if (!button) continue;
        const preview = () => renderBoard(button.dataset.blast || "all");
        button.onpointerenter = button.onfocus = preview;
        button.onpointerleave = button.onblur = () => renderBoard();
      }
    }
    opponent?.render();
    renderBoard();
  }

  function launchTargets(s, piece, options) {
    return R.directions.map(([dx, dy], dir) => {
      const blocked = !options.includes(dir);
      let x = piece.x + dx, y = piece.y + dy;
      // A blocking pawn can be farther away than the two-square flight.
      if (blocked) {
        while (R.inside(s, x, y) && !R.at(s, x, y).length) {
          x += dx;
          y += dy;
        }
      } else if (R.inside(s, x, y) && !R.at(s, x, y).length) {
        x += dx;
        y += dy;
      }
      return { x, y, dir, blocked };
    });
  }

  function explainLaunch(piece, { x, y }) {
    const note = $("launch-explanation");
    note.textContent = ChessPuzzles.list[puzzle]?.launchNote ??
      `Пешка на ${R.coordinate(x, y)} летит прямо к вам, поэтому встречный запуск с ${R.coordinate(piece.x, piece.y)} запрещён.`;
    note.hidden = false;
    note.scrollIntoView({ block: "nearest" });
  }

  function renderBoard(blastPreview = null) {
    $("launch-explanation").hidden = true;
    const s = state;
    const outcome = puzzle === null ? null : ChessPuzzles.result(puzzle, s);
    undoButton.disabled = !!forecastTurns || !undo.length;
    const available = outcome === null && s.phase !== "end" && s.pieces.some(p => p.kind === "pawn");
    if (!opponent) atlas.preview(forecastTurns, available);
    if ((opponent && s.active) || outcome !== null) {
      for (const button of forecastButtons) button.disabled = true;
      $("forecast-status").hidden = true;
      const marked = outcome ? ChessPuzzles.list[puzzle].highlight ?? [] : [];
      const marchBefore = ChessPuzzles.list[puzzle]?.key === "march" ? undo.at(-1) : null;
      drawBoard(s, { targets: [], danger: [], marked, marchBefore });
      return;
    }
    const status = $("forecast-status");
    for (const button of forecastButtons) {
      button.disabled = !available;
      button.setAttribute("aria-pressed", Number(button.dataset.turns) === forecastTurns);
    }
    status.hidden = !forecastTurns;
    if (forecastTurns) {
      const future = R.forecastPawns(s, forecastTurns);
      status.textContent = `Прогноз +${forecastTurns} · Ход ${future.turn} · ${R.sides[future.active]} · Без новых запусков и поворотов`;
      drawBoard(future, { forecast: true });
      return;
    }
    const routes = opening ? new Map([...opening].map(([cell, options]) => [cell, options.values().next().value]))
      : s.phase === "move" ? R.moveRoutes(s, selected) : null;
    const cells = targets(routes);
    const danger = (opening || s.phase === "move") && selected != null
      ? cells.filter(([x, y]) => !R.land(s, x, y) || R.at(s, x, y).length) : [];
    const launchOptions = R.launchOptions(s, selected);

    $("board").setAttribute("aria-label", launchOptions.length
      ? "Поле. Стрелка сразу запускает пешку в выбранном направлении."
      : "Поле. Стрелки выбирают клетку, Enter выполняет действие.");
    const currentPiece = R.piece(s, selected);
    const markedPawn = R.piece(s, maneuverId);
    const turns = R.maneuverTargets(s);
    drawBoard(s, { blastPreview, split: splitPreview(), selected: currentPiece, targets: cells, danger, routes, opening,
      launch: launchOptions.length ? {
        piece: currentPiece, options: launchOptions,
        targets: launchTargets(s, currentPiece, launchOptions),
        explain: target => explainLaunch(currentPiece, target)
      } : null,
      maneuver: turns.length ? {
        pieces: markedPawn ? [markedPawn] : turns, directions: R.maneuverDirections(s),
        turn: (id, dir) => commit(R.maneuver, [id], dir)
      } : null,
      marked: s.phase === "reinforce"
        ? s.clones.filter(id => R.cloneTargets(s, id).length).map(id => R.piece(s, id)).map(p => [p.x,p.y])
        : R.buildTargets(s).map(p => [p.x, p.y]).concat(markedPawn ? [[markedPawn.x, markedPawn.y]] : []) });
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
      <p id="setup-goal"></p>
      <div class="field-heading">Поле <small>Пропасти отмечены ${opponent ? "тёмным" : "кремовым"}</small></div>
      <div class="field-list" role="radiogroup" aria-label="Поле">${Object.entries(R.fields).map(fieldOption).join("")}</div>
      <p class="deck-note" id="duel-note">1×1 · Два тайла, по одному королю. Без ладей и подкреплений.</p>
      <label class="manual-setup"><input type="checkbox" id="manual-draft"> Расставить фигуры вручную</label>
      <div class="field-heading">Карты партии</div>
      <div class="deck-presets"><button class="choice" id="demo">Демо · без моста</button><button class="choice" id="full">Все карты</button></div>
      ${ChessCards.rows.map(([name, cards]) => `<fieldset class="deck-group"><legend>${name}</legend>
        ${cards.map(([id,title,caption]) => `<label><input type="checkbox" value="${id}" ${id === "move" ? "disabled" : ""}>
          <b>${title}</b><small>${id === "move" ? "Основа игры" : caption}</small></label>`).join("")}</fieldset>`).join("")}
      <p class="deck-note">«Марш» и «Запуск» включаются вместе. Без них нет «Моста» и «Манёвра».</p>
      <p class="deck-note" id="freeze" hidden>Без нужной карты участники столкновения могут застыть навсегда и заблокировать партию.</p>
      ${restarting ? "<p>Новая партия заменит текущую и её журнал.</p>" : ""}
      <button class="primary" id="confirm-restart"></button>`;
    const inputs = [...box.querySelectorAll(".deck-group input[type=checkbox]")];
    const byId = Object.fromEntries(inputs.map(input => [input.value, input]));
    for (const radio of box.querySelectorAll("input[name=field]")) radio.onchange = refresh;
    function refresh() {
      const duel = box.querySelector("input[name=field]:checked").value === "duel";
      $("duel-note").hidden = !duel;
      byId.clone.disabled = duel;
      $("setup-goal").textContent = "Уничтожьте вражеского короля";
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
    savedGame = puzzle = null;
    state = R.start(disabled, field, manual); undo = [];
    try { localStorage.setItem("chess.field", state.field); } catch {}
    try { localStorage.setItem("chess.disabled", JSON.stringify(state.disabled)); } catch {}
    cards.replaceChildren();
    clearSelection(); render();
  }

  function performAction(event) {
    const button = event.target.closest("button[data-action]");
    if (button && !button.disabled) {
      if (forecastTurns) return closeForecast();
      bindings.get(Number(button.dataset.action))();
    }
  }
  controls.addEventListener("click", performAction);
  const atlas = opponent ? null : setupAtlas(controls, resumeGame, closeForecast);
  undoButton.addEventListener("click", stepBack);
  $("puzzles").addEventListener("click", puzzleMenu);
  if (!opponent) $("restart").addEventListener("click", setup);
  $("deck-open").addEventListener("click", setup);
  toggleCards.addEventListener("click", () => {
    cards.hidden = !cards.hidden;
    try { localStorage.setItem("chess.cardsHidden", String(cards.hidden)); } catch {}
    if (cards.hidden) {
      cards.replaceChildren();
      renderBoard();
    }
    renderCards();
  });
  const handbook = $("handbook");
  if (!opponent && typeof ChessQuestions !== "undefined") ChessQuestions.mount(handbook, () => state);
  const tabs = handbook.querySelectorAll("button[aria-controls]");
  const search = $("rule-search");
  const topics = [...$("topics").querySelectorAll("details")];
  const normalize = text => text.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ").trim();

  const ruleText = new Map(topics.map(topic => [topic, normalize(topic.textContent)]));

  function showGuide(current) {
    for (const tab of tabs) {
      tab.setAttribute("aria-pressed", String(tab === current));
      $(tab.getAttribute("aria-controls")).hidden = tab !== current;
    }
  }

  function filterRules() {
    const query = normalize(search.value);
    for (const topic of topics) {
      topic.hidden = !ruleText.get(topic).includes(query);
      topic.open = !!query && !topic.hidden;
    }
    for (const heading of $("topics").querySelectorAll("h3")) heading.hidden = !!query;
    $("no-rules").hidden = topics.some(topic => !topic.hidden);
    $("topics").scrollTop = 0;
  }

  for (const tab of tabs) tab.addEventListener("click", () => showGuide(tab));
  search.addEventListener("input", filterRules);
  $("help").addEventListener("click", () => {
    for (const item of handbook.querySelectorAll("[data-card]")) {
      const disabled = !R.enabled(state, item.dataset.card);
      if (item.matches("details")) {
        item.querySelector("small").textContent = disabled ? "Отключено" : "";
      } else item.hidden = disabled;
    }
    search.value = "";
    filterRules();
    showGuide(tabs[0]);
    handbook.showModal();
    $("quick").scrollTop = 0;
  });
  if (!opponent) {
    const key = new URLSearchParams(window.location.search).get("puzzle");
    const index = ChessPuzzles.list.findIndex(item => item.key === (key === "blast" ? "split" : key));
    if (index >= 0) return startPuzzle(index);
    if (key === "intro") showTurnIntro();
    if (key === "recap") showRecap();
  }
  clearSelection();
  render();
})();
