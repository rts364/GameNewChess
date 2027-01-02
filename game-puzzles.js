const ChessPuzzles = (() => {
  const R = typeof module === "undefined" ? ChessRules : require("./game-rules");
  const tactics = [
    {
      key: "1", progressKey: "corner-v2", reply, title: "Мат за два хода",
      goal: "Передвиньте короля с E5 и запустите пешку. На втором ходу поставьте мат.",
      hint: "У короля два выхода — B2 и B3. Как закрыть оба одним запуском?",
      secondGoal: "Чёрные ушли на B2 и запустили пешку на D2. Ваш второй ход.",
      secondHint: "Дождитесь «Марша» пешки с B3. После запуска выберите «Размен».",
      lesson: "На B3 пешка ловит короля сразу, на B2 — при следующем «Марше».",
      field: "chasm", pieces: [[0, "king", "E5"], [1, "king", "A1"]]
    },
    {
      key: "blast27", title: "Ударьте взрывом",
      goal: "Уничтожьте чёрного короля на C5 за один ход. Ваш король на F8 заморожен.",
      hint: "Сохраните пару на C5. Как «Разлётом» добавить к королю и пешке ещё одну пешку?",
      lesson: "«Разлёт» с B5 добавил пешку на C5. Чёрный король оказался в центре взрыва.",
      field: "forks", pieces: [[0, "king", "F8"], [0, "rook", "A8"], [1, "king", "C5"],
        [1, "pawn", "F8", 2], [0, "pawn", "B7", 0], [1, "pawn", "C5", 3]]
    },
    {
      key: "double-bottom", title: "Двойное дно",
      goal: "Мат в два хода при любой защите. Пешка D2 направлена к C2. «Манёвр» отключён.",
      hint: "Что изменится, если за первый ход вернуть короля на исходную клетку?",
      secondGoal: "Чёрные ушли на A1 и выстрелили на A3. Ваш второй ход.",
      secondHint: "Прямой выстрел закрыт. Можно ли попасть в угол сбоку, столкнув две свои пешки?",
      lesson: "Король вернулся на D3, зато пешка попала на D1. Против защиты A1–A3 вы свели две пешки на B1 и достали короля «Разлётом». На A2 хватило бы выстрела с A3, а на D1 король сам попал бы под размен.",
      field: "duel", pieces: [[0, "king", "D3"], [1, "king", "C1"], [0, "pawn", "D2", 3]],
      reply: defendCorner
    },
    {
      key: "far-bank", title: "Дальний берег",
      goal: "Мат в два хода при любой защите. Пешка D2 летит к D3. «Манёвр» отключён.",
      hint: "Какие клетки пройдёт пешка D2 за два «Марша»? Где король будет в безопасности?",
      secondGoal: "Чёрные ушли на D7 и выстрелили на B7. Ваш второй ход.",
      secondHint: "Старая пешка не долетит до D7. Посмотрите на последнюю горизонталь.",
      lesson: "С A8 вы закрыли выход на A6 и сохранили путь к D8 для своего короля. Пешка с D2 ловит чёрных на D5 и D6. Уйти дальше можно только на D7, где решает выстрел с D8.",
      field: "duel", pieces: [[0, "king", "A5"], [1, "king", "B6"], [0, "pawn", "D2", 2]],
      reply: defendBank
    },
    {
      key: "pendulum", progressKey: "pendulum-v3", title: "Маятник",
      goal: "Мат в два хода при любой защите. Пешка A2 летит вправо, D3 — вверх. «Манёвр» отключён.",
      hint: "Король может встать на свою пешку и уйти «Разлётом». Как закрыть D4, не ставя туда короля?",
      secondGoal: "После «Разлёта» чёрный король на C3. Ваш второй ход.",
      secondHint: "Куда можно вернуться, чтобы выстрелить в упор?",
      lesson: "С A4 вы отправили пешку на C4. На следующем «Марше» она накрыла бы D4. Чёрные выбрали C3, и вы вернулись на B3 для решающего запуска.",
      field: "duel", pieces: [[0, "king", "B3"], [1, "king", "D2"], [1, "pawn", "D3", 0], [0, "pawn", "A2", 1]],
      reply: defendPendulum
    },
    {
      key: "last-salvo", progressKey: "last-salvo-v3", title: "Последний залп",
      goal: "Фигуры уже передвинулись. Запустите две пешки и поставьте мат на следующем ходу при любой защите.",
      hint: "У короля два выхода — C1 и B1. На каких клетках должны оказаться пешки за два шага до этих выходов?",
      secondGoal: "Чёрные ушли на B1 и выстрелили на D1. Ваш второй ход.",
      secondHint: "Уведите короля на E5 и ладью на D5. После запусков сыграйте «Размен» на B1.",
      lesson: "Пешки с C3 и B3 перекрыли оба выхода. На «Марше» одна из них настигла короля на B1. Если бы он ушёл на C1, его поймала бы другая.",
      field: "passes", phase: "launch", pieces: [[0, "king", "C5"], [0, "rook", "B5"], [1, "king", "A2"]],
      reply: defendSalvo
    }
  ];

  // Lessons stop at the target, even mid-turn. A null result keeps the board interactive.
  const at = (s, id, square) => {
    const p = R.piece(s, id);
    return !!p && R.coordinate(p.x, p.y) === square;
  };
  const white = (square, kind = "king") => [0, kind, square];
  const black = square => [1, "king", square];
  const pawn = (square, dir, side = 0) => [side, "pawn", square, dir];
  const training = [
    {
      key: "standard-turn", title: "Стандартный ход",
      goal: "Передвиньте короля и ладью, затем выстрелите каждой фигурой.",
      hint: "Король — с A8 на A6, ладья — с H12 на H10. В том же порядке стреляйте, например вверх.",
      lesson: "Сначала ходят обе фигуры, затем каждая стреляет. В начале партии у белых только один выстрел.",
      pieces: [white("A8"), white("H12", "rook"), black("C1")],
      check: s => s.active === 1 ? true : null
    },
    {
      key: "block-line", title: "Закройте ответный огонь",
      goal: "Первым выстрелом перекройте ладье на C1 огонь по C10.",
      hint: "Стреляйте королём с C10 вдоль C к ладье. Пешка долетит только до C8, но закроет всю свободную линию.",
      lesson: "Пешка с C8 летит к ладье. Пока линия свободна, встречный выстрел запрещён. Цвет пешки не важен.",
      miss: "Нужна пешка на линии C, направленная к C1. В первый ход белые запускают только одну пешку.",
      phase: "launch", turn: 1,
      pieces: [white("C10"), white("F10", "rook"), black("F1"), [1, "rook", "C1"]],
      highlight: Array.from({ length: 8 }, (_, y) => [2, y]),
      check: s => s.active === 1 ? at(s, 5, "C8") : null
    },
    {
      key: "head-on", title: "Что означает красная рамка?",
      goal: "Запустить пешку",
      hint: "Нажмите на полупрозрачную пешку на C4, E5 или C7.",
      launchNote: "A5 — пешка в красной рамке летит прямо к королю, встречный запуск запрещён.\n\nC2 — путь этой пешке закрывает пешка на C4. Можно стрелять до C4.\n\nC8 — пешка летит вбок. Можно стрелять вниз до C7.\n\nE5 — запустите пешку вправо с C5, и она попадёт в короля.",
      lesson: "Пешка на A5 закрывает только одно направление. В остальные три можно стрелять.",
      check: s => s.phase === "launch" ? null : true,
      phase: "launch", pieces: [white("C5"), black("E5"), pawn("A5", 1, 1), pawn("C2", 2, 1), pawn("C4", 1, 1), pawn("C8", 3, 1)]
    },
    {
      key: "march", progressKey: "march-v2", title: "Дорогу пешке",
      goal: "Уведите короля с C5, чтобы пешка с C6 настигла чёрного короля на C4.",
      hint: "Перейдите на A5. После движения короля автоматически сыграет «Марш».",
      lesson: "«Марш» срабатывает каждый ваш ход. Все три белые пешки прошли по 2 клетки. Пешка с C6 настигла короля на C4.",
      miss: "На C6 король перекрыл путь. Теперь он и пешка замирают. Отведите короля в сторону.",
      pieces: [white("C5"), black("C4"), pawn("C6", 0), pawn("F8", 0), pawn("B10", 1)],
      check: s => s.phase === "choose" ? null : at(s, 3, "C4") && !at(s, 1, "C4")
    },
    {
      key: "turn", progressKey: "turn-v2", title: "Поворот на 90°",
      goal: "Поверните пешку B4 так, чтобы на следующем «Марше» она попала в короля при любом выходе с A1.",
      hint: "Король может уйти на B2 или B3. Поверните пешку влево, к B3.",
      secondGoal: "Король ушёл на B2. Передвиньте своего короля, чтобы начался «Марш».",
      secondHint: "Перейдите на G5. Пешка сама догонит короля на B2.",
      lesson: "После поворота пешка с B4 прошла через B3 и поймала короля на B2. На B3 она догнала бы его ещё на первом шаге.",
      field: "chasm", phase: "pawns", enable: ["turn"],
      pieces: [white("E5"), black("A1"), pawn("B4", 1)],
      check(s) {
        const king = R.piece(s, 2);
        return king && R.at(s, king.x, king.y).some(p => p.id === 3) ? true : null;
      },
      reply(s) {
        if (s.turn !== 6) return;
        R.startAt(s, 1, 1);
        R.launch(s, 2, 1);
        R.endPawns(s);
        if (R.piece(s, 3).dir !== 0) {
          s.refutation = "Король ушёл на B2. Без поворота к B3 пешка с B4 пролетит мимо.";
        }
      }
    },
    {
      key: "split", progressKey: "clashes-v1", title: "Три вида столкновений",
      goal: "За один ход сыграйте «Разлёт» на C9, «Взрыв» на C5 и «Размен» на F9 в любом порядке. Отправьте ладью на C10, пешку на C8.",
      hint: "Нажмите на C9, затем на C10 для ладьи. Пешка попадёт на C8. Взорвите C5, чтобы развернуть три пешки на F5. На F9 снимите обе пешки.",
      lesson: "«Разлёт» разделил союзников, «Взрыв» уничтожил тройку на C5 и развернул пешки на F5, а «Размен» убрал пару разных цветов. Каждую карту можно сыграть один раз за ход.",
      miss: "Проверьте выходы с C9 и центр взрыва на C5. До конца хода сыграйте все три карты.",
      phase: "clashes", pieces: [white("F8"), white("C9", "rook"), black("C2"), pawn("C9", 0),
        pawn("C5", 0), pawn("C5", 2, 1), pawn("C5", 1), pawn("F5", 2), pawn("F5", 0, 1),
        pawn("F5", 3, 1), pawn("F9", 0), pawn("F9", 2, 1)],
      check(s) {
        if (!at(s, 2, "C9") && (!at(s, 2, "C10") || !at(s, 4, "C8"))) return false;
        if (R.at(s, 5, 4).length !== 3) return false;
        return s.active === 1 ? at(s, 2, "C10") && !R.at(s, 2, 4).length && !R.at(s, 5, 8).length : null;
      }
    },
    {
      key: "clone", title: "Второй король",
      goal: "Вызовите второго короля на любую доступную клетку.",
      hint: "С C3 перейдите на B1 или C1 в стартовой зоне соперника. Затем выберите любую подсвеченную клетку рядом.",
      lesson: "Клон действует со следующего хода белых. Берегите обоих королей — потеря любого означает поражение. Резерв общий, поэтому чёрным клон короля уже недоступен.",
      miss: "Займите B1 или C1 и поставьте второго короля на свободную соседнюю клетку.",
      enable: ["clone"], pieces: [white("C3"), black("H8")],
      check: s => R.cloneOwner(s, "king") === 0 ? true : s.phase === "launch" ? false : null
    },
    {
      key: "collapse", title: "Какой край обрушить?",
      goal: "На счётчике 30 запусков. Обрушьте край с чёрным королём и спасите белого.",
      hint: "Ваш король на A8. Чёрный стоит на H3. Выберите вертикаль H.",
      lesson: "Катаклизм обрушивает целую крайнюю вертикаль. Фигуры падают, а пешки продолжают полёт.",
      miss: "Ваш король на вертикали A. Сохраните этот край.",
      phase: "cataclysm", enable: ["cataclysm"], pieces: [white("A8"), black("H3"), pawn("H5", 0)]
    }
  ];
  const sections = [
    { title: "Обучение", items: training },
    { title: "Тактика", items: tactics }
  ];
  const list = [...tactics, ...training];
  const section = index => index < tactics.length ? sections[1] : sections[0];

  function start(index) {
    const puzzle = list[index];
    const disabled = ["bridge", "clone", "turn", "cataclysm"].filter(id => !puzzle.enable?.includes(id));
    const s = R.create(disabled, puzzle.field);
    s.phase = puzzle.phase ?? "choose";
    if (s.phase === "cataclysm") s.cataclysm.launches = R.launchLimit;
    s.turn = puzzle.turn ?? 5;
    s.draft = 4;
    s.log = [puzzle.title + " · Ход белых."];
    for (const [owner, kind, square, dir] of puzzle.pieces) {
      const x = square.charCodeAt(0) - 65, y = Number(square.slice(1)) - 1;
      const group = R.at(s, x, y);
      for (const p of group) p.frozen = true;
      s.pieces.push({ id: s.nextId++, owner, kind, x, y, frozen: !!group.length,
        ...(kind === "pawn" ? { dir } : { original: true, cloned: false }) });
    }
    return s;
  }

  function reply(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    const net = at(s, 1, "B5") && at(s, 3, "B3");
    R.startAt(s, 1, 1);
    R.launch(s, 2, net ? 1 : 2);
    if (!net) s.refutation = "Чёрные ушли на B2 и поставили пешку на B4. За один ход их уже не достать.";
  }

  // With the pawn on D1, A1–A3 leaves two winning continuations.
  // For each other opening show an actual escape or counterattack.
  function defendCorner(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    if (at(s, 1, "D1")) {
      R.startAt(s, 0, 0);
      R.launch(s, 2, 1);
      s.refutation = "С A1 чёрные выстрелили на C1. Теперь у белых нет мата за один ход.";
    } else if (at(s, 1, "B3") && at(s, 4, "A2")) {
      R.startAt(s, 3, 2);
      R.launch(s, 2, 0);
      s.refutation = "Пешка A2 закрыла угол, но король ушёл на D3. За ход его уже не достать.";
    } else if (at(s, 4, "A1") || (at(s, 1, "B3") && R.piece(s, 1).frozen)) {
      R.startAt(s, 3, 2);
      R.launch(s, 2, 3);
      s.refutation = "Король ускользнул на D3 и выстрелил влево. За один ход победить уже нельзя.";
    } else {
      R.startAt(s, 0, 0);
      R.launch(s, 2, 2);
      if (!at(s, 3, "D1")) s.refutation = "Король ушёл на A1 и закрыл линию пешкой на A3. За один ход мат не поставить.";
    }
    if (s.phase === "clashes") {
      const capture = R.playableClashes(s).find(c => c.type === "resonance" && c.group.some(p => p.id === 1));
      if (capture) {
        R.resolve(s, capture.x, capture.y);
        s.refutation = "Чёрные успели разменять пешку на вашего короля.";
      } else R.endClashes(s);
    }
  }

  // The kings can meet on either side's turn. A trade then saves Black by drawing.
  function tradeKings(s) {
    const king = R.piece(s, 1);
    if (R.piece(s, 2).frozen) R.startsMove(s, 2);
    else R.startAt(s, king.x, king.y);
    R.resolve(s, king.x, king.y);
    s.refutation = "Чёрные разменяли королей. Это ничья. Чтобы поставить мат, сохраните своего короля.";
  }

  function defendBank(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    const net = at(s, 1, "A8") && at(s, 4, "A6");
    if (at(s, 1, "B6") || at(s, 1, "A7") || (at(s, 1, "A8") && !net)) {
      return tradeKings(s);
    }
    R.startAt(s, 3, 6);
    R.launch(s, 2, 3);
    if (!net) s.refutation = "Король ушёл на D7. Ваша пешка успеет только до D6, а выстрелить по D7 уже неоткуда.";
  }

  function defendPendulum(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    if (at(s, 1, "D3")) {
      R.startAt(s, 2, 0);
      R.launch(s, 2, 0);
      R.resolve(s, 3, 2);
      s.refutation = "На D3 ваш король встретился с чёрной пешкой. Чёрные выиграли разменом.";
      return;
    }
    const net = at(s, 1, "A4") && at(s, 5, "C4");
    R.startAt(s, 3, 2);
    const west = net || (at(s, 1, "A3") && at(s, 4, "A1"));
    R.resolve(s, 3, 2, west ? 3 : 2);
    if (!net) s.refutation = "Чёрные сыграли «Разлёт» и ушли на " + (west ? "C3" : "D4") + ". За один ход мат не поставить.";
  }

  function defendSalvo(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    const coversB = at(s, 5, "B3");
    const coversC = at(s, 4, "C3");
    const escape = coversB && !coversC ? "C1" : "B1";
    R.startAt(s, escape === "B1" ? 1 : 2, 0);
    // Fire down the open B file unless the rook can reach it in time.
    const south = at(s, 5, "C4") || at(s, 5, "B7") || (!R.piece(s, 5) && R.piece(s, 4)?.dir !== 3);
    R.launch(s, 3, south ? 2 : 1);
    if (s.phase === "clashes") {
      if (R.at(s, 2, 4).length === 2) R.resolve(s, 2, 4, 0);
      else R.endClashes(s);
    }
    if (s.winner === 1) s.refutation = "Чёрные сыграли «Разлёт» на C5. Ваш король упал в пропасть.";
    else if (!coversB || !coversC) s.refutation = "Король ушёл на " + escape + ". Пешка не прикрывает этот выход. За один ход мат не поставить.";
  }

  function result(index, s) {
    if (s.refutation) return false;
    const checked = list[index].check?.(s);
    if (checked != null) return checked;
    if (s.winner === 0) return true;
    if (s.phase === "end" || s.active === 1) return false;
    return null;
  }

  function failure(index, s) {
    const item = list[index];
    if (s.refutation) return s.refutation;
    if (item.key === "march") return at(s, 1, "C4")
      ? "На C4 ваш король тоже попал под удар пешки. Уведите его в сторону."
      : item.miss;
    if (s.winner === "draw") return "Ничья. Обе стороны потеряли короля. Сохраните своего.";
    if (item.key === "collapse") return "На вертикали A погиб ваш король. Обрушьте край с чёрным королём.";
    if (s.winner === 1) return "Ваш король погиб. Отмените последнее действие и сохраните его.";
    if (item.key === "split") {
      if (!at(s, 2, "C9") && (!at(s, 2, "C10") || !at(s, 4, "C8"))) return "Ладья должна выйти на C10, пешка на C8. Выберите C10 для ладьи.";
      if (R.at(s, 5, 4).length !== 3) return "На F5 пешки должны развернуться и выжить. Выберите центр взрыва C5.";
      return "Ход завершён раньше времени. Сыграйте все три столкновения.";
    }
    if (item.key === "blast27")
      return "Король на C5 выжил. Взрыв уничтожает только центр. Соберите на C5 три объекта и взорвите их.";
    const king = R.figures(s, 1).find(p => p.kind === "king");
    if (king && !item.miss) {
      const square = R.coordinate(king.x, king.y);
      return "Ход завершён, а король на " + square + " выжил. " +
        (king.frozen ? "Разыграйте столкновение на его клетке до передачи хода." : "Перекройте ему выход пешкой.");
    }
    return item.miss || "Ход завершён до выполнения цели. Отмените последнее действие.";
  }

  function showMarch(index, outcome) {
    const key = list[index]?.key;
    return outcome !== null && (key === "march" || (key === "turn" && outcome));
  }

  return { list, sections, section, start, reply, result, failure, showMarch };
})();
if (typeof module !== "undefined") module.exports = ChessPuzzles;
