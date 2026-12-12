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
    assert.deepEqual(R.maneuverDirections(s), [1]);
  });
}
