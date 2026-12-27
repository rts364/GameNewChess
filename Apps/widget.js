import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({name:"ChessGame",version:"2.0.0"},{});
const controls=document.getElementById("controls");
let mounted=false;
controls.textContent="Получаю позицию…";

app.ontoolresult = result => {
  if (mounted || !result._meta?.state) return;
  mounted=true;
  const {game}=result.structuredContent;
  let revision=-1, plan="", replacePosition, timer, busy=false;
  const actions=[];
  const call=(name,args={})=>app.callServerTool({name,arguments:{game,...args}});

  function button(label,run){
    const b=document.createElement("button");
    b.className="primary";
    b.textContent=label;
    b.onclick=run;
    controls.append(b);
  }

  function apply(response){
    const data=response.structuredContent;
    if(response.isError || data?.game!==game || !response._meta?.state) throw Error();
    if(data.revision>revision){
      revision=data.revision;
      plan=response._meta.plan;
      actions.length=0;
      const state=response._meta.state;
      if(replacePosition) replacePosition(state);
      else mountBoard({...ChessRules,start:()=>structuredClone(state)});
    }
    return data.side===1 && data.phase!=="end";
  }

  // Only refresh while waiting for black. Never replace an unfinished white turn.
  async function sync(){
    if(busy) return;
    clearTimeout(timer);
    busy=true;
    try {
      if(apply(await call("chess_sync"))) timer=setTimeout(sync,2500);
    } catch {
      controls.textContent="Не удалось получить позицию.";
      revision=-1;
      button("Обновить доску",sync);
    } finally {busy=false;}
  }

  async function submit(){
    if(busy || !actions.length) return;
    busy=true;
    controls.textContent="Передаю ход…";
    try {
      const response=await call("chess_white",{revision,actions:[...actions]});
      if(response.isError){
        controls.textContent="Ход отклонён. Проверьте последнюю позицию.";
        button("Обновить доску",()=>{revision=-1;sync();});
        return;
      }
      if(!apply(response)) return;
      try {
        try {
          await app.updateModelContext({content:[{type:"text",text:
            "ChessGame, партия "+game+". Ход чёрных. Получи chess_position, проверь chess_preview и сыграй через chess_black до хода белых. Доска обновится сама."}]});
        } catch { /* Older clients still have the game ID from chess_start. */ }
        if((await app.sendMessage({role:"user",content:[{type:"text",text:"Твой ход в ChessGame."}]})).isError) throw Error();
      } catch {
        controls.textContent="Ход сохранён. Напишите в чат «Твой ход в ChessGame».";
      }
      timer=setTimeout(sync,2500);
    } catch {
      controls.textContent="Нет подтверждения от сервера.";
      button("Повторить отправку",submit);
    } finally {busy=false;}
  }

  window.chessOpponent = (getState,execute,render,replace) => {
    replacePosition=replace;
    return {
      record([command,...args]){
        actions.push({command,args:command==="maneuver" ? [args[0][0],args[1]] : args});
      },
      render(){
        const s=getState();
        document.getElementById("goal").textContent="Вы — белые · ChatGPT — чёрные";
        if(s.phase==="end") {
          controls.querySelector("button")?.remove();
          if(actions.length) button("Сохранить результат",submit);
        } else if(s.active===1){
          controls.textContent=actions.length ? "Ваш ход готов." : "Ход чёрных. Доска обновится автоматически.";
          if(actions.length) button("Передать ход ChatGPT",submit);
        } else if(plan) {
          const note=document.createElement("p");
          note.textContent="Замысел чёрных · "+plan;
          controls.append(note);
        }
      }
    };
  };
  // The host may replay the original tool result when reopening the widget.
  sync();
};
app.connect().catch(()=>{controls.textContent="Открой игру через приложение в ChatGPT.";});
