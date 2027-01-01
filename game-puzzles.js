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
      key: "double-bottom", classic: true, title: "Двойное дно",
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
      key: "pendulum", classic: true, progressKey: "pendulum-v2", title: "Маятник",
      goal: "Мат в два хода при любой защите. Чёрная пешка D3 летит к D2. «Манёвр» отключён.",
      hint: "Король может встать на свою пешку и уйти «Разлётом». Как закрыть D4, не ставя туда короля?",
      secondGoal: "После «Разлёта» чёрный король на C3. Ваш второй ход.",
      secondHint: "Куда можно вернуться, чтобы выстрелить в упор?",
      lesson: "С A4 вы отправили пешку на C4. На следующем «Марше» она накрыла бы D4. Чёрные выбрали C3, и вы вернулись на B3 для решающего запуска.",
      field: "duel", pieces: [[0, "king", "B3"], [1, "king", "D2"], [1, "pawn", "D3", 0]],
      reply: defendPendulum
    },
    {
      key: "last-salvo", classic: true, progressKey: "last-salvo-v2", title: "Последний залп",
      goal: "Мат в два хода при любой защите. Король стреляет первым. Чёрная пешка с B4 летит к B3. «Манёвр» отключён.",
      hint: "У короля два выхода — C1 и B1. Одной пешкой закройте C1 на следующем «Марше», вторую — к месту встречи с чёрной пешкой.",
      secondGoal: "Чёрные ушли на B1 и выстрелили на D1. Ваш второй ход. Сохраните своего короля.",
      secondHint: "Король может создать тройку на B2, но сам окажется на линии взрыва. Как ладья поможет ему уйти в сторону?",
      lesson: "Пешка с C3 закрыла C1, а пешка с D2 встретила чёрную на B2. Король создал тройку и попал под удар. После выстрела ладьи «Разлёт» спас его на C3, а «Взрыв» на B2 принёс победу.",
      field: "passes", pieces: [[0, "king", "E5"], [0, "rook", "G1"], [1, "king", "A2"], [1, "pawn", "B4", 0]],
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
      lesson: "Сначала ходят обе фигуры, затем каждая стреляет. Ход завершился автоматически.",
      pieces: [white("A8"), white("H12", "rook"), black("C1")],
      check: s => s.active === 1 ? true : null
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
      key: "march", progressKey: "march-v2", title: "Дорогу пешке",
      goal: "За один ход уничтожьте вражеского короля на C4. Освободите путь пешке с C6.",
      hint: "Перейдите королём с C5 на A5. Запустите пешку вверх и сыграйте «Размен» на C4.",
      lesson: "На этапе «Марш» пешка с C6 долетела до C4. Вы уничтожили вражеского короля и сохранили своего.",
      miss: "Если король встаёт на C6, он и пешка замирают. Оставьте пешке путь до C4 и выведите своего короля из-под удара.",
      pieces: [white("C5"), black("C4"), pawn("C6", 0)],
      check: s => at(s, 1, "C6") && at(s, 3, "C6") ? false : null
    },
    {
      key: "turn", progressKey: "turn-v2", title: "Поворот на 90°",
      goal: "Поставьте мат на следующем ходу. Поверните пешку B4 так, чтобы она перекрыла оба выхода короля с A1.",
      hint: "Король может уйти на B2 или B3. Поверните пешку влево, к B3.",
      secondGoal: "Король ушёл на B2. Сделайте ход своим королём, чтобы начался «Марш», и завершите атаку.",
      secondHint: "Перейдите на G5, запустите пешку вниз, пропустите второй манёвр и сыграйте «Размен» на B2.",
      lesson: "Мат! После поворота пешка с B4 прошла через B3 и поймала короля на B2. На B3 она догнала бы его ещё на первом шаге.",
      miss: "Чтобы поставить мат, завершите столкновение на B2 «Разменом».",
      field: "chasm", phase: "pawns", enable: ["turn"],
      pieces: [white("E5"), black("A1"), pawn("B4", 1)],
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
      key: "split", title: "Освободите ладью",
      goal: "Разделите пару на C5. Ладью отправьте на C6, пешку — на C4.",
      hint: "Нажмите на пару на C5, затем на ладью на C6 и пешку на C4. Пешка сохранит направление к C3.",
      lesson: "Разлёт разводит союзников в разные стороны. Можно выбрать любые две разные клетки из четырёх.",
      miss: "Ладье нужна C6, пешке — C4.",
      phase: "clashes", pieces: [white("F10"), white("C5", "rook"), black("F1"), pawn("C5", 0)],
      check: s => s.active === 1 ? at(s, 2, "C6") && at(s, 4, "C4") : null
    },
    {
      key: "blast", title: "Линия взрыва",
      goal: "Разверните все три пешки на F5 одним взрывом.",
      hint: "Пешки должны остаться на F5. Выберите другую тройку в этом ряду.",
      lesson: "Три объекта на одной клетке дают «Взрыв». В центре гибнут все. На остальной линии фигуры погибают, а пешки разворачиваются на 180°. Каждая карта столкновения доступна раз за ход.",
      miss: "В центре взрыва пешки погибают. Взорвите C5, чтобы развернуть пешки на F5.",
      check: s => s.active === 1 ? R.at(s, 5, 4).length === 3 && !R.at(s, 2, 4).length : null,
      phase: "clashes", pieces: [white("F8"), black("C2"), pawn("C5", 0), pawn("C5", 2, 1),
        pawn("C5", 1), pawn("F5", 2), pawn("F5", 0, 1), pawn("F5", 3, 1)]
    },
    {
      key: "clone", title: "Второй король",
      goal: "Вызовите второго короля на любую доступную клетку.",
      hint: "С C3 перейдите на B1 или C1 в стартовой зоне соперника. Затем выберите любую подсвеченную клетку рядом.",
      lesson: "Клон действует со следующего хода белых. Резерв общий, поэтому чёрным клон короля уже недоступен.",
      miss: "Займите B1 или C1 и поставьте второго короля на свободную соседнюю клетку.",
      enable: ["clone"], pieces: [white("C3"), black("H8")],
      check: s => R.cloneOwner(s, "king") === 0 ? true : s.phase === "launch" ? false : null
    },
    {
      key: "bridge", title: "Мост над пропастью",
      goal: "Постройте мост под пешкой на B3. Карта доступна в полном наборе.",
      hint: "Нажмите белую пешку на B3.",
      lesson: "Теперь на B3 может ступить фигура. У белых остался один участок земли. В наборе «Демо» мост отключён.",
      miss: "Сыграйте «Мост» до завершения этапа пешек.",
      phase: "pawns", enable: ["bridge"], pieces: [white("A5"), black("H1"), pawn("B3", 3)],
      check: s => R.land(s, 1, 2) ? true : null
    },
    {
      key: "collapse", title: "Какой край обрушить?",
      goal: "На счётчике 30 запусков. Обрушьте край с чёрным королём и спасите белого.",
      hint: "Ваш король на A8. Чёрный стоит на H3. Выберите вертикаль H.",
      lesson: "Катаклизм обрушивает целую крайнюю вертикаль. Фигуры падают, а пешки продолжают полёт.",
      miss: "Ваш король на вертикали A. Сохраните этот край.",
      phase: "cataclysm", enable: ["cataclysm"], pieces: [white("A8"), black("H3"), pawn("H5", 0)]
    },
    {
      key: "finish", title: "Победный ход",
      goal: "За один ход уничтожьте последнего короля соперника на F8.",
      hint: "Пройдите королём на C10 и ладьёй на F10. Запустите обе пешки в сторону меньших номеров. Сыграйте «Размен» на F8.",
      lesson: "Движение, запуски и «Размен» принесли победу за один ход. Переходите к тактике или вернитесь к партии.",
      miss: "Подведите ладью на расстояние выстрела от F8. После обоих запусков завершите атаку Разменом.",
      pieces: [white("C12"), white("F12", "rook"), black("F8")]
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
    // These composed mates rely on the 0.29 defenses and unique solutions.
    if (puzzle.classic) {
      delete s.freeClashes;
      s.splitAvoidPartner = true;
    }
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

  // With the pawn on D1, A1–A3 leaves just one winning continuation.
  // For each other opening show an actual escape or counterattack.
  function defendCorner(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    if (at(s, 1, "D1")) {
      R.startAt(s, 0, 0);
      R.launch(s, 2, 1);
      s.refutation = "С A1 чёрные выстрелили на C1. Теперь у белых нет мата за один ход.";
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
    const net = at(s, 1, "A4") && at(s, 4, "C4");
    R.startAt(s, 3, 2);
    R.resolve(s, 3, 2, net ? 3 : 2);
    if (!net) s.refutation = "Чёрные сыграли «Разлёт» и ушли на D4. За один ход мат не поставить.";
  }

  function defendSalvo(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    const guardsC1 = at(s, 5, "C3") && R.piece(s, 5).dir === 0;
    const meetsPawn = at(s, 6, "D2") && R.piece(s, 6).dir === 3;
    if (!R.piece(s, 4) || (meetsPawn && !guardsC1)) {
      R.startAt(s, 2, 0);
      R.launch(s, 3, 2);
      s.refutation = "Чёрные ушли на C1 и закрыли линию пешкой на C3. За ход их уже не достать.";
    } else {
      R.startAt(s, 1, 0);
      R.launch(s, 3, 1);
      if (!meetsPawn) s.refutation = "Чёрный король ушёл на B1 и выстрелил на D1. За один ход поставить мат уже нельзя.";
    }
    if (s.phase === "clashes") R.endClashes(s);
  }

  function result(index, s) {
    if (s.refutation) return false;
    const checked = list[index].check?.(s);
    if (checked != null) return checked;
    if (s.winner === 0) return true;
    if (s.phase === "end" || s.active === 1) return false;
    return null;
  }

  return { list, sections, section, start, reply, result };
})();
if (typeof module !== "undefined") module.exports = ChessPuzzles;
