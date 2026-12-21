const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const referee = require("./referee");

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chess-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (command, input) => referee(dir, command, input);
}

test("Партия 18 · снимки от расстановки до размена на B9", t => {
  const run = start(t);
  const html = fs.readFileSync(path.join(__dirname, "Replays/ChessGame-18.html"), "utf8");
  const { draft, moves } = JSON.parse(html.match(/^const game=(.*);$/m)[1]);
  let view = run("init", { draft });
  const images = new Set([view.image]);
  for (const move of moves) {
    assert.equal(view.turn, move.turn);
    assert.equal(view.side, move.active);
    if (view.turn === 11) {
      assert.match(view.position[0], /К D10/);
      assert.match(view.position[1], /↓ B8/);
    }
    view = run("play", { revision: view.revision, side: move.active, actions: move.actions });
    assert.equal(view.rejected, undefined);
    assert.equal(fs.readFileSync(view.image).toString("ascii", 1, 4), "PNG");
    images.add(view.image);
  }
  assert.equal(images.size, 13);
  assert.equal(view.phase, "end");
  assert.equal(view.winner, 1);
});

test("Снимок обновляется после принятой части хода и защищён от устаревшего ввода", t => {
  const run = start(t);
  const initial = run("init");
  assert.throws(() => run("init"));
  const input = { revision: 0, side: 0, actions: [["startsMove", 3], ["moveTo", 3, 3, 10], ["endPawns"]] };
  const current = run("play", input);
  assert.deepEqual(current.rejected, ["endPawns"]);
  assert.match(current.position[0], /К D11/);
  assert.notDeepEqual(fs.readFileSync(initial.image), fs.readFileSync(current.image));
  assert.throws(() => run("play", input));
  assert.throws(() => run("play", { ...input, side: 1, revision: 1 }));
  assert.equal(run("status").image, current.image);
});
