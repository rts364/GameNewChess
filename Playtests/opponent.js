// Loaded only by the loopback server. No key or game data is persisted.
window.chessOpponent = function (getState, play, redraw) {
  const history = [];
  const controls = document.getElementById("controls");
  const setup = document.createElement("dialog");
  setup.innerHTML = `<h2>Партия с OpenAI</h2>
    <p>Вы играете белыми на «Развилках». Чёрные ходят автоматически.</p>
    <p>Для каждого ответа локальный сервер отправит OpenAI правила, профиль игрока,
    позицию и снимок доски. Запросы оплачиваются по тарифу API. За ход возможно несколько запросов.</p>
    <p><label>Ключ OpenAI API <input type="password" autocomplete="off" placeholder="sk-…"></label></p>
    <p>Ключ действует в этой вкладке до перезагрузки. Если на сервере задан OPENAI_API_KEY, оставьте поле пустым.</p>
    <button class="primary">Начать партию</button>`;
  document.body.append(setup);
  const input = setup.querySelector("input");
  const configured = document.querySelector("script[data-configured]").dataset.configured === "true";
  if (configured) {
    input.parentElement.parentElement.remove();
    setup.querySelector("p:last-of-type").textContent = "Используется ключ сервера OPENAI_API_KEY.";
  }
  const button = setup.querySelector("button");
  let key = "", busy = false, status = "", error = "";
  const waiting = () => getState().active === 1 && getState().phase !== "end";
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  setup.oncancel = event => event.preventDefault();
  button.onclick = () => {
    if (!configured && !input.value.trim()) {
      input.required = true;
      input.value = "";
      input.reportValidity();
      return;
    }
    key = input.value.trim();
    input.value = "";
    setup.close();
    if (waiting()) run();
  };
  setup.showModal();
  for (const id of ["puzzles", "undo", "deck-open"]) document.getElementById(id).style.display = "none";
  document.getElementById("restart").onclick = restart;
  function restart() {
    if (confirm("Начать заново? Текущая партия и ключ в этой вкладке будут сброшены.")) location.reload();
  }
  async function run() {
    if (busy || !waiting()) return;
    busy = true;
    error = "";
    try {
      for (let attempt = 0; waiting(); attempt++) {
        if (attempt >= 6) throw Error("Достигнут предел запросов за ход.");
        status = "Чёрные обдумывают ход…";
        redraw();
        const response = await fetch("/move", {
          method: "POST", headers: {"Content-Type":"application/json"},
          body: JSON.stringify({history, key})
        });
        if (!response.ok) throw Error("Сервер недоступен.");
        const result = await response.json();
        if (result.error) throw Error(result.error);
        status = result.plan;
        redraw();
        await pause(2200);
        for (const action of result.actions) {
          if (!waiting()) break;
          play(action);
          history.push(action);
          if (waiting()) await pause(450);
        }
      }
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
      redraw();
    }
  }
  return {
    record(action) {
      history.push(action);
      if (waiting()) queueMicrotask(run);
    },
    render() {
      if (getState().phase === "end") {
        controls.querySelector("button")?.remove();
        return;
      }
      document.getElementById("goal").textContent = "Вы — белые · OpenAI — чёрные";
      if (!waiting()) return;
      controls.innerHTML = "<h2>Ход " + getState().turn + " · Чёрные</h2><p class='instruction'></p>";
      controls.querySelector("p").textContent = error || status;
      if (error) {
        const retry = document.createElement("button");
        retry.className = "primary";
        retry.textContent = "Повторить запрос";
        retry.onclick = run;
        const change = document.createElement("button");
        change.textContent = "Изменить ключ";
        change.onclick = () => {
          button.textContent = "Продолжить партию";
          setup.showModal();
        };
        controls.append(retry);
        if (!configured) controls.append(change);
      }
    }
  };
};
