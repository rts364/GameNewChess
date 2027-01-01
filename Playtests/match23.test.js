const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const R = require("../game-rules");
const { turns } = require("./tactics");

const html = fs.readFileSync(__dirname + "/Replays/ChessGame-23.html", "utf8");
const read = name => JSON.parse(html.match(new RegExp("^const " + name + "=(.*);$", "m"))[1]);
const { draft, moves } = read("game");

function play(s, actions) {
  for (const [fn, ...args] of actions) {
    if (!R[fn](s, ...args)) assert.fail(JSON.stringify([s.turn, fn, ...args]));
  }
  return s;
}

function after(n) {
  const s = play(R.create(["bridge"], "forks"), draft);
  delete s.splitAvoidPartner; // Правила 0.27
  delete s.kingFirstLaunch;
  for (const m of moves.slice(0, n)) {
    assert.equal(s.turn, m.turn);
    assert.equal(s.active, m.active);
    play(s, m.actions);
  }
  return s;
}

test("23 · размен на C2 оставляет F10 сопернику и предотвращает взрыв", () => {
  const s = after(10);
  assert.deepEqual(R.at(s, 2, 1), []);
  assert.equal(R.at(s, 5, 9).length, 2);
  assert.equal(s.turn, 11);
  const alt = play(after(9), read("alt10"));
  assert.equal(R.at(alt, 2, 1).length, 2);
  const shot = read("alt11");
  play(alt, shot.slice(0, -1));
  const blast = R.playableClashes(alt).find(c => c.type === "blast");
  assert.equal(R.coordinate(blast.x, blast.y), "C2");
  const victims = R.clashVictims(alt, blast);
  assert.equal(victims.length, 8);
  assert.deepEqual(victims.filter(p => p.kind !== "pawn").map(p => R.coordinate(p.x,p.y)), ["E2","C7","C12"]);
  play(alt, shot.slice(-1));
  assert.equal(alt.winner, 0);
});

test("23 · после хода 12 оба выхода с H9 проигрывают, а замороженного короля можно вытолкнуть", () => {
  const final = after(14);
  assert.equal(final.winner, 1);
  assert.equal(final.cataclysm.launches, 12);
  assert.equal(R.at(final, 7, 7).length, 2);

  const budget = { left: 100000 };
  const cells = {};
  // Use the two fixed paths from the game without recalculating moveRoutes for every reply.
  const reply = [["startsMove",3], ["moveFigure",3,5,7], ["moveFigure",3,5,8], ["moveFigure",3,5,9],
    ["moveFigure",4,2,9], ["moveFigure",4,2,10], ["moveFigure",4,2,11], ...moves[13].actions.slice(3,-1)];
  for (const {s} of turns(after(12), budget)) {
    const k = R.piece(s, 1);
    const cell = k ? R.coordinate(k.x, k.y) : "out";
    cells[cell] = (cells[cell] || 0) + 1;
    if (s.phase !== "end") {
      play(s, reply);
      // The king is first in the H9 pair. East takes it off the board.
      play(s, [["resolve", k.x, k.y, 1]]);
    }
    assert.equal(s.winner, 1);
  }
  assert.ok(!budget.cut);
  assert.deepEqual(cells, { H8: 1662, H9: 9796, H10: 1662, G12: 11722, out: 15046 });
});

test("23 · запуск за край на ходу 11 сохраняет H9 при том же ответе чёрных", () => {
  const s = play(after(10), [...read("escape11"), ...moves[11].actions, ...read("escape13")]);
  const king = R.piece(s, 1);
  assert.equal(R.coordinate(king.x, king.y), "H9");
  assert.equal(king.frozen, false);
  const intercept = play(structuredClone(s), read("intercept"));
  assert.deepEqual(R.at(intercept, 5, 8).map(p => p.id), [3,25]);
  assert.deepEqual(R.launchOptions(intercept, 3), []);
  const budget = { left: 50000 };
  let checked = 0;
  for (const reply of turns(s, budget)) {
    assert.notEqual(reply.s.winner, 1);
    checked++;
  }
  assert.ok(!budget.cut);
  assert.equal(checked, 14155);
});
