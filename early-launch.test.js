const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function draft(disabled = R.demo) {
  const s = R.create(disabled, "original");
  for (const [kind, x, y] of [["king",0,0], ["rook",7,0], ["king",0,11], ["rook",6,11]])
    assert.ok(R.place(s, kind, x, y));
  return s;
}

function beforeMarch(s) {
  s.phase = "reinforce";
  assert.ok(R.endTurn(s));
  assert.equal(s.phase, "launch");
}

test("Движение, обязательные запуски с новых клеток, манёвр и передача хода", () => {
  const s = draft();
  assert.equal(s.phase, "choose");
  assert.equal(R.launch(s, 3, 0), false);
  assert.ok(R.startsMove(s, 2));
  assert.ok(R.moveTo(s, 3, 1, 10));
  assert.equal(R.launch(s, 3, 0), false);
  assert.ok(R.moveTo(s, 4, 7, 10));
  assert.ok(R.launch(s, 3, 0));
  assert.equal(R.launch(s, 3, 1), false);
  assert.equal(R.endPawns(s), false);
  assert.ok(R.launch(s, 4, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => [p.x,p.y]), [[1,8],[7,8]]);
  assert.ok(R.maneuver(s, [5], 1));
  assert.ok(R.endPawns(s));
  assert.equal(s.turn, 2);
  assert.equal(s.active, 1);
  assert.equal(s.phase, "choose");
});

test("Занятая фигура пропускает запуск, прогноз не добавляет пешек", () => {
  const s = draft();
  s.phase = "reinforce";
  s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:0, y:11, carrier:3, dir:0});
  assert.ok(R.endTurn(s));
  assert.deepEqual(R.launchOptions(s, 3), []);
  assert.ok(R.launch(s, 4, 0));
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
  beforeMarch(s);
  assert.ok(R.launch(s, 3, 0));
  const before = structuredClone(s);
  for (const [n, y] of [[1,9], [2,7], [3,7]]) {
    const future = R.forecastPawns(s, n);
    assert.deepEqual(future.pieces.filter(p => p.kind === "pawn").map(p => p.y), [y]);
    assert.equal(future.turn, n + 1);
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
    assert.deepEqual(R.launchOptions(s, 3), []);
    assert.equal(R.launch(s, 3, 0), false);
    assert.ok(R.launch(s, 4, 0));
    assert.deepEqual(R.clashes(s).map(c => c.type), ["split"]);
    assert.equal(R.at(s, 0, 11).length, 2);
    assert.equal(R.pawns(s, 0).length, 2);
  }
});

test("Старые пешки проходят марш один раз, даже в прогнозе во время запуска", () => {
  const s = draft();
  s.phase = "reinforce";
  s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:2, y:8, dir:0});
  assert.ok(R.endTurn(s));
  assert.equal(R.piece(s, 5).y, 6);
  assert.ok(R.launch(s, 3, 0));
  assert.deepEqual(R.pawns(R.forecastPawns(s, 1), 0).map(p => p.y), [6, 9]);
  assert.ok(R.launch(s, 4, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => p.y), [6, 9, 9]);
});

test("Новая пешка сразу блокирует запуск своей ладьи на первом или втором шаге", () => {
  for (const distance of [1, 2]) {
    const s = draft();
    beforeMarch(s);
    R.piece(s, 4).x = distance;
    assert.ok(R.launch(s, 3, 1));
    assert.equal(R.launch(s, 4, 0), false);
    assert.deepEqual(R.pawns(s, 0).map(p => [p.x, p.y]), [[distance, 11]]);
    assert.equal(R.piece(s, 4).frozen, true);
    assert.deepEqual(R.clashes(s).map(c => c.type), ["split"]);
    assert.equal(s.phase, "clashes");
  }
});

test("Запуск за край сразу убирает пешку и расходует запуск", () => {
  const s = draft();
  beforeMarch(s);
  assert.ok(R.launch(s, 3, 3));
  assert.deepEqual(R.pawns(s, 0), []);
  assert.deepEqual(R.launchOptions(s, 3), []);
  assert.ok(R.launch(s, 4, 0));
});

test("Король уходит с линии своего Марша и стреляет с новой клетки", () => {
  const s = draft();
  s.pieces.push({ id: s.nextId++, owner: 0, kind: "pawn", x: 0, y: 9, dir: 2 });
  assert.ok(R.startAt(s, 1, 10, 2));
  assert.equal(R.piece(s, 5).y, 9);
  assert.ok(R.moveTo(s, 4, 7, 10));
  assert.equal(R.piece(s, 5).y, 11);
  assert.ok(R.launch(s, 3, 0));
  assert.equal(R.piece(s, 6).x, 1);
  assert.equal(R.piece(s, 6).y, 8);
});
