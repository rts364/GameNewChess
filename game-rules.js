/* The model is independent of the canvas and browser controls. */
const ChessRules = (() => {
  const rows = ["AA..A..A", ".GGGG..G", ".G..GGGG", ".GGGG..G", "GG..GGGG", ".G..G..G",
    ".GGGG..G", "GG..GGGG", ".GGG.G.G", "...GGGGG", ".GGG.G.G", "BB.BBBBB"];
  // Mirror the upper-left quarter. Only the home markers change sides.
  function symmetric(quarter) {
    const top = quarter.map(row => row + [...row].reverse().join(""));
    return top.concat(top.slice().reverse().map(row => row.replaceAll("A", "B")));
  }
  const fields = {
    duel: { name: "1×1", rows: symmetric(["AA", "G.", "GG", "G."]) },
    forks: { name: "Развилки", rows: symmetric(["AAA.", "G.GG", "G.G.", "G.G.", "GGGG", "G.G."]) },
    plain: { name: "Равнина", rows: symmetric(["AAAA", "G.G.", "GGGG", "G.G.", "GGGG", "G.G."]) },
    passes: { name: "Перевалы", rows: symmetric(["AAA.", "G.G.", ".GGG", ".G..", "GGGG", "G.G."]) },
    chasm: { name: "Разлом", rows: symmetric(["AA..", ".G..", ".GGG", "GG..", ".GGG", ".G.."]) },
    original: { name: "Исходное", rows }
  };
  const width = 8, height = 12;
  const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const sides = ["Белые", "Чёрные"];
  const kinds = { king: "король", rook: "ладья", pawn: "пешка" };
  const letters = "ABCDEFGH";
  // Keep the same key stride for all boards and archived positions.
  const key = (x, y) => y * width + x;
  const inside = (s, x, y) => x >= 0 && x < s.board[0].length && y >= 0 && y < s.board.length;
  const coordinate = (x, y) => `${letters[x]}${y + 1}`;
  const step = (x, y, dir) => [x + directions[dir][0], y + directions[dir][1]];
  const other = side => 1 - side;
  const home = side => side === 0 ? "B" : "A";
  const boardAt = (s, x, y) => inside(s, x, y) ? s.board[y][x] : null;
  const land = (s, x, y) => Boolean(boardAt(s, x, y) && boardAt(s, x, y) !== ".");
  const at = (s, x, y, except) => s.pieces.filter(p => p.x === x && p.y === y && p.id !== except);
  const piece = (s, id) => s.pieces.find(p => p.id === id);
  const figures = (s, side) => s.pieces.filter(p => p.owner === side && p.kind !== "pawn");
  const pawns = (s, side) => s.pieces.filter(p => p.owner === side && p.kind === "pawn");
  const draftOrder = field => field === "duel" ? [0, 1] : [0, 0, 1, 1];
  const log = (s, message) => s.log.push(message);

  const demo = ["bridge"];
  const enabled = (s, id) => !(s.field === "duel" && id === "clone") && !s.disabled.includes(id);
  function create(disabled = demo, field) {
    const off = new Set(disabled);
    off.delete("move");
    if (off.has("launch") || off.has("march")) {
      for (const id of ["launch", "march", "bridge", "turn"]) off.add(id);
    }
    if (!Object.hasOwn(fields, field)) field = "forks";
    return { figuresFirst: true, singleOpeningLaunch: true, ownDraft: true, sharedClones: true, disabled: [...off], field, board: fields[field].rows.map(r => [...r]), pieces: [], nextId: 1, active: 0, turn: 1,
      cataclysm: { launches: 0, left: 0, right: fields[field].rows[0].length - 1 },
      firstKingLoss: true, freeClashes: true, kingFirstLaunch: true, usedClashes: [], phase: "draft", draft: 0, stock: [2, 2], launchDone: [], usedClones: [[], []], clones: [], move: null,
      maneuverDirection: null, turnedPawns: [], winner: null, log: [field === "duel" ? "Расстановка королей 1×1." : "Началась расстановка 2–2."] };
  }

  function add(s, owner, kind, x, y, extra = {}) {
    const p = { id: s.nextId++, owner, kind, x, y, frozen: false, ...extra };
    s.pieces.push(p);
    return p;
  }

  // Before 0.20 players placed the opposing pieces, so black received IDs 1 and 2.
  const draftOwner = s => s.ownDraft ? s.active : other(s.active);

  function draftKinds(s) {
    const placed = figures(s, draftOwner(s));
    const kinds = s.field === "duel" ? ["king"] : ["king", "rook"];
    return kinds.filter(kind => !placed.some(p => p.kind === kind));
  }

  function canPlace(s, x, y) {
    if (s.phase !== "draft" || boardAt(s, x, y) !== home(draftOwner(s))) return false;
    const targetTile = tile({ x, y });
    return !s.pieces.some(p => tile(p) === targetTile);
  }

  function place(s, kind, x, y) {
    if (!draftKinds(s).includes(kind) || !canPlace(s, x, y)) return false;
    add(s, draftOwner(s), kind, x, y, { original: true, cloned: false });
    log(s, `${sides[s.active]} ставят фигуру «${kinds[kind]}» на ${coordinate(x, y)}.`);
    s.draft++;
    const order = draftOrder(s.field);
    if (s.draft === order.length) {
      s.active = 0;
      beginTurn(s);
    } else {
      s.active = order[s.draft];
    }
    return true;
  }

  // Use the same placement rules and piece IDs for the browser and the referee.
  function defaultDraft(field) {
    if (field === "duel") return [["place", "king", 0, 7], ["place", "king", 3, 0]];
    const [whiteKing, whiteRook, blackKing, blackRook] = field === "forks" ? [2, 5, 5, 2]
      : field === "original" ? [1, 6, 4, 1] : [1, 6, 6, 1];
    return [["place", "king", whiteKing, 11], ["place", "rook", whiteRook, 11],
      ["place", "king", blackKing, 0], ["place", "rook", blackRook, 0]];
  }

  function start(disabled, field, manual = false) {
    const s = create(disabled, field);
    if (manual) return s;
    for (const [, kind, x, y] of defaultDraft(s.field)) {
      if (!place(s, kind, x, y)) throw Error("Ошибка расстановки на поле " + fields[s.field].name);
    }
    s.log = [`Поле «${fields[s.field].name}». Фигуры расставлены.`, s.log.at(-1)];
    return s;
  }

  function remove(s, ids) {
    const removed = new Set(ids);
    if (s.cataclysm && enabled(s, "cataclysm")) {
      const before = s.cataclysm.launches;
      for (const p of s.pieces) {
        if (removed.has(p.id) && p.kind !== "pawn") {
          s.cataclysm.launches = Math.floor(s.cataclysm.launches / 2);
        }
      }
      if (before !== s.cataclysm.launches) {
        log(s, `Гибель фигур · счётчик «Катаклизма»: ${before} → ${s.cataclysm.launches}.`);
      }
    }
    // Resolve both losses together, including the two exits of a split.
    if (s.firstKingLoss) for (const p of s.pieces) {
      if (p.kind === "king" && removed.has(p.id)) (s.lostKings ??= [false, false])[p.owner] = true;
    }
    s.pieces = s.pieces.filter(p => !removed.has(p.id));
    for (const p of s.pieces) {
      if (removed.has(p.carrier)) delete p.carrier;
      if (p.frozen && !at(s, p.x, p.y, p.id).length) p.frozen = false;
    }
  }

  function checkEnd(s) {
    const kings = [0, 1].map(side => !s.lostKings?.[side] && figures(s, side).some(p => p.kind === "king"));
    if (kings.every(Boolean)) return;
    s.winner = kings[0] ? 0 : kings[1] ? 1 : "draw";
    s.phase = "end";
    log(s, s.winner === "draw" ? "Ничья. Обе стороны потеряли короля." : `${sides[s.winner]} побеждают.`);
  }

  function enter(s, p, x, y) {
    if (!inside(s, x, y) || (p.kind !== "pawn" && !land(s, x, y))) {
      remove(s, [p.id]);
      log(s, `${sides[p.owner]} · ${kinds[p.kind]} ${inside(s, x, y) ? "падает в пропасть" : "покидает поле"}.`);
      return true;
    }
    delete p.carrier;
    p.x = x;
    p.y = y;
    const occupants = at(s, x, y, p.id);
    if (!occupants.length) return false;
    for (const item of [p, ...occupants]) {
      item.frozen = true;
      delete item.carrier;
    }
    log(s, `Столкновение на ${coordinate(x, y)}.`);
    return true;
  }

  function fly(s, flight) {
    const sign = s.active === 0 ? 1 : -1;
    flight.sort((a, b) => sign * (a.y - b.y || a.x - b.x));
    for (const p of flight) {
      if (p.frozen || !piece(s, p.id)) continue;
      for (let i = 0; i < 2; i++) {
        if (enter(s, p, ...step(p.x, p.y, p.dir))) break;
      }
    }
  }

  function march(s) {
    const existing = pawns(s, s.active).filter(p => p.carrier == null && !p.frozen);
    if (!existing.length) return;
    log(s, `${sides[s.active]} разыгрывают «Марш».`);
    fly(s, existing);
  }

  function air(s) {
    if (!enabled(s, "march") || s.phase !== "air") return false;
    march(s);
    finishPawnsFlight(s);
    return true;
  }

  function finishPawnsFlight(s) {
    // Only older positions can still contain pawns on launchers.
    fly(s, pawns(s, s.active).filter(p => p.carrier != null));
    s.phase = "pawns";
    if (!buildTargets(s).length && !maneuverTargets(s).length) endPawns(s);
  }

  function buildTargets(s) {
    if (s.phase !== "pawns" || !enabled(s, "bridge") || !s.stock[s.active]) return [];
    return pawns(s, s.active).filter(p => {
      if (s.cataclysm && (p.x < s.cataclysm.left || p.x > s.cataclysm.right)) return false;
      if (land(s, p.x, p.y)) return false;
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        if (land(s, p.x + dx, p.y) && land(s, p.x, p.y + dy) && land(s, p.x + dx, p.y + dy)) return false;
      }
      return true;
    });
  }

  function build(s, id) {
    const p = buildTargets(s).find(candidate => candidate.id === id);
    if (!p) return false;
    s.board[p.y][p.x] = "G";
    s.stock[s.active]--;
    log(s, `Мост на ${coordinate(p.x, p.y)}.`);
    return true;
  }

  const tile = p => `${Math.floor(p.x / 4)},${Math.floor(p.y / 4)}`;
  function hasFigureOnTile(s, position) {
    return figures(s, s.active).some(p => tile(p) === tile(position));
  }

  function maneuverTargets(s) {
    if (s.phase !== "pawns" || !enabled(s, "turn")) return [];
    if (!maneuverDirections(s).length) return [];
    const free = pawns(s, s.active).filter(p => !p.frozen);
    if (!s.legacyManeuver) return free;
    // Партии до версии 0.26
    return free.filter(p => !s.turnedPawns.includes(p.id) && hasFigureOnTile(s, p));
  }

  function maneuverDirections(s) {
    if (!s.legacyManeuver) return s.turnedPawns.length ? [] : [-1, 1];
    return s.maneuverDirection == null ? [-1, 1] : [s.maneuverDirection];
  }

  function maneuver(s, ids, rotation) {
    if (!Array.isArray(ids) || (!s.legacyManeuver && ids.length !== 1)) return false;
    const allowed = maneuverTargets(s).filter(p => ids.includes(p.id));
    if (!maneuverDirections(s).includes(rotation) || !allowed.length || allowed.length !== ids.length) return false;
    if (s.legacyManeuver && new Set(allowed.map(tile)).size !== 1) return false;
    for (const p of allowed) p.dir = (p.dir + rotation + 4) % 4;
    s.maneuverDirection = rotation;
    s.turnedPawns.push(...ids);
    log(s, `Манёвр ${rotation < 0 ? "влево" : "вправо"} · ${allowed.length} пеш.`);
    return true;
  }

  function clashes(s) {
    const cells = new Map();
    for (const p of s.pieces.filter(p => p.frozen)) {
      const position = key(p.x, p.y);
      if (!cells.has(position)) cells.set(position, []);
      cells.get(position).push(p);
    }
    return [...cells.values()].filter(group => group.length > 1).map(group => ({
      x: group[0].x, y: group[0].y, group,
      type: group.length >= 3 ? "blast" : group[0].owner === group[1].owner ? "split" : "resonance"
    }));
  }

  function clashAvailable(s, type) {
    return enabled(s, type) && !s.usedClashes?.includes(type);
  }

  function playableClashes(s) {
    return clashes(s).filter(c => clashAvailable(s, c.type) &&
      (c.type !== "split" || splitOptions(s, c).length > 0));
  }

  function splitConflict(s, [a, b], { dir, a: pointA, b: pointB }) {
    // Each partner moves one cell away from the centre. The pawn faces back
    // towards the figure exactly when it faces the figure's exit direction.
    if (a.kind !== "pawn" || b.kind !== "pawn") {
      if (!s.splitAvoidPartner) return false;
      if (b.kind === "pawn") return b.dir === dir && inside(s, ...pointB) && land(s, ...pointA);
      if (a.kind === "pawn") return a.dir === (dir + 2) % 4 && inside(s, ...pointA) && land(s, ...pointB);
      return false;
    }
    const ray = new Set();
    let position = pointA;
    while (inside(s, ...position)) {
      ray.add(key(...position));
      position = step(...position, a.dir);
    }
    position = pointB;
    while (inside(s, ...position)) {
      if (ray.has(key(...position))) return true;
      position = step(...position, b.dir);
    }
    return false;
  }

  function splitOptions(s, clash) {
    if (!clash || clash.type !== "split" || !clashAvailable(s, "split")) return [];
    if (s.splitRequiresFigure && !hasFigureOnTile(s, clash)) return []; // Партии до версии 0.25
    const { x, y, group } = clash;
    const options = directions.map((_, dir) => ({
      dir, a: step(x, y, dir), b: step(x, y, (dir + 2) % 4)
    }));
    return s.freeClashes ? options : options.filter(option => !splitConflict(s, group, option));
  }

  function blastPawns(s, { x, y }) {
    if (!s.freeClashes) return [];
    // Only the four rays turn pawns. The centre is destroyed.
    return s.pieces.filter(p => p.kind === "pawn" && ((p.x === x) !== (p.y === y)));
  }

  function clashVictims(s, { type, group, x, y }) {
    if (type !== "blast") return type === "split" ? [] : group;
    return s.pieces.filter(p => {
      if (p.x === x && p.y === y) return true;
      if (p.x !== x && p.y !== y) return false;
      if (s.freeClashes) return false;
      return !s.legacyClashes || p.kind === "pawn";
    });
  }

  function resolve(s, x, y, dir) {
    if (s.phase !== "clashes") return false;
    const clash = playableClashes(s).find(item => item.x === x && item.y === y);
    if (!clash) return false;
    if (clash.type === "split") {
      const option = splitOptions(s, clash).find(candidate => candidate.dir === dir);
      if (!option) return false;
      const [a, b] = clash.group;
      a.frozen = b.frozen = false;
      log(s, `Разлёт на ${coordinate(x, y)}.`);
      enter(s, a, ...option.a);
      enter(s, b, ...option.b);
    } else {
      const bomb = clash.type === "blast";
      const dead = clashVictims(s, clash);
      const turned = bomb ? blastPawns(s, clash) : [];
      for (const p of turned) p.dir = (p.dir + 2) % 4;
      remove(s, dead.map(p => p.id));
      log(s, `${bomb ? "Взрыв" : "Размен"} на ${coordinate(x, y)} · уничтожено ${dead.length}${turned.length ? `, развёрнуто пешек ${turned.length}` : ""}.`);
    }
    if (!s.legacyClashes) (s.usedClashes ??= []).push(clash.type);
    checkEnd(s);
    if (s.phase === "clashes" && !playableClashes(s).length) endClashes(s);
    return true;
  }

  // Archived positions launched before movement (0.17) or carried pawns (0.7).
  const immediateFlight = s => s.figuresFirst || s.launchFirst;

  function finishActions(s) {
    if (playableClashes(s).length) s.phase = "clashes";
    else passTurn(s);
  }

  function endPawns(s) {
    if (s.phase !== "pawns") return false;
    if (s.figuresFirst) finishActions(s);
    else s.phase = !s.launchFirst && playableClashes(s).length ? "clashes" : "choose";
    return true;
  }

  function endClashes(s) {
    if (s.phase !== "clashes") return false;
    if (immediateFlight(s)) passTurn(s);
    else s.phase = "choose"; // Archived 0.7 positions
    return true;
  }

  function afterMovement(s) {
    if (cataclysmDue(s)) {
      s.phase = "cataclysm";
      log(s, "Катаклизм · выберите крайнюю вертикаль.");
    } else {
      reinforce(s);
    }
  }

  const distances = [2, 3];
  function startsMove(s, distance) {
    if (s.phase !== "choose" || !distances.includes(distance)) return false;
    return beginMove(s, distance, false);
  }

  function beginMove(s, distance, deferred) {
    s.move = { distance, id: null, visited: [], done: [...(s.move?.done ?? [])] };
    s.phase = "move";
    if (!deferred) log(s, `${sides[s.active]} выбирают движение на ${distance} клетки.`);
    checkMoveDone(s);
    return true;
  }

  function movingFigure(s) {
    if (s.phase !== "choose" && s.phase !== "move") return null;
    const move = s.move;
    const remaining = figures(s, s.active).filter(p => !p.frozen && !move?.done.includes(p.id));
    if (move?.id != null) return remaining.find(p => p.id === move.id);
    return remaining.find(p => p.kind === "king") ?? remaining[0];
  }

  function checkMoveDone(s) {
    if (s.phase === "move" && !movingFigure(s)) {
      if (immediateFlight(s)) {
        return afterMovement(s);
      }
      // Archived 0.7 positions in tactical tests launched after movement.
      s.phase = "launch";
      advanceLaunch(s);
    }
  }

  function moveTargets(s, id) {
    if (s.phase !== "move") return [];
    const p = movingFigure(s);
    if (!p || p.id !== id) return [];
    // A collision on land completes a move, even before the last step.
    function candidates(x, y, visited) {
      return directions.map((_, dir) => step(x, y, dir))
        .filter(([a, b]) => inside(s, a, b) && !visited.includes(key(a, b)));
    }
    function canFinish(x, y, visited) {
      if (!land(s, x, y)) return false;
      if (visited.length === s.move.distance || at(s, x, y, id).length) return true;
      const seen = [...visited, key(x, y)];
      return candidates(x, y, seen).some(([a, b]) => canFinish(a, b, seen));
    }
    const seen = [...s.move.visited, key(p.x, p.y)];
    const options = candidates(p.x, p.y, seen);
    const safe = options.filter(([x, y]) => canFinish(x, y, seen));
    if (safe.length) return safe;
    const ground = options.filter(([x, y]) => land(s, x, y));
    return ground.length ? ground : options;
  }

  function moveFigure(s, id, x, y) {
    if (!moveTargets(s, id).some(([tx, ty]) => tx === x && ty === y)) return false;
    const p = piece(s, id);
    s.move.id = id;
    s.move.visited.push(key(p.x, p.y));
    const stop = enter(s, p, x, y);
    checkEnd(s);
    if (s.phase === "end") return true;
    if (stop || s.move.visited.length === s.move.distance) {
      if (canClone(s, piece(s, id))) s.clones.push(p.id);
      s.move.done.push(id);
      s.move.id = null;
      s.move.visited = [];
      log(s, `${kinds[p.kind]} · ${coordinate(x, y)}.`);
      checkMoveDone(s);
    }
    return true;
  }

  // Explore legal single steps on copies so previews use the same stopping rules as play.
  function moveRoutes(s, id) {
    const routes = new Map();
    function visit(position, path) {
      for (const [x, y] of moveTargets(position, id)) {
        const next = structuredClone({ ...position, log: [] });
        moveFigure(next, id, x, y);
        const steps = [...path, [x, y]];
        if (movingFigure(next)?.id === id) {
          visit(next, steps);
          continue;
        }
        const previous = routes.get(key(x, y));
        if (!previous || steps.length < previous.length) routes.set(key(x, y), steps);
      }
    }
    visit(s, []);
    return routes;
  }

  function moveTo(s, id, x, y) {
    if (!inside(s, x, y)) return false;
    const steps = moveRoutes(s, id).get(key(x, y));
    return !!steps && steps.every(([tx, ty]) => moveFigure(s, id, tx, ty));
  }

  // Early stops can produce the same destination for both cards.
  function openingRoutes(s) {
    const choices = new Map();
    const first = movingFigure(s);
    if (s.phase !== "choose" || !first) return choices;
    for (const distance of distances) {
      const preview = { ...s, log: [] };
      startsMove(preview, distance);
      for (const [cell, path] of moveRoutes(preview, first.id)) {
        if (!choices.has(cell)) choices.set(cell, new Map());
        choices.get(cell).set(distance, path);
      }
    }
    return choices;
  }

  function startAt(s, x, y, distance) {
    if (!inside(s, x, y)) return false;
    const options = openingRoutes(s).get(key(x, y));
    if (!options) return false;
    // A shared endpoint leaves the card undecided. Use one legal route
    // for the interrupted figure and keep its completed move for this turn.
    const deferred = distance == null && options.size > 1;
    distance ??= options.keys().next().value;
    const path = options.get(distance);
    if (!path) return false;
    const id = movingFigure(s).id;
    beginMove(s, distance, deferred);
    const move = s.move;
    for (const [tx, ty] of path) {
      if (!moveFigure(s, id, tx, ty)) return false;
    }
    if (deferred && s.move === move) {
      move.distance = null;
      if (s.phase === "move") s.phase = "choose";
    }
    return true;
  }

  // The shared supply stays spent even if the clone or its original dies.
  const cloneOwner = (s, kind) => s.usedClones.findIndex(used => used.includes(kind));

  function canClone(s, p) {
    return enabled(s, "clone") && p?.original && p.owner === s.active && !p.cloned && !p.frozen
      && boardAt(s, p.x, p.y) === home(other(p.owner)) && (!s.sharedClones || cloneOwner(s, p.kind) === -1);
  }

  function cloneTargets(s, id) {
    const p = piece(s, id);
    if (s.phase !== "reinforce" || !s.clones.includes(id) || !canClone(s, p)) return [];
    return directions.map((_, dir) => step(p.x, p.y, dir)).filter(([x, y]) => land(s, x, y) && !at(s, x, y).length);
  }

  function clone(s, id, x, y) {
    if (!cloneTargets(s, id).some(([tx, ty]) => tx === x && ty === y)) return false;
    const p = piece(s, id);
    p.cloned = true;
    s.usedClones[p.owner].push(p.kind);
    const copy = add(s, p.owner, p.kind, x, y, { original: false });
    if (s.figuresFirst) s.launchDone.push(copy.id);
    log(s, `Подкрепление · ${kinds[p.kind]} на ${coordinate(x, y)}.`);
    if (!s.clones.some(source => cloneTargets(s, source).length)) endTurn(s);
    return true;
  }

  // Games saved before 0.19 allowed all figures to launch on turn one.
  const singleLaunch = s => s.singleOpeningLaunch && s.turn === 1 && s.active === 0;

  function launchOptions(s, id) {
    const p = piece(s, id);
    // Positions saved before 0.29 allow either type to fire first.
    if (s.kingFirstLaunch && p?.kind === "rook" &&
        figures(s, s.active).some(q => q.kind === "king" && launchDirections(s, q).length)) return [];
    return launchDirections(s, p);
  }

  function launchDirections(s, p) {
    const id = p?.id;
    if (!enabled(s, "launch") || s.phase !== "launch" || !p || p.owner !== s.active || p.kind === "pawn" || p.frozen || s.launchDone.includes(id) || at(s, p.x, p.y, id).length) return [];
    return directions.map((_, dir) => dir).filter(dir => {
      let point = step(p.x, p.y, dir);
      while (inside(s, ...point)) {
        const occupants = at(s, ...point);
        if (occupants.length) return !occupants.some(q => q.kind === "pawn" && !q.frozen && q.dir === (dir + 2) % 4);
        point = step(...point, dir);
      }
      return true;
    });
  }

  function placePawn(s, id, dir) {
    const p = piece(s, id);
    // A rook's shot can open a blocked line. The kings' turn has already passed.
    if (s.kingFirstLaunch && p.kind === "rook") {
      for (const king of figures(s, s.active)) {
        if (king.kind === "king" && !s.launchDone.includes(king.id)) s.launchDone.push(king.id);
      }
    }
    s.launchDone.push(id);
    if (s.cataclysm && enabled(s, "cataclysm")) s.cataclysm.launches++;
    log(s, `Запуск с ${coordinate(p.x, p.y)} · ${["север", "восток", "юг", "запад"][dir]}.`);
    if (!immediateFlight(s)) {
      // Version 0.7 replays keep the pawn on its launcher until the next march.
      add(s, s.active, "pawn", p.x, p.y, { dir, carrier: p.id });
      return;
    }
    const [x, y] = step(p.x, p.y, dir);
    const pawn = add(s, s.active, "pawn", x, y, { dir });
    if (!enter(s, pawn, x, y)) enter(s, pawn, ...step(x, y, dir));
    if (singleLaunch(s)) finishPawnsFlight(s);
  }

  function launch(s, id, dir) {
    if (!launchOptions(s, id).includes(dir)) return false;
    placePawn(s, id, dir);
    advanceLaunch(s);
    return true;
  }

  function advanceLaunch(s) {
    // Each shot can freeze another launcher or change its legal directions.
    while (s.phase === "launch") {
      const options = figures(s, s.active).map(p => ({ id: p.id, dirs: launchOptions(s, p.id) }))
        .filter(item => item.dirs.length);
      if (singleLaunch(s) && options.length > 1) return;
      const forced = options.find(item => item.dirs.length === 1);
      if (forced) {
        placePawn(s, forced.id, forced.dirs[0]);
        continue;
      }
      if (options.length) return;
      if (immediateFlight(s)) return finishPawnsFlight(s);
      return reinforce(s);
    }
  }

  const launchLimit = 30;

  function cataclysmDue(s) {
    const c = s.cataclysm;
    return !!c && enabled(s, "cataclysm") && c.launches >= launchLimit;
  }

  function cataclysmTargets(s) {
    if (s.phase !== "cataclysm" || !cataclysmDue(s)) return [];
    const { left, right } = s.cataclysm;
    return left === right ? [left] : [left, right];
  }

  function cataclysm(s, x) {
    if (!cataclysmTargets(s).includes(x)) return false;
    const c = s.cataclysm;
    c.launches %= launchLimit;
    if (x === c.left) c.left++;
    else c.right--;
    for (const row of s.board) row[x] = ".";
    const fallen = s.pieces.filter(p => p.x === x && p.kind !== "pawn");
    remove(s, fallen.map(p => p.id));
    log(s, `Катаклизм · вертикаль ${letters[x]} обрушилась. Погибло фигур: ${fallen.length}.`);
    checkEnd(s);
    if (s.phase !== "end") reinforce(s);
    return true;
  }

  function reinforce(s) {
    s.phase = "reinforce";
    if (!s.clones.some(id => cloneTargets(s, id).length)) endTurn(s);
  }

  function endTurn(s) {
    if (s.phase !== "reinforce") return false;
    if (s.figuresFirst) beginPawns(s);
    else if (s.launchFirst) finishActions(s);
    else passTurn(s);
    return true;
  }

  function passTurn(s) {
    nextSide(s);
    beginTurn(s);
  }

  function nextSide(s) {
    s.active = other(s.active);
    s.turn++;
    // The collision lesson checks the completed turn after the automatic handoff.
    if (s.lastClashes) s.lastClashes = s.usedClashes;
    s.usedClashes = [];
    s.launchDone = [];
    s.clones = [];
    s.move = null;
    s.maneuverDirection = null;
    s.turnedPawns = [];
  }

  function beginTurn(s) {
    log(s, `Ход ${s.turn}. ${sides[s.active]}.`);
    if (s.figuresFirst) s.phase = "choose";
    else if (s.launchFirst && enabled(s, "launch")) beginPawns(s);
    else marchOrSkip(s);
  }

  function beginPawns(s) {
    if (!enabled(s, "launch")) return finishActions(s);
    march(s);
    s.phase = "launch";
    advanceLaunch(s);
  }

  function marchOrSkip(s) {
    s.phase = pawns(s, s.active).length ? "air" : !s.launchFirst && playableClashes(s).length ? "clashes" : "choose";
    if (s.phase === "air") air(s);
  }

  // Project known pawns through the march of the requested turn.
  function forecastPawns(s, turns) {
    const future = structuredClone(s);
    if (turns > 0 && s.figuresFirst && enabled(s, "march") &&
        ["choose", "move", "cataclysm", "reinforce"].includes(s.phase)) march(future);
    for (let i = 0; i < turns; i++) {
      nextSide(future);
      if (future.figuresFirst) {
        if (enabled(future, "march")) march(future);
        future.phase = "pawns";
      } else marchOrSkip(future);
    }
    return future;
  }

  return { immediateFlight, fields, forecastPawns, width, height, directions, sides, kinds, key, inside, coordinate, at, piece, figures, pawns, land,
    create, start, defaultDraft, demo, enabled, hasFigureOnTile, playableClashes, draftKinds, canPlace, place, air, buildTargets, build, maneuverTargets, maneuverDirections, maneuver, clashes,
    splitOptions, blastPawns, clashVictims, resolve, endPawns, endClashes, distances, openingRoutes, startAt, startsMove, movingFigure, moveTargets, moveFigure, moveRoutes, moveTo, cloneOwner, cloneTargets,
    cataclysm, cataclysmTargets, cataclysmDue, launchLimit, clone, singleLaunch, launchOptions, launch, endTurn };
})();

if (typeof module !== "undefined") module.exports = ChessRules;
