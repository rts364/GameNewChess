import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("Одна доска принимает частичный и полный ход чёрных, затем новую очередь белых", async()=>{
  let mounted=0, state, opponent, poll, button, app, serverRevision=0;
  const submissions=[], messages=[];
  const controls={append(el){if(el.onclick) button=el;},querySelector(){return null;}};
  const position=(revision,active,phase="choose")=>({
    structuredContent:{game:"test",revision,side:active,phase},
    _meta:{state:{active,phase},plan:"Центр"}
  });
  const snapshots=[position(0,0),position(1,1),position(2,1,"move"),position(3,0),
    position(4,1),position(5,1,"end")];
  class App {
    constructor(){app=this;}
    async connect(){}
    async updateModelContext(){throw Error("unsupported");}
    async sendMessage(message){messages.push(message.content[0].text);return {};}
    async callServerTool({name,arguments:args}){
      if(name==="chess_white"){
        submissions.push(args);
        serverRevision++;
      }
      return snapshots[serverRevision];
    }
  }
  const window={};
  const code=readFileSync(new URL("./widget.js",import.meta.url),"utf8").replace(/^import .*?;/,"");
  runInNewContext(code,{App,window,ChessRules:{},structuredClone,
    document:{getElementById:()=>controls,createElement:()=>({})},
    setTimeout(fn){poll=fn;},clearTimeout(){poll=null;},
    mountBoard(rules){
      mounted++;
      state=rules.start();
      opponent=window.chessOpponent(()=>state,null,null,next=>{state=next;opponent.render();});
      opponent.render();
    }
  });
  app.ontoolresult(snapshots[0]);
  await new Promise(resolve=>setImmediate(resolve));
  async function submit(distance){
    opponent.record(["startsMove",distance]);
    state.active=1;
    opponent.render();
    await button.onclick();
  }
  await submit(2);
  serverRevision=2;
  await poll();
  assert.equal(state.phase,"move");
  serverRevision=3;
  await poll();
  assert.equal(state.active,0);
  assert.equal(poll,null);
  await submit(3);
  assert.deepEqual(submissions.map(s=>[s.revision,s.actions.length,s.actions[0].args[0]]),[[0,1,2],[3,1,3]]);
  assert.deepEqual(messages,["Твой ход в ChessGame.","Твой ход в ChessGame."]);
  serverRevision=5;
  await poll();
  assert.equal(state.phase,"end");
  assert.equal(poll,null);
  assert.equal(mounted,1);
});
