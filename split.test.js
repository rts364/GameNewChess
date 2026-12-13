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
  assert.equal(s.phase, "choose");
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
