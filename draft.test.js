const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

for (const first of ["king", "rook"]) {
  const second = first === "king" ? "rook" : "king";
  test(`Драфт 1–2–1 на разных тайлах, первая фигура — ${first}`, () => {
    const s = R.create();
    assert.ok(R.place(s, first, 4, 0));
    assert.ok(R.place(s, first, 1, 11));
    assert.equal(R.canPlace(s, 3, 11), false);
    assert.equal(R.place(s, second, 3, 11), false);
    assert.ok(R.place(s, second, 4, 11));
    assert.equal(R.canPlace(s, 7, 0), false);
    assert.equal(R.place(s, second, 7, 0), false);
    assert.equal(R.canPlace(s, 2, 0), false);
    assert.ok(R.place(s, second, 1, 0));
    assert.equal(s.phase, "choose");
    assert.equal(s.active, 0);
    assert.equal(s.pieces.length, 4);
  });
}
