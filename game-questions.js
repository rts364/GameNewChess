// The static site prepares a prompt locally. Only the player sends it to ChatGPT.
const ChessQuestions = (() => {
  const R = ChessRules;
  // Read the live board, including unfinished local moves. Never submit a turn for a question.
  function questionPosition(s, budget) {
    const cell = p => R.coordinate(p.x, p.y);
    const names = new Map(ChessCards.rows.flatMap(([, group]) => group.map(([id, name]) => [id, name])));
    const list = ids => [...ids].map(id => names.get(id)).join(", ") || "нет";
    const phases = {draft:"расстановка", choose:"выбор дистанции", move:"движение", cataclysm:"катаклизм",
      reinforce:"подкрепление", launch:"запуск", pawns:"действия пешек", clashes:"столкновения", end:"конец партии"};
    const describe = p => [R.sides[p.owner], R.kinds[p.kind], cell(p), "↑→↓←"[p.dir],
      p.original === false && "клон", p.frozen && "заморожено"].filter(Boolean).join(" ");
    const lines = [
      `Поле «${R.fields[s.field].name}». Ход ${s.turn}, ${R.sides[s.active]}, этап «${phases[s.phase]}».`,
      "Отключены карты " + list([...names.keys()].filter(id => !R.enabled(s, id))),
      "Доступны сейчас " + list(ChessCards.availableCards(s))
    ];
    if (s.phase === "end") lines.push(s.winner === "draw" ? "Ничья" : "Победили " + R.sides[s.winner]);
    lines.push(s.pieces.map(describe).join(", "));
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
    lines.push("Поле от A1 слева сверху, ряды через /, точка — пропасть, G — земля, A/B — старты чёрных/белых. " +
      s.board.map(row => row.join("")).join("/"));
    // Drop whole fields if necessary, never cut a move or a coordinate in half.
    const note = " Часть данных о позиции опущена.";
    let result = "", partial = false;
    for (const field of lines.filter(Boolean)) {
      if (result.length + field.length + 3 + note.length > budget) {
        partial = true;
        continue;
      }
      result += (result ? " · " : "") + field;
    }
    return result + (partial ? note : "");
  }

  // Keep the paste short enough to work as a regular chat message.
  const maxLength = 2000;
  function prompt(question, topics, state) {
    const first = question.trim().replace(/\s+/g, " ");
    const instruction = "Ответь по этим правилам ChessGame. Приведи короткий пример. Если данных мало, уточни, чего не хватает.";
    const matches = ranked(question, topics);
    const passages = matches.length ? matches.filter(item => item.title === matches[0].title || item.heading)
      : topics.flatMap(({title, paragraphs}) => paragraphs.map(paragraph => ({title, paragraph})));
    const parts = [first];
    const ruleBudget = Math.min(800, maxLength - first.length - instruction.length - (state ? 620 : 10));
    let used = 0;
    for (const {title, paragraph} of passages) {
      const line = "«" + title + "» — " + paragraph;
      if (used + line.length + 1 > ruleBudget) continue;
      parts.push(line);
      used += line.length + 1;
      if (parts.length === 4) break;
    }
    parts.push(instruction);
    const text = parts.join("\n");
    return state ? text + "\n" + questionPosition(state, maxLength - text.length - 1) : text;
  }

  // The on-screen quote and the first rule pasted into chat always agree.
  function ranked(question, topics) {
    const words = text => text.toLowerCase().replaceAll("ё", "е").match(/[а-яa-z]{3,}/g) || [];
    const common = new Set(words("как что почему когда где если или кто можно нельзя может могу после при для мне есть будет сколько этом эту надо только делать раз куда ход правила правило игре какие какой какая сейчас"));
    const keywords = words(question).filter(w => !common.has(w));
    const terms = [...new Set(keywords.map(w => w.slice(0, 5)))];
    function matches(text) {
      const tokens = words(text);
      return terms.filter(term => tokens.some(token => token.startsWith(term))).length;
    }
    const repeat = /сколько раз|повтор|дважды|второй раз|два раза/i.test(question);
    const results = [];
    for (const {title, paragraphs} of topics) {
      const heading = matches(title);
      for (const paragraph of paragraphs) {
        let points = 2 * heading + matches(paragraph);
        if (points && repeat && /одного раза|один раз|обе за ход/i.test(paragraph)) points += 4;
        if (points) results.push({title, paragraph, points, heading});
      }
    }
    return results.sort((a, b) => b.points - a.points);
  }

  function excerpt(question, topics) {
    return ranked(question, topics)[0] || null;
  }

  function mount(handbook, getState) {
    // Capture all sections before the search or the selected deck changes their labels.
    const topics = [...handbook.querySelectorAll("#topics details")].map(topic => ({
      card: topic.dataset.card,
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
      <select aria-label="Раздел правил"><option value="">Подобрать правила автоматически</option></select>
      <label class="with-board"><input type="checkbox" checked> Добавить текущую позицию</label>
      <aside hidden><strong></strong><p></p></aside>
      <p>Скопируйте вопрос с выдержками и вставьте его в ChatGPT обычным сообщением.</p>
      <div class="ask-actions">
        <button type="button" disabled>Скопировать вопрос</button>
        <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Открыть ChatGPT</a>
      </div>
      <p role="status"></p>
      <details hidden><summary></summary><textarea aria-label="Текст для ChatGPT" readonly rows="5"></textarea></details>`;
    handbook.append(pane);
    const input = pane.querySelector("#rule-question");
    const attach = pane.querySelector("input");
    const copy = pane.querySelector("button");
    const section = pane.querySelector("select");
    for (const [i, topic] of topics.entries()) section.add(new Option(topic.title, i));
    const preview = pane.querySelector("details");
    const fallback = pane.querySelector("[readonly]");
    const status = pane.querySelector('[role="status"]');
    const quote = pane.querySelector("aside");
    let version = 0;
    function refresh() {
      version++;
      status.textContent = "";
      const value = input.value.trim();
      const auto = section.value === "";
      const board = attach.checked ? getState() : null;
      let source = auto ? topics : [topics[Number(section.value)]];
      let match = value && excerpt(value, source);
      if (value && !match) {
        if (auto) {
          const active = board && ChessCards.availableCards(board);
          source = topics.filter(topic => active?.has(topic.card));
          if (!source.length) source = [topics.find(t => t.title.startsWith("Порядок хода"))];
          status.textContent = "Точного совпадения нет. Можно выбрать раздел вручную.";
        }
        match = {title: source[0].title, paragraph: source[0].paragraphs[0]};
      }
      copy.disabled = !value;
      preview.hidden = copy.disabled;
      fallback.value = copy.disabled ? "" : prompt(value, source, board);
      preview.querySelector("summary").textContent = "Текст для ChatGPT · " + fallback.value.length + " знаков";
      quote.hidden = !match;
      if (match) {
        quote.querySelector("strong").textContent = "Из правил · " + match.title;
        quote.querySelector("p").textContent = match.paragraph;
      }
    }
    input.oninput = attach.onchange = section.onchange = () => {
      preview.open = false;
      refresh();
    };
    tab.addEventListener("click", refresh);
    handbook.addEventListener("close", () => { version++; preview.open = false; });
    copy.onclick = async () => {
      refresh();
      const current = version;
      const text = fallback.value;
      try {
        await navigator.clipboard.writeText(text);
        if (current === version) status.textContent = "Скопировано. Вставьте текст в ChatGPT.";
      } catch {
        if (current !== version) return;
        status.textContent = "Скопируйте выделенный текст вручную и вставьте в ChatGPT.";
        preview.open = true;
        fallback.focus();
        fallback.select();
      }
    };
  }
  return { mount, prompt, excerpt };
})();
