import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {files,selectVersion} from "./update.mjs";

test("Обновление · одна ревизия, повторный запуск, сбои и сохранность исходной игры",async t=>{
  const base=mkdtempSync(join(tmpdir(),"Мои игры "));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const cache=join(base,"cache");
  writeFileSync(join(base,"game.js"),"old");
  let value="a",mode="",checks=0,downloads=0;
  const request=async url=>{
    if(mode==="offline") throw Error("offline");
    const sha=value.repeat(40);
    if(url.endsWith("/commits/main")) return Response.json({sha});
    if(url.includes("/git/trees/")){
      assert.ok(url.includes(sha));
      const id=createHash("sha1").update("blob 1\0"+value).digest("hex");
      return Response.json({tree:files.map(path=>({path,type:"blob",sha:id}))});
    }
    assert.ok(url.startsWith("https://raw.githubusercontent.com/rts364/GameNewChess/"+sha+"/"));
    downloads++;
    return new Response(mode==="corrupt" ? "?" : value);
  };
  const validate=dir=>{
    checks++;
    if(mode==="broken") throw Error("incompatible");
    mkdirSync(join(dir,"node_modules"));
  };
  const run=()=>selectVersion({base,cache,request,validate});
  mode="offline";
  assert.equal(await run(),base);
  mode="";
  const first=await run();
  assert.notEqual(first,base);
  assert.equal(await run(),first);
  assert.equal(downloads,files.length);
  assert.equal(checks,1);
  value="b";
  for(mode of ["offline","corrupt","broken"]){
    assert.equal(await run(),first);
    assert.equal(readFileSync(join(first,"game.js"),"utf8"),"a");
    assert.equal(readdirSync(cache).length,2);
  }
  mode="";
  assert.notEqual(await run(),first);
  value="c";
  assert.equal(readFileSync(join(await run(),"game.js"),"utf8"),"c");
  assert.equal(readdirSync(cache).length,3);
  assert.equal(readFileSync(join(base,"game.js"),"utf8"),"old");
});
