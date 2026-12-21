const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function position() {
  const s = R.create();
  s.phase = "choose";
  s.pieces = [
    { id: 1, kind: "pawn", owner: 0, x: 1, y: 9, dir: 0 },
    { id: 2, kind: "pawn", owner: 1, x: 2, y: 1, dir: 2 }
  ];
  return s;
}

test("Прогноз считает ходы по очереди, сохраняя исходную партию", () => {
  const s = position();
  for (const [turns, expected] of [[1, [7, 3]], [2, [5, 3]], [3, [5, 5]]]) {
    const future = R.forecastPawns(s, turns);
    assert.deepEqual(future.pieces.map(p => p.y), expected);
    assert.equal(future.turn, s.turn + turns);
  }
  assert.deepEqual(s, position());
});

test("Прогноз останавливает обе пешки при столкновении на первом шаге", () => {
  const s = position();
  Object.assign(s.pieces[0], { x: 2, y: 4 });
  const future = R.forecastPawns(s, 3);
  assert.equal(future.pieces.length, 2);
  assert.ok(future.pieces.every(p => p.frozen && p.y === 2));
});

test("Вылет за край поля при ходе белых", () => {
  const s = position();
  s.active = 1;
  s.pieces[0].y = 1;
  assert.deepEqual(R.forecastPawns(s, 1).pieces, [{ ...s.pieces[1], y: 3 }]);
});
