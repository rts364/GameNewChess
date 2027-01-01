const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules");

function position() {
  const s = R.create();
  s.phase = "clashes";
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 0, y: 0 },
    { id: 2, owner: 1, kind: "king", x: 7, y: 11 }
  ];
  s.nextId = 3;
  return s;
}

function group(s, x, y, owners) {
  for (const owner of owners)
    s.pieces.push({ id: s.nextId++, owner, kind: "pawn", x, y, dir: 0, frozen: true });
}

test("Каждую карту можно сыграть один раз, оставшиеся пары переходят сопернику", () => {
  const s = position();
  for (const x of [1, 5]) {
    group(s, x, 2, [0, 0]);
    group(s, x, 4, [0, 1]);
    group(s, x, x + 5, [0, 1, 0]);
  }
  assert.ok(R.resolve(s, 1, 2, 1));
  assert.equal(R.resolve(s, 5, 2, 1), false);
  assert.deepEqual(R.splitOptions(s, R.clashes(s).find(c => c.type === "split")), []);
  assert.ok(R.resolve(s, 1, 6));
  assert.equal(R.resolve(s, 5, 10), false);
  assert.ok(R.resolve(s, 5, 4));
  assert.equal(s.active, 1);
  assert.equal(s.phase, "choose");
  assert.deepEqual(R.playableClashes(s).map(c => c.type), ["resonance", "split", "blast"]);
});

test("Второй размен недоступен даже для новой пары после разлёта", () => {
  const s = position();
  group(s, 2, 4, [0, 1]);
  group(s, 4, 4, [0, 0]);
  group(s, 6, 6, [1, 1, 1]);
  s.pieces.push({ id: s.nextId++, owner: 1, kind: "pawn", x: 5, y: 4, dir: 2 });
  assert.ok(R.resolve(s, 2, 4));
  assert.ok(R.resolve(s, 4, 4, 1));
  assert.equal(s.phase, "clashes");
  assert.equal(R.resolve(s, 5, 4), false);
  assert.ok(R.endClashes(s));
  assert.ok(R.playableClashes(s).some(c => c.type === "resonance"));
});

test("Взрыв через пропасти разворачивает пешку, сохраняет фигуры и оставляет диагональ", () => {
  const s = position();
  s.cataclysm.launches = 31;
  group(s, 0, 11, [0, 1, 1]);
  s.pieces.push(
    { id: 6, owner: 0, kind: "rook", x: 5, y: 11 },
    { id: 7, owner: 1, kind: "pawn", x: 0, y: 3, dir: 0 },
    { id: 8, owner: 1, kind: "rook", x: 2, y: 9 }
  );
  assert.ok(R.resolve(s, 0, 11));
  assert.equal(s.winner, null);
  assert.equal(s.cataclysm.launches, 31);
  assert.deepEqual(s.pieces.map(p => p.id), [1, 2, 6, 7, 8]);
  assert.equal(R.piece(s, 7).dir, 2);
});

test("Взрыв разворачивает обе стороны на четырёх лучах, включая замороженные пешки", () => {
  const s = position();
  group(s, 3, 5, [0, 0, 1]);
  group(s, 3, 1, [0, 1]);
  for (const [x, y, dir] of [[6, 5, 1], [3, 9, 2], [1, 5, 3], [4, 6, 2]]) {
    s.pieces.push({ id: s.nextId++, owner: dir % 2, kind: "pawn", x, y, dir });
  }
  const old = structuredClone(s);
  delete old.freeClashes;
  assert.ok(R.resolve(old, 3, 5));
  assert.deepEqual(old.pieces.map(p => p.id), [1, 2, 11]);
  assert.ok(R.resolve(s, 3, 5));
  assert.deepEqual(s.pieces.slice(2).map(p => [p.x, p.y, p.dir]),
    [[3, 1, 2], [3, 1, 2], [6, 5, 3], [3, 9, 0], [1, 5, 1], [4, 6, 2]]);
  assert.ok(R.at(s, 3, 1).every(p => p.frozen));
  assert.ok(R.resolve(s, 3, 1));
});
