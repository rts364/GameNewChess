import { randomUUID } from "node:crypto";
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));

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
  const endpoint = "/"+randomUUID()+"/mcp";
  const game = server(endpoint);
  let child;
  try {
    await new Promise((resolve,reject)=>game.once("error",reject).listen(0,"127.0.0.1",resolve));
    const local = "http://127.0.0.1:"+game.address().port;
    if (!await check(local+endpoint)) throw Error("Локальная проверка MCP не прошла.");
    console.log("Сервер готов. Подключаю ngrok…");
    child = spawn("ngrok",["http",local,"--log=stdout","--log-format=json","--inspect=false"],
      {stdio:["ignore","pipe","pipe"]});
    let errorCode="", checking=false, stopped=false, timedOut=false;
    const stop = ()=>{stopped=true;child.kill();};
    process.once("SIGINT",stop);
    process.once("SIGTERM",stop);
    const timeout = setTimeout(()=>{ timedOut=true; stop(); },90000);
    try {
      function onLine(line) {
        const code=line.match(/\bERR_NGROK_\d+\b/)?.[0];
        if(code) errorCode=code;
        if(checking || stopped) return;
        let host;
        try {
          const event=JSON.parse(line);
          if(event.msg!=="started tunnel") return;
          const url=new URL(event.url);
          if(url.protocol!=="https:" || url.username || url.password) return;
          host=url.origin;
        } catch {return;}
        checking=true;
        const url=host+endpoint;
        (async()=>{
          while(!stopped && child.exitCode===null && !child.signalCode) {
            if (await check(url).catch(()=>false)) {
              if(stopped || child.exitCode!==null || child.signalCode) return;
              clearTimeout(timeout);
              console.log("\nАдрес MCP для ChatGPT\n"+url+"\n\nНе публикуйте ссылку. Для остановки нажмите Ctrl+C.");
              return;
            }
            await wait(1500);
          }
        })();
      }
      for(const input of [child.stdout,child.stderr]) createInterface({input}).on("line",onLine);
      await new Promise((resolve,reject)=>child.once("error",reject).once("close",resolve))
        .catch(err=>{
          if(err.code==="ENOENT") throw Error("ngrok не найден. Проверьте ngrok version в PowerShell и доступность ngrok.exe в PATH.");
          throw err;
        });
      if (timedOut) throw Error("За 90 секунд не удалось подтвердить внешний адрес MCP.");
      if (!stopped) throw Error("ngrok завершился. "+errorCode+" Проверьте ngrok config check и другие запущенные туннели.");
    } finally {clearTimeout(timeout);}
  } finally {
    game.close();
    child?.kill();
  }
}
start().catch(e=>{console.error("Запуск не удался.",e.message);process.exitCode=1;});
