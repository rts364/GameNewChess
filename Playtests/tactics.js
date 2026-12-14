// Analysis for playtests. All transitions use the same rules as the browser.
const R = require("../game-rules.js");
const cell = p => R.coordinate(p.x, p.y);
const kings = (s, side) => R.figures(s, side).filter(p => p.kind === "king");
const copy = s => structuredClone({ ...s, log: [] });

function replay(start, actions) {
  const s = copy(start);
  for (const [fn, ...args] of actions) {
    if (!R[fn](s, ...args)) throw Error(JSON.stringify([fn, ...args]));
  }
  return s;
}

function forecast(s) {
  const future = [1, 2, 3].map(n => R.forecastPawns(s, n));
  return s.pieces.filter(p => p.kind === "pawn").map(p => ({
    side: p.owner, id: p.id, from: cell(p),
    at: future.map(t => {
      const q = R.piece(t, p.id);
      return q ? cell(q) + (q.frozen ? "!" : "") : "×";
    })
  }));
}

function* choices(s) {
  switch (s.phase) {
    case "pawns":
      yield ["endPawns"];
      for (const p of R.buildTargets(s)) yield ["build", p.id];
      for (const p of R.maneuverTargets(s))
        for (const d of R.maneuverDirections(s)) yield ["maneuver", [p.id], d];
      break;
    case "clashes":
      for (const c of R.playableClashes(s)) {
        const dirs = c.type === "split" ? R.splitOptions(s, c).map(o => o.dir) : [0];
        for (const d of dirs) yield ["resolve", c.x, c.y, d];
      }
      yield ["endClashes"];
      break;
    case "choose":
      for (const d of R.distances) yield ["startsMove", d];
      break;
    case "move": {
      const p = R.movingFigure(s);
      // Different paths to the same endpoint have identical consequences.
      for (const path of R.moveRoutes(s, p.id).values())
        yield ["moveTo", p.id, ...path.at(-1)];
      break;
    }
    case "launch":
      for (const p of R.figures(s, s.active))
        for (const d of R.launchOptions(s, p.id)) yield ["launch", p.id, d];
      break;
    case "reinforce":
      for (const id of s.clones)
        for (const xy of R.cloneTargets(s, id)) yield ["clone", id, ...xy];
      yield ["endTurn"];
      break;
    default: throw Error("Нужна позиция после расстановки, фаза " + s.phase);
  }
}

// A repeated position cannot add a new continuation. Keep piece order because
// it matters for split and launch. The budget counts intermediate actions too.
function* turns(start, budget, clashesOnly = false) {
  const seen = new Set();
  function* walk(s, actions) {
    if (s.phase === "end" || s.turn !== start.turn) {
      yield { s, actions };
      return;
    }
    if (clashesOnly && !["pawns", "clashes"].includes(s.phase)) return;
    const key = JSON.stringify({ ...s, log: [], turnedPawns: [...s.turnedPawns].sort() });
    if (seen.has(key)) return;
    seen.add(key);
    for (const a of choices(s)) {
      // A winning witness may always skip the optional pawn actions.
      if (clashesOnly && !["endPawns", "resolve"].includes(a[0])) continue;
      if (budget.left <= 0) { budget.cut = true; return; }
      budget.left--;
      const next = replay(s, [a]);
      yield* walk(next, [...actions, a]);
      if (budget.cut) return;
    }
  }
  yield* walk(start, []);
}

function finish(s, budget) {
  if (s.phase === "end" || !R.playableClashes(s).length) return null;
  for (const move of turns(s, budget, true))
    if (move.s.winner === s.active) return move;
  return null;
}

// Universal check: does every move lose by the next clash phase?
function trap(s, limit = 50000) {
  const budget = { left: limit }, destinations = new Set();
  let checked = 0, example;
  for (const m of turns(s, budget)) {
    const reply = finish(m.s, budget);
    if (budget.cut) break;
    checked++;
    for (const k of kings(m.s, s.active)) destinations.add(cell(k));
    if (m.s.winner !== 1 - s.active && !reply)
      return { forced: false, checked, escape: m.actions };
    example ??= [m.actions, reply?.actions ?? []];
  }
  return { forced: budget.cut || !checked ? null : true, checked, cells: [...destinations], example };
}

const win = 100000;
function score(s, side) {
  if (s.phase === "end") return s.winner === "draw" ? 0 : s.winner === side ? win : -win;
  function value(owner) {
    let v = R.pawns(s, owner).length;
    for (const p of R.figures(s, owner)) {
      if (p.kind === "rook") { v += p.frozen ? 15 : 45; continue; }
      const exits = R.directions.filter(([dx, dy]) => {
        const x = p.x + dx, y = p.y + dy;
        return R.land(s, x, y) && !R.at(s, x, y).some(q => q.owner !== owner);
      }).length;
      v += 180 + exits * 6 - (exits < 2 ? 80 : 0) - (p.frozen ? 90 : 0);
    }
    return v;
  }
  return value(side) - value(1 - side);
}

// Score projected collisions only as a heuristic. A real opponent can turn
// a pawn, move a target or resolve a clash before the predicted march.
function projected(s, side) {
  let value = score(s, side);
  if (s.phase === "end") return value;
  const seen = new Set();
  for (const n of [1, 2, 3]) {
    const future = R.forecastPawns(s, n);
    for (const c of R.playableClashes(future)) {
      if (c.type === "split") continue;
      for (const p of c.group) {
        if (p.kind === "pawn" || seen.has(p.id)) continue;
        seen.add(p.id);
        const weight = p.kind === "king" ? 14 : 5;
        value += (p.owner === side ? -1 : 1) * weight * (4 - n);
      }
    }
  }
  return value;
}

// Keep alternatives with different king destinations before comparing launches.
function candidates(s, limit, width) {
  const budget = { left: limit }, best = new Map(), pool = [];
  for (const m of turns(s, budget)) {
    m.value = score(m.s, s.active);
    const key = kings(m.s, s.active).map(cell).join();
    if (!best.has(key) || best.get(key).value < m.value) best.set(key, m);
    pool.push(m);
    if (m.s.winner === s.active) break;
  }
  const rank = (a, b) => b.value - a.value;
  return [...new Set([...Array.from(best.values()).sort(rank), ...pool.sort(rank)])].slice(0, width);
}

// For a chosen move, try every opposing reply within budget. A win is
// certified only with a legal winning continuation for every reply.
function examine(state, limit = 20000) {
  const side = 1 - state.active, budget = { left: limit };
  let checked = 0, worst = Infinity, line, allWon = true;
  for (const reply of turns(state, budget)) {
    const mate = finish(reply.s, budget);
    if (budget.cut) break;
    checked++;
    const value = mate ? win : score(reply.s, side);
    if (value !== win) allWon = false;
    if (value < worst) {
      worst = value;
      line = { reply, mate };
    }
    if (value === -win) return { result: "loss", checked, value, line: [reply.actions] };
  }
  const complete = !budget.cut && checked > 0;
  if (!line) return { result: "partial", checked, value: -win + 1, line: [] };
  const { reply, mate } = line;
  const path = [reply.actions];
  if (mate) path.push(mate.actions);
  if (complete && allWon) return { result: "win", checked, value: win, line: path };
  if (!mate && reply.s.phase !== "end") {
    const danger = trap(reply.s, limit);
    if (danger.forced) return { result: "loss", checked, value: -win, line: [...path, ...danger.example] };
    const next = candidates(reply.s, 400, 6);
    if (danger.escape) next.push({ actions: danger.escape, s: replay(reply.s, danger.escape) });
    let best;
    for (const m of next) {
      if (m.s.winner === 1 - side || finish(m.s, { left: 500 })) continue;
      m.value = projected(m.s, side);
      if (!best || m.value > best.value) best = m;
    }
    if (best) {
      path.push(best.actions);
      worst = (worst + best.value) / 2;
    } else if (next.length) {
      path.push(next[0].actions);
      worst = -win + 1;
    }
  }
  // An incomplete run with only winning samples is still a static estimate.
  if (!complete && allWon) worst = projected(state, side);
  return { result: complete ? "estimate" : "partial", checked,
    value: Math.min(worst, win - 1), line: path };
}

function notation(start, actions) {
  let s = start;
  const labels = [];
  for (const a of actions) {
    const [fn, id, x, y] = a;
    if (fn === "startsMove") labels.push(String(id));
    if (fn === "moveTo" || fn === "clone") labels.push(R.coordinate(x, y));
    if (fn === "launch") labels.push(cell(R.piece(s, id)) + "↑→↓←"[x]);
    if (fn === "maneuver") labels.push("↻↺"[Number(x < 0)] + cell(R.piece(s, id[0])));
    if (fn === "build") labels.push("Мост " + cell(R.piece(s, id)));
    if (fn === "resolve") {
      const c = R.playableClashes(s).find(p => p.x === id && p.y === x);
      const split = R.splitOptions(s, c).find(o => o.dir === y);
      labels.push("×" + cell(c) + (split ? "→" + R.coordinate(...split.a) : ""));
    }
    s = replay(s, [a]);
  }
  return labels.join(" ");
}

function analyze(s, { width = 6, limit = 20000, root = 3500 } = {}) {
  const immediate = finish(s, { left: limit });
  const selected = immediate ? [immediate] : candidates(s, root, width);
  const options = selected.map(m => {
    const t = m.s;
    const check = t.phase === "end"
      ? { result: t.winner === s.active ? "win" : t.winner === "draw" ? "draw" : "loss",
          value: score(t, s.active), checked: 0, line: [] }
      : examine(t, limit);
    return { move: notation(s, m.actions), ...check, kings: kings(t, s.active).map(cell), line: [m.actions, ...check.line] };
  });
  options.sort((a, b) => b.value - a.value);
  let position = s;
  const variation = (options[0]?.line ?? []).map(actions => {
    const turn = position.turn;
    position = replay(position, actions);
    return { turn, events: position.log };
  });
  return { forecast: forecast(s), options, variation };
}

module.exports = { analyze, forecast, trap, examine };
if (require.main === module) {
  const data = JSON.parse(require("node:fs").readFileSync(process.argv[2] || 0, "utf8"));
  const s = data.s ?? data;
  const limit = Number(process.argv[4] ?? 50000);
  if (!Number.isSafeInteger(limit) || limit < 1) throw Error("Нужен положительный целый лимит");
  if (s.phase === "end" || s.phase === "draft") throw Error("Нужна текущая позиция во время партии");
  const mode = process.argv[3] ?? "analyze";
  const result = mode === "trap" ? trap(s, limit) : mode === "forecast" ? forecast(s)
    : analyze(s, process.argv[4] ? { limit } : {});
  console.log(JSON.stringify(result));
}
