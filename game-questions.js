// The static site prepares a prompt locally. Only the player sends it to ChatGPT.
const ChessQuestions = (() => {
  const R = ChessRules;
  // Read the live board, including unfinished local moves. Never submit a turn for a question.
  function questionPosition(s) {
    const cell = p => R.coordinate(p.x, p.y);
    const names = new Map(ChessCards.rows.flatMap(([, group]) => group.map(([id, name]) => [id, name])));
    const list = ids => [...ids].map(id => names.get(id)).join(", ") || "нет";
    const phases = {draft:"расстановка", choose:"выбор дистанции", move:"движение", cataclysm:"катаклизм",
      reinforce:"подкрепление", launch:"запуск", pawns:"действия пешек", clashes:"столкновения", end:"конец партии"};
    const describe = p => [R.sides[p.owner], R.kinds[p.kind], cell(p), "↑→↓←"[p.dir],
      p.original === false && "клон", p.frozen && "заморожено"].filter(Boolean).join(" ");
    const lines = [
      `Поле «${R.fields[s.field].name}». Ход ${s.turn}, ${R.sides[s.active]}, этап «${phases[s.phase]}».`,
      "От A1 слева сверху, строки вниз. Точка — пропасть, G — земля, A и B — старты чёрных и белых.",
      s.board.map(row => row.join("")).join("\n"),
      s.pieces.map(describe).join(", "),
      "Отключены карты " + list([...names.keys()].filter(id => !R.enabled(s, id))),
      "Доступны сейчас " + list(ChessCards.availableCards(s))
    ];
    if (s.phase === "end") lines.push(s.winner === "draw" ? "Ничья" : "Победили " + R.sides[s.winner]);
    if (R.enabled(s, "cataclysm")) lines.push("Счётчик запусков " + s.cataclysm.launches);
    if (R.enabled(s, "bridge")) lines.push("Запас земли белых и чёрных " + s.stock.join(", "));
    if (R.enabled(s, "clone")) lines.push("Резерв " + cloneReserve(s).map(item => item.label).join(", "));
    const moving = R.movingFigure(s);
    if (moving) {
      lines.push("Сейчас движется " + describe(moving));
      if (s.phase === "move") lines.push("Осталось шагов " + (s.move.distance - s.move.visited.length));
      const paths = s.phase === "choose" ? [...R.openingRoutes(s).values()].flatMap(options => [...options.values()])
        : [...R.moveRoutes(s, moving.id).values()];
      lines.push("Примеры маршрутов к доступным клеткам " + paths.map(path => path.map(xy => R.coordinate(...xy)).join("→")).join(", "));
    }
    if (s.phase === "launch") for (const p of R.figures(s, s.active)) {
      lines.push("Запуск с " + cell(p) + " " + (R.launchOptions(s, p.id).map(d => "↑→↓←"[d]).join("") || "недоступен"));
    }
    if (s.phase === "pawns") {
      lines.push("Манёвр доступен на " + (R.maneuverTargets(s).map(cell).join(", ") || "—"));
      if (R.enabled(s, "bridge")) lines.push("Мост доступен на " + (R.buildTargets(s).map(cell).join(", ") || "—"));
    }
    if (s.phase === "clashes") {
      lines.push("Уже сыграны " + list(s.usedClashes));
      for (const c of R.playableClashes(s)) {
        const choices = R.splitOptions(s, c).map(o => [o.a, o.b].map((xy, i) =>
          R.kinds[c.group[i].kind] + " " + (R.inside(s, ...xy) ? R.coordinate(...xy) : "за край")).join(", "));
        lines.push([names.get(c.type), cell(c), ...choices].join(" · "));
      }
    }
    return lines.join("\n");
  }

  function prompt(question, topics, state) {
    const rules = topics.map(({title, paragraphs}) => [title, ...paragraphs].join("\n")).join("\n\n");
    return [
      "Объясни правило настольной игры ChessGame простыми словами. Используй только приложенный справочник и позицию, если она есть. Назови раздел и приведи короткий пример. Если данных недостаточно, скажи, чего не хватает. Не делай ход.",
      "Вопрос игрока\n" + question.trim(),
      state && "Позиция в момент вопроса\n" + questionPosition(state),
      "Справочник ChessGame\n" + rules
    ].filter(Boolean).join("\n\n");
  }

  // Show the actual paragraph, including when the player is offline.
  function excerpt(question, topics) {
    const words = text => text.toLowerCase().replaceAll("ё", "е").match(/[а-яa-z]{3,}/g) || [];
    const common = new Set(words("как что почему когда где если или кто можно нельзя может могу после при для мне есть будет сколько этом эту надо только делать раз"));
    const terms = [...new Set(words(question).filter(w => !common.has(w)).map(w => w.slice(0, 5)))];
    function matches(text) {
      const tokens = words(text);
      return terms.filter(term => tokens.some(token => token.startsWith(term))).length;
    }
    const repeat = /сколько раз|повтор|дважды|второй раз|два раза/i.test(question);
    let best = null, score = 0;
    for (const {title, paragraphs} of topics) {
      const heading = matches(title);
      for (const paragraph of paragraphs) {
        let points = 2 * heading + matches(paragraph);
        if (points && repeat && /одного раза|один раз|обе за ход/i.test(paragraph)) points += 4;
        if (points > score) {
          score = points;
          best = {title, paragraph};
        }
      }
    }
    return best;
  }

  function mount(handbook, getState) {
    // Capture all sections before the search or the selected deck changes their labels.
    const topics = [...handbook.querySelectorAll("#topics details")].map(topic => ({
      title: topic.querySelector("summary").textContent.trim(),
      paragraphs: [...topic.querySelectorAll("p, li")].map(p => p.textContent.trim())
    }));
    const tab = document.createElement("button");
    tab.type = "button";
    tab.setAttribute("aria-controls", "ask-rules");
    tab.setAttribute("aria-pressed", "false");
    tab.textContent = "Спросить GPT";
    handbook.querySelector('[role="group"]').append(tab);
    const pane = document.createElement("section");
    pane.id = "ask-rules";
    pane.hidden = true;
    pane.setAttribute("aria-label", "Спросить GPT");
    pane.innerHTML = `
      <label for="rule-question">Что хотите узнать?</label>
      <textarea id="rule-question" rows="3" maxlength="800" placeholder="Можно ли разыграть Разлёт дважды за ход?"></textarea>
      <label class="with-board"><input type="checkbox" checked> Приложить текущую позицию</label>
      <aside hidden><strong></strong><p></p></aside>
      <p>Скопируйте вопрос с правилами и вставьте в ChatGPT. Чат откроется в новой вкладке.</p>
      <div class="ask-actions">
        <button type="button" disabled>Скопировать вопрос</button>
        <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Открыть ChatGPT</a>
      </div>
      <p role="status"></p>
      <textarea aria-label="Текст для ручного копирования" readonly hidden rows="4"></textarea>`;
    handbook.append(pane);
    const input = pane.querySelector("#rule-question");
    const attach = pane.querySelector("input");
    const copy = pane.querySelector("button");
    const fallback = pane.querySelector("[readonly]");
    const status = pane.querySelector('[role="status"]');
    const quote = pane.querySelector("aside");
    let version = 0;
    function refresh() {
      version++;
      fallback.hidden = true;
      fallback.value = status.textContent = "";
      copy.disabled = !input.value.trim();
      const match = excerpt(input.value, topics);
      quote.hidden = !match;
      if (match) {
        quote.querySelector("strong").textContent = "Из правил · " + match.title;
        quote.querySelector("p").textContent = match.paragraph;
      }
    }
    input.oninput = attach.onchange = refresh;
    handbook.addEventListener("close", refresh);
    copy.onclick = async () => {
      refresh();
      const current = version;
      const text = prompt(input.value, topics, attach.checked ? getState() : null);
      try {
        await navigator.clipboard.writeText(text);
        if (current === version) status.textContent = "Скопировано. Вставьте текст в ChatGPT.";
      } catch {
        if (current !== version) return;
        status.textContent = "Скопируйте выделенный текст вручную и вставьте в ChatGPT.";
        fallback.value = text;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
    };
  }
  return { mount, prompt, excerpt };
})();
