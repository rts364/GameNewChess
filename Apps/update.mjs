import { createHash } from "node:crypto";
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const repo = "rts364/GameNewChess";
const api = "https://api.github.com/repos/" + repo;
const hash = data => createHash("sha256").update(data).digest("hex");
const directory = join(process.env.LOCALAPPDATA || join(homedir(), ".cache"),
  "ChessGame", hash(root).slice(0,16));
const sha = /^[0-9a-f]{40}$/;
const buildName = /^build-[a-zA-Z0-9]{6}$/;
// Only files used by the Apps SDK runtime and its acceptance tests.
export const files = [
  "package.json","package-lock.json","Rules.md","index.html","game.css","game.js",
  "game-board.js","game-cards.js","game-puzzles.js","game-rules.js",
  "Playtests/README.md","Playtests/Players/Player.md","Playtests/board-info.js","Playtests/snapshot.js",
  "Apps/server.mjs","Apps/server.test.mjs","Apps/widget.css","Apps/widget.js","Apps/tunnel.mjs"
];

function blob(bytes) {
  return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
}
function matches(dir, entries) {
  try {
    return files.every((name,i)=>blob(readFileSync(join(dir,name)))===entries[i]);
  } catch { return false; }
}

function verify(cwd) {
  execSync("npm ci --ignore-scripts --no-audit --no-fund", {cwd,stdio:"inherit",timeout:180000});
  for (const args of [["--check","Apps/tunnel.mjs"],["--test","Apps/server.test.mjs"]]) {
    execFileSync(process.execPath,args,{cwd,stdio:"pipe",timeout:60000});
  }
}

export async function selectVersion({base=root, cache=directory, request=fetch, validate=verify}={}) {
  const pointer = join(cache,"active.json");
  let previous;
  try {
    const saved=JSON.parse(readFileSync(pointer,"utf8"));
    if (sha.test(saved.commit) && buildName.test(saved.folder)) {
      const dir=join(cache,saved.folder);
      if (existsSync(join(dir,"node_modules")) && matches(dir,saved.entries))
        previous={...saved,dir};
    }
  } catch { /* First launch or a damaged cache. */ }
  let stage;
  try {
    const signal=AbortSignal.timeout(45000);
    async function get(url) {
      const response=await request(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
        redirect:"error",headers:{"User-Agent":"ChessGame-updater","Cache-Control":"no-cache"}});
      if(!response.ok) throw Error("GitHub HTTP "+response.status);
      return response;
    }
    const {sha:commit}=await (await get(api+"/commits/main")).json();
    if(!sha.test(commit)) throw Error("Некорректная версия GitHub");
    if(previous?.commit===commit) {
      console.log("Версия актуальна · "+commit.slice(0,8));
      return previous.dir;
    }
    const tree=await (await get(api+"/git/trees/"+commit+"?recursive=1")).json();
    if(tree.truncated) throw Error("Неполный список файлов");
    const entries=files.map(name=>{
      const item=tree.tree.find(x=>x.path===name);
      if(item?.type!=="blob" || !sha.test(item.sha)) throw Error("Не найден "+name);
      return item.sha;
    });
    if(previous && matches(previous.dir,entries)) return previous.dir;
    if(!previous && matches(base,entries)) return base;
    console.log("Проверяю сборку "+commit.slice(0,8)+"…");
    mkdirSync(cache,{recursive:true});
    stage=mkdtempSync(join(cache,"build-"));
    const pending=files.map((name,i)=>({name,id:entries[i]}));
    async function download() {
      while(pending.length) {
        const {name,id}=pending.shift();
        let data;
        for(const dir of [previous?.dir,base]) {
          if(!dir || !existsSync(join(dir,name))) continue;
          const local=readFileSync(join(dir,name));
          if(blob(local)===id){ data=local; break; }
        }
        if(!data) {
          const response=await get("https://raw.githubusercontent.com/"+repo+"/"+commit+"/"+name);
          data=Buffer.from(await response.arrayBuffer());
          if(blob(data)!==id) throw Error("Не совпало содержимое "+name);
        }
        const target=join(stage,name);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,data);
      }
    }
    const results=await Promise.allSettled(Array.from({length:4},download));
    const failed=results.find(r=>r.status==="rejected");
    if(failed) throw failed.reason;
    await validate(stage);
    const folder=basename(stage);
    const tmp=join(stage,"active.tmp");
    writeFileSync(tmp,JSON.stringify({commit,folder,entries,backup:previous?.folder}));
    renameSync(tmp,pointer);
    const ready=stage;
    stage=undefined;
    // Retain one prior installation. Never remove the original game directory.
    const old=previous?.backup;
    if(buildName.test(old) && old!==folder && old!==previous.folder) {
      try { rmSync(join(cache,old),{recursive:true,force:true}); } catch {}
    }
    console.log("Установлена проверенная версия "+commit.slice(0,8));
    return ready;
  } catch(e) {
    console.warn("Обновление пропущено ("+e.message+"). Запускаю сохранённую игру.");
    return previous?.dir || base;
  } finally {
    if(stage) try { rmSync(stage,{recursive:true,force:true}); } catch {}
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  console.log("Проверяю обновления Royal Salvo на GitHub…");
  const dir=await selectVersion();
  await import(pathToFileURL(join(dir,"Apps/tunnel.mjs")).href);
}
