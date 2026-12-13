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
  let state = R.create(savedDeck());
  let undo = [];
  let bindings = new Map();
  let selected, draftKind, mode, clash, maneuverIds, message;

  let splitDir = null;
  let previewCard = null;
  let destination = null;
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
    destination = null;
    splitDir = null;
    selected = null;
    draftKind = null;
    mode = R.maneuverTargets(state).length ? "maneuver" : null;
    clash = null;
    maneuverIds = [];
    message = "";
  }

  function commit(action, ...args) {
    const snapshot = structuredClone(state);
    if (!action(state, ...args)) return fail("Это действие сейчас недоступно.");
    undo.push(snapshot);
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
    if (p.kind !== "pawn" && !R.land(state, ...cell)) return "падение";
    return R.at(state, ...cell).length ? "столкновение" : "";
  }

  function splitPreview() {
    const item = activeClash();
    if (item?.type !== "split") return null;
    const options = R.splitOptions(state, item);
    const [a, b] = item.group;
    const option = options.find(o => o.dir === splitDir)
      || options.find(o => !splitOutcome(a, o.a) && !splitOutcome(b, o.b))
      || options[0];
    return { item, options, option };
  }

  function previewDirection(dir) {
    splitDir = dir;
    message = "";
    render();
  }

  function targets(routes) {
    const s = state;
    if (mode === "clone") return R.cloneTargets(s, selected);
    switch (s.phase) {
      case "draft": {
        const cells = [];
        for (const y of [0, R.height - 1]) for (let x = 0; x < R.width; x++) {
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
    const s = state;
    const pieces = R.at(s, x, y);
    if (mode === "clone") return commit(R.clone, selected, x, y);
    switch (s.phase) {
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
      case "clashes":
        const direction = splitPreview()?.options.find(o => o.a[0] === x && o.a[1] === y);
        if (direction) return previewDirection(direction.dir);
        if (!R.playableClashes(s).some(item => item.x === x && item.y === y)) {
          const blocked = R.clashes(s).find(c => c.x === x && c.y === y && c.type === "split");
          if (blocked && !R.hasFigureOnTile(s, blocked)) return fail("Для разлёта на этом тайле нужен ваш король или ладья.");
          return fail("Выберите доступное столкновение.");
        }
        splitDir = null;
        clash = [x, y];
        message = "";
        return render();
      case "choose": {
        const options = opening.get(R.key(x, y));
        if (!options) return fail("Выберите подсвеченную конечную клетку.");
        if (options.size === 1) return commit(R.startAt, x, y);
        destination = [x, y];
        return select("distance", selected);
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
      title: "Расстановка", hint: `Поставьте ${state.active === 0 ? "чёрную" : "белую"} фигуру ${available.length === 1 ? "на другой тайл" : "на стартовую клетку"} · ${state.draft + 1}/4`,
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
    let hint = "Марш завершён. Можно перейти дальше.";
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
    const item = activeClash();
    const cells = R.playableClashes(state);
    const next = primary("К движению фигур", () => commit(R.endClashes));
    if (!item) return {
      title: "Столкновения", hint: cells.length ? "Выберите клетку и решите, разыгрывать ли столкновение." : "На поле нет столкновений.",
      actions: cells.map(c => action(`${cardNames[c.type]} · ${R.coordinate(c.x, c.y)}`, `${c.group.length} объекта на клетке`, "✦", () => onCell(c.x, c.y))).join(""), next
    };
    const group = item.group.map(p => `${R.kinds[p.kind]} · ${R.sides[p.owner].toLowerCase()}`).join(", ");
    const back = choice("Другие клетки", () => { clash = null; splitDir = null; message = ""; render(); });
    if (item.type === "split") {
      const { options, option } = splitPreview();
      const [a, b] = item.group;
      const name = p => R.kinds[p.kind] + (p.kind === "pawn" ? " " + "↑→↓←"[p.dir] : "");
      const label = (p, cell) => {
        const warning = splitOutcome(p, cell);
        return name(p) + " " + R.coordinate(...cell) + (warning ? " · " + warning : "");
      };
      return {
        title: `Разлёт · ${R.coordinate(item.x, item.y)} · ${R.sides[a.owner]}`,
        hint: `Выберите на поле клетку для первого объекта (${name(a)}) или пару в списке. Проверьте обе клетки и подтвердите разлёт.`,
        actions: options.map(o => choice(
          `<span class="split-pair"><span>${label(a, o.a)}</span><span>${label(b, o.b)}</span></span>`,
          () => previewDirection(o.dir), { chosen: option === o })).join("") + back,
        next: primary("Разыграть разлёт", () => commit(R.resolve, item.x, item.y, option.dir))
      };
    }
    return { title: `${cardNames[item.type]} · ${R.coordinate(item.x, item.y)}`, hint: group,
      actions: action(cardNames[item.type], item.type === "blast" ? "Уничтожить объекты на клетке и пешки в её ряду и столбце" : "Уничтожить оба объекта", "✦", () => commit(R.resolve, item.x, item.y)) + back, next };
  }

  function figureControls() {
    if (state.phase === "choose") {
      const title = "Движение";
      const p = R.movingFigure(state);
      if (!p) return { title, hint: "Нет свободных фигур.", actions: "",
        next: primary("Продолжить", () => commit(R.startsMove, R.distances[0])) };
      if (mode === "distance" || mode === "manual") {
        const manual = mode === "manual";
        return { title,
          hint: manual ? "Выберите дистанцию для пошагового движения."
            : `На ${R.coordinate(...destination)} движение прервётся. Сколько шагов дать остальным фигурам?`,
          actions: R.distances.map(d => choice(d + " шага", () => {
            if (!manual) return commit(R.startAt, ...destination, d);
            commit(R.startsMove, d);
            select("step", p.id);
          })).join("") + choice("Назад", () => select(null))
        };
      }
      const fall = [...opening.values()].some(options => !R.land(state, ...options.values().next().value.at(-1)));
      return { title,
        hint: `Ходит ${R.kinds[p.kind]} с ${R.coordinate(p.x, p.y)}. Выберите клетку на 2 или 3 шага. Остальные фигуры пройдут ту же дистанцию.`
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
        title: "Движение",
        hint: `Ходит ${R.kinds[p.kind]} с ${R.coordinate(p.x, p.y)}. Осталось шагов: ${left}. `
          + (forced ? "Нет хода по земле. Выберите пропасть — фигура погибнет." : manual ? "Выберите следующий шаг." : "Выберите конечную клетку. Кольцо — ход, ромб — столкновение."),
        actions: choice(manual ? "Показать конечные клетки" : "Идти по шагам", () => select(manual ? null : "step", p.id))
      };
    }
    if (state.phase === "reinforce") {
      return {
        title: "Подкрепление",
        hint: mode === "clone" ? "Поставьте клон на подсвеченную клетку земли." : "Можно выставить подкрепление или завершить ход.",
        actions: cloneControls(),
        next: mode === "clone" ? "" : primary("Завершить ход", () => commit(R.endTurn))
      };
    }
    const launchers = R.figures(state, state.active).filter(p => R.launchOptions(state, p.id).length);
    const p = launchers.find(item => item.id === selected);
    return {
      title: "Запуск",
      hint: `Выберите стрелку для запуска пешки с ${R.coordinate(p.x, p.y)}.`,
      actions: launchers.map(q => choice(`${symbols[q.kind]} ${R.coordinate(q.x, q.y)}`, () => select(null, q.id), { chosen: selected === q.id })).join("")
    };
  }

  function panel() {
    switch (state.phase) {
      case "draft": return draftControls();
      case "air": case "pawns": return pawnControls();
      case "clashes": return clashControls();
      case "end": return { title: state.winner === "draw" ? "Ничья" : `${R.sides[state.winner]} победили`, hint: state.winner === "draw" ? "Последние короли обеих сторон погибли." : "Последний король соперника погиб.", actions: "", next: primary("Новая партия", setup) };
      default: return figureControls();
    }
  }

  function render() {
    const s = state;
    opening = s.phase === "choose" ? R.openingRoutes(s) : null;
    if (opening) selected = R.movingFigure(s)?.id;
    if (s.phase === "move" && mode !== "clone") selected = R.movingFigure(s).id;
    if (s.phase === "launch" && mode !== "clone" && !R.launchOptions(s, selected).length) {
      selected = R.figures(s, s.active).find(p => R.launchOptions(s, p.id).length)?.id ?? null;
    }
    $("turn").textContent = s.phase === "draft" ? "Драфт 1–2–1" : s.phase === "end" ? "Партия завершена" : `Ход ${s.turn}`;
    const badge = $("active-side");
    badge.dataset.side = s.phase === "end" ? "end" : String(s.active);
    badge.textContent = s.phase === "end"
      ? (s.winner === "draw" ? "Ничья" : R.sides[s.winner] + " победили")
      : (s.phase === "draft" ? "Ставят " : "Ходят ") + R.sides[s.active];
    $("players").innerHTML = R.sides.map((name, side) => {
      const reserve = [
        R.enabled(s, "bridge") && `Земля ${s.stock[side]}/2`,
        R.enabled(s, "clone") && "Резерв " + chessReserve(s, side)
      ].filter(Boolean).join(" · ");
      return `<div class="player${side === 1 ? " black" : ""}${s.active === side && s.phase !== "end" ? " active" : ""}"><span class="identity"><i class="mark"></i>${name}</span><span class="reserve">${reserve}</span></div>`;
    }).join("");
    bindings = new Map();
    const current = panel();
    controls.dataset.phase = s.phase;
    controls.innerHTML = `${s.phase === "end" ? "" : `<p class="side-label${s.active === 1 ? " black" : ""}">${s.phase === "draft" ? "Ставят" : "Ходят"} ${R.sides[s.active]}</p>`}`
      + `<h2>${current.title}</h2><p class="instruction">${current.hint}</p><div class="actions">${current.actions}</div>${current.next || ""}`;
    ChessCards.render($("action-cards"), s);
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
    const zone = previewCard || (s.phase === "pawns" && mode !== "build" && R.enabled(s, "turn") ? "turn"
      : s.phase === "clashes" && R.enabled(s, "split") && R.clashes(s).some(c => c.type === "split") ? "split" : null);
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
      status.textContent = `Ход ${future.turn} · Только «Марш» · ${R.sides[future.active]}`;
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

  function setup() {
    const box = $("dialog-content");
    const restarting = undo.length && state.phase !== "end";
    box.innerHTML = `<h2>Карты партии</h2>
      <div class="deck-presets"><button class="choice" id="demo">Демо · без моста</button><button class="choice" id="full">Все карты</button></div>
      ${ChessCards.rows.map(([name, cards]) => `<fieldset class="deck-group"><legend>${name}</legend>
        ${cards.map(([id,title,caption]) => `<label><input type="checkbox" value="${id}" ${id === "move" ? "disabled" : ""}>
          <b>${title}</b><small>${id === "move" ? "Основа игры" : caption}</small></label>`).join("")}</fieldset>`).join("")}
      <p class="deck-note">«Марш» и «Запуск» работают вместе. Без пешек «Мост» и «Манёвр» недоступны.</p>
      <p class="deck-note" id="freeze" hidden>Без карты столкновения его участники останутся замороженными. Это может заблокировать партию.</p>
      ${restarting ? "<p>Новая партия заменит текущую и её журнал.</p>" : ""}
      <button class="primary" id="confirm-restart"></button>`;
    const inputs = [...box.querySelectorAll("input")];
    const byId = Object.fromEntries(inputs.map(input => [input.value, input]));
    function refresh() {
      const pawns = byId.launch.checked;
      byId.turn.disabled = byId.bridge.disabled = !pawns;
      $("freeze").hidden = ["split","blast","resonance"].every(id => byId[id].checked);
      const count = inputs.filter(input => input.checked && (!input.disabled || input === byId.move)).length;
      $("confirm-restart").textContent = (restarting ? "Начать заново" : "Начать партию") + " · " + count + " из 9";
    }
    function preset(disabled) {
      for (const input of inputs) input.checked = !disabled.includes(input.value);
      refresh();
    }
    preset(state.disabled);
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
    $("confirm-restart").onclick = () => reset(inputs.filter(input => !input.checked).map(input => input.value));
    dialog.showModal();
  }

  function reset(disabled) {
    if (dialog.open) dialog.close();
    previewCard = null;
    state = R.create(disabled); undo = [];
    try { localStorage.setItem("chess.disabled", JSON.stringify(state.disabled)); } catch {}
    $("action-cards").replaceChildren();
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
  $("restart").addEventListener("click", setup);
  $("action-cards").addEventListener("cardpreview", event => {
    const card = event.detail;
    if (previewCard === card) return;
    previewCard = card;
    renderBoard();
  });
  $("action-cards").addEventListener("click", event => {
    if (event.target.closest(".deck-open")) setup();
  });
  $("help").addEventListener("click", () => {
    $("dialog-content").innerHTML = `<h2>Как играть</h2>
      <p>Побеждает игрок, у которого остаётся хотя бы один король после гибели всех королей соперника.</p>
      <p><strong>Расстановка.</strong> Ставьте фигуры друг другу на стартовые клетки земли. Король и ладья одного цвета должны начать на разных тайлах 4×4. Белые ставят одну чёрную фигуру, затем чёрные ставят обе белые. Белые ставят последнюю чёрную фигуру и ходят первыми.</p>
      <p>Красные действия обязательны и выполняются по порядку. Синие можно пропустить. Наведите курсор на карточку или нажмите её, чтобы прочитать правило.</p>
      ${R.enabled(state,"march") ? '<p><strong>Пешки.</strong> Ваши свободные пешки летят на две клетки в сторону круглой головки.' + (R.enabled(state,"bridge") ? ' Над пропастью можно построить мост.' : '') + (R.enabled(state,"turn") ? ' Пешку можно повернуть навстречу другой. Запрет на встречный полёт по свободной линии действует только при запуске.' : '') + '</p>' : ''}
      <p><strong>Бирюзовая рамка</strong> со знаками ♚♜ на карте означает, что на тайле нужна ваша фигура. На поле рамка отмечает тайлы 4×4 с вашим королём или ладьёй. Только там работают «Манёвр» и «Разлёт». Для проверки наведите курсор на карту. Разделить можно и чужую пару. Выберите столкновение, затем клетку для первого объекта и подтвердите разлёт. Фигура над пропастью погибнет.</p>
      <p><strong>Столкновения.</strong> Объекты на одной клетке замораживаются. Разыграть столкновение можно только при наличии соответствующей карты в наборе.</p>
      <p><strong>Фигуры.</strong> Выберите конечную клетку первой фигуры. Цифра на ней задаёт дистанцию для всех фигур в этом ходу. При досрочной остановке на одной и той же клетке для обеих дистанций укажите дистанцию отдельно. Сначала ходят короли, затем ладьи. Наведите курсор на конечную клетку, чтобы увидеть путь. Нажмите на неё, чтобы пройти весь маршрут. Для ручного выбора поворотов нажмите «Идти по шагам». Если на выбранную дистанцию есть путь по земле, в том числе до столкновения, идти в пропасть нельзя. Когда шага по земле нет, фигура падает и погибает.${R.enabled(state,"launch") ? " После движения запустите пешку с каждой доступной фигуры." : ""}</p>
      ${R.enabled(state,"clone") ? "<p><strong>Подкрепление.</strong> После запусков исходная фигура, закончившая движение на чужой стартовой клетке, может один раз поставить своего клона рядом.</p>" : ""}`;
    dialog.showModal();
  });
  clearSelection();
  render();
})();
