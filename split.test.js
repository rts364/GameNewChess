const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function position() {
  const s = R.create();
  s.phase = "clashes";
  s.active = 1;
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 3, y: 8, frozen: true },
    { id: 2, owner: 0, kind: "pawn", x: 3, y: 8, dir: 0, frozen: true },
    { id: 3, owner: 1, kind: "king", x: 1, y: 4 },
    { id: 4, owner: 1, kind: "rook", x: 7, y: 3 },
    { id: 5, owner: 1, kind: "pawn", x: 1, y: 8, dir: 2 }
  ];
  return s;
}

test("D9 — чужая пара и своя пешка не дают права на Разлёт", () => {
  const s = position();
  const before = structuredClone(s);
  assert.deepEqual(R.splitOptions(s, R.clashes(s)[0]), []);
  assert.deepEqual(R.playableClashes(s), []);
  assert.equal(R.resolve(s, 3, 8, 1), false);
  assert.deepEqual(s, before);
  s.phase = "pawns";
  assert.deepEqual(R.maneuverTargets(s), []);
  R.endPawns(s);
  assert.equal(s.phase, "choose");
});

test("Своя ладья открывает обе карты, Разлёт может пересечь границу тайла", () => {
  const s = position();
  Object.assign(R.piece(s, 4), { x: 3, y: 7 });
  assert.equal(R.playableClashes(s).length, 0);
  R.piece(s, 4).y = 9;
  s.phase = "pawns";
  assert.deepEqual(R.maneuverTargets(s).map(p => p.id), [5]);
  R.endPawns(s);
  assert.equal(R.resolve(s, 3, 8, 1), false);
  assert.ok(R.startAt(s, 1, 6, 2));
  assert.ok(R.moveTo(s, 4, 3, 11));
  assert.equal(s.phase, "clashes");
  assert.ok(R.resolve(s, 3, 8, 1));
  assert.equal(s.winner, 1);
});

test("Замороженный король открывает Разлёт своей пары, отключённая карта недоступна", () => {
  const s = position();
  s.active = 0;
  s.disabled.push("split");
  assert.equal(R.resolve(s, 3, 8, 2), false);
  s.disabled.pop();
  assert.ok(R.resolve(s, 3, 8, 2));
  assert.equal(R.piece(s, 1).y, 9);
});

test("После Размена последней своей фигуры на тайле Разлёт закрывается", () => {
  const s = position();
  Object.assign(R.piece(s, 4), { x: 1, y: 10, frozen: true });
  s.pieces.push({ id: 6, owner: 0, kind: "pawn", x: 1, y: 10, dir: 0, frozen: true });
  assert.equal(R.playableClashes(s).length, 2);
  assert.ok(R.resolve(s, 1, 10));
  assert.equal(s.turn, 2);
  assert.equal(R.clashes(s).length, 1);
});

for (const type of ["blast", "resonance"]) {
  test(type + " доступен без своей фигуры на тайле", () => {
    const s = position();
    if (type === "blast") s.pieces.push({ ...s.pieces[1], id: 6 });
    else s.pieces[1].owner = 1;
    assert.ok(R.resolve(s, 3, 8));
  });
}

for (const [kind, x] of [["king", 1], ["rook", 7]]) {
  test("Свободный выход с " + R.coordinate(x, 0) + " при вылете пешки за край", () => {
    const s = position();
    s.active = 0;
    s.cataclysm.launches = 17;
    s.board[0][0] = ".";
    if (kind === "rook") s.pieces.push({ id: 6, owner: 0, kind: "king", x: 1, y: 11 });
    Object.assign(R.piece(s, 1), { kind, x, y: 0 });
    Object.assign(R.piece(s, 2), { x, y: 0 });
    assert.ok(R.resolve(s, x, 0, 2));
    assert.equal(R.piece(s, 2), undefined);
    assert.equal(R.piece(s, 1).y, 1);
    assert.equal(R.piece(s, 1).frozen, false);
    assert.equal(s.cataclysm.launches, 17);
    assert.equal(s.turn, 2);
  });
}

test("Пешка первой в паре может вылететь за правый край", () => {
  const s = position();
  s.active = 0;
  Object.assign(R.piece(s, 1), { x: 7, y: 2 });
  Object.assign(R.piece(s, 2), { x: 7, y: 2 });
  s.pieces.reverse();
  assert.ok(R.resolve(s, 7, 2, 1));
  assert.equal(R.piece(s, 2), undefined);
  assert.equal(R.piece(s, 1).x, 6);
});

test("Соперник может вытолкнуть последнего короля с B1, только получив доступ к тайлу", () => {
  const s = position();
  for (const id of [1, 2]) Object.assign(R.piece(s, id), { x: 1, y: 0 });
  s.cataclysm.launches = 17;
  assert.equal(R.resolve(s, 1, 0, 0), false);
  Object.assign(R.piece(s, 4), { x: 1, y: 3 });
  assert.ok(R.resolve(s, 1, 0, 0));
  assert.equal(R.piece(s, 1), undefined);
  assert.equal(R.piece(s, 2).y, 1);
  assert.equal(s.cataclysm.launches, 8);
  assert.equal(s.phase, "end");
  assert.equal(s.winner, 1);
});

test("После Разлёта с H1 чужая ладья вылетает, пешка с G1 сразу марширует на G3", () => {
  const s = position();
  s.pieces.push({ id: 6, owner: 0, kind: "king", x: 1, y: 11 });
  Object.assign(R.piece(s, 1), { kind: "rook", x: 7, y: 0 });
  Object.assign(R.piece(s, 2), { x: 7, y: 0, dir: 2 });
  s.pieces.reverse();
  s.cataclysm.launches = 30;
  assert.ok(R.resolve(s, 7, 0, 3));
  assert.equal(R.piece(s, 1), undefined);
  assert.equal(R.piece(s, 2).x, 6);
  assert.equal(R.piece(s, 2).y, 2);
  assert.equal(R.piece(s, 2).frozen, false);
  assert.equal(s.cataclysm.launches, 15);
  assert.equal(s.turn, 2);
});
