const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

for (const [id, gaps] of Object.entries({ forks: 32, plain: 24, passes: 36, chasm: 48 })) {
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

test("Без сохранённого поля или при ошибке выбора открываются Развилки", () => {
  assert.deepEqual(R.create(undefined, "invalid"), R.create());
  assert.deepEqual(R.create(undefined, null), R.create());
  assert.equal(R.create().field, "forks");
  assert.deepEqual(R.create().board.map(row => row.join("")), R.fields.forks.rows);
  for (const id of Object.keys(R.fields)) assert.equal(R.create(undefined, id).field, id);
});

for (const id of Object.keys(R.fields)) {
  test(id + " • нет квадратов земли 2×2, включая стартовые ряды и стыки тайлов", () => {
    const s = R.create([], id);
    for (let y = 0; y < s.board.length - 1; y++) {
      for (let x = 0; x < s.board[0].length - 1; x++) {
        const square = [[x,y], [x+1,y], [x,y+1], [x+1,y+1]];
        assert.ok(square.some(([i, j]) => !R.land(s, i, j)), R.coordinate(x, y));
      }
    }
  });
}

test("Развилки · по рядам 5 и 8 можно пройти с C на F через D и E", () => {
  for (const y of [4, 7]) {
    const s = R.start();
    Object.assign(R.movingFigure(s), { x: 2, y });
    assert.ok(R.startsMove(s, 3));
    assert.deepEqual(R.moveRoutes(s, 1).get(R.key(5, y)), [[3, y], [4, y], [5, y]]);
  }
});

test("Быстрый старт и ручная расстановка доступны на каждом поле", () => {
  for (const id of Object.keys(R.fields)) {
    const s = R.start(undefined, id);
    assert.equal(s.phase, "choose");
    assert.equal(s.turn, 1);
    assert.equal(s.active, 0);
    assert.deepEqual(s.pieces.map(p => p.kind), id === "duel" ? ["king", "king"] : ["king", "rook", "king", "rook"]);
    assert.ok(R.openingRoutes(s).size);
    assert.deepEqual(R.start(undefined, id, true), R.create(undefined, id));
  }
  const s = R.start();
  assert.equal(s.field, "forks");
  assert.deepEqual(s.pieces.map(p => R.coordinate(p.x,p.y)), ["C12","F12","F1","C1"]);
});

test("Развилки · после любого дебюта белых чёрные могут продвинуть обе фигуры и дважды выстрелить вперёд на каждой дистанции", () => {
  const { turns } = require("./Playtests/tactics");
  const budget = { left: 10000 };
  let checked = 0;
  for (const { s } of turns(R.start(), budget)) {
    if (s.phase === "end") {
      assert.equal(s.winner, 1);
      continue;
    }
    assert.equal(s.active, 1);
    for (const distance of R.distances) {
      // C and F are the direct routes. If one is blocked, use the nearby exit.
      const blocked = R.pawns(s, 0).find(p => p.dir === 0)?.x;
      const reply = structuredClone(s);
      assert.ok(R.startsMove(reply, distance));
      const x = distance === 2 ? 3 : 0;
      assert.ok(R.moveTo(reply, 3, ...(blocked === 5 ? [7 - x, 1] : [5, distance])));
      assert.ok(R.moveTo(reply, 4, ...(blocked === 2 ? [x, 1] : [2, distance])));
      assert.ok(R.launch(reply, 3, 2));
      assert.ok(R.launch(reply, 4, 2));
      assert.equal(R.pawns(reply, 1).length, 2);
    }
    checked++;
  }
  assert.ok(!budget.cut && checked > 0);
});

test("1×1 · два зеркальных тайла с минимумом пропастей и двумя королями", () => {
  const s = R.start([], "duel");
  assert.equal(s.board.length, 8);
  assert.equal(s.board.flat().filter(c => c === ".").length, 8);
  for (const [y, row] of s.board.entries()) {
    assert.equal(row.length, 4);
    assert.deepEqual(row, [...row].reverse());
    assert.equal(row.join("").replaceAll("A", "B"), s.board[7-y].join("").replaceAll("A", "B"));
  }
  assert.deepEqual(s.pieces.map(p => [p.owner, p.kind, R.coordinate(p.x,p.y)]),
    [[0, "king", "A8"], [1, "king", "D1"]]);
  assert.equal(R.enabled(s, "clone"), false);
  assert.equal(R.enabled(R.start(s.disabled, "forks"), "clone"), true);
  assert.equal(s.cataclysm.right, 3);
  assert.ok(R.startAt(s, 0, 5));
  assert.equal(s.phase, "launch");
  assert.ok(R.launch(s, 1, 0));
  assert.deepEqual(R.pawns(s, 0).map(p => [p.x,p.y]), [[0,3]]);
});

test("1×1 · ручная расстановка и вылет пешки за D", () => {
  const s = R.start([], "duel", true);
  assert.equal(R.place(s, "rook", 0, 7), false);
  assert.ok(R.place(s, "king", 0, 7));
  assert.equal(s.active, 1);
  assert.ok(R.place(s, "king", 3, 0));
  assert.equal(s.active, 0);
  assert.equal(R.startAt(s, 0, 8), false);
  assert.ok(R.startAt(s, 2, 7));
  assert.ok(R.launch(s, 1, 1));
  assert.deepEqual(R.pawns(s, 0), []);
  assert.equal(s.active, 1);
  assert.ok(R.openingRoutes(s).size);
});
