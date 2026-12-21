// Judge for a single agent playing either side. No scoring or selection of moves.
const fs = require("node:fs");
const path = require("node:path");
const R = require("../game-rules");
const snapshot = require("./snapshot");
const boardInfo = require("./board-info");

const defaultDraft = [["place", "king", 0, 0], ["place", "rook", 7, 0],
  ["place", "king", 1, 11], ["place", "rook", 6, 11]];
const commands = new Set(["startsMove", "moveTo", "moveFigure", "clone", "endTurn",
  "cataclysm", "launch", "build", "maneuver", "endPawns", "resolve", "endClashes"]);

function position(s) {
  return ["Белый", "Чёрный"].map((name, owner) => {
    const pieces = s.pieces.filter(p => p.owner === owner).map(p => {
      const symbol = p.kind === "pawn" ? "↑→↓←"[p.dir] : p.kind === "king" ? "К" : "Л";
      const flags = [p.frozen && "заморожен", p.original === false && "клон",
        p.cloned && "клон выставлен", s.launchDone.includes(p.id) && "запуск закрыт"];
      return [p.id, symbol, R.coordinate(p.x, p.y), ...flags.filter(Boolean)].join(" ");
    });
    return name + " · " + pieces.join(", ");
  });
}

function referee(directory, command, input = {}) {
  const file = path.resolve(directory, "game.json");
  const fresh = command === "init";
  let game;
  if (fresh) {
    fs.mkdirSync(directory, { recursive: true });
    if (fs.existsSync(file)) throw Error("Партия уже существует");
    const s = R.create(input.disabled, input.field);
    const draft = input.draft ?? defaultDraft;
    for (const [fn, ...args] of draft) {
      if (fn !== "place" || !R.place(s, ...args)) throw Error("Ошибка расстановки");
    }
    if (s.phase === "draft") throw Error("Завершите расстановку");
    game = { s, draft, moves: [], revision: 0 };
  } else {
    game = JSON.parse(fs.readFileSync(file, "utf8"));
  }

  const { s, moves } = game;
  const start = s.log.length;
  let rejected;
  const preview = command === "preview";
  if (command === "play" || preview) {
    if (s.phase === "end" || input.revision !== game.revision || input.side !== s.active)
      throw Error("Проверьте очередь и версию снимка");
    if (!Array.isArray(input.actions) || !input.actions.length) throw Error("Нет действий");
    const turn = s.turn;
    if (moves.at(-1)?.turn !== turn) moves.push({ turn, active: s.active, actions: [], comment: "" });
    const move = moves.at(-1);
    for (const action of input.actions) {
      if (s.turn !== turn || s.phase === "end" || !Array.isArray(action) ||
          !commands.has(action[0]) || !R[action[0]](s, ...action.slice(1))) {
        rejected = action;
        break;
      }
      move.actions.push(action);
    }
    if (input.comment) move.comment = (move.comment + " " + input.comment).trim();
    if (!preview) game.revision++;
  } else if (!fresh && command !== "status") throw Error("Ожидается init, status или play");

  const image = path.resolve(directory, preview ? "preview.png" : 'board-' + game.revision + '.png');
  if (command !== "status" || !fs.existsSync(image)) fs.writeFileSync(image, snapshot(s));
  if (!preview && command !== "status") {
    fs.writeFileSync(file + ".tmp", JSON.stringify(game));
    fs.renameSync(file + ".tmp", file);
  }
  return { image, preview, info: boardInfo(s), revision: game.revision, turn: s.turn, side: s.active, phase: s.phase,
    field: s.field, disabled: s.disabled, stock: s.stock, move: s.move, usedClones: s.usedClones,
    turnedPawns: s.turnedPawns, maneuverDirection: s.maneuverDirection,
    winner: s.winner, cataclysm: s.cataclysm, position: position(s), rejected,
    events: s.log.slice(start) };
}

module.exports = referee;
if (require.main === module) {
  const [directory, command, input] = process.argv.slice(2);
  console.log(JSON.stringify(referee(directory, command, input && JSON.parse(input))));
}
