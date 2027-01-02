const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules");
const P = require("./game-puzzles");

test("Победа через разлёт и взрыв, размен проигрывает", () => {
  const s = P.start(1);
  assert.ok(R.startAt(s, 0, 4));
  assert.ok(R.launch(s, 2, 1));
  const lost = structuredClone(s);
  assert.ok(R.resolve(lost, 5, 7));
  assert.equal(P.result(1, lost), false);
  assert.ok(R.resolve(s, 1, 4, 3));
  assert.equal(P.result(1, s), null);
  assert.ok(R.resolve(s, 2, 4));
  assert.equal(P.result(1, s), true);
  assert.equal(s.winner, 0);
});

const lessons = {
  "standard-turn": [["startAt", 0, 5], ["moveTo", 2, 7, 9], ["launch", 1, 0], ["launch", 2, 0]],
  "block-line": [["launch", 1, 0]],
  "head-on": [["launch", 1, 1]],
  march: [["startAt", 0, 4]],
  turn: [["maneuver", [3], -1], ["endPawns"], ["startAt", 6, 4]],
  split: [["resolve", 2, 8, 2], ["resolve", 2, 4], ["resolve", 5, 8]],
  clone: [["startAt", 2, 0], ["clone", 1, 1, 0]],
  collapse: [["cataclysm", 7]]
};
for (const item of P.sections[0].items) {
  test("Обучение · " + item.title, () => {
    const index = P.list.indexOf(item);
    const s = P.start(index);
    for (const [command, ...args] of lessons[item.key]) {
      assert.equal(P.result(index, s), null);
      assert.ok(R[command](s, ...args), command);
      if (s.active === 1) item.reply?.(s);
    }
    assert.equal(P.result(index, s), true);
  });
}

const lessonIndex = key => P.list.findIndex(p => p.key === key);

test("Три столкновения в любом порядке, пропуск и неверный взрыв", () => {
  assert.deepEqual(P.sections[0].items.map(p => p.key), Object.keys(lessons));
  const index = lessonIndex("split");
  function play(s, remaining) {
    assert.equal(P.result(index, s), remaining.length ? null : true);
    if (!remaining.length) {
      assert.deepEqual(R.at(s, 5, 4).map(p => p.dir), [0, 2, 1]);
      return;
    }
    const skipped = structuredClone(s);
    R.endClashes(skipped);
    assert.equal(P.result(index, skipped), false);
    for (const move of remaining) {
      const next = structuredClone(s);
      assert.ok(R.resolve(next, ...move.slice(1)));
      play(next, remaining.filter(m => m !== move));
    }
  }
  const s = P.start(index);
  play(s, lessons.split);
  assert.ok(R.resolve(s, 5, 4));
  assert.equal(P.result(index, s), false);
});

test("Стандартный ход завершается после двух запусков при любом выборе", () => {
  const index = lessonIndex("standard-turn");
  assert.equal(P.sections[0].items[0], P.list[index]);
  function play(s, launches) {
    if (launches === 2) {
      assert.equal(s.active, 1);
      assert.equal(P.result(index, s), true);
      return;
    }
    assert.equal(P.result(index, s), null);
    const moves = [];
    if (s.phase === "launch") {
      for (const p of R.figures(s, 0)) {
        for (const dir of R.launchOptions(s, p.id)) moves.push([R.launch, p.id, dir]);
      }
    } else {
      const first = s.phase === "choose";
      const routes = first ? R.openingRoutes(s) : R.moveRoutes(s, 2);
      for (const choices of routes.values()) {
        const path = first ? choices.values().next().value : choices;
        moves.push(first ? [R.startAt, ...path.at(-1)] : [R.moveTo, 2, ...path.at(-1)]);
      }
    }
    assert.ok(moves.length, s.phase);
    for (const [action, ...args] of moves) {
      const next = structuredClone(s);
      assert.ok(action(next, ...args));
      play(next, launches + Number(action === R.launch));
    }
  }
  play(P.start(index), 0);
});

test("На C6 король и пешка замирают, задача сразу провалена", () => {
  const i = lessonIndex("march");
  const s = P.start(i);
  assert.ok(R.startAt(s, 2, 5));
  assert.deepEqual(R.at(s, 2, 5).map(p => [p.kind, p.frozen]), [["king", true], ["pawn", true]]);
  assert.equal(P.result(i, s), false);
  assert.match(P.failure(i, s), /C6.*замирают/);
});

test("Марш завершает урок сразу после движения короля", () => {
  const i = lessonIndex("march");
  for (const [x, y] of [[0, 3], [0, 4], [0, 5], [4, 4], [5, 4], [2, 3]]) {
    const s = P.start(i);
    assert.ok(R.startAt(s, x, y));
    assert.deepEqual(s.pieces.filter(p => p.kind === "pawn").map(p => R.coordinate(p.x, p.y)),
      ["C4", "F6", "D10"]);
    assert.equal(P.result(i, s), x !== 2);
    if (x === 2) assert.match(P.failure(i, s), /C4.*под удар/);
  }
});

test("Пропуск и поворот от короля оставляют ему выход на B2", () => {
  const i = lessonIndex("turn");
  for (const rotate of [false, true]) {
    const s = P.start(i);
    if (rotate) assert.ok(R.maneuver(s, [3], 1));
    assert.ok(R.endPawns(s));
    P.list[i].reply(s);
    assert.equal(P.result(i, s), false);
  }
});

test("Урок 5 завершается при попадании на B2 или B3 до запуска", () => {
  const i = lessonIndex("turn");
  const s = P.start(i);
  assert.ok(R.maneuver(s, [3], -1));
  assert.equal(P.result(i, s), null);
  assert.ok(R.endPawns(s));
  assert.deepEqual([...R.openingRoutes(s).keys()].sort((a, b) => a - b), [9, 17]); // B2, B3
  for (const y of [1, 2]) {
    const moved = structuredClone(s);
    assert.ok(R.startAt(moved, 1, y));
    assert.deepEqual(R.launchOptions(moved, 2), [0, 1, 3]);
    for (const dir of R.launchOptions(moved, 2)) {
      const shot = structuredClone(moved);
      assert.ok(R.launch(shot, 2, dir));
      for (const rotation of [0, -1, 1]) {
        const line = structuredClone(shot);
        if (rotation && R.maneuverTargets(line).length) assert.ok(R.maneuver(line, [4], rotation));
        if (line.phase === "pawns") assert.ok(R.endPawns(line));
        assert.equal(P.result(i, line), null);
        assert.ok(R.startAt(line, 6, 4));
        assert.equal(line.phase, "launch");
        assert.equal(line.winner, null);
        assert.equal(P.result(i, line), true);
        assert.ok(R.piece(line, 3).frozen);
        assert.ok(R.launch(line, 1, 2));
        assert.ok(R.endPawns(line));
        assert.ok(R.resolve(line, 1, y));
        assert.equal(line.winner, 0);
        assert.equal(P.result(i, line), true);
      }
    }
  }
});

test("Подкрепление засчитывается на любой соседней клетке, пропуск не засчитывается", () => {
  const i = lessonIndex("clone");
  for (const x of [1, 2]) {
    const s = P.start(i);
    assert.ok(R.startAt(s, x, 0));
    assert.equal(P.result(i, s), null);
    const targets = R.cloneTargets(s, 1);
    assert.ok(targets.length);
    for (const cell of targets) {
      const t = structuredClone(s);
      assert.ok(R.clone(t, 1, ...cell));
      assert.equal(P.result(i, t), true);
    }
    assert.ok(R.endTurn(s));
    assert.equal(P.result(i, s), false);
  }
});

test("Урок 3 засчитывает любой разрешённый запуск", () => {
  const index = lessonIndex("head-on");
  for (const dir of [0, 1, 2, 3]) {
    const s = P.start(index);
    R.launch(s, 1, dir);
    assert.equal(P.result(index, s), dir === 3 ? null : true);
  }
});

test("Встречный запуск закрыт, при повороте той же пешки запуск разрешён", () => {
  const s = P.start(lessonIndex("head-on"));
  const before = structuredClone(s);
  assert.equal(R.launch(s, 1, 3), false);
  assert.deepEqual(s, before);
  R.piece(s, 3).dir = 0;
  assert.ok(R.launch(s, 1, 3));
});

test("Пешка на C4 позволяет запустить пешку навстречу угрозе с C2", () => {
  const s = P.start(lessonIndex("head-on"));
  assert.deepEqual(R.launchOptions(s, 1), [0, 1, 2]);
  const clear = structuredClone(s);
  const crossing = R.at(clear, 2, 3)[0];
  clear.pieces = clear.pieces.filter(p => p !== crossing);
  assert.deepEqual(R.launchOptions(clear, 1), [1, 2]);
  R.at(clear, 2, 7)[0].dir = 0;
  assert.deepEqual(R.launchOptions(clear, 1), [1]);
  assert.ok(R.launch(s, 1, 0));
  assert.equal(R.at(s, 2, 3).length, 2);
});

test("Первый запуск закрывает ответ ладьи на дальнем конце линии", () => {
  const s = P.start(lessonIndex("block-line"));
  assert.ok(R.launch(s, 1, 0));
  assert.equal(s.active, 1);
  s.phase = "launch";
  assert.deepEqual(R.launchOptions(s, 4), []);
  assert.ok(R.launch(s, 3, 2));
  assert.deepEqual(R.launchOptions(s, 4), [0, 1, 3]);
});

test("Пропуск и ошибочное действие не засчитываются", () => {
  const misses = {
    "block-line": ["launch", 1, 1],
    turn: ["endPawns"], split: ["resolve", 2, 8, 1],
    clone: ["startAt", 2, 4], collapse: ["cataclysm", 0]
  };
  for (const [key, [command, ...args]] of Object.entries(misses)) {
    const index = lessonIndex(key);
    const s = P.start(index);
    assert.ok(R[command](s, ...args), key);
    assert.equal(P.result(index, s), false, key);
  }
  assert.equal(new Set(P.list.map(item => item.key)).size, P.list.length);
  assert.deepEqual(P.sections[1].items.map(item => item.key),
    ["1", "blast27", "double-bottom", "far-bank", "pendulum", "last-salvo"]);
});

// Use the board's destination choices, including a deferred distance after an early stop.
// These studies have no optional pawn actions.
function puzzleTurns(s, side = s.active) {
  if (s.phase === "end" || s.active !== side) return [s];
  const moves = [];
  if (s.phase === "choose") {
    if (!R.movingFigure(s)) moves.push(["startsMove", 2]);
    for (const cell of R.openingRoutes(s).keys()) {
      moves.push(["startAt", cell % R.width, Math.floor(cell / R.width)]);
    }
  } else if (s.phase === "move") {
    const { id } = R.movingFigure(s);
    for (const path of R.moveRoutes(s, id).values()) moves.push(["moveTo", id, ...path.at(-1)]);
  } else if (s.phase === "launch") {
    for (const { id } of R.figures(s, side)) {
      for (const dir of R.launchOptions(s, id)) moves.push(["launch", id, dir]);
    }
  } else if (s.phase === "clashes") {
    moves.push(["endClashes"]);
    for (const clash of R.playableClashes(s)) {
      const { x, y } = clash;
      if (clash.type === "split") {
        for (const { dir } of R.splitOptions(s, clash)) moves.push(["resolve", x, y, dir]);
      } else moves.push(["resolve", x, y]);
    }
  }
  assert.ok(moves.length, s.phase);
  return moves.flatMap(([command, ...args]) => {
    const next = structuredClone(s);
    assert.ok(R[command](next, ...args));
    return puzzleTurns(next, side);
  });
}

function proveMate(key, firstCount, replyCount, { uniqueFinish = true } = {}) {
  const index = lessonIndex(key);
  const openings = puzzleTurns(P.start(index));
  assert.equal(openings.length, firstCount);
  const wins = s => puzzleTurns(s).filter(q => q.winner === 0);
  const keys = [];
  for (const first of openings) {
    assert.notEqual(first.winner, 0, "Нет мата в один");
    if (first.phase === "end") continue;
    const defenses = puzzleTurns(first);
    const shown = structuredClone(first);
    P.list[index].reply(shown);
    assert.ok(defenses.some(d => JSON.stringify(d.pieces) === JSON.stringify(shown.pieces)
      && d.phase === shown.phase && d.turn === shown.turn && d.winner === shown.winner));
    // A legal defense with no winning continuation already disproves mate.
    // Otherwise verify every defense, even those the player never sees.
    const finishes = wins(shown).length;
    assert.equal(P.result(index, shown), finishes ? null : false);
    if (!finishes) continue;
    if (uniqueFinish) assert.equal(finishes, 1);
    assert.equal(defenses.length, replyCount);
    for (const defense of defenses) assert.ok(wins(defense).length, defense.log.join("\n"));
    keys.push(first);
  }
  assert.equal(keys.length, 1);
  return keys[0];
}

test("Мат за два хода начинается с движения и выдерживает любую защиту", () => {
  const index = lessonIndex("1");
  const key = proveMate("1", 20, 5, { uniqueFinish: false });
  const s = P.start(index);
  assert.equal(s.phase, "choose");
  assert.ok(R.startAt(s, 1, 4));
  assert.ok(R.launch(s, 1, 0));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 0, 3));
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.resolve(s, 1, 1));
  assert.equal(P.result(index, s), true);
});

test("Двойное дно · единственный ключ и мат при любой защите", () => {
  const index = lessonIndex("double-bottom");
  const key = proveMate("double-bottom", 25, 9, { uniqueFinish: false });
  const s = P.start(index);
  assert.ok(R.startAt(s, 3, 1));
  assert.ok(R.resolve(s, 3, 1, 2));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 1, 2));
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.resolve(s, 1, 0, 3));
  assert.ok(R.resolve(s, 0, 0));
  assert.equal(P.result(index, s), true);
});

test("Дальний берег · единственный ключ и мат при любой защите", () => {
  const index = lessonIndex("far-bank");
  const key = proveMate("far-bank", 22, 11);
  const s = P.start(index);
  assert.ok(R.startAt(s, 0, 7));
  assert.ok(R.launch(s, 1, 0));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 3, 7));
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.resolve(s, 3, 6));
  assert.equal(P.result(index, s), true);
});

test("Маятник · единственный ключ и мат при любой защите", () => {
  const index = lessonIndex("pendulum");
  const key = proveMate("pendulum", 15, 22);
  const s = P.start(index);
  assert.ok(R.startAt(s, 0, 3));
  assert.ok(R.launch(s, 1, 1));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 1, 2));
  assert.ok(R.launch(s, 1, 1));
  assert.ok(R.resolve(s, 2, 2));
  assert.equal(P.result(index, s), true);
});

test("Последний залп · только два запуска на север закрывают оба выхода", () => {
  const index = lessonIndex("last-salvo");
  const key = proveMate("last-salvo", 29, 6, { uniqueFinish: false });
  const s = P.start(index);
  assert.equal(R.launch(s, 2, 3), false);
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.launch(s, 2, 0));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 4, 4));
  assert.ok(R.moveTo(s, 2, 3, 4));
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.launch(s, 2, 0));
  assert.ok(R.resolve(s, 1, 0));
  assert.equal(P.result(index, s), true);
});

test("Все уроки и этюды используют правила 0.31", () => {
  P.list.forEach(({ key }, i) => {
    const s = P.start(i);
    assert.ok(s.freeClashes && s.kingFirstLaunch && s.firstKingLoss, key);
    assert.equal(s.splitAvoidPartner, undefined);
  });
});
