// Run from the repository root with node Playtests/selfplay.js > match.json
const R = require("../game-rules.js");
const { analyze } = require("./tactics.js");
const draft = [["place", "king", 0, 0], ["place", "king", 0, 11],
  ["place", "rook", 6, 11], ["place", "rook", 7, 0]];
const s = R.create(), moves = [], seen = new Map();
const settings = { width: 3, root: 900, limit: 450 };
function apply([fn, ...args]) {
  if (!R[fn](s, ...args)) throw Error(JSON.stringify([fn, ...args]));
}
draft.forEach(apply);
while (s.phase !== "end" && moves.length < 100) {
  const turn = s.turn;
  const { options } = analyze(s, settings);
  // Discourage repeated moves without overriding tactical proofs.
  const rank = o => o.value - (Math.abs(o.value) < 99999 ? 8 * (seen.get(s.active + o.move) || 0) : 0);
  const best = options.sort((a, b) => rank(b) - rank(a))[0];
  const key = s.active + best.move;
  seen.set(key, (seen.get(key) || 0) + 1);
  const { move, result, checked, line } = best;
  moves.push({ turn, cmd: move, result, checked, actions: line[0] });
  line[0].forEach(apply);
  if (s.turn === turn && s.phase !== "end") throw Error("Incomplete move");
  console.error(turn, move, result, checked);
}
console.log(JSON.stringify({ settings, draft, moves, s }));
