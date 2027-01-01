const ChessPuzzles = (() => {
  const R = typeof module === "undefined" ? ChessRules : require("./game-rules");
  const tactics = [
    {
      key: "1", progressKey: "corner-v2", reply, title: "Мат за два хода",
      goal: "Сначала передвиньте белого короля с E5, затем запустите пешку. После ответа чёрных поставьте мат вторым ходом.",
      hint: "Из угла у чёрного короля два выхода, B2 и B3. Откуда можно одним запуском перекрыть оба?",
      secondGoal: "Чёрные ушли на B2 и запустили пешку на D2. Ваш второй ход.",
      secondHint: "Дайте пешке на B3 пройти вперёд во время «Марша». После запуска выберите «Размен».",
      lesson: "Пешка на B3 сразу ловит короля, если он идёт туда. На B2 она догоняет его во время следующего «Марша».",
      field: "chasm", pieces: [[0, "king", "E5"], [1, "king", "A1"]]
    },
    {
      key: "blast27", title: "Ударьте взрывом",
      goal: "Уничтожьте чёрного короля на C2 за один ход. Ваш король на F8 заморожен.",
      hint: "Взрыв достаёт короля по всей вертикали. Сохраните пару на C5 и подведите третью пешку через «Разлёт».",
      lesson: "«Разлёт» с B5 добавил третью пешку на C5. Взрыв уничтожил чёрного короля на C2. Белый король на F8 остался вне линии взрыва.",
      field: "forks", pieces: [[0, "king", "F8"], [0, "rook", "A8"], [1, "king", "C2"],
        [1, "pawn", "F8", 2], [0, "pawn", "B7", 0], [0, "pawn", "C5", 0], [1, "pawn", "C5", 3]]
    },
    {
      key: "double-bottom", title: "Двойное дно",
      goal: "Белые ставят мат в два хода при любой защите. В начале пешка D2 направлена к C2. «Манёвр» отключён.",
      hint: "Что изменится, если к концу первого хода ваш король окажется там же, где стоял в начале?",
      secondGoal: "Чёрные ушли на A1 и выстрелили на A3. Ваш второй ход. Завершите атаку.",
      secondHint: "Прямой выстрел закрыт. Можно ли попасть в угол сбоку, столкнув две свои пешки?",
      lesson: "Король вернулся на D3, зато пешка попала на D1. Против защиты A1–A3 вы свели две пешки на B1 и достали короля «Разлётом». На A2 хватило бы выстрела с A3, а на D1 король сам попал бы под размен.",
      field: "duel", pieces: [[0, "king", "D3"], [1, "king", "C1"], [0, "pawn", "D2", 3]],
      reply: defendCorner
    },
    {
      key: "far-bank", title: "Дальний берег",
      goal: "Мат в два хода при любой защите. Белые начинают. Пешка D2 летит к D3. «Манёвр» отключён.",
      hint: "Посчитайте, какие клетки накроет пешка D2 за два «Марша». Где чёрный король сможет переждать её пролёт?",
      secondGoal: "Чёрные ушли на D7 и выстрелили на B7. Ваш второй ход. Достаньте короля.",
      secondHint: "Старая пешка не долетит до D7. Посмотрите на последнюю горизонталь.",
      lesson: "С A8 вы закрыли выход на A6 и сохранили путь к D8 для своего короля. Пешка с D2 ловит чёрных на D5 и D6. Уйти дальше можно только на D7, где решает выстрел с D8.",
      field: "duel", pieces: [[0, "king", "A5"], [1, "king", "B6"], [0, "pawn", "D2", 2]],
      reply: defendBank
    },
    {
      key: "pendulum", progressKey: "pendulum-v2", title: "Маятник",
      goal: "Поставьте мат в два хода при любой защите. Чёрная пешка на D3 смотрит на D2. «Манёвр» отключён.",
      hint: "Чёрный король может встать на свою пешку и уйти «Разлётом». Как перекрыть ему путь на D4, не занимая эту клетку королём?",
      secondGoal: "После «Разлёта» чёрный король оказался на C3. Ваш второй ход.",
      secondHint: "Куда можно вернуться, чтобы выстрелить в упор?",
      lesson: "С A4 вы отправили пешку на C4. На следующем «Марше» она накрыла бы D4. Чёрные выбрали C3, и вы вернулись на B3 для решающего запуска.",
      field: "duel", pieces: [[0, "king", "B3"], [1, "king", "D2"], [1, "pawn", "D3", 0]],
      reply: defendPendulum
    },
    {
      key: "last-salvo", title: "Последний залп",
      goal: "Поставьте мат в два хода при любой защите. Играйте королём и ладьёй. Чёрная пешка F2 летит к F3. «Манёвр» отключён.",
      hint: "Одна пешка на следующем «Марше» может накрыть и C1, и B1. Как второй пешкой перекрыть выход на B5?",
      secondGoal: "Чёрные ушли на B4. Обе их пешки теперь над пропастью, на D4 и F4. Ваш второй ход.",
      secondHint: "Соберите тройку на F4. Ладья должна успеть выстрелить, прежде чем в неё попадёт пешка короля.",
      lesson: "Пешки с D1 и C5 закрыли три выхода. На B4 короля достал взрыв над пропастью. Ладья выстрелила первой и приняла пешку короля. «Разлёт» сбросил ладью в пропасть на H4, а пешка стала третьей на F4.",
      field: "passes", pieces: [[0, "king", "H1"], [0, "rook", "G5"], [1, "king", "C3"], [1, "pawn", "F2", 2]],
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
      goal: "Куда пойти и куда запустить пешки? Это два ключевых решения за ход.",
      hint: "Передвиньте короля с A8 на A6, затем ладью с H12 на H10. Нажмите стрелку у каждой фигуры, например вверх.",
      lesson: "Вы передвинули короля и ладью, затем выбрали направление запуска для каждой пешки. Ход завершился автоматически.",
      pieces: [white("A8"), white("H12", "rook"), black("C1")],
      check: s => s.active === 1 ? true : null
    },
    {
      key: "head-on", title: "Почему нет стрелки?",
      goal: "Нажмите × в сторону пешки на A8. Затем возьмите короля на E8.",
      hint: "Нажмите красный крестик. Чтобы выиграть, стреляйте с C8 в сторону E8 и выберите «Размен».",
      clashGoal: "Пешка встретила короля. Нажмите на E8 для размена.",
      blocked: "Пешка на A8 летит прямо к вам. На линии нет преград, поэтому встречный запуск с C8 запрещён. Попробуйте атаковать E8.",
      lesson: "Пешка закрыла одно направление, но не остальные. Вы разменяли свою пешку на последнего короля.",
      miss: "Попасть в короля мало. После запуска в сторону E8 выберите «Размен» на клетке столкновения.",
      phase: "launch", pieces: [white("C8"), black("E8"), pawn("A8", 1, 1)]
    },
    {
      key: "side-on", title: "А если пешка повернулась?",
      goal: "Та же позиция, но пешка смотрит на A7. Уберите её картой «Размен» на A8.",
      hint: "Сравните стрелки у короля. Теперь можно запустить пешку с C8 на A8. После попадания нажмите на A8 для размена.",
      lesson: "Запуск в пешку разрешён, если она не летит навстречу. На A8 встретились пешки разных цветов, и Размен убрал обе.",
      clashGoal: "Нажмите «Размен» на A8. Если вы попали в короля, отмените запуск.",
      miss: "Цель здесь — пешка на A8. Выберите стрелку от C8 к A8 и разменяйте пешки.",
      phase: "launch", pieces: [white("C8"), black("E8"), pawn("A8", 0, 1)],
      check: s => s.active === 1 || s.phase === "end" ? !R.piece(s, 3) : null
    },
    {
      key: "block-line", title: "Закройте ответный огонь",
      goal: "Первый ход белых. Одним запуском перекройте чёрной ладье на C1 выстрел в сторону C10.",
      hint: "Выберите короля C10 и стреляйте вдоль C к ладье. Пешка долетит только до C8, но закроет всю свободную линию.",
      lesson: "Пешка на C8 смотрит на ладью. Даже с такого расстояния ладье нельзя стрелять навстречу, пока линия свободна. Цвет пешки не важен.",
      miss: "Нужна пешка на линии C, направленная к C1. В первый ход белые запускают только одну пешку.",
      phase: "launch", turn: 1,
      pieces: [white("C10"), white("F10", "rook"), black("F1"), [1, "rook", "C1"]],
      highlight: Array.from({ length: 8 }, (_, y) => [2, y]),
      check: s => s.active === 1 ? at(s, 5, "C8") : null
    },
    {
      key: "march", title: "Дорогу пешке",
      goal: "Передвиньте короля с C5 на любую доступную клетку. Посмотрите, что произойдёт с пешкой на C6.",
      hint: "Выберите любую подсвеченную клетку. Например, с A5 король не помешает пешке пройти до C4.",
      lesson: "После хода фигур начинается «Марш». Свободная пешка с C6 идёт на две клетки до C4. Если король сам встаёт на C6, пешка остаётся там вместе с ним.",
      pieces: [white("C5"), black("C4"), pawn("C6", 0)],
      check: s => at(s, 1, "C5") ? null : true
    },
    {
      key: "turn", title: "Поворот на 90°",
      goal: "Поверните пешку на C8 в любую сторону.",
      hint: "Нажмите любую из двух стрелок поворота у пешки.",
      lesson: "Манёвр меняет направление движения пешки. Сама пешка остаётся на месте до следующего «Марша».",
      miss: "Вы пропустили манёвр. Поверните пешку влево или вправо.",
      phase: "pawns", enable: ["turn"], pieces: [white("A10"), black("H1"), pawn("C8", 0)],
      check: s => s.turnedPawns.includes(3) ? true : null
    },
    {
      key: "split", title: "Освободите ладью",
      goal: "Разделите белую пару на C5. Ладья должна оказаться на C6, пешка на C4.",
      hint: "Нажмите на пару на C5, затем на миниатюру ладьи на C6. Пешка сохранит направление к C3.",
      lesson: "Разлёт разводит союзников в разные стороны. Пешке нельзя смотреть прямо на уцелевшую фигуру из своей пары.",
      miss: "Посмотрите на обе клетки в строке. Ладье нужна C6.",
      phase: "clashes", pieces: [white("F10"), white("C5", "rook"), black("F1"), pawn("C5", 0)],
      check: s => s.active === 1 ? at(s, 2, "C6") && at(s, 4, "C4") : null
    },
    {
      key: "blast", title: "Линия взрыва",
      goal: "Взорвите одну тройку, чтобы уничтожить короля на C2 и сохранить своего на F8.",
      hint: "Проведите через каждую тройку горизонталь и вертикаль. C5 достаёт C2, а F5 опасна для F8.",
      lesson: "Три объекта на одной клетке дают «Взрыв». Он поражает весь ряд и столбец, включая своих. Каждая карта столкновения доступна раз за ход.",
      miss: "Взрыв на F5 задевает своего короля. Выберите тройку на одной линии с чёрным.",
      phase: "clashes", pieces: [white("F8"), black("C2"), pawn("C5", 0), pawn("C5", 2, 1),
        pawn("C5", 1), pawn("F5", 2), pawn("F5", 0, 1), pawn("F5", 3, 1)]
    },
    {
      key: "clone", title: "Второй король",
      goal: "Вызовите подкрепление. Поставьте второго короля на любую доступную клетку.",
      hint: "С C3 перейдите на B1 или C1 в стартовой зоне соперника. Затем выберите любую подсвеченную клетку рядом.",
      lesson: "Второй король вступит в игру со следующего хода белых. Запас общий, поэтому чёрные уже не смогут вызвать второго короля.",
      miss: "Займите B1 или C1 и поставьте второго короля на свободную соседнюю клетку.",
      enable: ["clone"], pieces: [white("C3"), black("H8")],
      check: s => R.cloneOwner(s, "king") === 0 ? true : s.phase === "launch" ? false : null
    },
    {
      key: "bridge", title: "Мост над пропастью",
      goal: "Постройте мост под пешкой на B3. Эта карта есть в полном наборе.",
      hint: "Нажмите на саму белую пешку над пропастью на B3.",
      lesson: "Теперь на B3 может ступить фигура. У белых остался один участок земли. В наборе «Демо» мост отключён.",
      miss: "Сыграйте «Мост» до завершения этапа пешек.",
      phase: "pawns", enable: ["bridge"], pieces: [white("A5"), black("H1"), pawn("B3", 3)],
      check: s => R.land(s, 1, 2) ? true : null
    },
    {
      key: "collapse", title: "Какой край обрушить?",
      goal: "Накопилось 30 запусков пешек. Обрушьте край с чёрным королём и спасите белого.",
      hint: "Ваш король на A8. Чёрный стоит на H3. Выберите вертикаль H.",
      lesson: "Катаклизм обрушивает целую крайнюю вертикаль. Фигуры падают, а пешки продолжают полёт.",
      miss: "Ваш король на вертикали A. Сохраните этот край.",
      phase: "cataclysm", enable: ["cataclysm"], pieces: [white("A8"), black("H3"), pawn("H5", 0)]
    },
    {
      key: "finish", title: "Победный ход",
      goal: "Проведите весь ход за белых. Уничтожьте последнего короля соперника на F8.",
      hint: "Пройдите королём на C10 и ладьёй на F10. Запустите обе пешки в сторону меньших номеров. Сыграйте «Размен» на F8.",
      lesson: "Вы связали движение, запуски и размен в один ход. Теперь попробуйте тактические задачи или вернитесь к партии.",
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
    // Either figure can fire first. Identify the two threats independently of pawn IDs.
    const covers = square => R.pawns(s, 0).some(p => p.dir === 3 && at(s, p.id, square));
    if (at(s, 1, "F2")) {
      R.startAt(s, 2, 0);
      R.launch(s, 3, 2);
      R.resolve(s, 5, 1);
      s.refutation = "Ваш король застрял на F2 вместе с чёрной пешкой. Чёрные разыграли столкновение и победили.";
    } else if (!covers("C5")) {
      R.startAt(s, 1, 4);
      R.launch(s, 3, 1);
      s.refutation = "Чёрный король ушёл на B5 и выстрелил на D5. Теперь за один ход его не достать.";
    } else if (!covers("D1")) {
      R.startAt(s, 2, 0);
      R.launch(s, 3, 2);
      s.refutation = "Чёрные ушли на C1 и поставили пешку на C3. На первой горизонтали король в безопасности.";
    } else {
      R.startAt(s, 1, 3);
      R.launch(s, 3, 1);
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
