// Browser layout only. The embedded board has its own toolbar and turn transport.
document.body.dataset.theme = "atlas";
function setupAtlas(controls, resumeGame, closeForecast) {
  const $ = id => document.getElementById(id);
  const forecastButtons = document.querySelectorAll(".forecast button");
  const one = selector => document.querySelector(selector);
  const shell = one(".game-shell");

  const tools = one(".board-tools");
  const forecast = one(".forecast");
  const steps = document.createElement("section");
  steps.id = "command";
  steps.innerHTML = `
    <div id="game-goal">Уничтожьте вражеского короля</div>
    <button id="toggle-current" aria-controls="current-cards"></button>`;
  steps.prepend($("forecast-status"));
  let expanded = false;
  try { expanded = localStorage.getItem("chess.activeCard") === "true"; } catch {}
  const toggle = steps.querySelector("#toggle-current");
  function visibility() {
    currentCards.hidden = !expanded || toggle.hidden;
    toggle.textContent = expanded ? "Скрыть активную карту" : "Показать активную карту";
    toggle.setAttribute("aria-expanded", String(!currentCards.hidden));
  }
  toggle.onclick = () => {
    expanded = !expanded;
    visibility();
    try { localStorage.setItem("chess.activeCard", String(expanded)); } catch {}
  };
  for (const [node, title] of [[$("players"), "Резерв"], [one(".history"), "Журнал партии"]]) {
    const details = document.createElement("details");
    details.innerHTML = "<summary>" + title + "</summary>";
    node.before(details);
    details.append(node);
  }
  controls.setAttribute("aria-live", "polite");
  const currentCards = document.createElement("section");
  currentCards.id = "current-cards";
  currentCards.setAttribute("aria-label", "Карты текущего действия");
  steps.append(controls, toggle, currentCards);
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
  $("undo").innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2"/></svg>Отменить';
  one(".brand-icon").innerHTML = '<svg width="26" height="28" viewBox="0 0 28 30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 3v7l4 4-2 10H4v3h20v-3h-2l-2-10 4-4V3h-4v4h-4V3h-4v4H8V3Z"/><path d="M8 14h12M6 24h16M14 16v5"/></svg>';
  one(".toolbar").insertAdjacentHTML("afterbegin", '<button id="backGame">К партии</button>');
  $("backGame").onclick = resumeGame;
  const skip = document.createElement("div");
  skip.id = "board-skip";
  const actions = document.createElement("div");
  actions.id = "turn-actions";
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-label", "Действия хода");
  $("active-side").after($("undo"));
  actions.append(skip);

  function update(s, puzzle, outcome, selectedCard) {
    const finished = outcome !== null || s.phase === "end";
    const phase = finished || s.phase === "draft" ? -1 : s.phase === "clashes" ? 2 :
      ["air","launch","pawns"].includes(s.phase) ? 1 : 0;
    const marchLesson = outcome !== null && ChessPuzzles.list[puzzle]?.key === "march";
    const ids = marchLesson ? ["march"] : phase < 0 ? [] : selectedCard ? [selectedCard] : [...ChessCards.availableCards(s)];
    $("game-goal").hidden = puzzle !== null || finished;
    toggle.hidden = marchLesson || !ids.length;
    visibility();
    if (marchLesson) currentCards.hidden = false;
    function showCard(id) {
      const { title, html } = ChessCards.description(id, s);
      const choices = ids.length > 1 ? ids.map(key =>
        `<button data-card="${key}" aria-pressed="${id === key}">${ChessCards.description(key, s).title}</button>`).join("") : "";
      currentCards.innerHTML = `<div class="card-options">${choices}</div>
        <article class="current-card${ChessCards.required.has(id) ? " mandatory" : ""}" data-id="${id}">
        <strong>${marchLesson ? "Сыграла карта «Марш»" : title}</strong>${ChessCards.cardArt(id)}<div class="card-rule">${html}</div></article>`;
      currentCards.querySelectorAll("button").forEach(button => {
        button.onclick = () => showCard(button.dataset.card);
      });
    }
    if (ids.length) showCard(ids[0]);
    else currentCards.replaceChildren();
    $("backGame").hidden = puzzle === null;
    controls.querySelector(".actions").before(actions);
    skip.replaceChildren();
    if (!finished && ["pawns", "clashes", "reinforce", "choose"].includes(s.phase)) {
      const button = controls.querySelector(":scope > .primary");
      if (button) skip.append(button);
    }
  }
  function preview(turns, available) {
    document.body.classList.toggle("previewing", !!turns);
    tools.hidden = !available;
  }
  return { update, preview };
}
