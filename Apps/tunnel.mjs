import { createHash, randomUUID } from "node:crypto";
import { execSync, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";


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

export function tunnelError(log, code) {
  // Never print stderr verbatim: ngrok may include credentials and URLs.
  const ids = [...new Set(log.match(/ERR_NGROK_\d+/g) || [])];
  const hints = [];
  if(ids.includes("ERR_NGROK_334") || /already online/i.test(log))
    hints.push("Адрес уже занят. Закройте предыдущий запуск Royal Salvo и повторите.");
  if(ids.includes("ERR_NGROK_108") || /simultaneous ngrok agent/i.test(log))
    hints.push("Достигнут лимит сеансов ngrok. Проверьте активные агенты в панели ngrok.");
  if(/authentication failed|authtoken/i.test(log))
    hints.push("Проверьте авторизацию ngrok на этом компьютере.");
  if(/dial tcp|no such host|tls handshake/i.test(log))
    hints.push("Проверьте сеть и доступность ngrok.");
  return ["Туннель завершился (код "+code+").",...ids,...hints].join(" ");
}

export async function check(url, instance) {
  const response = await fetch(url,{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),
    headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{}})
  });
  if(!response.ok || response.headers.get("x-chessgame-instance")!==instance) return false;
  const result = await response.json();
  return ["chess_start","chess_preview","chess_sync"].every(name=>result.result?.tools?.some(tool=>tool.name===name));
}

// Keep the secret outside the versioned app. A new hostname gets a new secret.
export function permanentAddress(domain, directory) {
  const host=domain.trim().toLowerCase().replace(/^https:\/\//,"").replace(/\/$/,"");
  if(!/^[a-z0-9][a-z0-9-]{0,62}\.ngrok-free\.(dev|app)$/.test(host))
    throw Error("Укажите личный домен ngrok-free.dev или ngrok-free.app без пути.");
  mkdirSync(directory,{recursive:true,mode:0o700});
  const file=join(directory,host+".id");
  if(!existsSync(file)) writeFileSync(file,randomUUID(),{flag:"wx",mode:0o600});
  const id=readFileSync(file,"utf8").trim();
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
    throw Error("Повреждён идентификатор Royal Salvo для ngrok.");
  return {origin:"https://"+host,endpoint:"/"+id+"/mcp"};
}

async function start() {
  process.chdir(fileURLToPath(new URL("../", import.meta.url)));
  if (!existsSync("node_modules/@modelcontextprotocol/ext-apps"))
    execSync("npm ci --no-fund --no-audit",{stdio:"inherit"});
  const {server} = await import("./server.mjs");
  const stable=process.env.CHESSGAME_NGROK_DOMAIN ?
    permanentAddress(process.env.CHESSGAME_NGROK_DOMAIN,
      join(process.env.LOCALAPPDATA || homedir(),"ChessGame","connections")) : null;
  const dir = mkdtempSync(join(tmpdir(),"chessgame-"));
  const endpoint = stable?.endpoint ?? "/"+randomUUID()+"/mcp";
  const game = server(endpoint);
  // A previous tunnel on the same domain may still answer tools/list.
  const instance=randomUUID();
  game.prependListener("request",(_req,res)=>res.setHeader("x-chessgame-instance",instance));
  let child;
  try {
    const command = stable ? "ngrok" : await binary(dir);
    await new Promise((resolve,reject)=>game.once("error",reject).listen(0,"127.0.0.1",resolve));
    const local = "http://127.0.0.1:"+game.address().port;
    if (!await check(local+endpoint,instance)) throw Error("Локальная проверка MCP не прошла.");
    console.log("Сервер готов. Подключаю "+(stable ? "ngrok" : "Cloudflare")+"…");
    const args=stable ? ["http",local,"--url="+stable.origin,"--inspect=false","--log=stderr"] :
      ["tunnel","--no-autoupdate","--url",local];
    child = spawn(command,args,{cwd:dir,stdio:["ignore","ignore","pipe"]});
    let log="", checking=false, stopped=false, timedOut=false;
    const stop = ()=>{stopped=true;child.kill();};
    process.once("SIGINT",stop);
    process.once("SIGTERM",stop);
    const timeout = setTimeout(()=>{ timedOut=true; stop(); },90000);
    try {
      function verify(host) {
        if (!host || checking || stopped) return;
        checking=true;
        const url=host+endpoint;
        (async()=>{
          while(!stopped && child.exitCode===null && !child.signalCode) {
            if (await check(url,instance).catch(()=>false) && !stopped && child.exitCode===null && !child.signalCode) {
              clearTimeout(timeout);
              console.log("\nАдрес MCP для ChatGPT\n"+url+"\n\nНе публикуйте ссылку. Для остановки нажмите Ctrl+C.");
              return;
            }
            await wait(1500);
          }
        })();
      }
      child.stderr.on("data",chunk=>{
        log=(log+chunk).slice(-4096);
        if(!stable) verify(log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0]);
      });
      if(stable) verify(stable.origin);
      const code=await new Promise((resolve,reject)=>child.once("error",reject).once("close",resolve));
      stopped=true;
      if (timedOut) throw Error("За 90 секунд не удалось подтвердить внешний адрес этого запуска. "+tunnelError(log,code));
      if (code!==0 && code!==null) throw Error(tunnelError(log,code));
    } finally {clearTimeout(timeout);}
  } finally {
    game.close();
    rmSync(dir,{recursive:true,force:true});
  }
}
if (["update.mjs","tunnel.mjs"].includes(basename(process.argv[1] || ""))) start().catch(e=>{
  console.error("Запуск не удался.",e.code==="ENOENT" && e.path==="ngrok" ?
    "Установите ngrok и перезапустите окно запуска." : e.message);
  process.exitCode=1;
});
