const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./game-rules.js");

function position(disabled = []) {
  const s = R.create(disabled);
  s.phase = "choose";
  s.pieces = [
    { id: 1, kind: "king", owner: 0, x: 1, y: 11 },
    { id: 2, kind: "king", owner: 1, x: 4, y: 0 }
  ];
  s.nextId = 3;
  return s;
}

function finishMovement(s) {
  assert.ok(R.startsMove(s, 2));
  while (s.phase === "move") {
    const id = R.movingFigure(s).id;
    const [path] = R.moveRoutes(s, id).values();
    assert.ok(R.moveTo(s, id, ...path.at(-1)));
  }
}

test("30 запусков на двоих, включая вылет за край, требуют выбора после движения", () => {
  const s = position();
  s.phase = "launch";
  s.cataclysm.launches = 28;
  assert.ok(R.launch(s, 1, 2));
  assert.equal(s.cataclysm.launches, 29);
  assert.equal(R.cataclysmDue(s), false);
  finishMovement(s);
  assert.equal(s.active, 1);
  assert.ok(R.launch(s, 2, 0));
  assert.equal(s.phase, "choose");
  assert.equal(R.cataclysm(s, 0), false);
  finishMovement(s);
  assert.equal(s.phase, "cataclysm");
  assert.equal(R.endTurn(s), false);
  assert.deepEqual(R.cataclysmTargets(s), [0, 7]);
  const before = structuredClone(s);
  assert.equal(R.cataclysm(s, 3), false);
  assert.deepEqual(s, before);
  assert.ok(R.cataclysm(s, 7));
  assert.equal(s.cataclysm.launches, 0);
  assert.equal(s.turn, 3);
  assert.ok(s.board.every(row => row[7] === "."));
});

test("Размен двух ладей, включая клона, дважды уменьшает счётчик и не задерживает подкрепление", () => {
  const s = position();
  s.phase = "clashes";
  for (const owner of [0, 1]) s.pieces.push({ id: s.nextId++, owner, kind: "rook",
    x: 3, y: 3, frozen: true, original: !!owner });
  s.cataclysm.launches = 31;
  s.pieces[0].original = true;
  Object.assign(s.pieces[0], {x: 1, y: 2});
  assert.ok(R.resolve(s, 3, 3));
  assert.equal(s.phase, "choose");
  assert.ok(R.startAt(s, 1, 0, 2));
  assert.equal(s.cataclysm.launches, 7);
  assert.equal(R.cataclysm(s, 0), false);
  assert.equal(s.phase, "reinforce");
  assert.ok(R.clone(s, 1, 1, 1));
  assert.equal(R.cataclysmDue(s), false);
});

test("Края сдвигаются, пешки остаются над пропастью, мост запрещён", () => {
  const s = position();
  s.phase = "cataclysm";
  s.cataclysm.launches = 33;
  s.pieces.push({id:3, kind:"rook", owner:0, x:0, y:4, frozen:true},
    {id:4, kind:"pawn", owner:0, x:0, y:4, dir:0, frozen:true});
  assert.ok(R.cataclysm(s, 0));
  assert.equal(R.piece(s, 3), undefined);
  assert.equal(R.piece(s, 4).frozen, false);
  assert.equal(s.cataclysm.launches, 1);
  assert.equal(R.cataclysmDue(s), false);
  s.cataclysm.launches = 29;
  assert.ok(R.launch(s, 2, 0));
  finishMovement(s);
  assert.deepEqual(R.cataclysmTargets(s), [1, 7]);
  assert.ok(R.cataclysm(s, 7));
  assert.equal(R.piece(s, 4).y, 2);
  assert.ok(R.launch(s, 1, 2));
  assert.equal(R.build(s, 4), false);
  assert.deepEqual([s.cataclysm.left, s.cataclysm.right], [1, 6]);
});

test("Обрушение проверяет гибель последних королей одновременно", () => {
  for (const both of [true, false]) {
    const s = position();
    s.phase = "cataclysm";
    s.cataclysm.launches = 30;
    s.pieces[1].x = 7;
    if (both) s.pieces[0].x = 7;
    assert.ok(R.cataclysm(s, 7));
    assert.equal(s.phase, "end");
    assert.equal(s.winner, both ? "draw" : 0);
  }
});

test("Гибель пешек не вызывает катаклизм, отключённая карта пропускается", () => {
  for (const kind of ["pawn", "rook"]) {
    const s = position(kind === "rook" ? ["cataclysm"] : []);
    s.phase = "clashes";
    s.cataclysm.launches = 17;
    for (const owner of [0, 1]) s.pieces.push({id:s.nextId++, owner, kind, x:3, y:3, frozen:true});
    assert.ok(R.resolve(s, 3, 3));
    assert.equal(s.cataclysm.launches, 17);
    finishMovement(s);
    assert.equal(s.turn, 2);
    assert.equal(R.cataclysmDue(s), false);
  }
});

test("Обязательный выбор доступен и без свободных фигур, бот видит победу", () => {
  const { analyze } = require("./Playtests/tactics.js");
  const s = position();
  s.pieces[0].frozen = true;
  s.pieces[1].x = 7;
  s.cataclysm.launches = 30;
  finishMovement(s);
  assert.deepEqual(R.cataclysmTargets(s), [0, 7]);
  const best = analyze(s, {width: 2, limit: 100}).options[0];
  assert.deepEqual(best.line[0], [["cataclysm", 7]]);
  assert.ok(R.cataclysm(s, 0));
  assert.equal(s.cataclysm.launches, 0);
});

test("Падение короля при Разлёте отменяет катаклизм даже после 30-го запуска", () => {
  const s = position();
  s.phase = "clashes";
  s.cataclysm.launches = 30;
  s.pieces.push(
    { id: s.nextId++, owner: 0, kind: "king", x: 3, y: 8, frozen: true },
    { id: s.nextId++, owner: 0, kind: "pawn", x: 3, y: 8, dir: 0, frozen: true }
  );
  assert.ok(R.resolve(s, 3, 8, 1));
  assert.equal(R.piece(s, 3), undefined);
  assert.equal(s.cataclysm.launches, 15);
  finishMovement(s);
  assert.equal(s.turn, 2);
  assert.equal(R.cataclysmDue(s), false);
});
