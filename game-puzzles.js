const ChessPuzzles = (() => {
  const R = typeof module === "undefined" ? ChessRules : require("./game-rules");
  const list = [
    {
      title: "Удар через пропасть",
      goal: "Уничтожьте чёрного короля за один ход.",
      hint: "Пешки летят над пропастями. Найдите клетку в двух шагах по прямой от A3.",
      lesson: "С C3 пешка долетает до A3. Размен стоит одной пешки, а соперник теряет короля.",
      field: "forks", pieces: [[0, "king", "C6"], [1, "king", "A3"]]
    },
    {
      title: "Мат за два хода",
      goal: "Начните с запуска. После ответа чёрных выиграйте вторым ходом.",
      hint: "У короля в углу два выхода. Как одной пешкой занять B3 и угрожать B2? Затем освободите ей дорогу.",
      lesson: "На B3 король сразу попадает в ловушку. На B2 его догоняет та же пешка во время «Марша».",
      field: "chasm", pieces: [[0, "king", "B5"], [1, "king", "A1"]]
    },
    {
      title: "Ударьте взрывом",
      goal: "Уничтожьте чёрного короля на C2 за один ход. Ваш король на F8 заморожен.",
      hint: "Взрыв достаёт короля по всей вертикали. Сохраните пару на C5 и подведите третью пешку через «Разлёт».",
      lesson: "«Разлёт» с B5 добавил третью пешку на C5. Взрыв уничтожил чёрного короля на C2. Белый король на F8 остался вне линии взрыва.",
      field: "forks", pieces: [[0, "king", "F8"], [0, "rook", "A8"], [1, "king", "C2"],
        [1, "pawn", "F8", 2], [0, "pawn", "B7", 0], [0, "pawn", "C5", 0], [1, "pawn", "C5", 3]]
    }
  ];

  function start(index) {
    const puzzle = list[index];
    const s = R.create(["bridge", "clone", "turn", "cataclysm"], puzzle.field);
    s.phase = index === 1 ? "launch" : "choose";
    s.turn = 5;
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

  // B3 blocks the countershot. Otherwise Black can reach B3 and take B5.
  function reply(s) {
    if (s.active !== 1 || s.turn !== 6 || s.phase !== "choose") return;
    if (R.at(s, 1, 2).length) {
      R.startAt(s, 1, 1);
      R.launch(s, 2, 1);
    } else {
      R.startAt(s, 1, 2);
      R.launch(s, 2, 2);
      R.resolve(s, 1, 4);
    }
  }

  function result(index, s) {
    if (s.winner === 0) return true;
    if (s.phase === "end" || s.active === 1) return false;
    return null;
  }

  return { list, start, reply, result };
})();
if (typeof module !== "undefined") module.exports = ChessPuzzles;
