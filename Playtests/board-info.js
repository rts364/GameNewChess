const R = require("../game-rules");
const cell = p => R.coordinate(p.x, p.y);

// Distinguish the two squares on a ray from the actual march on a static board.
// Project each side independently so a hypothetical move never affects the other.
function rays(s) {
  if (s.phase === "end" || !R.enabled(s, "march")) return [];
  const projections = [0, 1].map(active => {
    const copy = structuredClone({ ...s, active, phase: "air", log: [] });
    R.air(copy);
    return copy;
  });
  return R.pawns(s, 0).concat(R.pawns(s, 1)).map(p => {
    const [dx, dy] = R.directions[p.dir];
    const line = [cell(p)];
    for (let n = 1; n <= 2; n++) {
      const x = p.x + n * dx, y = p.y + n * dy;
      if (!R.inside(s, x, y)) { line.push("край"); break; }
      line.push(R.coordinate(x, y));
    }
    const final = R.piece(projections[p.owner], p.id);
    const stop = final ? cell(final) + (final.frozen ? "*" : "") : "край";
    return [p.owner, p.id, p.frozen ? "заморожена" : "свободна", line.join("→"), stop];
  });
}

function boardInfo(s) {
  const info = { rays: rays(s) };
  if (s.phase === "choose" || s.phase === "move") {
    const p = R.movingFigure(s);
    if (!p) return info;
    info.moving = p.id;
    info.routes = {};
    for (const distance of s.phase === "choose" ? R.distances : [s.move.distance]) {
      const copy = structuredClone(s);
      if (copy.phase === "choose") R.startsMove(copy, distance);
      info.routes[distance] = [...R.moveRoutes(copy, p.id).values()]
        .map(path => path.map(([x, y]) => R.coordinate(x, y)).join("→"));
    }
  }
  if (s.phase === "launch") info.launch = R.figures(s, s.active).map(p => [p.id, R.launchOptions(s, p.id)]);
  if (s.phase === "clashes") info.clashes = R.playableClashes(s).map(c => [
    cell(c), c.type, c.group.map(p => p.id), c.type === "split" ? R.splitOptions(s, c).map(o => o.dir) : []
  ]);
  if (s.phase === "reinforce") info.clone = s.clones.map(id => [id, R.cloneTargets(s, id)]);
  if (s.phase === "pawns") info.maneuver = R.maneuverTargets(s).map(p => p.id);
  return info;
}

module.exports = boardInfo;
