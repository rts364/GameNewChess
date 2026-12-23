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
  function mount(container, s) {
    container.innerHTML = `<button type="button" class="deck-open" title="Настроить карты" aria-label="Настроить карты">⚙</button>`
      + rows.map(([name, group]) => !group.some(([id]) => R.enabled(s, id)) ? "" : `<section class="cards-phase"><h3>${name}</h3><div class="rule-cards">
        ${group.map(([id, title, caption]) => !R.enabled(s, id) ? "" : `<button type="button" class="rule-card${required.has(id) ? " mandatory" : ""}" data-id="${id}" aria-expanded="false" aria-controls="rule-detail">
          <strong>${title}</strong><span class="card-art" style="--col:${artwork.indexOf(id) % 3 * 50}%;--row:${Math.floor(artwork.indexOf(id) / 3) * 50}%">${id === "split" ? splitBadge : id === "turn" ? tileBadge : ""}</span>
          <small>${caption}</small></button>`).join("")}</div></section>`).join("")
      + '<div class="card-details" id="rule-detail" role="tooltip" hidden></div>';
    const details = container.querySelector(".card-details");
    let pinned = null;
    function show(button) {
      for (const card of container.querySelectorAll(".rule-card")) card.setAttribute("aria-expanded", String(card === button));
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
    for (const button of container.querySelectorAll(".rule-card")) {
      button.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") show(button); });
      button.addEventListener("pointerleave", () => show(pinned));
      button.addEventListener("focus", () => show(button));
      button.addEventListener("blur", () => { pinned = null; show(null); });
      button.addEventListener("click", () => { pinned = pinned === button ? null : button; show(pinned); });
      button.addEventListener("keydown", event => { if (event.key === "Escape") { pinned = null; show(null); } });
    }
  }

  function render(container, s) {
    if (!container.firstElementChild) mount(container, s);
    const available = new Set();
    if (R.buildTargets(s).length) available.add("bridge");
    if (R.maneuverTargets(s).length) available.add("turn");
    if (s.phase === "clashes") for (const clash of R.playableClashes(s)) {
      available.add(clash.type);
    }
    if (["choose", "move"].includes(s.phase)) available.add("move");
    if (s.phase === "launch") available.add("launch");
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
      if (id === "launch" && R.singleLaunch(s)) summary = "1 пешка за ход";
      if (id === "march" && s.phase === "launch") summary = "Выполнено";
      if ((id === "march" || id === "launch") && s.phase === "pawns") summary = "Выполнено";
      if (id === "move" && s.move?.distance) summary = s.move.distance + " шага";
      button.querySelector("small").textContent = summary;
      button.setAttribute("aria-label", [title, summary, resource, required.has(id) ? "Обязательно" : "По желанию", needsFigure(id) ? tileRule : "", active ? "Доступно" : ""].filter(Boolean).join(". "));
    }
  }
  return { render, rows };
})();
