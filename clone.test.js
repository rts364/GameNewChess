const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules");

// Both original pairs can reach the opposite edge in two steps.
function race(first = 0) {
  const s = R.start(["launch"]);
  s.active = first;
  for (const p of s.pieces) p.y = p.owner ? 9 : 2;
  return s;
}

function advance(s) {
  const row = s.active ? 11 : 0;
  assert.ok(R.startsMove(s, 2));
  for (const p of R.figures(s, s.active)) assert.ok(R.moveTo(s, p.id, p.x, row));
}

for (const side of [0, 1]) {
  for (const kind of ["rook", "king"]) {
    test(`${R.sides[side]} берут клона (${R.kinds[kind]}), сопернику доступен только другой тип`, () => {
      const s = race(side);
      advance(s);
      const source = R.figures(s, side).find(p => p.kind === kind);
      const target = R.cloneTargets(s, source.id)[0];
      assert.ok(target);
      assert.equal(R.clone(s, source.id, 3, 5), false);
      assert.equal(R.cloneOwner(s, kind), -1);
      assert.ok(R.clone(s, source.id, ...target));
      assert.equal(R.cloneOwner(s, kind), side);
      assert.ok(R.endTurn(s));
      advance(s);
      const enemy = R.figures(s, 1 - side);
      const blocked = enemy.find(p => p.kind === kind);
      const other = enemy.find(p => p.kind !== kind);
      assert.deepEqual(s.clones, [other.id]);
      // Even a stale candidate cannot spend the shared slot again.
      s.clones.push(blocked.id);
      const before = structuredClone(s);
      assert.deepEqual(R.cloneTargets(s, blocked.id), []);
      assert.equal(R.clone(s, blocked.id, blocked.x, blocked.owner ? 10 : 1), false);
      assert.deepEqual(s, before);
      assert.ok(R.clone(s, other.id, ...R.cloneTargets(s, other.id)[0]));
      assert.equal(R.cloneOwner(s, other.kind), 1 - side);
      assert.equal(s.phase, "choose");
      assert.equal(R.cloneOwner(R.start(), kind), -1);
    });
  }
}

test("Пропуск оставляет оба типа сопернику, который может взять оба за ход", () => {
  const s = race();
  advance(s);
  assert.ok(R.endTurn(s));
  advance(s);
  for (const id of [3, 4]) assert.ok(R.clone(s, id, ...R.cloneTargets(s, id)[0]));
  assert.deepEqual(s.usedClones, [[], ["king", "rook"]]);
  assert.equal(s.phase, "choose");
  for (const p of R.figures(s, 0)) p.y = 2;
  advance(s);
  assert.equal(s.active, 1);
  assert.equal(s.phase, "choose");
});

test("После гибели ладьи и её клона общий запас не пополняется", () => {
  const s = race();
  advance(s);
  assert.ok(R.clone(s, 2, 5, 1));
  assert.ok(R.endTurn(s));
  s.pieces = s.pieces.filter(p => p.owner !== 0 || p.kind !== "rook");
  advance(s);
  assert.deepEqual(s.clones, [3]);
  assert.equal(R.cloneOwner(s, "rook"), 0);
});

test("Гибель исходной ладьи до клонирования не лишает соперника подкрепления", () => {
  const s = race();
  s.pieces = s.pieces.filter(p => p.id !== 2);
  advance(s);
  assert.ok(R.endTurn(s));
  advance(s);
  assert.ok(R.clone(s, 4, 2, 10));
  assert.equal(R.cloneOwner(s, "rook"), 1);
});

test("Гибель любого короля решает партию, одновременная потеря даёт ничью", () => {
  for (const [victims, winner] of [[[1], 1], [[3], 1], [[2], 0], [[1, 2], "draw"]]) {
    const s = R.create();
    s.phase = "clashes";
    s.pieces = [0, 1, 0, 1].map((owner, i) => ({
      id: i + 1, owner, kind: "king", x: victims.includes(i + 1) ? 2 : 5, y: victims.includes(i + 1) ? 4 : i + 5,
      frozen: victims.includes(i + 1), original: i < 2
    }));
    if (victims.length === 1) s.pieces.push({ id: 5, owner: winner, kind: "pawn", x: 2, y: 4, frozen: true, dir: 0 });
    const archive = structuredClone(s);
    delete archive.firstKingLoss;
    assert.ok(R.resolve(s, 2, 4));
    assert.equal(s.winner, winner);
    assert.ok(R.resolve(archive, 2, 4));
    assert.notEqual(archive.phase, "end");
  }
});
