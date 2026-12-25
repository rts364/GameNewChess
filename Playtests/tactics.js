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
      for (const p of R.figures(s, s.active)) {
        // Rotate the starting direction for tied scores and truncated searches.
        // Each side plays every other turn, so use the round number.
        const first = (Math.floor((s.turn - 1) / 2) + p.id) % 4;
        // Try the forward shot first when the pawn will march immediately.
        const forward = s.active ? 2 : 0;
        const order = R.immediateFlight(s) ? d => Number(d !== forward) : d => (d - first + 4) % 4;
        const dirs = R.launchOptions(s, p.id).sort((a, b) => order(a) - order(b));
        for (const d of dirs) yield ["launch", p.id, d];
      }
      break;
    case "cataclysm":
      for (const x of R.cataclysmTargets(s)) yield ["cataclysm", x];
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
function* turns(start, budget, generate = choices) {
  const seen = new Set();
  function* walk(s, actions) {
    if (s.phase === "end" || s.turn !== start.turn) {
      yield { s, actions };
      return;
    }
    if (generate === finishingActions && !R.immediateFlight(s) && !["pawns", "clashes"].includes(s.phase)) return;
    const key = JSON.stringify({ ...s, log: [], turnedPawns: [...s.turnedPawns].sort() });
    if (seen.has(key)) return;
    seen.add(key);
    for (const a of generate(s)) {
      if (budget.left <= 0) { budget.cut = true; return; }
      budget.left--;
      const next = replay(s, [a]);
      yield* walk(next, [...actions, a]);
      if (budget.cut) return;
    }
  }
  yield* walk(start, []);
}

function* finishingActions(s) {
  if (R.immediateFlight(s) && ["choose", "move", "cataclysm", "reinforce"].includes(s.phase)) {
    yield* choices(s);
    return;
  }
  for (const a of choices(s)) if (a[0] === "endPawns" || a[0] === "resolve" || a[0] === "launch") yield a;
}

function finish(s, budget) {
  if (s.phase === "end" || (!R.immediateFlight(s) && !R.playableClashes(s).length)) return null;
  for (const move of turns(s, budget, finishingActions))
    if (move.s.winner === s.active) return move;
  return null;
}

// Universal check: does every move lose by the next clash phase?
function trap(s, limit = 50000) {
  return checkTrap(s, { left: limit });
}

function checkTrap(s, budget) {
  const destinations = new Set();
  let checked = 0, example;
  for (const m of turns(s, budget)) {
    const reply = finish(m.s, budget);
    if (budget.cut) break;
    checked++;
    for (const k of kings(m.s, s.active)) destinations.add(cell(k));
    if (m.s.winner !== 1 - s.active && !reply)
      return { forced: false, checked, escape: m.actions };
    example ??= reply ? [m.actions, reply.actions] : [m.actions];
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
      for (const p of R.clashVictims(future, c)) {
        if (p.kind === "pawn" || seen.has(p.id)) continue;
        seen.add(p.id);
        const weight = p.kind === "king" ? 14 : 5;
        value += (p.owner === side ? -1 : 1) * weight * (4 - n);
      }
    }
  }
  return value;
}

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Forecast only the pawns already present on the board.
// Follow only newly launched pawns, including automatic launches. These
// are positional estimates: the opponent can still move or resolve a clash.
function launchScore(start, state) {
  const side = start.active;
  const shots = R.pawns(state, side).filter(p => p.id >= start.nextId);
  if (!shots.length || state.phase === "end") return 0;
  const enemies = R.figures(state, 1 - side);
  const nearest = p => Math.min(...enemies.map(q => distance(p, q)));
  let value = 0, future = state;
  const pending = new Set(shots.map(p => p.id));
  for (let step = 1; step <= 3 && pending.size; step++) {
    future = R.forecastPawns(future, 1);
    for (const id of pending) {
      const p = R.piece(future, id);
      if (!p) {
        value -= step === 1 ? 12 : 3;
        pending.delete(id);
        continue;
      }
      if (p.frozen) {
        const group = R.at(future, p.x, p.y, id);
        // Intercepting an incoming pawn can protect a figure behind it.
        for (const q of group) {
          if (q.kind !== "pawn") {
            value += (q.owner === side ? -1 : 1) * (q.kind === "king" ? 16 : 9) / step;
          } else if (q.owner !== side) {
            const [dx, dy] = R.directions[q.dir];
            const guarded = R.figures(future, side).some(f =>
              [1, 2].some(n => f.x === p.x + n * dx && f.y === p.y + n * dy));
            const contestsExit = kings(future, side).some(k => distance(k, p) === 1);
            value += guarded || contestsExit ? 10 : 1;
          }
        }
        pending.delete(id);
      } else if (future.active === side) {
        const prev = R.piece(state, id);
        value += (nearest(prev) - nearest(p)) / step;
        // A pawn holding a land exit is more valuable at a bottleneck.
        if (R.land(future, p.x, p.y)) {
          for (const target of enemies.filter(q => distance(p, q) === 1)) {
            const exits = R.directions.filter(([dx, dy]) =>
              R.land(future, target.x + dx, target.y + dy)).length;
            value += (target.kind === "king" ? 10 : 4) / (step * exits);
          }
        }
      }
    }
  }
  return value;
}

// Keep alternatives with different king destinations before comparing launches.
function candidates(s, limit, width, extra = 0, generate = choices) {
  const budget = { left: limit }, best = new Map(), pool = [];
  for (const m of turns(s, budget, generate)) {
    m.launch = launchScore(s, m.s);
    m.value = score(m.s, s.active) + m.launch;
    const key = kings(m.s, s.active).map(cell).join();
    if (!best.has(key) || best.get(key).value < m.value) best.set(key, m);
    pool.push(m);
    if (m.s.winner === s.active) break;
  }
  const rank = (a, b) => b.value - a.value;
  pool.sort(rank);
  const selected = Array.from(best.values()).sort(rank).slice(0, width);
  // Compare alternative shots even when every normal slot went to a
  // different king move. Avoid spending these slots on launch order alone.
  const signature = m => R.pawns(m.s, s.active).filter(p => p.id >= s.nextId)
    .map(p => cell(p) + p.dir).sort().join();
  const used = new Set(selected.map(signature));
  for (const m of pool) {
    if (selected.length >= width + extra) break;
    const key = signature(m);
    if (!key || used.has(key)) continue;
    used.add(key);
    selected.push(m);
  }
  // With few or no launches, keep other moves (e.g. distinct clone cells).
  if (selected.length < width) {
    for (const m of pool) {
      if (!selected.includes(m)) selected.push(m);
      if (selected.length === width) break;
    }
  }
  return selected;
}

// Look for contact with the last king before spending search on launches.
// A moving piece stops on an occupied cell, even before the full distance.
// A clash with our king is only a threat until we prove it survives ALL
// replies: the defender might win first or be able to split the group.
function* attacks(s) {
  const defender = 1 - s.active;
  const [king] = kings(s, defender);
  const contact = king.frozen && R.at(s, king.x, king.y).some(p => p.owner === s.active);
  if (s.phase === "choose" || s.phase === "move") {
    const canReach = d => contact || R.figures(s, s.active).some(p =>
      !p.frozen && !s.move?.done.includes(p.id) && distance(p, king) <= d);
    if (s.phase === "choose") {
      for (const d of R.distances) if (canReach(d)) yield ["startsMove", d];
      return;
    }
    if (!canReach(s.move.distance)) return;
    const piece = R.movingFigure(s);
    const moves = [...choices(s)];
    const hits = a => a[2] === king.x && a[3] === king.y;
    // If this is the last attacker in range, only its direct hits matter.
    const another = R.figures(s, s.active).some(p => p.id !== piece.id && !p.frozen &&
      !s.move.done.includes(p.id) && distance(p, king) <= s.move.distance);
    yield* moves.filter(hits);
    if (contact || another) yield* moves.filter(a => !hits(a));
    return;
  }
  if (s.phase === "pawns" || s.phase === "clashes") {
    // Try the direct route first, then optional actions including splits.
    const actions = [...choices(s)];
    yield* actions.filter(a => a[0].startsWith("end"));
    yield* actions.filter(a => !a[0].startsWith("end"));
    return;
  }
  if (contact || (R.immediateFlight(s) && s.phase === "launch")) yield* choices(s);
}

function kingThreat(state, limit = 6000) {
  const budget = { left: limit };
  const attacker = state.active;
  const immediate = finish(state, budget);
  if (immediate) return { status: "loss", line: [immediate.actions] };
  const targets = kings(state, 1 - attacker);
  if (targets.length !== 1) return { status: "multiple" };
  const king = targets[0];
  // Without a split, no piece can cover more than three squares.
  if (!state.figuresFirst && state.phase !== "launch" && !king.frozen && !R.playableClashes(state).some(c => c.type === "split") &&
      R.figures(state, attacker).every(p => distance(p, king) > 3)) {
    return { status: "out-of-range" };
  }
  let uncertain = false;
  for (const reply of turns(state, budget, attacks)) {
    if (reply.s.winner === attacker) return { status: "loss", line: [reply.actions] };
    if (reply.s.phase === "end") continue;
    const victim = R.piece(reply.s, king.id);
    if (!victim?.frozen || !R.at(reply.s, victim.x, victim.y).some(p => p.owner === attacker)) continue;
    const danger = checkTrap(reply.s, budget);
    if (danger.forced) return { status: "loss", line: [reply.actions, ...danger.example] };
    if (danger.forced === null) uncertain = true;
  }
  return { status: budget.cut || uncertain ? "partial" : "checked" };
}

// For a chosen move, try every opposing reply within budget. A win is
// certified only with a legal winning continuation for every reply.
function examine(state, limit = 20000, guard = 0) {
  if (guard) {
    const threat = kingThreat(state, guard);
    if (threat.status === "loss")
      return { result: "loss", checked: 1, value: -win, line: threat.line, defense: "loss" };
    return { ...evaluateReplies(state, limit), defense: threat.status };
  }
  return evaluateReplies(state, limit);
}

function evaluateReplies(state, limit) {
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
      labels.push("×" + cell(c) + (split ? "→" + (R.inside(s, ...split.a) ? R.coordinate(...split.a) : "за край") : ""));
    }
    s = replay(s, [a]);
  }
  return labels.join(" ");
}

// If the first sample is refuted, spend the next budget on different
// movement routes instead of exhausting the shots of the first few moves.
function* alternatives(s) {
  if (s.phase === "launch") {
    const first = choices(s).next();
    if (!first.done) yield first.value;
  } else if (s.phase === "clashes" || s.phase === "choose") {
    yield* [...choices(s)].reverse();
  } else {
    yield* choices(s);
  }
}

function analyze(s, { width = 6, limit = 20000, root = 3500, guard = 0 } = {}) {
  const immediate = finish(s, { left: limit });
  const selected = immediate ? [immediate] : candidates(s, root, width, 2);
  function evaluate(m) {
    const t = m.s;
    const check = t.phase === "end"
      ? { result: t.winner === s.active ? "win" : t.winner === "draw" ? "draw" : "loss",
          value: score(t, s.active), checked: 0, line: [] }
      : examine(t, limit, guard);
    if (check.result === "partial" || check.result === "estimate") {
      check.value = Math.max(1 - win, Math.min(win - 1, check.value + m.launch / 2));
    }
    return { move: notation(s, m.actions), ...check, kings: kings(t, s.active).map(cell), line: [m.actions, ...check.line] };
  }
  const options = selected.map(evaluate);
  if (guard && options.every(o => o.result === "loss" || o.defense === "partial")) {
    const tried = new Set(options.map(o => JSON.stringify(o.line[0])));
    for (const m of candidates(s, root, width * 2, 0, alternatives)) {
      if (!tried.has(JSON.stringify(m.actions))) options.push(evaluate(m));
    }
  }
  options.sort((a, b) => b.value - a.value);
  let position = s;
  const variation = (options[0]?.line ?? []).map(actions => {
    const turn = position.turn;
    position = replay(position, actions);
    return { turn, events: position.log };
  });
  return { forecast: forecast(s), options, variation };
}

module.exports = { analyze, forecast, trap, examine, kingThreat, turns };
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
