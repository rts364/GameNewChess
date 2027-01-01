const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const referee = require("./referee");
const R = require("../game-rules");

function game18() {
  const s = R.create(undefined, "original");
  delete s.singleOpeningLaunch;
  delete s.ownDraft;
  s.splitRequiresFigure = true;
  s.legacyManeuver = true;
  s.legacyClashes = true;
  delete s.splitAvoidPartner;
  delete s.kingFirstLaunch;
  return s;
}

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chess-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (command, input) => referee(dir, command, input);
}

test("Партия 18 · снимки от расстановки до размена на B9", t => {
  const run = start(t);
  const html = fs.readFileSync(path.join(__dirname, "Replays/ChessGame-18.html"), "utf8");
  const { draft, moves } = JSON.parse(html.match(/^const game=(.*);$/m)[1]);
  const legacy = game18();
  t.mock.method(R, "create", () => legacy);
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
  const input = { revision: 0, side: 0, actions: [["startsMove", 2], ["moveTo", 1, 2, 9], ["endPawns"]] };
  const current = run("play", input);
  assert.deepEqual(current.rejected, ["endPawns"]);
  assert.match(current.position[0], /К C10/);
  assert.notDeepEqual(fs.readFileSync(initial.image), fs.readFileSync(current.image));
  assert.throws(() => run("play", input));
  assert.throws(() => run("play", { ...input, side: 1, revision: 1 }));
  assert.equal(run("status").image, current.image);
});

test("Просмотр плана показывает маршрут и запуск, сохраняя исходную партию", t => {
  const run = start(t);
  const initial = run("init");
  assert.equal(initial.field, "forks");
  assert.deepEqual(initial.info.routes[2], ["C11→C10", "C11→D11", "B12→A12"]);
  const plan = { side: 0, revision: 0, actions: [["startsMove",2], ["moveTo",1,2,9], ["moveTo",2,5,9]] };
  const draft = run("preview", plan);
  assert.equal(draft.preview, true);
  assert.equal(draft.phase, "launch");
  assert.deepEqual(draft.info.launch, [[1, [0,1,2,3]], [2, []]]);
  assert.notEqual(initial.image, draft.image);
  assert.deepEqual(run("status"), initial);
  const committed = run("play", plan);
  assert.equal(committed.revision, 1);
  assert.deepEqual(committed.position, draft.position);
  assert.deepEqual(committed.events, draft.events);
  const launched = run("play", { side: 0, revision: 1, actions: [["launch",1,0], ["launch",2,0]] });
  assert.deepEqual(launched.rejected, ["launch",2,0]);
  assert.deepEqual(launched.info.maneuver, [5]);
  const next = run("play", { side: 0, revision: launched.revision, actions: [["endPawns"]] });
  assert.equal(next.turn, 2);
  assert.equal(next.side, 1);
  assert.equal(next.cataclysm.launches, 1);
});

test("Пешка B8 на ходу 12 партии 18 останавливается на B9 до второй клетки", () => {
  const boardInfo = require("./board-info");
  const s = game18();
  const html = fs.readFileSync(path.join(__dirname, "Replays/ChessGame-18.html"), "utf8");
  const { draft, moves } = JSON.parse(html.match(/^const game=(.*);$/m)[1]);
  for (const [fn,...args] of [...draft, ...moves.slice(0,11).flatMap(m => m.actions)])
    assert.ok(R[fn](s, ...args));
  const before = structuredClone(s);
  const info = boardInfo(s);
  assert.deepEqual(info.rays.find(ray => ray[1] === 14), [1,14,"свободна","B8→B9→B10","B9*"]);
  assert.deepEqual(s, before);
});
