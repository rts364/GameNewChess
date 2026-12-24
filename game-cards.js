function cloneReserve(state, side) {
  return ["king", "rook"].map(kind => {
    const spent = state.usedClones[side].includes(kind);
    const lost = state.phase !== "draft" && !ChessRules.figures(state, side).some(p => p.original && p.kind === kind);
    const status = spent ? "клон выставлен" : lost ? "исходная фигура погибла" : "в запасе";
    return { kind, available: !spent && !lost, label: ChessRules.kinds[kind] + " · " + status };
  });
}

function chessReserve(state, side) {
  return cloneReserve(state, side).map(({ kind, available, label }) => {
    return `<span class="reserve-piece${available ? "" : " used"}" title="${label}" aria-label="${label}">${kind === "king" ? "♚" : "♜"}</span>`;
  }).join("");
}

const ChessCards = (() => {
  const R = ChessRules;
  // Coordinates in cards.png are independent of the order of play.
  const artwork = ["march", "bridge", "turn", "split", "blast", "resonance", "move", "launch", "clone"];
  const rows = [
    ["Фигуры", [
      ["move", "Движение", "2 или 3 шага", "Все свободные фигуры идут на 2 или все на 3 клетки. Сначала короли, затем ладьи. Поворачивать можно, возвращаться нельзя. Столкновение завершает движение. В пропасть можно идти только вынужденно."],
      ["cataclysm", "Катаклизм", "30 запусков", "После движения при счётчике от 30 обрушьте крайнюю вертикаль. Фигуры погибают, пешки остаются. Каждая погибшая фигура уменьшает счётчик вдвое с округлением вниз."],
      ["clone", "Подкрепление", "Клон у цели", "Если исходная фигура закончила движение на старте соперника, поставьте клона на соседнюю свободную клетку земли по стороне. Один клон каждого типа. Запускает пешки со следующего хода владельца."]
    ]],
    ["Пешки", [
      ["march", "Марш", "Полёт на 2 клетки", "Ранее запущенные пешки летят до двух клеток. Если пешка попадает в свою фигуру, обе замораживаются и эта фигура пропускает запуск."],
      ["launch", "Запуск", "1 пешка с фигуры", "В первый ход белые запускают одну пешку с фигуры на выбор. Далее каждая свободная фигура запускает по пешке. Пешка сразу летит до двух клеток, останавливаясь при столкновении. Встречный запуск по свободной линии запрещён."],
      ["bridge", "Мост", "Земля под пешкой", "Положите землю под своей пешкой над пропастью. Нельзя замыкать квадрат земли 2×2, даже на стыке тайлов."],
      ["turn", "Манёвр", "Поворот на 90°", "Поверните свои свободные пешки на тайлах с вашим королём или ладьёй. Каждую — один раз на 90°, все в одну сторону. Можно повернуть пешку навстречу другой."]
    ]],
    ["Столкновения", [
      ["split", "Разлёт", "Один игрок", "На тайле с вашим королём или ладьёй разведите два объекта одного цвета (даже чужие) на соседние клетки в противоположных направлениях. За край можно вытолкнуть любого участника пары. Король или ладья при этом погибнет. Пути двух пешек после разлёта не должны пересекаться."],
      ["blast", "Взрыв", "От 3 объектов", "Уничтожьте все объекты на клетке столкновения и всех пешек в её ряду и столбце."],
      ["resonance", "Размен", "Разные игроки", "Уберите с клетки оба объекта — свой и соперника. Это могут быть фигуры или пешки."]
    ]]
  ];
  const needsFigure = id => id === "turn" || id === "split";
  const tileRule = "Только на тайле со своим королём или ладьёй";
  function pieceBadges(kinds) {
    return `<span class="piece-badges" aria-hidden="true">${kinds.map(kind =>
      `<span>${kind === "king" ? "♚" : "♜"}</span>`).join("")}</span>`;
  }
  const splitBadge = pieceBadges(["king", "rook"]);
  const tileBadge = '<span class="tile-badge" aria-hidden="true">♚♜</span>';
  const required = new Set(["march", "move", "launch", "cataclysm"]);
  const cards = new Map(rows.flatMap(([, group]) => group.map(card => [card[0], card])));
  const steps = ["move", "march", "launch"];
  function mount(container, progress, s) {
    const stages = steps.filter(id => R.enabled(s, id));
    progress.innerHTML = stages.map((id, i) => `<button type="button" class="turn-step" data-id="${id}" aria-expanded="false" aria-controls="rule-detail">
        <span aria-hidden="true">${i + 1}</span><strong>${cards.get(id)[1]}</strong><small></small></button>`).join("");
    const groups = [rows[0][1].concat(rows[1][1]), rows[2][1]]
      .map(group => group.filter(([id]) => !steps.includes(id) && R.enabled(s, id)));
    container.innerHTML = `<button type="button" class="deck-open" title="Настроить карты" aria-label="Настроить карты">⚙</button>`
      + groups.map((group, i) =>
        !group.length ? "" : `<section class="cards-phase"><h3>${i ? "Столкновения" : "Карты хода"}</h3><div class="rule-cards">
        ${group.map(([id, title, caption]) => `<button type="button" class="rule-card${required.has(id) ? " mandatory" : ""}" data-id="${id}" aria-expanded="false" aria-controls="rule-detail">
          <strong>${title}</strong><span class="card-art" style="--col:${artwork.indexOf(id) % 3 * 50}%;--row:${Math.floor(artwork.indexOf(id) / 3) * 50}%">${id === "split" ? splitBadge : id === "turn" ? tileBadge : ""}</span>
          <small>${caption}</small></button>`).join("")}</div></section>`).join("")
      + '<div class="card-details" id="rule-detail" role="tooltip" hidden></div>';
    const buttons = [...progress.querySelectorAll("button"), ...container.querySelectorAll(".rule-card")];
    const details = container.querySelector(".card-details");
    let pinned = null;
    function show(button) {
      for (const card of buttons) card.setAttribute("aria-expanded", String(card === button));
      details.hidden = !button;
      container.dispatchEvent(new CustomEvent("cardpreview", { detail: needsFigure(button?.dataset.id) ? button.dataset.id : null }));
      if (!button) return;
      const [, title, , rule] = cards.get(button.dataset.id);
      details.textContent = title + " · " + rule;
      const box = container.getBoundingClientRect();
      const bounds = button.getBoundingClientRect();
      const top = bounds.top - box.top - details.offsetHeight - 6;
      details.style.top = (bounds.top - details.offsetHeight > 8 ? top : bounds.bottom - box.top + 6) + "px";
    }
    for (const button of buttons) {
      button.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") show(button); });
      button.addEventListener("pointerleave", () => show(pinned));
      button.addEventListener("focus", () => show(button));
      button.addEventListener("blur", () => { pinned = null; show(null); });
      button.addEventListener("click", () => { pinned = pinned === button ? null : button; show(pinned); });
      button.addEventListener("keydown", event => { if (event.key === "Escape") { pinned = null; show(null); } });
    }
  }

  function renderSteps(progress, s) {
    const finished = ["pawns", "clashes"].includes(s.phase);
    const step = ["choose", "move"].includes(s.phase) ? 0
      : s.phase === "air" ? 1 : s.phase === "launch" ? 2 : -1;
    const moved = ["reinforce", "cataclysm"].includes(s.phase);
    progress.hidden = ["draft", "end"].includes(s.phase);
    for (const [i, button] of [...progress.children].entries()) {
      const current = i === step;
      const done = finished || i < step || (i === 0 && moved);
      button.classList.toggle("done", done);
      if (current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      button.querySelector("span").textContent = done ? "✓" : i + 1;
      const label = i === 0 ? (s.move?.distance ? s.move.distance + " шага" : "2 или 3 шага")
        : i === 1 ? "Автоматически" : R.singleLaunch(s) ? "1 пешка" : "По 1 с фигуры";
      button.querySelector("small").textContent = done ? "Выполнено" : label;
    }
  }

  function render(container, progress, s) {
    if (!container.firstElementChild) mount(container, progress, s);
    renderSteps(progress, s);
    const available = new Set();
    if (R.buildTargets(s).length) available.add("bridge");
    if (R.maneuverTargets(s).length) available.add("turn");
    if (s.phase === "clashes") for (const clash of R.playableClashes(s)) {
      available.add(clash.type);
    }
    if (s.phase === "cataclysm") available.add("cataclysm");
    if (s.phase === "reinforce") available.add("clone");
    for (const button of container.querySelectorAll(".rule-card")) {
      const id = button.dataset.id;
      const active = available.has(id);
      const [, title, caption] = cards.get(id);
      button.classList.toggle("available", active);
      button.classList.toggle("muted", !active && s.phase !== "draft");
      const art = button.querySelector(".card-art");
      const stock = s.stock[s.active];
      const isBridge = id === "bridge";
      let summary = caption;
      if (id === "cataclysm") {
        summary = active ? "Выберите край" : R.cataclysmDue(s) ? "После движения" : caption;
        art.innerHTML = `<span class="resource-count">${Math.min(s.cataclysm.launches, R.launchLimit)}/${R.launchLimit}</span>`;
      }
      let resource = id === "cataclysm" ? "Запусков: " + s.cataclysm.launches : "";
      if (isBridge || id === "clone") {
        const reserve = isBridge ? [] : cloneReserve(s, s.active);
        const remaining = reserve.filter(item => item.available).map(item => item.kind);
        const count = isBridge ? stock : remaining.length;
        resource = isBridge ? "Осталось земли: " + count : "Осталось клонов: " + count + ". " + reserve.map(item => item.label).join(". ");
        art.innerHTML = !isBridge && count ? pieceBadges(remaining)
          : `<span class="resource-count" data-count="${count}" aria-hidden="true">${count}</span>`;
        art.title = resource;
        if (isBridge) summary = `Земля · ${stock}/2`;
        else if (count === 1) summary = "Клон · " + R.kinds[remaining[0]];
        else if (!count) summary = "Клонов нет";
      }
      if (id === "turn" && s.phase === "pawns" && s.maneuverDirection) summary = s.maneuverDirection < 0 ? "Только влево" : "Только вправо";
      button.querySelector("small").textContent = summary;
      button.setAttribute("aria-label", [title, summary, resource, required.has(id) ? "Обязательно" : "По желанию", needsFigure(id) ? tileRule : "", active ? "Доступно" : ""].filter(Boolean).join(". "));
    }
  }
  return { render, rows };
})();
