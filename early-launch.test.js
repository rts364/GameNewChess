const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function draft(disabled = R.demo) {
  const s = R.create(disabled, "original", true);
  for (const [kind, x, y] of [["king",0,0], ["king",0,11], ["rook",6,11], ["rook",7,0]])
    assert.ok(R.place(s, kind, x, y));
  return s;
}

test("Ранний запуск обязателен, затем марш, манёвр и обычный запуск", () => {
  const s = draft();
  assert.equal(s.phase, "launch");
  assert.equal(R.startsMove(s, 2), false);
  assert.ok(R.launch(s, 2, 0));
  assert.equal(R.launch(s, 2, 1), false);
  assert.equal(R.pawns(s, 0)[0].y, 11);
  assert.ok(R.launch(s, 3, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => p.y), [9, 9]);
  assert.equal(s.phase, "pawns");
  assert.ok(R.maneuver(s, [5], 1));
  assert.ok(R.endPawns(s));
  assert.ok(R.startsMove(s, 2));
  assert.ok(R.moveTo(s, 2, 1, 10));
  assert.ok(R.moveTo(s, 3, 7, 10));
  assert.ok(R.launch(s, 2, 0));
  assert.ok(R.launch(s, 3, 0));
  assert.equal(s.turn, 2);
  assert.ok(s.beforeMarch);
  assert.ok(R.launch(s, 1, 2));
  assert.equal(R.launch(s, 4, 2), false);
  assert.ok(R.launch(s, 4, 3));
  assert.deepEqual(R.pawns(s, 1).map(p => [p.x, p.y]), [[0, 2], [5, 0]]);
});

test("Занятая фигура пропускает запуск, прогноз не добавляет пешек", () => {
  const s = draft();
  s.phase = "reinforce";
  s.active = 1;
  s.pieces.push({id:s.nextId++, owner:0, kind:"pawn", x:0, y:11, carrier:2, dir:0});
  assert.ok(R.endTurn(s));
  assert.deepEqual(R.launchOptions(s, 2), []);
  assert.ok(R.launch(s, 3, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => p.y), [9, 9]);
  const future = R.forecastPawns(s, 2);
  assert.deepEqual(R.pawns(future, 0).map(p => p.y), [7, 7]);
  assert.equal(future.nextId, s.nextId);
  assert.ok(s.earlyLaunch);
});

test("Без марша эксперимент отключён", () => {
  const s = draft(["march"]);
  assert.equal(s.earlyLaunch, false);
  assert.equal(s.phase, "choose");
});
