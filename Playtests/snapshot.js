const fs = require("node:fs");
const vm = require("node:vm");
const { createCanvas } = require("@napi-rs/canvas");
const R = require("../game-rules");

// Run the game's board renderer with a fixed camera and no interactive controls.
const source = fs.readFileSync(require.resolve("../game-board"), "utf8");
const createBoard = vm.runInNewContext(source + "\ncreateChessBoard", {
  ChessRules: R,
  window: { devicePixelRatio: 1 },
  document: { getElementById: () => ({ addEventListener() {}, replaceChildren() {} }) },
  ResizeObserver: class { observe() {} }
});

function snapshot(state) {
  const canvas = createCanvas(1080, 960);
  canvas.getBoundingClientRect = () => ({ width: 1080, height: 960 });
  canvas.addEventListener = () => {};
  const draw = createBoard(canvas);
  draw(state, { targets: [] });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#102336";
  ctx.fillRect(0, 0, canvas.width, 40);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  const sides = ["Белый", "Чёрный"];
  const status = state.phase === "end"
    ? (state.winner === "draw" ? "Ничья" : "Победил " + sides[state.winner])
    : sides[state.active];
  ctx.fillText(`Ход ${state.turn}  ·  ${status}      |      Запуски  ${state.cataclysm.launches} / ${R.launchLimit}`, canvas.width / 2, 20);
  return canvas.toBuffer("image/png");
}

module.exports = snapshot;
