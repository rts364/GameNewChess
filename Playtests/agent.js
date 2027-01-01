const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const R = require("../game-rules");
const snapshot = require("./snapshot");
const boardInfo = require("./board-info");

const read = file => fs.readFileSync(path.join(__dirname, file), "utf8");
const commands = ["startsMove", "moveTo", "cataclysm", "clone", "endTurn", "launch",
  "maneuver", "endPawns", "resolve", "endClashes"];
const allowed = new Set([...commands, "moveFigure", "startAt"]);
const instructions = [
  read("../Rules.md"), read("Players/Player.md"),
  "Ты играешь чёрными (1) против человека (0), Демо. Сверь снимок и координаты, проверь безопасность.",
  "Верни короткий замысел по-русски и как можно больше действий до конца своей очереди.",
  "args — массив целых чисел. A1=[0,0], F3=[5,2]. Направления 0 вверх, 1 вправо, 2 вниз, 3 влево.",
  "choose: startsMove(distance), затем move: moveTo(id,x,y) по порядку фигур. cataclysm(x).",
  "reinforce: clone(id,x,y) или endTurn(). launch(id,dir) каждой доступной фигурой.",
  "pawns: maneuver(id,rotation) с -1 или 1 по желанию, затем endPawns().",
  "clashes: resolve(x,y,код) для разлёта (первый — код % 4, второй — напротив для 0–3, справа для 4–7, слева для 8–11), resolve(x,y) для остальных или endClashes().",
  "Пустые этапы пропускаются автоматически. Продолжай с текущего этапа."
].join("\n");
const schema = {
  type: "object", additionalProperties: false, required: ["plan", "actions"],
  properties: {
    plan: { type: "string" },
    actions: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["command", "args"],
      properties: { command: {type: "string", enum: commands}, args: {type: "array", items: {type: "integer"}} }
    }}
  }
};

function apply(s, action) {
  if (!Array.isArray(action) || !allowed.has(action[0]) || s.phase === "end") return false;
  const [name, ...args] = action;
  if (name === "moveTo" && (s.phase !== "move" || R.movingFigure(s)?.id !== args[0])) return false;
  if (name === "startAt" && s.phase !== "choose") return false;
  return R[name](s, ...args);
}

async function reply(s, key, request = fetch) {
  const info = boardInfo(s);
  if (s.phase === "cataclysm") info.columns = R.cataclysmTargets(s);
  const position = {...s, log: s.log.slice(-12), info};
  const response = await request("https://api.openai.com/v1/responses", {
    method: "POST", signal: AbortSignal.timeout(60000),
    headers: {"Content-Type": "application/json", Authorization: "Bearer " + key},
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini", store: false, instructions,
      max_output_tokens: 1200,
      input: [{role: "user", content: [
        {type: "input_text", text: JSON.stringify(position)},
        {type: "input_image", image_url: "data:image/png;base64," + snapshot(s).toString("base64")}
      ]}],
      text: {format: {type: "json_schema", name: "move", strict: true, schema}}
    })
  });
  if (!response.ok) return {error: "OpenAI API · HTTP " + response.status +
    ({401: " · Проверьте ключ", 429: " · Проверьте баланс и лимиты", 404: " · Проверьте модель"}[response.status] || "")};
  const output = (await response.json()).output.flatMap(item => item.content || []);
  const {plan, actions} = JSON.parse(output.find(item => item.type === "output_text").text);
  const accepted = [];
  for (const {command, args} of actions) {
    if (s.active !== 1 || !commands.includes(command) || !args.every(Number.isSafeInteger)) break;
    const action = command === "maneuver" ? [command, [args[0]], args[1]] : [command, ...args];
    if (!apply(s, action)) break;
    accepted.push(action);
  }
  return accepted.length ? {plan, actions: accepted} : {error: "Судья отклонил действия модели."};
}

const files = new Set(["index.html", "game.css", "game-cards.css", "game-questions.js", "game.js", "game-board.js",
  "game-cards.js", "game-rules.js", "game-puzzles.js", "cards.png", "march.png", "cataclysm.svg"]);
function server(request = fetch) {
  let busy = false;
  return http.createServer(async (req, res) => {
    const host = "127.0.0.1:" + req.socket.localPort;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'none'");
    if (req.headers.host !== host) return res.writeHead(403).end();
    const file = req.url.split("?")[0].slice(1) || "index.html";
    if (req.method === "GET" && (files.has(file) || file === "opponent.js")) {
      const ext = path.extname(file);
      res.setHeader("Content-Type", {".html":"text/html", ".css":"text/css", ".js":"text/javascript",
        ".png":"image/png", ".svg":"image/svg+xml"}[ext]);
      if (file === "index.html") return res.end(read("../index.html").replace('<script src="game.js',
        `<script src="opponent.js" data-configured="${Boolean(process.env.OPENAI_API_KEY)}" defer></script><script src="game.js`));
      return res.end(fs.readFileSync(path.join(__dirname, file === "opponent.js" ? file : "../" + file)));
    }
    if (file !== "move" || req.method !== "POST" || req.headers.origin !== "http://" + host ||
        req.headers["content-type"] !== "application/json") return res.writeHead(403).end();
    res.setHeader("Content-Type", "application/json");
    const send = result => res.end(JSON.stringify(result));
    if (busy) return send({error: "Дождитесь предыдущего ответа."});
    busy = true;
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 256000) return res.writeHead(413).end();
      }
      const {history, key} = JSON.parse(body);
      const token = process.env.OPENAI_API_KEY || key;
      if (!token) return send({error: "Укажите ключ OpenAI API."});
      const s = R.start(R.demo);
      for (const action of history) if (!apply(s, action)) return send({error: "Ошибка истории партии."});
      if (s.active !== 1 || s.phase === "end") return send({error: "Сейчас нет хода чёрных."});
      send(await reply(s, token, request));
    } catch {
      send({error: "Не удалось получить ход. Проверьте соединение и настройки модели."});
    } finally { busy = false; }
  });
}
module.exports = server;
if (require.main === module) server().listen(3179, "127.0.0.1", () =>
  console.log("Игра с агентом · http://127.0.0.1:3179"));
