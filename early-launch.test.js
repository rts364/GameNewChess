const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function draft(disabled = R.demo) {
  const s = R.create(disabled, "original");
  for (const [kind, x, y] of [["king",0,11], ["rook",6,11], ["king",0,0], ["rook",7,0]])
    assert.ok(R.place(s, kind, x, y));
  return s;
}

function beforeMarch(s) {
  s.phase = "reinforce";
  assert.ok(R.endTurn(s));
  assert.equal(s.phase, "launch");
}

for (const field of Object.keys(R.fields)) {
  if (field === "duel") continue; // Only one launcher, covered in fields.test.js.
  for (const id of [1, 2]) {
    test(`${field} · белые запускают одну пешку с ${id === 1 ? "короля" : "ладьи"} на выбор`, () => {
      const s = R.create(R.demo, field);
      for (const args of [["king",1,11], ["rook",6,11], ["king",0,0], ["rook",7,0]])
        assert.ok(R.place(s, ...args));
      assert.equal(R.launch(s, id, 0), false);
      assert.ok(R.startsMove(s, 2));
      for (const figure of [1, 2]) {
        const [path] = R.moveRoutes(s, figure).values();
        assert.ok(R.moveTo(s, figure, ...path.at(-1)));
      }
      assert.equal(R.endPawns(s), false);
      assert.ok(R.launchOptions(s, 1).includes(0));
      assert.ok(R.launchOptions(s, 2).includes(0));
      const { x, y } = R.piece(s, id);
      assert.ok(R.launch(s, id, 0));
      assert.equal(R.launch(s, id, 1), false);
      const other = id === 1 ? 2 : 1;
      assert.deepEqual(R.launchOptions(s, other), []);
      assert.equal(R.launch(s, other, 0), false);
      assert.deepEqual(R.pawns(s, 0).map(p => [p.x,p.y]), [[x,y - 2]]);
      assert.equal(s.cataclysm.launches, 1);
      // On Chasm the pawn crosses the tile boundary and cannot maneuver.
      if (field !== "chasm") {
        assert.ok(R.maneuver(s, [5], 1));
        assert.ok(R.endPawns(s));
      }
      assert.equal(s.turn, 2);
      assert.equal(s.active, 1);
      assert.equal(s.phase, "choose");
    });
  }
}

test("Чёрные с первого хода и белые со второго запускают с обеих фигур", () => {
  const s = draft();
  beforeMarch(s);
  assert.ok(R.launch(s, 1, 0));
  assert.ok(R.endPawns(s));
  for (const [first, second, dir] of [[3, 4, 1], [1, 2, 0]]) {
    beforeMarch(s);
    assert.ok(R.launch(s, first, dir));
    assert.equal(R.endPawns(s), false);
    assert.ok(R.launch(s, second, dir));
    if (s.phase === "pawns") assert.ok(R.endPawns(s));
  }
  assert.equal(s.cataclysm.launches, 5);
  assert.equal(s.turn, 4);
});

test("Занятая фигура пропускает запуск, прогноз не добавляет пешек", () => {
  const s = draft();
  s.phase = "reinforce";
  s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:0, y:11, carrier:1, dir:0});
  assert.ok(R.endTurn(s));
  assert.deepEqual(R.launchOptions(s, 1), []);
  assert.ok(R.launch(s, 2, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => p.y), [9, 9]);
  const future = R.forecastPawns(s, 2);
  assert.deepEqual(R.pawns(future, 0).map(p => p.y), [7, 7]);
  assert.equal(future.nextId, s.nextId);
  assert.equal(s.phase, "pawns");
});

test("Без марша ход сразу начинается с движения", () => {
  const s = draft(["march"]);
  assert.equal(R.enabled(s, "launch"), false);
  assert.equal(s.phase, "choose");
});

test("Прогноз во время запуска учитывает выбранную стрелку и не придумывает другие запуски", () => {
  const s = draft();
  s.turn = 3;
  beforeMarch(s);
  assert.ok(R.launch(s, 1, 0));
  const before = structuredClone(s);
  for (const [n, y] of [[1,9], [2,7], [3,7]]) {
    const future = R.forecastPawns(s, n);
    assert.deepEqual(future.pieces.filter(p => p.kind === "pawn").map(p => p.y), [y]);
    assert.equal(future.turn, s.turn + n);
  }
  assert.deepEqual(s, before);
});

test("Марш до запуска замораживает свою фигуру без третьей пешки и взрыва", () => {
  for (const distance of [1, 2]) {
    const s = draft();
    s.phase = "reinforce";
    s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:0, y:11-distance, dir:2});
    assert.ok(R.endTurn(s));
    assert.equal(s.phase, "launch");
    assert.deepEqual(R.launchOptions(s, 1), []);
    assert.equal(R.launch(s, 1, 0), false);
    assert.ok(R.launch(s, 2, 0));
    assert.deepEqual(R.clashes(s).map(c => c.type), ["split"]);
    assert.equal(R.at(s, 0, 11).length, 2);
    assert.equal(R.pawns(s, 0).length, 2);
  }
});

test("Старые пешки проходят марш один раз, даже в прогнозе во время запуска", () => {
  const s = draft();
  s.turn = 3;
  s.phase = "reinforce";
  s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:2, y:8, dir:0});
  assert.ok(R.endTurn(s));
  assert.equal(R.piece(s, 5).y, 6);
  assert.ok(R.launch(s, 1, 0));
  assert.deepEqual(R.pawns(R.forecastPawns(s, 1), 0).map(p => p.y), [6, 9]);
  assert.ok(R.launch(s, 2, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => p.y), [6, 9, 9]);
});

test("Новая пешка сразу блокирует запуск своей ладьи на первом или втором шаге", () => {
  for (const distance of [1, 2]) {
    const s = draft();
    s.turn = 3;
    beforeMarch(s);
    R.piece(s, 2).x = distance;
    assert.ok(R.launch(s, 1, 1));
    assert.equal(R.launch(s, 2, 0), false);
    assert.deepEqual(R.pawns(s, 0).map(p => [p.x, p.y]), [[distance, 11]]);
    assert.equal(R.piece(s, 2).frozen, true);
    assert.deepEqual(R.clashes(s).map(c => c.type), ["split"]);
    assert.equal(s.phase, "clashes");
  }
});

test("Запуск за край сразу убирает пешку и расходует запуск", () => {
  const s = draft();
  beforeMarch(s);
  assert.ok(R.launch(s, 1, 3));
  assert.deepEqual(R.pawns(s, 0), []);
  assert.equal(R.launch(s, 2, 0), false);
  assert.equal(s.cataclysm.launches, 1);
  assert.equal(s.turn, 2);
});

test("Король уходит с линии своего Марша и стреляет с новой клетки", () => {
  const s = draft();
  s.pieces.push({ id: s.nextId++, owner: 0, kind: "pawn", x: 0, y: 9, dir: 2 });
  assert.ok(R.startAt(s, 1, 10, 2));
  assert.equal(R.piece(s, 5).y, 9);
  assert.ok(R.moveTo(s, 2, 7, 10));
  assert.equal(R.piece(s, 5).y, 11);
  assert.ok(R.launch(s, 1, 0));
  assert.equal(R.piece(s, 6).x, 1);
  assert.equal(R.piece(s, 6).y, 8);
});
