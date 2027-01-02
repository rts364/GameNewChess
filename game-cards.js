function cloneReserve(state, side) {
  return ["king", "rook"].map(kind => {
    const owner = ChessRules.cloneOwner(state, kind);
    const lost = state.phase !== "draft" && !state.pieces.some(p =>
      p.original && p.kind === kind && (side == null || p.owner === side));
    const status = owner >= 0 ? ChessRules.sides[owner] : lost ? "Недоступно" : "В запасе";
    const reason = owner >= 0 ? "клона взяли " + status : lost ? "нет исходной фигуры" : "в запасе";
    return { kind, available: owner < 0 && !lost, status, label: ChessRules.kinds[kind] + " · " + reason };
  });
}

function chessReserve(state) {
  const items = cloneReserve(state).map(({ kind, available, label, status }) =>
    `<span class="reserve" title="${label}" aria-label="${label}"><span class="reserve-piece${available ? "" : " used"}">${kind === "king" ? "♚" : "♜"}</span>${status}</span>`);
  return `<div class="shared-reserve">Общий резерв ${items.join("")}</div>`;
}

const ChessCards = (() => {
  const R = ChessRules;
  // Coordinates in cards.png are independent of the order of play.
  const artwork = ["march", "bridge", "turn", "split", "blast", "resonance", "move", "launch", "clone"];
  const rows = [
    ["Фигуры", [
      ["move", "Движение", "2 или 3 шага", "Выберите 2 или 3 шага для всех свободных фигур. Сначала короли, затем ладьи. Столкновение останавливает фигуру. В пропасть — только вынужденно."],
      ["cataclysm", "Катаклизм", "30 запусков", "При 30 и более запусках обрушьте крайнюю вертикаль. Пешки останутся. За каждую погибшую фигуру счётчик делится пополам с округлением вниз."],
      ["clone", "Подкрепление", "На двоих", "На двоих по одному клону короля и ладьи. Исходная фигура завершила движение на старте соперника? Поставьте клона на свободную соседнюю клетку. Он действует со следующего вашего хода. Потеря любого короля означает поражение."]
    ]],
    ["Пешки", [
      ["march", "Марш", "До 2 клеток", "Ваши свободные пешки летят до 2 клеток. Если пешка встретит свою фигуру, эта фигура пропустит запуск."],
      ["launch", "Запуск", "До 2 клеток", "Пешка летит до 2 клеток. Каждая доступная фигура запускает одну пешку. Встречный запуск запрещён."],
      ["bridge", "Мост", "Земля под пешкой", "Превратите пропасть под своей пешкой в землю. Нельзя замыкать квадрат земли 2×2 даже на стыке тайлов."],
      ["turn", "Манёвр", "1 пешка за ход", "Раз за ход поверните свою свободную пешку на 90° влево или вправо. Можно даже навстречу другой пешке."]
    ]],
    ["Столкновения", [
      ["split", "Разлёт", "Один цвет", "Разведите пару одного цвета на противоположные соседние клетки. Раз за ход. Можно разделить чужую пару или вытолкнуть за край. Направления пешек сохраняются."],
      ["blast", "Взрыв", "От 3 объектов", "Взорвите клетку. Раз за ход. В центре гибнут все. На остальной горизонтали и вертикали фигуры остаются без изменений, а пешки обоих цветов разворачиваются на 180°."],
      ["resonance", "Размен", "Разные цвета", "Уберите с клетки обоих участников разных цветов. Раз за ход. Подходят и фигуры, и пешки."]
    ]]
  ];
  function pieceBadges(kinds) {
    return `<span class="piece-badges" aria-hidden="true">${kinds.map(kind =>
      `<span>${kind === "king" ? "♚" : "♜"}</span>`).join("")}</span>`;
  }
  const required = new Set(["march", "move", "launch", "cataclysm"]);
  const cards = new Map(rows.flatMap(([, group]) => group.map(card => [card[0], card])));
  function cardArt(id) {
    return `<span class="card-art" style="--col:${artwork.indexOf(id) % 3 * 50}%;--row:${Math.floor(artwork.indexOf(id) / 3) * 50}%"></span>`;
  }

  function description(id, s) {
    const [, title, , current] = cards.get(id);
    const classic = {
      split: "Разведите пару на противоположные соседние клетки. Пути пешек не должны пересекаться. Пешке нельзя смотреть на уцелевшую фигуру из пары.",
      blast: "В центре и на всей горизонтали и вертикали погибают и фигуры, и пешки."
    };
    const rule = id === "launch" && s.phase === "launch" && R.singleLaunch(s)
      ? "Пешка летит до 2 клеток. В первый ход белые запускают только одну пешку. Встречный запуск запрещён."
      : id === "move" && s.phase === "move" && s.move.distance
      ? current.replace("Выберите 2 или 3 шага для всех свободных фигур.", "Общая дистанция — " + s.move.distance + " шага.")
      : s.freeClashes ? current : classic[id] || current;
    const [lead, ...points] = rule.split(/(?<=\.) /);
    const list = points.length ? `<ul>${points.map(point => `<li>${point}</li>`).join("")}</ul>` : "";
    return { title, html: `<b>${lead}</b>${list}` };
  }

  function mount(container, s, detailId = "rule-detail") {
    container.innerHTML = rows.map(([name, group]) => !group.some(([id]) => R.enabled(s, id)) ? "" : `<section class="cards-phase"><h3>${name}</h3><div class="rule-cards">
        ${group.map(([id, title, caption]) => !R.enabled(s, id) ? "" : `<button type="button" class="rule-card${required.has(id) ? " mandatory" : ""}" data-id="${id}" aria-expanded="false" aria-controls="${detailId}">
          <strong>${title}</strong>${cardArt(id)}
          <small>${caption}</small></button>`).join("")}</div></section>`).join("")
      + `<div class="card-details" id="${detailId}" role="tooltip" hidden></div>`;
    const details = container.querySelector(".card-details");
    let pinned = null;
    function show(button) {
      for (const card of container.querySelectorAll(".rule-card")) {
        card.setAttribute("aria-expanded", String(card === button));
        if (card === button) card.setAttribute("aria-describedby", detailId);
        else card.removeAttribute("aria-describedby");
      }
      details.hidden = !button;
      if (!button) return;
      const { title, html } = description(button.dataset.id, s);
      details.dataset.id = button.dataset.id;
      details.innerHTML = `<strong>${title}</strong>${html}`;
      const box = container.getBoundingClientRect();
      const bounds = button.getBoundingClientRect();
      const dialog = container.closest("dialog")?.getBoundingClientRect();
      const above = bounds.top - details.offsetHeight - 6;
      const below = bounds.bottom + 6;
      const top = above >= (dialog?.top ?? 0) + 2 ? above : below;
      details.style.top = (top - box.top) + "px";
    }
    for (const button of container.querySelectorAll(".rule-card")) {
      button.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") show(button); });
      button.addEventListener("pointerleave", () => show(pinned));
      button.addEventListener("focus", () => show(button));
      button.addEventListener("blur", () => { pinned = null; show(null); });
      button.addEventListener("click", () => { pinned = pinned === button ? null : button; show(pinned); });
      button.addEventListener("keydown", event => {
        if (event.key === "Escape" && !details.hidden) {
          event.preventDefault();
          pinned = null;
          show(null);
        }
      });
    }
  }

  function availableCards(s) {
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
    return available;
  }

  function render(container, s) {
    if (!container.firstElementChild || container.dataset.freeClashes !== String(!!s.freeClashes)) {
      container.dataset.freeClashes = String(!!s.freeClashes);
      mount(container, s);
    }
    const available = availableCards(s);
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
        summary = active ? "Выберите край" : caption;
        art.innerHTML = `<span class="resource-count">${Math.min(s.cataclysm.launches, R.launchLimit)}/${R.launchLimit}</span>`;
      }
      let resource = id === "cataclysm" ? "Запусков: " + s.cataclysm.launches : "";
      if (isBridge || id === "clone") {
        const reserve = isBridge ? [] : cloneReserve(s, s.active);
        const remaining = reserve.filter(item => item.available).map(item => item.kind);
        const count = isBridge ? stock : remaining.length;
        resource = isBridge ? "Осталось земли: " + count : "Доступно вашей стороне: " + count + ". " + reserve.map(item => item.label).join(". ");
        art.innerHTML = !isBridge && count ? pieceBadges(remaining)
          : `<span class="resource-count" data-count="${count}" aria-hidden="true">${count}</span>`;
        art.title = resource;
        if (isBridge) summary = `Земля · ${stock}/2`;
        else if (count === 1) summary = "Клон · " + R.kinds[remaining[0]];
        else if (!count) summary = "Клонов нет";
      }
      if (id === "turn" && s.phase === "pawns" && s.turnedPawns.length) summary = "Уже сыграно";
      if (id === "move" && s.move?.distance) summary = s.move.distance + " шага";
      button.querySelector("small").textContent = summary;
      button.setAttribute("aria-label", [title, summary, resource, required.has(id) ? "Обязательно" : "По желанию", active ? "Доступно" : ""].filter(Boolean).join(". "));
    }
  }
  return { description, mount, render, rows, availableCards, required, cardArt };
})();
