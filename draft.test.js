const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

for (const first of ["king", "rook"]) {
  const second = first === "king" ? "rook" : "king";
  test(`Драфт 2–2 на разных тайлах, первая фигура — ${first}`, () => {
    const s = R.create();
    assert.equal(R.place(s, first, 7, 0), false);
    assert.ok(R.place(s, first, 7, 11));
    assert.equal(s.pieces[0].owner, 0);
    assert.equal(R.place(s, first, 0, 11), false);
    assert.equal(s.active, 0);
    assert.deepEqual(R.draftKinds(s), [second]);
    assert.equal(R.place(s, second, 5, 11), false);
    assert.equal(R.place(s, second, 1, 0), false);
    assert.ok(R.place(s, second, 0, 11));
    assert.equal(s.active, 1);
    assert.deepEqual(R.draftKinds(s), ["king", "rook"]);
    assert.equal(R.place(s, first, 1, 11), false);
    assert.ok(R.place(s, first, 1, 0));
    assert.equal(s.pieces[2].owner, 1);
    assert.equal(s.active, 1);
    assert.equal(R.place(s, second, 2, 0), false);
    assert.ok(R.place(s, second, 6, 0));
    assert.deepEqual(s.pieces.map(p => p.owner), [0, 0, 1, 1]);
    assert.equal(s.phase, "choose");
    assert.equal(s.active, 0);
    assert.equal(s.turn, 1);
  });
}

test("Чёрные могут выбрать две другие вертикали после любой расстановки белых", () => {
  for (const field of Object.keys(R.fields)) {
    const files = Array.from({ length: R.width }, (_, x) => x);
    const start = R.create(R.demo, field);
    for (const x of files.filter(x => R.canPlace(start, x, 11))) {
      const first = structuredClone(start);
      assert.ok(R.place(first, "king", x, 11));
      for (const y of files.filter(y => R.canPlace(first, y, 11))) {
        const s = structuredClone(first);
        assert.ok(R.place(s, "rook", y, 11));
        const free = files.filter(f => f !== x && f !== y && R.canPlace(s, f, 0));
        assert.ok(free.some(f => f < 4), field);
        assert.ok(free.some(f => f >= 4), field);
      }
    }
  }
});
