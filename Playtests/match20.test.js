const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const R = require("../game-rules");
const { trap, turns } = require("./tactics");

const html = fs.readFileSync(__dirname + "/Replays/ChessGame-20.html", "utf8");
const { draft, moves } = JSON.parse(html.match(/^const game=(.*);$/m)[1]);

function play(s, actions) {
  for (const [fn, ...args] of actions) assert.ok(R[fn](s, ...args), JSON.stringify([fn, ...args]));
}

function after(n) {
  const s = R.create(["bridge"], "passes");
  delete s.ownDraft;
  s.splitRequiresFigure = true;
  s.legacyManeuver = true;
  s.legacyClashes = true;
  delete s.splitAvoidPartner;
  delete s.kingFirstLaunch;
  delete s.sharedClones;
  play(s, draft);
  for (const m of moves.slice(0, n)) {
    assert.equal(s.turn, m.turn);
    assert.equal(s.active, m.active);
    play(s, m.actions);
  }
  return s;
}

test("20 · пешка C9 оставляет чёрным запуск с F2, белые выигрывают на A1", () => {
  const s = after(1);
  assert.equal(s.cataclysm.launches, 1);
  play(s, moves[1].actions.slice(0, 3));
  assert.ok(!R.launchOptions(s, 1).includes(2));
  assert.ok(R.launchOptions(s, 2).includes(2));
  assert.equal(after(2).cataclysm.launches, 3);
  const end = after(9);
  assert.equal(end.winner, 0);
  assert.equal(end.turn, 9);
  assert.match(end.log.at(-2), /Размен на A1/);
});

test("20 · после хода 7 все выходы с C2 проигрывают", () => {
  const result = trap(after(7), 2000000);
  assert.equal(result.forced, true);
  assert.deepEqual(result.cells.sort(), ["A1", "B1", "C3"]);
  assert.equal(result.checked, 268);
});

for (const [cell, dir, eighth] of [
  ["D3", 3, [["startsMove",2], ["moveTo",1,5,2], ["moveTo",2,6,0], ["launch",2,3], ["endPawns"], ["resolve",5,2,0]]],
  ["F3", 1, [["startsMove",2], ["moveTo",1,5,1], ["resolve",5,1,0]]]
]) {
  test("20 · после Разлёта на " + cell + " и повторения хода 7 можно пережить ход 9", () => {
    const s = after(5);
    play(s, [["startsMove",2], ["moveTo",1,4,2], ["moveTo",2,5,1], ["launch",2,2], ["endPawns"], ["resolve",4,2,dir]]);
    const king = R.piece(s, 1);
    assert.equal(R.coordinate(king.x, king.y), cell);
    play(s, moves[6].actions);
    play(s, eighth);
    assert.equal(s.turn, 9);
    const budget = { left: 300000 };
    let checked = 0;
    for (const reply of turns(s, budget)) {
      assert.notEqual(reply.s.winner, 0);
      checked++;
    }
    assert.ok(!budget.cut && checked > 0);
  });
}
