import { createHash, randomUUID } from "node:crypto";
import { execSync, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const version = "2026.12.2";
const hashes = {
  "cloudflared-darwin-amd64.tgz":"f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97",
  "cloudflared-darwin-arm64.tgz":"9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3",
  "cloudflared-linux-amd64":"758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2",
  "cloudflared-linux-arm64":"4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947",
  "cloudflared-windows-amd64.exe":"6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264"
};

async function binary(dir) {
  try {
    execFileSync("cloudflared", ["--version"], {stdio:"ignore"});
    return "cloudflared";
  } catch {}
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const name = process.platform === "win32" ? "cloudflared-windows-amd64.exe" :
    "cloudflared-"+process.platform+"-"+arch+(process.platform==="darwin"?".tgz":"");
  if (!hashes[name]) throw Error("Установите cloudflared для этой платформы.");
  console.log("Загружаю cloudflared с GitHub…");
  const response = await fetch("https://github.com/cloudflare/cloudflared/releases/download/"+version+"/"+name,
    {signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw Error("Загрузка cloudflared · HTTP "+response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== hashes[name])
    throw Error("Контрольная сумма cloudflared не совпала.");
  const file = join(dir,name);
  writeFileSync(file,bytes,{mode:0o700});
  if (!name.endsWith(".tgz")) return file;
  execFileSync("tar",["-xzf",file,"-C",dir]);
  return join(dir,"cloudflared");
}

async function check(url) {
  const response = await fetch(url,{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),
    headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{}})
  });
  const result = await response.json();
  return result.result?.tools?.some(tool=>tool.name==="chess_start");
}

async function start() {
  if (!existsSync("node_modules/@modelcontextprotocol/ext-apps"))
    execSync("npm ci --no-fund --no-audit",{stdio:"inherit"});
  const {server} = await import("./server.mjs");
  const dir = mkdtempSync(join(tmpdir(),"chessgame-"));
  const endpoint = "/"+randomUUID()+"/mcp";
  const game = server(endpoint);
  let child;
  try {
    const command = await binary(dir);
    await new Promise((resolve,reject)=>game.once("error",reject).listen(0,"127.0.0.1",resolve));
    const local = "http://127.0.0.1:"+game.address().port;
    if (!await check(local+endpoint)) throw Error("Локальная проверка MCP не прошла.");
    console.log("Сервер готов. Подключаю Cloudflare…");
    child = spawn(command,["tunnel","--no-autoupdate","--url",local],{cwd:dir,stdio:["ignore","ignore","pipe"]});
    let log="", checking=false, stopped=false, timedOut=false;
    const stop = ()=>{stopped=true;child.kill();};
    process.once("SIGINT",stop);
    process.once("SIGTERM",stop);
    const timeout = setTimeout(()=>{ timedOut=true; stop(); },90000);
    try {
      child.stderr.on("data",chunk=>{
        log=(log+chunk).slice(-4096);
        const host=log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
        if (!host || checking || stopped) return;
        checking=true;
        const url=host+endpoint;
        (async()=>{
          while(!stopped && child.exitCode===null && !child.signalCode) {
            if (await check(url).catch(()=>false)) {
              clearTimeout(timeout);
              console.log("\nАдрес MCP для ChatGPT\n"+url+"\n\nНе публикуйте ссылку. Для остановки нажмите Ctrl+C.");
              return;
            }
            await wait(1500);
          }
        })();
      });
      const code=await new Promise((resolve,reject)=>child.once("error",reject).once("exit",resolve));
      if (timedOut) throw Error("За 90 секунд не удалось подтвердить внешний адрес MCP.");
      if (code!==0 && code!==null) throw Error(log.trim().split("\n").at(-1));
    } finally {clearTimeout(timeout);}
  } finally {
    game.close();
    rmSync(dir,{recursive:true,force:true});
  }
}
start().catch(e=>{console.error("Запуск не удался.",e.message);process.exitCode=1;});
