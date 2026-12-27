import test from "node:test";
import assert from "node:assert/strict";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {server} from "./server.mjs";

test("Apps SDK · белые из виджета, снимок и продолжение чёрных", async t=>{
  const http=server("/test/mcp");
  await new Promise(resolve=>http.listen(0,"127.0.0.1",resolve));
  const client=new Client({name:"test",version:"1.0.0"});
  t.after(async()=>{await client.close();http.close();});
  const base="http://127.0.0.1:"+http.address().port;
  assert.equal((await fetch(base+"/mcp")).status,404);
  await client.connect(new StreamableHTTPClientTransport(new URL(base+"/test/mcp")));
  const {tools}=await client.listTools();
  const uri=tools.find(t=>t.name==="chess_start")._meta.ui.resourceUri;
  assert.ok(!tools.find(t=>t.name==="chess_black")._meta?.ui?.resourceUri);
  assert.deepEqual(tools.find(t=>t.name==="chess_sync")._meta.ui.visibility,["app"]);
  const [widget]=(await client.readResource({uri})).contents;
  assert.match(widget.mimeType,/mcp-app/);
  assert.match(widget.text,/mountBoard/);
  const call=(name,args={})=>client.callTool({name,arguments:args});
  const start=await call("chess_start");
  const {game}=start.structuredContent;
  assert.equal(start._meta.state.active,0);
  const batch=(revision,...list)=>({game,revision,actions:list.map(([command,...args])=>({command,args}))});
  const white=batch(0,["startAt",2,9],["moveTo",2,5,9],["launch",1,0],["endPawns"]);
  assert.ok((await call("chess_white",batch(0,["startAt",2,9]))).isError);
  assert.equal((await call("chess_white",white)).structuredContent.side,1);
  assert.ok((await call("chess_white",white)).isError);
  const position=await call("chess_position",{game});
  assert.equal(position.content[1].type,"image");
  assert.equal(position.structuredContent.info.moving,3);
  const black=async(...args)=>call("chess_black",{...batch(...args),plan:"Занять центр"});
  const partial=await black(1,["startsMove",2],["moveTo",3,99,99]);
  assert.equal(partial.structuredContent.phase,"move");
  const next=await black(2,["moveTo",3,5,2],["moveTo",4,2,2],["launch",3,2],["launch",4,1],["endPawns"],["startsMove",2]);
  const sync=await call("chess_sync",{game,revision:1});
  assert.deepEqual(sync._meta.state,next._meta.state);
  assert.equal(sync._meta.replay.before.phase,"choose");
  assert.deepEqual(sync._meta.replay.batches.map(b=>[b.revision,b.actions.length]),[[2,1],[3,5]]);
  assert.ok(!(await call("chess_sync",{game,revision:3}))._meta);
  assert.equal(next.structuredContent.turn,3);
  assert.equal(next._meta.state.phase,"choose");
  assert.equal(next._meta.state.active,0);
  const resumed=await call("chess_resume",{game});
  assert.deepEqual(resumed._meta,sync._meta);
});

test("chess_preview · три хода, запрет встречного запуска и неизменность партии", async t=>{
  const http=server("/test/mcp");
  await new Promise(resolve=>http.listen(0,"127.0.0.1",resolve));
  const client=new Client({name:"preview",version:"1.0.0"});
  t.after(async()=>{await client.close();http.close();});
  await client.connect(new StreamableHTTPClientTransport(
    new URL("http://127.0.0.1:"+http.address().port+"/test/mcp")));
  const {tools}=await client.listTools();
  assert.equal(tools.find(t=>t.name==="chess_preview").annotations.readOnlyHint,true);
  const call=(name,args={})=>client.callTool({name,arguments:args});
  const {game}=(await call("chess_start")).structuredContent;
  const actions=(...list)=>list.map(([command,...args])=>({command,args}));
  const move=(distance,...list)=>actions(["startsMove",distance],...list,["endPawns"]);
  const line=[
    move(3,["moveTo",1,2,8],["moveTo",2,5,8],["launch",1,0]),
    move(3,["moveTo",3,5,3],["moveTo",4,4,1],["launch",3,2],["launch",4,2]),
    move(3,["moveTo",1,0,7],["moveTo",2,7,7],["launch",1,0],["launch",2,0],["maneuver",5,1]),
    [...move(3,["moveTo",3,5,0],["moveTo",4,2,2],["launch",4,2],["launch",3,2],["maneuver",7,1]),
      ...actions(["resolve",2,4,0])],
    [...move(3,["moveTo",1,2,6],["moveTo",2,7,5],["launch",1,0],["maneuver",8,1]),
      ...actions(["resolve",7,5,0])],
    move(3,["moveTo",3,3,1],["moveTo",4,1,0],["launch",3,2],["launch",4,2],["maneuver",7,-1]),
    [...move(3,["moveTo",1,4,7],["moveTo",2,7,1],["launch",1,0],["launch",2,3],["maneuver",9,-1]),
      ...actions(["resolve",2,3,2])]
  ];
  const preview=(revision,actions,replies=[])=>call("chess_preview",{game,revision,actions,replies});
  assert.ok((await preview(0,line[1])).isError);
  const resume=()=>call("chess_resume",{game});
  let steps;
  for (const [revision,actions] of line.entries()) {
    if (revision===1) {
      const before=await resume();
      const p=await preview(1,actions,line.slice(2,4));
      assert.equal(p.structuredContent.rejected,null);
      steps=p.structuredContent.steps;
      assert.deepEqual(steps.map(s=>s.complete),[true,true,true]);
      assert.ok(!p._meta);
      assert.deepEqual(await resume(),before);
    }
    const result=await call(revision%2?"chess_black":"chess_white",
      {game,revision,actions,...(revision%2?{plan:"Контроль центра"}:{})});
    assert.equal(result.structuredContent?.turn,revision+2,JSON.stringify(result.content[0]).slice(0,200));
    if (revision>=1 && revision<=3) assert.deepEqual(result._meta.state.pieces,steps[revision-1].pieces);
  }
  const before=await resume();
  assert.ok((await preview(6,line[1])).isError);
  const plan=actions(["startsMove",2],["moveTo",3,2,0],["moveTo",4,0,1],["launch",4,1]);
  const partial=await preview(7,plan.slice(0,1),[line[2]]);
  assert.equal(partial.structuredContent.steps.length,1);
  assert.equal(partial.structuredContent.steps[0].complete,false);
  const {rejected,steps:[last]}=(await preview(7,plan)).structuredContent;
  assert.deepEqual(rejected,{step:0,index:3,action:plan[3]});
  assert.deepEqual(last.info.launch.find(([id])=>id===4),[4,[0,2,3]]);
  assert.deepEqual(await resume(),before);
});

test("ngrok · секрет остаётся при перезапуске и меняется вместе с доменом",async t=>{
  const {permanentAddress}=await import("./tunnel.mjs");
  const {mkdtempSync,rmSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const dir=mkdtempSync(join(tmpdir(),"chess-domain-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const first=permanentAddress("https://my-test.ngrok-free.dev/",dir);
  assert.deepEqual(permanentAddress("my-test.ngrok-free.dev",dir),first);
  assert.match(first.endpoint,/^\/[0-9a-f-]{36}\/mcp$/);
  assert.notEqual(permanentAddress("another.ngrok-free.app",dir).endpoint,first.endpoint);
  assert.throws(()=>permanentAddress("test.ngrok-free.dev.example.org",dir));
});

test("Туннель · отличает предыдущий запуск и скрывает содержимое журнала",async t=>{
  const {check,tunnelError}=await import("./tunnel.mjs");
  const http=server("/test/mcp");
  http.prependListener("request",(_req,res)=>res.setHeader("x-chessgame-instance","current"));
  await new Promise(resolve=>http.listen(0,"127.0.0.1",resolve));
  t.after(()=>http.close());
  const url="http://127.0.0.1:"+http.address().port+"/test/mcp";
  assert.equal(await check(url,"previous"),false);
  assert.equal(await check(url,"current"),true);
  const msg=tunnelError("ERROR: private-value ERR_NGROK_334\r\nERROR: ",1);
  assert.match(msg,/ERR_NGROK_334.*занят/);
  assert.doesNotMatch(msg,/private-value/);
  assert.match(tunnelError("ERR_NGROK_108",1),/лимит/);
});
