const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

for (const [id, gaps] of Object.entries({ plain: 24, passes: 36, chasm: 48 })) {
  test(id + " • симметрия, связность земли и расстановка на обоих флангах", () => {
    const s = R.create([], id);
    const visited = new Set();
    function visit(x, y) {
      if (!R.land(s, x, y) || visited.has(R.key(x, y))) return;
      visited.add(R.key(x, y));
      for (const [dx, dy] of R.directions) visit(x + dx, y + dy);
    }
    visit(0, 0);
    assert.equal(visited.size, 96 - gaps);
    assert.equal(s.board.flat().filter(c => c === ".").length, gaps);
    for (const [y, row] of s.board.entries()) {
      assert.equal(row.length, 8);
      assert.deepEqual(row, [...row].reverse());
      assert.equal(row.join("").replaceAll("A", "B"), s.board[11-y].join("").replaceAll("A", "B"));
    }
    for (const [kind, x, y] of [["rook",7,11], ["king",0,11], ["king",0,0], ["rook",7,0]])
      assert.ok(R.place(s, kind, x, y));
    assert.equal(s.phase, "choose");
    assert.ok(R.openingRoutes(s).size);
    s.board[0][0] = ".";
    assert.equal(R.create([], id).board[0][0], "A");
  });
}

test("Без сохранённого поля или при ошибке выбора открываются Перевалы", () => {
  assert.deepEqual(R.create(undefined, "invalid"), R.create());
  assert.deepEqual(R.create(undefined, null), R.create());
  assert.equal(R.create().field, "passes");
  assert.deepEqual(R.create().board.map(row => row.join("")), R.fields.passes.rows);
  for (const id of Object.keys(R.fields)) assert.equal(R.create(undefined, id).field, id);
});

for (const id of Object.keys(R.fields)) {
  test(id + " • нет квадратов земли 2×2, включая стартовые ряды и стыки тайлов", () => {
    const s = R.create([], id);
    for (let y = 0; y < R.height - 1; y++) {
      for (let x = 0; x < R.width - 1; x++) {
        const square = [[x,y], [x+1,y], [x,y+1], [x+1,y+1]];
        assert.ok(square.some(([i, j]) => !R.land(s, i, j)), R.coordinate(x, y));
      }
    }
  });
}
