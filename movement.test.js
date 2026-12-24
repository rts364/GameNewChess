const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function draft() {
  const s = R.create(undefined, "original");
  for (const args of [["king",1,11], ["rook",5,11], ["king",0,0], ["rook",4,0]]) {
    assert.ok(R.place(s, ...args));
  }
  return s;
}

for (const distance of R.distances) {
  test(`Первая клетка задаёт ${distance} шага для ладьи`, () => {
    const s = draft();
    const before = structuredClone(s);
    const options = R.openingRoutes(s);
    assert.deepEqual(s, before);
    const expected = draft();
    R.startsMove(expected, distance);
    const king = R.movingFigure(expected);
    const routes = R.moveRoutes(expected, king.id);
    assert.ok(routes.size);
    for (const [cell, route] of routes) {
      assert.deepEqual(options.get(cell).get(distance), route);
    }
    const target = routes.values().next().value.at(-1);
    assert.ok(R.startAt(s, ...target));
    assert.ok(R.moveTo(expected, king.id, ...target));
    assert.deepEqual(s, expected);
    const rook = R.movingFigure(s);
    assert.equal(rook.kind, "rook");
    const next = R.moveRoutes(s, rook.id);
    assert.ok(next.size);
    for (const route of next.values()) assert.equal(route.length, distance);
  });
}

test("Раннее столкновение позволяет сохранить любую из двух дистанций", () => {
  const s = draft();
  s.pieces.push({ id: 8, kind: "pawn", owner: 1, x: 1, y: 10, dir: 2 });
  const before = structuredClone(s);
  assert.deepEqual([...R.openingRoutes(s).get(R.key(1,10)).keys()], [2,3]);
  assert.equal(R.startAt(s, 1, 10, 4), false);
  assert.equal(R.startAt(s, 1, 11), false);
  assert.deepEqual(s, before);
  assert.ok(R.startAt(s, 1, 10, 3));
  assert.equal(s.move.distance, 3);
  assert.equal(R.movingFigure(s).kind, "rook");
});

for (const distance of R.distances) {
  test(`После клетки 2/3 ладья может выбрать ${distance} шага без уточнения`, () => {
    const s = draft();
    s.pieces.push({ id: 8, kind: "pawn", owner: 1, x: 1, y: 10, dir: 2 });
    assert.ok(R.startAt(s, 1, 10));
    assert.equal(s.phase, "choose");
    assert.equal(s.move.distance, null);
    assert.equal(R.movingFigure(s).kind, "rook");
    assert.ok(!s.log.some(line => line.includes("выбирают движение")));
    const routes = [...R.openingRoutes(s).values()];
    const path = routes.find(options => options.has(distance)).get(distance);
    assert.ok(R.startAt(s, ...path.at(-1)));
    assert.ok(R.launch(s, 2, 2));
    if (s.phase === "pawns") assert.ok(R.endPawns(s));
    assert.equal(s.phase, "clashes");
    assert.ok(R.endClashes(s));
    assert.equal(s.turn, 2);
    assert.equal(s.active, 1);
    assert.ok(s.log.some(line => line.includes("выбирают движение на " + distance)));
    assert.equal(s.phase, "choose");
  });
}

test("Ладья берёт последнего короля Разменом после Катаклизма без передачи хода", () => {
  const s = R.create(["launch"], "original");
  s.phase = "choose";
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 3, y: 11 },
    { id: 2, owner: 0, kind: "rook", x: 1, y: 1 },
    { id: 3, owner: 1, kind: "king", x: 3, y: 1 }
  ];
  s.cataclysm.launches = 30;
  assert.ok(R.startAt(s, 3, 9, 2));
  assert.ok(R.moveTo(s, 2, 3, 1));
  assert.equal(s.phase, "cataclysm");
  assert.ok(R.cataclysm(s, 7));
  assert.equal(s.phase, "clashes");
  assert.ok(R.resolve(s, 3, 1));
  assert.equal(s.phase, "end");
  assert.equal(s.winner, 0);
  assert.equal(s.turn, 1);
});

test("Когда все фигуры заморожены, Разлёт не даёт нового движения", () => {
  const s = R.create(undefined, "original");
  s.phase = "choose";
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 1, y: 0, frozen: true },
    { id: 2, owner: 0, kind: "pawn", x: 1, y: 0, frozen: true, dir: 0 },
    { id: 3, owner: 1, kind: "king", x: 7, y: 1 }
  ];
  assert.ok(!R.movingFigure(s));
  assert.ok(R.startsMove(s, 2));
  assert.equal(s.phase, "clashes");
  assert.ok(R.resolve(s, 1, 0, 2));
  assert.equal(R.piece(s, 1).frozen, false);
  assert.equal(s.active, 1);
});
