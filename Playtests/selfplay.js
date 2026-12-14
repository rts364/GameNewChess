// Run from the repository root with node Playtests/selfplay.js > match.json
const R = require("../game-rules.js");
const { analyze } = require("./tactics.js");
const draft = [["place", "king", 0, 0], ["place", "king", 0, 11],
  ["place", "rook", 6, 11], ["place", "rook", 7, 0]];
const settings = { width: 3, root: 900, limit: 450, guard: 6000 };

function choose(s, seen = new Map()) {
  const { options } = analyze(s, settings);
  // Never trade a better safety class for novelty or material.
  function priority(o) {
    if (o.result === "win") return 3;
    if (o.result === "loss") return 0;
    return o.defense === "partial" ? 1 : 2;
  }
  const rank = o => o.value - 8 * (seen.get(s.active + o.move) || 0);
  return options.sort((a, b) => priority(b) - priority(a) || rank(b) - rank(a))[0];
}

function play() {
  const s = R.create(), moves = [], seen = new Map();
  function apply([fn, ...args]) {
    if (!R[fn](s, ...args)) throw Error(JSON.stringify([fn, ...args]));
  }
  draft.forEach(apply);
  while (s.phase !== "end" && moves.length < 100) {
    const turn = s.turn;
    const { move, result, checked, defense, line } = choose(s, seen);
    const key = s.active + move;
    seen.set(key, (seen.get(key) || 0) + 1);
    moves.push({ turn, cmd: move, result, checked, defense, actions: line[0] });
    line[0].forEach(apply);
    if (s.turn === turn && s.phase !== "end") throw Error("Incomplete move");
    console.error(turn, move, result, checked, defense ?? "-");
  }
  return { settings, draft, moves, s };
}

module.exports = { choose, settings };
if (require.main === module) console.log(JSON.stringify(play()));
