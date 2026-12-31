const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules");
const P = require("./game-puzzles");

test("Удар через пропасть B3", () => {
  const s = P.start(0);
  assert.ok(R.startAt(s, 2, 2));
  assert.equal(R.land(s, 1, 2), false);
  assert.ok(R.launch(s, 1, 3));
  assert.equal(P.result(0, s), null);
  assert.ok(R.resolve(s, 0, 2));
  assert.equal(P.result(0, s), true);
});

test("Мат против всех выходов и запусков чёрных", () => {
  const start = P.start(1);
  assert.ok(R.launch(start, 1, 0));
  assert.deepEqual([...R.openingRoutes(start).keys()], [R.key(1, 1), R.key(1, 2)]);
  for (const y of [1, 2]) {
    const position = structuredClone(start);
    assert.ok(R.startAt(position, 1, y));
    const dirs = R.launchOptions(position, 2);
    assert.deepEqual(dirs, y === 1 ? [0, 1, 3] : []);
    for (const dir of dirs.length ? dirs : [null]) {
      const s = structuredClone(position);
      if (dir === null) assert.ok(R.endClashes(s));
      else assert.ok(R.launch(s, 2, dir));
      assert.equal(s.turn, 7);
      assert.ok(R.startAt(s, 0, 3));
      assert.ok(R.launch(s, 1, 0));
      assert.ok(R.resolve(s, 1, y));
      assert.equal(P.result(1, s), true);
    }
  }
});

test("Только северный запуск спасает от контрудара", () => {
  for (const dir of [0, 1, 2, 3]) {
    const s = P.start(1);
    assert.ok(R.launch(s, 1, dir));
    P.reply(s);
    assert.equal(P.result(1, s), dir === 0 ? null : false);
    if (dir === 0) assert.equal(s.turn, 7);
    else assert.equal(s.winner, 1);
  }
});

test("Победа через разлёт и взрыв, размен проигрывает", () => {
  const s = P.start(2);
  assert.ok(R.startAt(s, 0, 4));
  assert.ok(R.launch(s, 2, 1));
  const lost = structuredClone(s);
  assert.ok(R.resolve(lost, 5, 7));
  assert.equal(P.result(2, lost), false);
  assert.ok(R.resolve(s, 1, 4, 3));
  assert.equal(P.result(2, s), null);
  assert.ok(R.resolve(s, 2, 4));
  assert.equal(P.result(2, s), true);
  assert.equal(s.winner, 0);
});

const lessons = {
  "head-on": [["launch", 1, 1], ["resolve", 4, 7]],
  "block-line": [["launch", 1, 0]],
  march: [["startAt", 0, 4]],
  turn: [["maneuver", [3], 1]],
  split: [["resolve", 2, 4, 2]],
  blast: [["resolve", 2, 4]],
  clone: [["startAt", 2, 0], ["clone", 1, 1, 0]],
  bridge: [["build", 3]],
  collapse: [["cataclysm", 7]],
  finish: [["startAt", 2, 9], ["moveTo", 2, 5, 9], ["launch", 1, 0], ["launch", 2, 0], ["resolve", 5, 7]]
};
for (const item of P.sections[0].items) {
  test("Обучение · " + item.title, () => {
    const index = P.list.indexOf(item);
    const s = P.start(index);
    for (const [command, ...args] of lessons[item.key]) {
      assert.equal(P.result(index, s), null);
      assert.ok(R[command](s, ...args), command);
    }
    assert.equal(P.result(index, s), true);
  });
}

const lessonIndex = key => P.list.findIndex(p => p.key === key);

test("Встречный запуск закрыт, при повороте той же пешки запуск разрешён", () => {
  const s = P.start(lessonIndex("head-on"));
  const before = structuredClone(s);
  assert.equal(R.launch(s, 1, 3), false);
  assert.deepEqual(s, before);
  R.piece(s, 3).dir = 0;
  assert.ok(R.launch(s, 1, 3));
});

test("Дорогу пешке · любое завершённое движение короля", () => {
  const index = lessonIndex("march");
  const routes = R.openingRoutes(P.start(index));
  assert.equal(routes.size, 7);
  for (const options of routes.values()) {
    for (const [distance, path] of options) {
      const s = P.start(index);
      assert.ok(R.startsMove(s, distance));
      for (const cell of path) {
        assert.equal(P.result(index, s), null);
        assert.ok(R.moveFigure(s, 1, ...cell));
      }
      assert.equal(P.result(index, s), true);
    }
  }
});

test("Ответный огонь можно закрыть и королю, и ладье", () => {
  const index = lessonIndex("block-line");
  for (const [id, enemy, file] of [[1, 4, 2], [2, 3, 5]]) {
    const s = P.start(index);
    assert.ok(R.launch(s, id, 0));
    assert.equal(P.result(index, s), true);
    assert.deepEqual(P.list[index].highlight(s), Array.from({ length: 8 }, (_, y) => [file, y]));
    assert.equal(s.phase, "choose");
    s.phase = "launch";
    assert.deepEqual(R.launchOptions(s, enemy), [0, 1, 3]);
  }
});

test("Подкрепление · оба старта и все соседние клетки", () => {
  const index = lessonIndex("clone");
  let count = 0;
  for (const options of R.openingRoutes(P.start(index)).values()) {
    const s = P.start(index);
    assert.ok(R.startAt(s, ...options.values().next().value.at(-1)));
    if (s.phase !== "reinforce") {
      assert.equal(P.result(index, s), false);
      continue;
    }
    assert.equal(P.result(index, s), null);
    for (const cell of R.cloneTargets(s, 1)) {
      const copy = structuredClone(s);
      assert.ok(R.clone(copy, 1, ...cell));
      assert.equal(P.result(index, copy), true);
      count++;
    }
    assert.ok(R.endTurn(s));
    assert.equal(P.result(index, s), false);
  }
  assert.equal(count, 4);
});

test("Манёвр и Разлёт · все разрешённые направления", () => {
  const turn = lessonIndex("turn"), split = lessonIndex("split");
  for (const dir of [-1, 1]) {
    const s = P.start(turn);
    assert.ok(R.maneuver(s, [3], dir));
    assert.equal(P.result(turn, s), true);
  }
  const s = P.start(split);
  const [pair] = R.playableClashes(s);
  for (const { dir } of R.splitOptions(s, pair)) {
    const copy = structuredClone(s);
    assert.ok(R.resolve(copy, pair.x, pair.y, dir));
    assert.equal(P.result(split, copy), true);
  }
});

test("Пропуск и ошибочное действие не засчитываются", () => {
  const misses = {
    "head-on": ["launch", 1, 0], "block-line": ["launch", 2, 1],
    turn: ["endPawns"], split: ["endClashes"],
    blast: ["resolve", 5, 4], clone: ["startAt", 2, 4], bridge: ["endPawns"], collapse: ["cataclysm", 0]
  };
  for (const [key, [command, ...args]] of Object.entries(misses)) {
    const index = lessonIndex(key);
    const s = P.start(index);
    assert.ok(R[command](s, ...args), key);
    assert.equal(P.result(index, s), false, key);
  }
  assert.equal(new Set(P.list.map(item => item.key)).size, P.list.length);
  assert.deepEqual(P.sections[1].items.map(item => item.key), ["0", "1", "blast27", "double-bottom", "far-bank", "pendulum"]);
});

// Enumerate complete turns in a one-king duel without optional pawn actions.
// Paths to the same square are equivalent since no second figure must move.
function duelTurns(s, side = s.active) {
  if (s.phase === "end" || s.active !== side) return [s];
  const moves = [];
  if (s.phase === "choose") {
    if (!R.movingFigure(s)) moves.push(["startsMove", 2]);
    for (const cell of R.openingRoutes(s).keys()) {
      moves.push(["startAt", cell % R.width, Math.floor(cell / R.width)]);
    }
  } else if (s.phase === "launch") {
    const [king] = R.figures(s, side);
    for (const dir of R.launchOptions(s, king.id)) moves.push(["launch", king.id, dir]);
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
    return duelTurns(next, side);
  });
}

function proveMate(key, firstCount, replyCount) {
  const index = lessonIndex(key);
  const openings = duelTurns(P.start(index));
  assert.equal(openings.length, firstCount);
  const wins = s => duelTurns(s).filter(q => q.winner === 0);
  const keys = [];
  for (const first of openings) {
    assert.notEqual(first.winner, 0, "Нет мата в один");
    if (first.phase === "end") continue;
    const defenses = duelTurns(first);
    const forced = defenses.every(d => wins(d).length > 0);
    const shown = structuredClone(first);
    P.list[index].reply(shown);
    assert.ok(defenses.some(d => JSON.stringify(d.pieces) === JSON.stringify(shown.pieces)
      && d.phase === shown.phase && d.turn === shown.turn));
    assert.equal(wins(shown).length, forced ? 1 : 0);
    assert.equal(P.result(index, shown), forced ? null : false);
    if (forced) {
      assert.equal(defenses.length, replyCount);
      keys.push(first);
    }
  }
  assert.equal(keys.length, 1);
  return keys[0];
}

test("Двойное дно · единственный ключ и мат при любой защите", () => {
  const index = lessonIndex("double-bottom");
  const key = proveMate("double-bottom", 23, 9);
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
  const key = proveMate("pendulum", 18, 7);
  const s = P.start(index);
  assert.ok(R.startAt(s, 1, 2));
  assert.ok(R.launch(s, 1, 1));
  assert.deepEqual(s.pieces, key.pieces);
  P.list[index].reply(s);
  assert.ok(R.startAt(s, 3, 2));
  assert.ok(R.resolve(s, 3, 2, 2));
  assert.ok(R.resolve(s, 3, 1));
  assert.equal(P.result(index, s), true);
});
