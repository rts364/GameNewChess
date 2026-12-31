const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const R = require("./game-rules.js");
const { analyze, forecast, trap, examine } = require("./Playtests/tactics.js");

// Read data, never execute the archived engine or the players' scripts.
const html = fs.readFileSync(__dirname + "/Playtests/Replays/ChessGame-04-06.html", "utf8");
const games = JSON.parse(html.split("const games=")[1].split(";\nconst el=")[0]);
function position(game, turn) {
  return { ...structuredClone(games.find(g => g.n === game).frames.findLast(f => f.turn === turn - 1).s), legacyClashes: true, legacyPawnPaths: true };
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
  // Only B12↑ is needed to contest B11. The rook can aim elsewhere.
  assert.match(options[0].move, /2 B12 B2 .*B12↑/);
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

const rematch = JSON.parse(fs.readFileSync(__dirname + "/Playtests/Replays/ChessGame-07.html", "utf8")
  .split("const games=")[1].split(";\nconst el=")[0])[0];
function rematchPosition(turn) {
  return { ...structuredClone(rematch.frames.findLast(f => f.turn === turn - 1).s), legacyClashes: true, legacyPawnPaths: true };
}

test("07 • при выходе на H1 Искра сравнивает четыре запуска и сохраняет пешку", () => {
  const s = structuredClone(rematch.frames.find(f => f.turn === 12 && f.s.phase === "launch").s);
  const { options } = analyze(s, { width: 2, limit: 500 });
  assert.equal(new Set(options.map(o => o.move)).size, 4);
  assert.match(options[0].move, /^H1[←↓]$/);
  const t = play(s, [options[0].line[0]]);
  assert.ok(R.piece(R.forecastPawns(t, 1), t.nextId - 1));
});

test("Боковая атака с D7 на F7 доступна обоим цветам даже при узком поиске", () => {
  for (const side of [0, 1]) {
    const s = R.create(undefined, "original");
    s.figuresFirst = false; // Position from version 0.7
    s.active = side;
    s.phase = "launch";
    s.pieces = [
      { id: 1, owner: side, kind: "king", x: 3, y: 6 },
      { id: 2, owner: 1 - side, kind: "king", x: 5, y: 6 }
    ];
    s.nextId = 3;
    const { options } = analyze(s, { width: 1, limit: 100 });
    assert.equal(options[0].move, "D7→");
    assert.equal(options.length, 3);
  }
});

test("07 • после изменения запусков сохраняется выигрыш жертвой клона", () => {
  const s = rematchPosition(22);
  const { options } = analyze(s, { width: 5, root: 2500, limit: 10000 });
  assert.equal(options[0].result, "win");
  assert.match(options[0].move, /F11/);
  assert.equal(play(s, options[0].line).winner, 1);
});

const { choose, settings } = require("./Playtests/selfplay.js");
const { kingThreat } = require("./Playtests/tactics.js");
const automatic = JSON.parse(fs.readFileSync(__dirname + "/Playtests/Replays/ChessGame-08.html", "utf8")
  .split("const games=")[1].split(";\nconst el=")[0])[0];
function autoPosition(turn) {
  return { ...structuredClone(automatic.frames.findLast(f => f.turn === turn - 1).s), legacyClashes: true, legacyPawnPaths: true };
}

test("07 и 08 • проверка находит жертву клона и ладьи даже при малом основном лимите", () => {
  for (const s of [rematchPosition(22), autoPosition(22)]) {
    const before = structuredClone(s);
    const threat = examine(s, 1, settings.guard);
    assert.deepEqual(s, before);
    assert.equal(threat.result, "loss");
    assert.equal(threat.defense, "loss");
    assert.equal(play(s, threat.line).winner, 1);
  }
});

test("08 • автобот отклоняет F10 даже под штрафом за повторение защиты", () => {
  const s = autoPosition(21);
  const seen = new Map([["0×D9 ×H11 ×F10 3 F9 B11 F9→ B11→", 20000]]);
  const move = choose(s, seen);
  assert.notEqual(move.result, "loss");
  assert.notEqual(move.defense, "partial");
  assert.ok(!move.kings.includes("F10"));
  play(s, [move.line[0]]);
  assert.notEqual(kingThreat(s).status, "loss");
});

test("Слишком короткий поиск контакта возвращает неопределённость", () => {
  assert.equal(kingThreat(autoPosition(22), 1).status, "partial");
});

test("Взрыв обоих последних королей даёт ничью и не доказывает поражение", () => {
  const s = R.create(undefined, "original");
  s.figuresFirst = false; // Position from version 0.7
  s.phase = "choose";
  s.nextId = 4;
  s.pieces = [
    { id: 1, kind: "king", owner: 0, x: 4, y: 1 },
    { id: 2, kind: "king", owner: 1, x: 4, y: 3 },
    { id: 3, kind: "pawn", owner: 1, x: 4, y: 3, dir: 0, carrier: 2 }
  ];
  assert.equal(kingThreat(s).status, "checked");
  play(s, [[["startsMove", 2], ["moveTo", 1, 4, 3]]]);
  assert.equal(R.playableClashes(s)[0].type, "blast");
  assert.ok(R.resolve(s, 4, 3, 0));
  assert.equal(s.winner, "draw");
});

test("После попадания пешки в короля Размен доступен без повторного движения", () => {
  const s = R.create(undefined, "original");
  s.phase = "launch";
  s.nextId = 3;
  s.pieces = [
    { id: 1, owner: 0, kind: "king", x: 3, y: 6 },
    { id: 2, owner: 1, kind: "king", x: 5, y: 6 }
  ];
  const [best] = analyze(s, { width: 1, limit: 100 }).options;
  assert.equal(best.result, "win");
  assert.deepEqual(best.line[0].map(a => a[0]), ["launch", "resolve"]);
  assert.equal(play(s, best.line).winner, 0);
});
