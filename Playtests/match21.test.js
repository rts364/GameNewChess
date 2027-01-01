const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const R = require("../game-rules");
const { trap } = require("./tactics");

const html = fs.readFileSync(__dirname + "/Replays/ChessGame-21.html", "utf8");
const { draft, moves } = JSON.parse(html.match(/^const game=(.*);$/m)[1]);

function play(s, actions) {
  for (const [fn, ...args] of actions) assert.ok(R[fn](s, ...args), JSON.stringify([fn, ...args]));
}

function after(n) {
  const s = R.create(["bridge"], "plain");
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

test("21 · на Равнине после запуска с C7 оба выхода с B5 проигрывают", () => {
  const s = after(18);
  const result = trap(s, 2000000);
  assert.equal(result.forced, true);
  assert.equal(result.checked, 626);
  assert.deepEqual(result.cells.sort(), ["A5", "C5"]);
  play(s, moves[18].actions);
  assert.ok(s.log.some(e => e.includes("Взрыв на A5")));
  const [king] = R.at(s, 2, 4);
  assert.equal(king.id, 3);
  assert.equal(king.frozen, false);
  assert.equal(R.at(s, 2, 6)[0].original, false);
  play(s, moves[19].actions);
  assert.match(s.log.at(-2), /Размен на C5/);
  assert.equal(s.winner, 1);
  assert.equal(s.turn, 20);
});

test("21 · без Разлёта на A4 король может пройти через A5 на A6", () => {
  const s = after(16);
  assert.deepEqual(moves[16].actions.at(-1), ["resolve", 0, 3, 0]);
  play(s, [...moves[16].actions.slice(0, -1), ["endClashes"]]);
  play(s, moves[17].actions);
  play(s, [["startsMove", 2], ["moveTo", 3, 0, 5], ["resolve", 0, 5, 0],
    ["resolve", 0, 3, 0], ["resolve", 0, 4, 0]]);
  assert.equal(s.turn, 20);
  assert.deepEqual(R.figures(s, 0).map(p => R.coordinate(p.x, p.y)), ["A4", "A3"]);
});

test("21 · с общим резервом белые уже не могут получить вторую ладью", () => {
  const s = after(18);
  s.sharedClones = true;
  assert.equal(R.cloneOwner(s, "rook"), 1);
  const result = trap(s, 2000000);
  assert.equal(result.forced, true);
  assert.equal(result.checked, 124);
  assert.deepEqual(result.cells.sort(), ["A5", "C5"]);
});
