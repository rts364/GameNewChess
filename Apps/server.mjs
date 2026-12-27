import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import R from "../game-rules.js";
import boardInfo from "../Playtests/board-info.js";
import snapshot from "../Playtests/snapshot.js";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const uri = "ui://chessgame/board-v2.html";
const sdk = buildSync({entryPoints:[fileURLToPath(new URL("./widget.js", import.meta.url))],
  write:false, bundle:true, minify:true, format:"iife"}).outputFiles[0].text;
const scripts = ["game-rules.js","game-board.js","game-cards.js","game-puzzles.js"].map(read);
scripts.push("function mountBoard(ChessRules){\n" + read("game.js") + "\n}", sdk);
const css = read("game.css") + read("Apps/widget.css");
const html = read("index.html").replace(/<link rel="stylesheet"[\s\S]*?<\/head>/,
  () => "<style>" + css + "</style></head>").replace("</body>", () =>
  "<script>" + scripts.join("\n;\n").replaceAll("</script", "<\\/script") + "</script></body>");

const games = new Map();
const rules = read("Rules.md").split("## Десять действий")[1].split("## Отложенные механики")[0];
const instructions = read("Playtests/Players/Player.md").split("\n## ").slice(0,2).join("\n## ")
  .replaceAll("`preview`","chess_preview").replaceAll("`play`","chess_black").replaceAll("`comment`","plan") +
  "\nПеред записью проверь actions через chess_preview с текущими game и revision. " +
  "При rejected исправь план и повтори с начала. Для расчёта добавь replies с действиями белых, затем чёрных. " +
  "Проверь, что первый ход завершён. Объяви замысел и передай в chess_black только свои проверенные actions и plan." +
  "\nТы играешь чёрными. Демо. A1=[0,0], F3=[5,2]. 0 вверх, 1 вправо, 2 вниз, 3 влево. " +
  "Если осталась очередь чёрных, продолжай с новой revision. " +
  "После передачи очереди белым остановись.\n" +
  read("Playtests/README.md").split("Для движения используй ")[1].split("\n")[0] +
  " Аргументы maneuver передавай как [id,поворот]. В начале хода объяви номер, цвет и короткий план с координатами.";
const commands = ["startsMove","moveTo","moveFigure","cataclysm","clone","endTurn","launch","maneuver","endPawns","resolve","endClashes"];
const action = z.object({command:z.enum([...commands,"startAt"]),args:z.array(z.int()).max(3)});
const identity = {game:z.uuid(),revision:z.int().nonnegative()};
const failure = text => ({isError:true,content:[{type:"text",text}]});
const view = {ui:{resourceUri:uri},"openai/outputTemplate":uri,"openai/widgetAccessible":true};
function details(s) {
  return {pieces:s.pieces,info:boardInfo(s),move:s.move,cataclysm:s.cataclysm,
    columns:R.cataclysmTargets(s),log:s.log.slice(-10)};
}

function result(g, inspect=false) {
  const {s, game, revision} = g;
  const content = [{type:"text",text: inspect ? instructions + (s.turn===2 && s.phase==="choose" ? "\n"+rules : "") :
    s.phase==="end" ? "Партия завершена." : s.active ? "Продолжай ход чёрных." : "Белые ходят на открытой доске. Не вызывай chess_resume без просьбы игрока."}];
  if (inspect) content.push({type:"image",mimeType:"image/png",data:snapshot(s).toString("base64")});
  return {content,structuredContent:{game,revision,turn:s.turn,side:s.active,phase:s.phase,
    winner:s.winner ?? null, ...(inspect ? details(s) : {})},
    _meta:{state:s,plan:g.plan}};
}

// Both preview and play keep only the legal prefix of a single turn.
function simulate(s, actions) {
  const side = s.active;
  let accepted = 0;
  for (const {command,args} of actions) {
    if (s.active !== side || s.phase === "end") break;
    const next = structuredClone(s);
    if (command==="startAt" && (side || next.phase!=="choose")) break;
    if (command==="moveTo" && (next.phase!=="move" || R.movingFigure(next)?.id!==args[0])) break;
    if (!R[command](next,...(command==="maneuver" ? [[args[0]],args[1]] : args))) break;
    s = next;
    accepted++;
  }
  return {s,accepted,complete:s.active!==side || s.phase==="end"};
}

function preview({game,revision,actions,replies=[]}) {
  const g = games.get(game);
  if (!g || g.revision!==revision || g.s.active!==1 || g.s.phase==="end")
    return failure("Нужна актуальная позиция на ходу чёрных. Проверь chess_position.");
  let s = structuredClone(g.s);
  const steps = [];
  let rejected = null;
  for (const batch of [actions,...replies]) {
    const {s:next,accepted,complete} = simulate(s,batch);
    s = next;
    steps.push({accepted,complete,turn:s.turn,side:s.active,phase:s.phase,
      winner:s.winner ?? null,...details(s)});
    if (accepted < batch.length) {
      rejected = {step:steps.length-1,index:accepted,action:batch[accepted]};
      break;
    }
    if (!complete || s.phase==="end") break;
  }
  const text = rejected ? "Действие отклонено. Проверь rejected и info последнего шага." :
    !steps.at(-1).complete ? "Ход не завершён. Дополни действия и повтори расчёт." :
    s.phase==="end" ? "В расчёте партия завершена." : "Расчёт выполнен.";
  return {content:[{type:"text",text:text+" Партия не изменена."}],
    structuredContent:{game,revision,steps,rejected}};
}

function play(data, side) {
  const g = games.get(data.game);
  if (!g || g.revision !== data.revision || g.s.active !== side || g.s.phase === "end")
    return failure("Устаревшая доска или чужая очередь. Проверь chess_position.");
  const {s,accepted} = simulate(g.s,data.actions);
  if (s===g.s || (!side && !s.active && s.phase!=="end"))
    return failure("Ход не принят. Проверь chess_position и повтори с текущей позиции.");
  if (side) {
    // Only the last black turn is needed for animation, even after a suspended iframe resumes.
    g.replay ??= {before:g.s, batches:[]};
    g.replay.batches.push({revision:g.revision+1,plan:data.plan,actions:data.actions.slice(0,accepted)});
  } else {
    g.replay=null;
  }
  g.s=s;
  g.revision++;
  g.time=Date.now();
  if (side) g.plan=data.plan;
  return result(g, Boolean(side && s.active && s.phase!=="end"));
}

function createMcp() {
  const mcp = new McpServer({name:"ChessGame",version:"2.0.0"});
  registerAppResource(mcp,"Развилки",uri,{},async()=>({contents:[{
    uri,mimeType:RESOURCE_MIME_TYPE,text:html,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}
  }]}));
  const annotations = {readOnlyHint:false,destructiveHint:false,openWorldHint:false};
  registerAppTool(mcp,"chess_start",{description:"Начни партию ChessGame. Человек белыми на доске, ChatGPT чёрными. Жди хода белых.",
    inputSchema:{},annotations,_meta:view},async()=>{
    if (games.size>=100) return failure("Слишком много партий.");
    const g={game:randomUUID(),revision:0,time:Date.now(),s:R.start(R.demo),plan:""};
    games.set(g.game,g);
    return result(g);
  });
  registerAppTool(mcp,"chess_resume",{description:"Повторно открой последнюю подтверждённую доску по идентификатору партии.",
    inputSchema:{game:z.uuid()},annotations:{...annotations,readOnlyHint:true},_meta:view},
    async({game})=>{
      const g=games.get(game);
      if(!g) return failure("Партия не найдена.");
      const response=result(g);
      response._meta.replay=g.replay;
      return response;
    });
  registerAppTool(mcp,"chess_sync",{description:"Сверить версию открытой доски и получить принятые действия.",
    inputSchema:identity,annotations:{...annotations,readOnlyHint:true},
    _meta:{ui:{visibility:["app"]},"openai/visibility":"private","openai/widgetAccessible":true}},
    async({game,revision})=>{
      const g=games.get(game);
      if(!g) return failure("Партия не найдена.");
      if(g.revision===revision) return {content:[],structuredContent:{game,revision}};
      const response=result(g);
      response._meta.replay=g.replay;
      return response;
    });
  registerAppTool(mcp,"chess_white",{description:"Передать завершённый ход человека с доски.",
    inputSchema:{...identity,actions:z.array(action).min(1).max(64)},annotations,
    _meta:{ui:{visibility:["app"]},"openai/visibility":"private","openai/widgetAccessible":true}},
    async data=>play(data,0));
  mcp.registerTool("chess_position",{description:"Перед ходом чёрных получи снимок, координаты и доступные действия.",
    inputSchema:{game:z.uuid()},annotations:{...annotations,readOnlyHint:true}},async({game})=>
      games.has(game) ? result(games.get(game),true) : failure("Партия не найдена."));
  const batch = z.array(action).min(1).max(64);
  mcp.registerTool("chess_preview",{
    description:"Проверь actions чёрных без записи. replies содержит до двух массивов действий (белые, чёрные). " +
      "steps показывает позиции после каждого хода. При неполном ходе или ошибке расчёт остановится. Индексы rejected с нуля.",
    inputSchema:{...identity,actions:batch,replies:z.array(batch).max(2).optional()},
    annotations:{...annotations,readOnlyHint:true}},async data=>preview(data));
  mcp.registerTool("chess_black",{description:"Сделай ход чёрных после chess_position и проверки через chess_preview. Сначала объяви короткий замысел. Передай действия по порядку. При частичном ходе продолжай.",
    inputSchema:{...identity,plan:z.string().min(1).max(400),actions:z.array(action).min(1).max(64)},
    annotations},async data=>play(data,1));
  return mcp;
}

export function server(endpoint) {
  return http.createServer(async(req,res)=>{
    if(req.url!==endpoint) return res.writeHead(404).end();
    if(req.method!=="POST") return res.writeHead(405,{Allow:"POST"}).end();
    for(const [id,g] of games) if(Date.now()-g.time>86400000) games.delete(id);
    const mcp=createMcp();
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.on("close",()=>mcp.close());
    try {
      await mcp.connect(transport);
      await transport.handleRequest(req,res);
    } catch {
      if(!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const endpoint="/"+randomUUID()+"/mcp";
  server(endpoint).listen(3182,"127.0.0.1",()=>console.log("ChessGame · http://127.0.0.1:3182"+endpoint));
}
