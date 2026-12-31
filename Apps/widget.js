import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({name:"ChessGame",version:"2.0.0"},{});
const controls=document.getElementById("controls");
const toolbar=document.querySelector(".toolbar");
const R=ChessRules;
// The app hides the card panel that normally contains the launch count.
const turn=document.getElementById("turn");
const info=document.createElement("div");
info.className="turn-info";
turn.before(info);
const counter=document.createElement("output");
counter.hidden=true;
counter.title="Число запусков. При гибели каждой фигуры счётчик уменьшается вдвое.";
info.append(turn,counter);
function showPosition(s){
  updateGuide(s);
  counter.hidden=!R.enabled(s,"cataclysm");
  if(!counter.hidden) counter.textContent=`Катаклизм · ${s.cataclysm.launches}/${R.launchLimit}`;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function button(parent,label,click,style="outline"){
  const b=document.createElement("button");
  b.className=style;
  b.textContent=label;
  b.onclick=click;
  parent.append(b);
  return b;
}
// Keep the guide outside #controls so it stays open across actions and replay.
function createGuide(){
  const guide=document.createElement("details");
  guide.className="card-guide";
  guide.innerHTML=`<summary>Карточки действий</summary>
    <p class="guide-status"></p><div class="guide-list"></div>
    <p id="guide-rule" aria-live="polite" hidden></p>`;
  controls.after(guide);
  const list=guide.querySelector(".guide-list");
  const rule=guide.querySelector("#guide-rule");
  const status=guide.querySelector(".guide-status");
  const items=[];
  let selected=null;
  for(const [phase,group] of ChessCards.rows){
    const row=document.createElement("div");
    row.setAttribute("role","group");
    row.setAttribute("aria-label",phase);
    list.append(row);
    for(const [id,title,,text] of group){
      const type=id==="march" ? "Автоматически" : ChessCards.required.has(id) ? "Обязательно" : "По желанию";
      const description=id==="split" ?
        "Раз за ход разведите два объекта одного цвета на соседние клетки по разные стороны. Можно вытолкнуть за край. Пешка не может смотреть на уцелевшую фигуру из этой пары. Пути двух пешек не должны пересекаться." : text;
      const card=button(row,title,()=>{
        selected=selected===card ? null : card;
        for(const item of items) item.card.setAttribute("aria-expanded",String(item.card===selected));
        rule.hidden=!selected;
        rule.textContent=selected ? type+" · "+description : "";
      },"guide-card");
      card.dataset.id=id;
      card.setAttribute("aria-expanded","false");
      card.setAttribute("aria-controls",rule.id);
      items.push({id,title,card});
    }
  }
  return s=>{
    const available=ChessCards.availableCards(s);
    for(const {id,title,card} of items){
      card.hidden=!R.enabled(s,id);
      const active=available.has(id);
      card.classList.toggle("available",active);
      card.setAttribute("aria-label",title+(active ? ". Доступно" : "")+". Показать правило");
    }
    status.textContent=s.phase==="end" ? "Партия завершена" : !available.size ? "Нет доступных карт" :
      (s.active ? "Ход чёрных" : "Ваш ход")+" · золотые карты доступны";
  };
}
const updateGuide=createGuide();

const expand=button(toolbar,"На весь экран",async()=>{
  const mode=document.body.classList.contains("full") ? "inline" : "fullscreen";
  try {
    const actual=await app.requestDisplayMode({mode},{timeout:4000});
    if(actual.mode!==mode) throw Error();
    display(actual.mode);
  } catch {
    // Older ChatGPT hosts use the native bridge.
    try {
      if(!window.openai?.requestDisplayMode) throw Error();
      const response=await window.openai.requestDisplayMode({mode});
      display(response?.mode ?? mode);
    } catch {
      expand.textContent="Режим недоступен";
    }
  }
});
function display(mode){
  document.body.classList.toggle("full",mode==="fullscreen");
  expand.textContent=mode==="fullscreen" ? "В чат" : "На весь экран";
}
app.onhostcontextchanged=ctx=>{if(ctx.displayMode) display(ctx.displayMode);};
window.addEventListener("openai:set_globals",e=>{
  if(e.detail?.globals?.displayMode) display(e.detail.globals.displayMode);
});

function animationSteps(s,{command,args}){
  if(command==="moveTo"){
    const [id,x,y]=args;
    const route=R.moveRoutes(s,id).get(R.key(x,y));
    return route.map(([tx,ty])=>["moveFigure",id,tx,ty]);
  }
  if(command==="maneuver") return [[command,[args[0]],args[1]]];
  return [[command,...args]];
}

let mounted=false;
controls.textContent="Получаю позицию…";
app.ontoolresult=result=>{
  if(mounted || !result._meta?.state) return;
  mounted=true;
  const {game}=result.structuredContent;
  let memory=result._meta.memory;
  let memoryOpen=false;
  function showMemory(){
    if(!memory) return;
    const details=document.createElement("details");
    const title=document.createElement("summary");
    title.textContent="Память GPT · "+memory.count+" "+(memory.warning?"⚠":"");
    details.append(title);
    details.open=memoryOpen;
    details.ontoggle=()=>{if(details.isConnected) memoryOpen=details.open;};
    const score=memory.count ? "Чёрные · побед "+memory.wins+", ничьих "+memory.draws+", поражений "+memory.losses+"." :
      "После первой завершённой партии здесь появятся выводы для чёрных.";
    for(const text of [memory.warning,score,...memory.lessons].filter(Boolean)){
      const p=document.createElement("p");
      p.textContent=text;
      details.append(p);
    }
    controls.append(details);
  }
  let revision=result.structuredContent.revision;
  let state=result._meta.state, plan=result._meta.plan;
  let board, redraw, timer, syncing=false, sending=false, playing=false, skip=false;
  let hint="", manual=false, replay=result._meta.replay, failures=0;
  const actions=[];
  const prompt="Твой ход в ChessGame. Вызови chess_position для партии "+game+
    ", проверь план через chess_preview и сыграй чёрными через chess_black до передачи хода белым. Оставь открытую доску.";
  const waiting=()=>state.active===1 && state.phase!=="end";
  const refresh=button(toolbar,"Обновить",()=>sync(true));
  refresh.title="Получить последнюю позицию партии";
  const repeat=button(toolbar,"Повтор хода",()=>animate(replay,true));
  const status=document.createElement("span");
  status.setAttribute("role","status");
  status.className="sync-status";
  document.querySelector(".brand").append(status);

  function schedule(){
    clearTimeout(timer);
    if(waiting() && !document.hidden && failures<4)
      timer=setTimeout(()=>sync(),failures ? 5000 : 2400);
  }

  async function animate(record,all=false,from=0){
    if(!record || playing || (all && syncing)) return;
    playing=true;
    skip=false;
    const s=structuredClone(record.before);
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches && !all;
    refresh.disabled=repeat.disabled=true;
    turn.textContent="Развилки · Ход "+s.turn;
    const badge=document.getElementById("active-side");
    badge.dataset.side="1";
    badge.textContent="Ход чёрных";
    for(const button of document.querySelectorAll(".forecast button")) button.disabled=true;
    controls.innerHTML="<h2></h2><p></p><p class='instruction'></p>";
    const [idea,label]=controls.querySelectorAll("p");
    controls.querySelector("h2").textContent="Ход "+s.turn+" · Чёрные";
    button(controls,"Пропустить",()=>{skip=true;});
    try {
      for(const batch of record.batches){
        const show=all || batch.revision>from;
        if(show && !reduced){
          idea.textContent=batch.plan;
          showPosition(s);
          board.draw(s,{});
          await wait(950);
        }
        for(const action of batch.actions){
          for(const [command,...args] of animationSteps(s,action)){
            if(skip || document.hidden) return;
            const before=structuredClone(s);
            if(!R[command](s,...args)) throw Error("Действие не воспроизведено");
            if(!show || reduced) continue;
            showPosition(s);
            const launcher=command==="launch" ? R.piece(before,args[0]) : null;
            label.textContent=command==="moveFigure" ?
              R.coordinate(R.piece(before,args[0]).x,R.piece(before,args[0]).y)+" → "+R.coordinate(args[1],args[2]) :
              s.log.slice(before.log.length).join(" ");
            const duration=command==="moveFigure" ? 335 : 530;
            const start=performance.now();
            while(!skip && !document.hidden){
              const t=Math.min(1,(performance.now()-start)/duration);
              board.draw(s,{motion:{before,launcher,t:t*t*(3-2*t)}});
              if(t===1) break;
              await new Promise(requestAnimationFrame);
            }
          }
        }
      }
    } catch {
      status.textContent="Показана итоговая позиция";
    } finally {
      playing=false;
      refresh.disabled=repeat.disabled=false;
      board.restore(state);
    }
  }

  async function sync(user=false){
    if(syncing || playing || sending) return;
    syncing=true;
    clearTimeout(timer);
    refresh.disabled=true;
    try {
      const result=await app.callServerTool({name:"chess_sync",arguments:{game,revision}},{timeout:12000});
      if(result.isError) throw Error();
      failures=0;
      status.textContent="";
      const next=result.structuredContent.revision;
      if(next>revision && !sending){
        if(!result._meta?.state) throw Error();
        const from=revision;
        memory=result._meta.memory;
        state=result._meta.state;
        plan=result._meta.plan;
        replay=result._meta.replay;
        revision=next;
        // A lost chess_white reply can leave an accepted move without a chat message.
        manual=Boolean(hint && waiting() && !replay);
        actions.length=0;
        hint="";
        if(replay) await animate(replay,false,from);
        else board.restore(state);
      } else if(user) status.textContent="Доска актуальна";
    } catch {
      failures++;
      status.textContent="Нет связи · Обновить";
      if(failures>=4 && waiting()) controls.textContent="Нажми «Обновить» или попроси в чате chess_resume для этой партии.";
    } finally {
      syncing=false;
      refresh.disabled=false;
      schedule();
    }
  }

  async function submit(){
    if(sending || playing || !actions.length) return;
    sending=true;
    controls.textContent="Передаю ход…";
    try {
      const result=await app.callServerTool({name:"chess_white",arguments:{game,revision,actions}});
      if(result.isError || !result._meta?.state) throw Error();
      memory=result._meta.memory;
      revision=result.structuredContent.revision;
      state=result._meta.state;
      actions.length=0;
      replay=null;
      board.restore(state);
      if(!waiting()) return;
      try {
        const response=await app.sendMessage({role:"user",content:[{type:"text",text:prompt}]},{timeout:15000});
        if(response.isError) throw Error();
      } catch {
        manual=true;
        redraw();
      }
    } catch {
      hint="Нет подтверждения. Проверь связь и повтори отправку.";
      redraw();
    } finally {
      sending=false;
      if(syncing) schedule();
      else sync();
    }
  }

  window.chessOpponent=(getState,play,render,api)=>{
    board=api;
    redraw=render;
    return {
      compactCards:true,
      get locked(){return playing || sending;},
      record([command,...args]){
        actions.push({command,args:command==="maneuver" ? [args[0][0],args[1]] : args});
        // Only a local action can hand over the turn, never redraw, sync or replay.
        const s=getState();
        if(s.active===1 && s.phase!=="end") queueMicrotask(submit);
      },
      render(){
        const s=getState();
        showPosition(s);
        repeat.hidden=!replay || !!actions.length;
        document.getElementById("goal").textContent="Вы — белые · ChatGPT — чёрные";
        if(s.phase==="end"){
          controls.querySelector("button")?.remove();
          if(actions.length) {
            if(hint) controls.append(hint);
            button(controls,"Сохранить результат",submit,"primary");
          }
        } else if(s.active===1){
          controls.textContent=actions.length ? hint || "Передаю ход ChatGPT…" :
            manual ? "Ход сохранён. Отправь в чат сообщение ниже." : "Чёрные обдумывают ход…";
          if(actions.length){
            if(hint) button(controls,"Повторить отправку",submit,"primary");
          } else {
            const details=document.createElement("details");
            details.innerHTML="<summary>Если ответ не появился</summary><p></p>";
            details.querySelector("p").textContent=prompt;
            details.open=manual;
            controls.append(details);
          }
        } else if(plan) {
          const note=document.createElement("p");
          note.textContent="Замысел чёрных · "+plan;
          controls.append(note);
        }
        showMemory();
      }
    };
  };
  mountBoard({...R,start:()=>structuredClone(state)});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden) clearTimeout(timer);
    else sync();
  });
  window.addEventListener("pageshow",()=>sync());
  sync();
};
app.connect().then(()=>display(app.getHostContext()?.displayMode))
  .catch(()=>{controls.textContent="Открой игру через приложение в ChatGPT.";});
