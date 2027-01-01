  // Runs inside the review copy of game.js. Only the original engine changes a position.
  const one = selector => document.querySelector(selector);
  const shell = one(".game-shell");
  const side = one(".sidebar");
  const tools = one(".board-tools");
  const forecast = one(".forecast");
  const steps = document.createElement("section");
  steps.id = "command";
  steps.innerHTML = `
    <div id="steps" aria-label="Этапы хода"><span>Фигуры</span><span>Пешки</span><span>Столкновения</span></div>
    <div id="banner" aria-hidden="true"><div class="card-art"></div><strong></strong></div>`;
  steps.append(controls);
  shell.append(steps);
  one(".arena").after(tools);
  forecast.insertAdjacentHTML("afterbegin", "<span>Прогноз пешек</span>");
  forecastButtons.forEach(b => {
    b.textContent = "+" + b.dataset.turns;
    b.setAttribute("aria-label", b.title);
  });
  tools.insertAdjacentHTML("afterbegin", '<button id="leavePreview">К партии</button>');
  $("leavePreview").onclick = closeForecast;
  $("puzzles").setAttribute("aria-label","Обучение и задачи");
  $("puzzles").innerHTML = 'Обучение<span> и задачи</span>';
  $("restart").setAttribute("aria-label","Новая партия");
  $("restart").innerHTML = 'Новая<span> партия</span>';
  $("undo").setAttribute("aria-label", "Отменить действие");
  $("undo").textContent = "Отменить";
  one(".brand-icon").innerHTML = '<svg width="26" height="28" viewBox="0 0 28 30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 3v7l4 4-2 10H4v3h20v-3h-2l-2-10 4-4V3h-4v4h-4V3h-4v4H8V3Z"/><path d="M8 14h12M6 24h16M14 16v5"/></svg>';
  side.insertAdjacentHTML("beforeend", '<button id="backGame">Вернуться к партии</button>');
  $("backGame").onclick = resumeGame;
  $("scene").onchange = e => {
    const key = e.target.value;
    e.target.selectedIndex = 0;
    if (key === "game") resumeGame();
    else if (key) startPuzzle(ChessPuzzles.list.findIndex(q => q.key === key));
    window.scrollTo(0,0);
  };
  const views = document.querySelectorAll("[data-look]");
  const expanded = {focus:false,atlas:true,pulse:false};
  cards.hidden = true;
  for (const b of views) b.onclick = () => {
    expanded[document.body.dataset.theme] = !cards.hidden;
    document.body.dataset.theme = b.dataset.look;
    for (const el of views) el.setAttribute("aria-pressed", String(b === el));
    cards.hidden = !expanded[b.dataset.look];
    if (cards.hidden) cards.replaceChildren();
    const explanation = !$("launch-explanation").hidden;
    renderCards();
    renderBoard();
    if (explanation) $("launch-explanation").hidden = false;
    window.scrollTo(0,0);
  };
  function updateLab() {
    const s = state;
    const finished = $("active-side").dataset.side === "end";
    const phase = finished || s.phase === "draft" ? -1 : s.phase === "clashes" ? 2 :
      ["air","launch","pawns"].includes(s.phase) ? 1 : 0;
    $("steps").hidden = phase < 0;
    Array.from($("steps").children).forEach((el,i) => {
      if (i === phase) el.setAttribute("aria-current","step");
      else el.removeAttribute("aria-current");
    });
    const available = ChessCards.availableCards(s);
    const active = available.size === 1 ? [...available][0] : null;
    const art = ["march","bridge","turn","split","blast","resonance","move","launch","clone"].indexOf(active);
    $("banner").hidden = finished || !active || puzzle !== null;
    if (active) {
      $("banner").dataset.id = active;
      one("#banner strong").textContent = ChessCards.rows.flatMap(row=>row[1]).find(c=>c[0]===active)[1];
      one("#banner .card-art").style.cssText = "--col:"+(art%3*50)+"%;--row:"+(Math.floor(art/3)*50)+"%";
    }
    $("backGame").hidden = puzzle === null;
    $("command").setAttribute("aria-live","polite");
    const text = one("#controls .instruction");
    if (s.phase === "choose" && mode !== "manual" && !finished && text.textContent.startsWith("Выберите клетку")) {
      text.textContent = text.textContent.replace("Выберите клетку","Нажмите на подсвеченную клетку");
    }
    for (const b of controls.querySelectorAll(".choice")) {
      if (b.textContent === "Идти по шагам") {
        b.textContent = "Выбрать путь вручную";
        b.classList.add("alternative");
      }
    }
    if (!finished && s.phase === "pawns" && one("#controls > .primary")) {
      const after = structuredClone(s);
      R.endPawns(after);
      const next = after.phase === "clashes" ? "К столкновениям" :
        after.active !== s.active ? "Передать ход" : "Завершить этап";
      one("#controls > .primary").textContent = next;
    }
  }
