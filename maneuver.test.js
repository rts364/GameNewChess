const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

for (const owner of [0, 1]) {
  const side = owner === 0 ? "своей" : "чужой";
  test(`Манёвр навстречу ${side} пешке разрешён, запуск запрещён`, () => {
    const s = R.create();
    s.pieces = [
      { id: 1, kind: "king", owner: 0, x: 1, y: 1 },
      { id: 2, kind: "pawn", owner, x: 4, y: 1, dir: 3 }
    ];
    s.phase = "launch";
    assert.equal(R.launch(s, 1, 1), false);
    assert.ok(R.launchOptions(s, 1).includes(0));

    s.phase = "pawns";
    s.pieces.push({ id: 3, kind: "pawn", owner: 0, x: 2, y: 1, dir: 0 });
    assert.ok(R.maneuver(s, [3], 1));
    assert.equal(R.piece(s, 3).dir, 1);
    assert.deepEqual(R.maneuverDirections(s), []);
  });
}

test("Один поворот за ход на любом тайле, без группового выбора", () => {
  const s = R.create();
  s.phase = "pawns";
  s.pieces = [
    { id: 1, kind: "king", owner: 0, x: 0, y: 0 },
    { id: 2, kind: "king", owner: 1, x: 7, y: 11 },
    { id: 3, kind: "pawn", owner: 0, x: 4, y: 4, dir: 0 },
    { id: 4, kind: "pawn", owner: 0, x: 5, y: 4, dir: 0 },
    { id: 5, kind: "pawn", owner: 1, x: 1, y: 1, dir: 2 },
    { id: 6, kind: "pawn", owner: 0, x: 2, y: 2, dir: 1, frozen: true }
  ];
  assert.deepEqual(R.maneuverTargets(s).map(p => p.id), [3, 4]);
  for (const ids of [[3, 4], [5], [6]]) assert.equal(R.maneuver(s, ids, 1), false);
  assert.ok(R.maneuver(s, [3], -1));
  assert.equal(R.piece(s, 3).dir, 3);
  assert.deepEqual(R.maneuverTargets(s), []);
  assert.equal(R.maneuver(s, [3], 1), false);
  assert.equal(R.maneuver(s, [4], -1), false);
  assert.equal(R.piece(s, 4).dir, 0);
  assert.ok(R.endPawns(s));
  assert.equal(s.active, 1);
  s.phase = "pawns";
  assert.ok(R.maneuver(s, [5], 1));
});
