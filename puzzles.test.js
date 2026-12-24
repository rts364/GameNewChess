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

test("Спасение через разлёт и взрыв, размен проигрывает", () => {
  const s = P.start(2);
  assert.ok(R.startAt(s, 0, 4));
  assert.ok(R.launch(s, 2, 1));
  const lost = structuredClone(s);
  assert.ok(R.resolve(lost, 2, 7));
  assert.equal(P.result(2, lost), false);
  assert.ok(R.resolve(s, 1, 4, 3));
  assert.equal(P.result(2, s), null);
  assert.ok(R.resolve(s, 2, 4));
  assert.equal(P.result(2, s), true);
  assert.equal(R.piece(s, 1).frozen, false);
});
