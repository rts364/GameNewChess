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
  // Keep the entire first rank below the status strip, including the crowns.
  const header = 40;
  const frame = createCanvas(canvas.width, canvas.height + header);
  const ctx = frame.getContext("2d");
  ctx.drawImage(canvas, 0, header);
  ctx.fillStyle = "#102336";
  ctx.fillRect(0, 0, canvas.width, header);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const sides = ["Белый", "Чёрный"];
  const status = state.phase === "end"
    ? (state.winner === "draw" ? "Ничья" : "Победил " + sides[state.winner])
    : sides[state.active];
  ctx.fillText(`Ход ${state.turn}  ·  ${status}      |      Запуски  ${state.cataclysm.launches} / ${R.launchLimit}`, canvas.width / 2, header / 2);
  return frame.toBuffer("image/png");
}

module.exports = snapshot;
