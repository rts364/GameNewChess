const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function position() {
  const s = R.create(undefined, "original");
  s.phase = "clashes";
  s.active = 1;
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 3, y: 8, frozen: true },
    { id: 2, owner: 0, kind: "pawn", x: 3, y: 8, dir: 0, frozen: true },
    { id: 3, owner: 1, kind: "king", x: 1, y: 4 },
    { id: 4, owner: 1, kind: "rook", x: 7, y: 3 },
    { id: 5, owner: 1, kind: "pawn", x: 1, y: 8, dir: 2 }
  ];
  return s;
}

test("На D9 без своей фигуры доступен Разлёт чужой пары и доступен Манёвр на B9", () => {
  const s = position();
  s.phase = "pawns";
  assert.deepEqual(R.maneuverTargets(s).map(p => p.id), [5]);
  R.endPawns(s);
  assert.equal(s.phase, "clashes");
  assert.deepEqual(R.playableClashes(s), R.clashes(s));
  assert.ok(R.resolve(s, 3, 8, 1));
  assert.equal(s.winner, 1);
});

test("Разлёт может пересечь границу тайла", () => {
  const s = position();
  Object.assign(R.piece(s, 4), { x: 3, y: 7 });
  assert.equal(R.playableClashes(s).length, 1);
  R.piece(s, 4).y = 9;
  s.phase = "pawns";
  assert.deepEqual(R.maneuverTargets(s).map(p => p.id), [5]);
  assert.equal(R.resolve(s, 3, 8, 1), false);
  R.endPawns(s);
  assert.equal(s.phase, "clashes");
  assert.ok(R.resolve(s, 3, 8, 1));
  assert.equal(s.winner, 1);
});

test("Разлёт своей пары с замороженным королём, отключённая карта недоступна", () => {
  const s = position();
  s.active = 0;
  s.disabled.push("split");
  assert.equal(R.resolve(s, 3, 8, 2), false);
  s.disabled.pop();
  assert.ok(R.resolve(s, 3, 8, 2));
  assert.equal(R.piece(s, 1).y, 9);
});

test("После Размена последней своей фигуры на тайле Разлёт остаётся доступен", () => {
  const s = position();
  Object.assign(R.piece(s, 4), { x: 1, y: 10, frozen: true });
  s.pieces.push({ id: 6, owner: 0, kind: "pawn", x: 1, y: 10, dir: 0, frozen: true });
  assert.equal(R.playableClashes(s).length, 2);
  assert.ok(R.resolve(s, 1, 10));
  assert.equal(s.phase, "clashes");
  assert.ok(R.resolve(s, 3, 8, 1));
});

for (const type of ["blast", "resonance"]) {
  test(type + " доступен без своей фигуры на тайле", () => {
    const s = position();
    if (type === "blast") s.pieces.push({ ...s.pieces[1], id: 6 });
    else s.pieces[1].owner = 1;
    assert.ok(R.resolve(s, 3, 8));
  });
}

for (const [kind, x] of [["king", 1], ["rook", 7]]) {
  test("Свободный выход с " + R.coordinate(x, 0) + " при вылете пешки за край", () => {
    const s = position();
    s.active = 0;
    s.cataclysm.launches = 17;
    s.board[0][0] = ".";
    if (kind === "rook") s.pieces.push({ id: 6, owner: 0, kind: "king", x: 1, y: 11 });
    Object.assign(R.piece(s, 1), { kind, x, y: 0 });
    Object.assign(R.piece(s, 2), { x, y: 0 });
    assert.ok(R.resolve(s, x, 0, 2));
    assert.equal(R.piece(s, 2), undefined);
    assert.equal(R.piece(s, 1).y, 1);
    assert.equal(R.piece(s, 1).frozen, false);
    assert.equal(s.cataclysm.launches, 17);
    assert.equal(s.turn, 2);
  });
}

test("Пешка первой в паре может вылететь за правый край", () => {
  const s = position();
  s.active = 0;
  Object.assign(R.piece(s, 1), { x: 7, y: 2 });
  Object.assign(R.piece(s, 2), { x: 7, y: 2 });
  s.pieces.reverse();
  assert.ok(R.resolve(s, 7, 2, 1));
  assert.equal(R.piece(s, 2), undefined);
  assert.equal(R.piece(s, 1).x, 6);
});

test("Соперник может вытолкнуть последнего короля с B1 без своей фигуры на тайле", () => {
  const s = position();
  for (const id of [1, 2]) Object.assign(R.piece(s, id), { x: 1, y: 0 });
  s.cataclysm.launches = 17;
  assert.ok(R.resolve(s, 1, 0, 0));
  assert.equal(R.piece(s, 1), undefined);
  assert.equal(R.piece(s, 2).y, 1);
  assert.equal(s.cataclysm.launches, 8);
  assert.equal(s.phase, "end");
  assert.equal(s.winner, 1);
});

test("После Разлёта с H1 чужая ладья вылетает, пешка ждёт на G1 до этапа пешек", () => {
  const s = position();
  s.pieces.push({ id: 6, owner: 0, kind: "king", x: 1, y: 11 });
  Object.assign(R.piece(s, 1), { kind: "rook", x: 7, y: 0 });
  Object.assign(R.piece(s, 2), { x: 7, y: 0, dir: 2 });
  s.pieces.reverse();
  s.cataclysm.launches = 30;
  assert.ok(R.resolve(s, 7, 0, 3));
  assert.equal(R.piece(s, 1), undefined);
  assert.equal(R.piece(s, 2).x, 6);
  assert.equal(R.piece(s, 2).y, 0);
  assert.equal(R.piece(s, 2).frozen, false);
  assert.equal(s.cataclysm.launches, 15);
  assert.equal(s.turn, 2);
});

test("0.29 · Пешка не смотрит на уцелевшую фигуру своей пары при любом порядке объектов", () => {
  for (const kind of ["king", "rook"]) for (const reversed of [false, true]) {
    const s = position();
    delete s.freeClashes;
    s.splitAvoidPartner = true;
    const figure = R.piece(s, 1);
    figure.kind = kind;
    if (reversed) s.pieces.reverse();
    const options = () => R.splitOptions(s, R.clashes(s)[0]).map(o => o.dir);
    s.board[7][3] = "G";
    const archive = { ...s };
    delete archive.splitAvoidPartner;
    assert.deepEqual(R.splitOptions(archive, R.clashes(archive)[0]).map(o => o.dir), [0, 1, 2, 3]);
    const before = structuredClone(s);
    assert.deepEqual(options(), reversed ? [0, 1, 3] : [1, 2, 3]);
    assert.equal(R.resolve(s, 3, 8, reversed ? 2 : 0), false);
    assert.deepEqual(s, before);
  }
});

test("Другие объекты, пропасть и вылет за край не мешают Разлёту", () => {
  const s = position();
  const options = () => R.splitOptions(s, R.clashes(s)[0]).map(o => o.dir);
  // The pawn faces a different rook on C7 after landing on C9.
  s.board[8][4] = "G";
  s.pieces.push({ id: 7, owner: 1, kind: "rook", x: 2, y: 6 });
  assert.ok(options().includes(1));
  s.pieces[1].dir = 1;
  assert.ok(options().includes(1));
  s.pieces[1].dir = 0;
  s.board[7][3] = ".";
  s.pieces.push({ id: 6, owner: 0, kind: "rook", x: 3, y: 6 });
  assert.equal(options().length, 4);
  for (const p of s.pieces.slice(0, 2)) Object.assign(p, { x: 1, y: 0 });
  assert.equal(options().length, 4);
  assert.ok(R.resolve(s, 1, 0, 0));
  assert.equal(s.winner, 1);
});

test("Варианты Разлёта двух пешек совпадают для всех комбинаций направлений", () => {
  const s = position();
  const [a, b] = s.pieces;
  a.kind = "pawn";
  for (a.dir = 0; a.dir < 4; a.dir++) for (b.dir = 0; b.dir < 4; b.dir++) {
    const clash = R.clashes(s)[0];
    const options = R.splitOptions(s, clash);
    assert.deepEqual(options.map(o => o.dir), [0, 1, 2, 3]);
    assert.deepEqual(options.map(o => o.a), [[3, 7], [4, 8], [3, 9], [2, 8]]);
    assert.equal(R.resolve(s, 3, 8, 4), false);
    for (const option of options) {
      assert.deepEqual(option.b, options[(option.dir + 2) % 4].a);
      const next = structuredClone(s);
      assert.ok(R.resolve(next, 3, 8, option.dir));
      for (const [p, cell] of [[a, option.a], [b, option.b]]) {
        const moved = R.piece(next, p.id);
        assert.deepEqual([moved.x, moved.y, moved.dir], [...cell, p.dir]);
      }
    }
  }
});
