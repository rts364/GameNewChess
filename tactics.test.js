const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const R = require("./game-rules.js");
const { analyze, forecast, trap, examine } = require("./Playtests/tactics.js");

// Read data, never execute the archived engine or the players' scripts.
const html = fs.readFileSync(__dirname + "/Playtests/Replays/ChessGame-04-06.html", "utf8");
const games = JSON.parse(html.split("const games=")[1].split(";\nconst el=")[0]);
function position(game, turn) {
  return structuredClone(games.find(g => g.n === game).frames.findLast(f => f.turn === turn - 1).s);
}
function play(s, line) {
  for (const actions of line) {
    const turn = s.turn;
    for (const [fn, ...args] of actions) {
      assert.equal(s.turn, turn);
      assert.ok(R[fn](s, ...args), fn);
    }
    assert.ok(s.phase === "end" || s.turn === turn + 1);
  }
  return s;
}

test("04 • Искра выбирает B12 и видит ловушку при клонировании", () => {
  const s = position(4, 27);
  const { options } = analyze(s, { width: 3 });
  assert.deepEqual(options[0].kings, ["B12"]);
  assert.match(options[0].move, /2 B12 B2 B12↑ B2↑/);
  assert.equal(options[0].line.length, 3);
  assert.equal(options.find(m => m.kings.includes("A12")).result, "loss");
  for (const m of options) play(structuredClone(s), m.line);
  assert.deepEqual(s, position(4, 27));
  const historical = examine(position(4, 28));
  assert.equal(historical.result, "loss");
  assert.equal(play(position(4, 28), historical.line).winner, 1);
});

test("05 • B11 и следующая пешка с D11 дают вынужденный взрыв", () => {
  const s = position(5, 34);
  const passive = forecast(s);
  assert.deepEqual(passive.find(p => p.from === "D11").at, ["B11", "B11", "×"]);
  assert.equal(passive.find(p => p.from === "B11").at[0], "×");
  const proof = trap(s);
  assert.equal(proof.forced, true);
  assert.deepEqual(proof.cells, ["B11"]);
  play(s, [proof.example[0]]);
  assert.ok(R.playableClashes(s).some(c => c.type === "blast" && R.coordinate(c.x, c.y) === "B11"));
  assert.equal(play(s, [proof.example[1]]).winner, 0);
});

test("06 • три возможные клетки и выигрыш в три полухода", () => {
  const s = position(6, 7);
  const m = analyze(s, { width: 1 }).options[0];
  assert.equal(m.result, "win");
  assert.equal(m.line.length, 3);
  assert.equal(play(s, m.line).winner, 0);
  assert.deepEqual(trap(position(6, 8)).cells.sort(), ["F5", "H4", "H6"]);
});

test("Ограниченный поиск не доказывает победу", () => {
  const s = position(6, 8);
  assert.equal(trap(s, 10).forced, null);
  assert.equal(examine(s, 10).result, "partial");
  assert.equal(trap(position(4, 27)).forced, false);
});
