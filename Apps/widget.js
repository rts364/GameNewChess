import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({name:"ChessGame",version:"1.0.0"},{});
const controls=document.getElementById("controls");
const actions=[];
let mounted=false;
controls.textContent="Получаю позицию…";

app.ontoolresult = result => {
  if (mounted || !result._meta?.state) return;
  mounted=true;
  const {game,revision}=result.structuredContent;
  const {state,plan}=result._meta;
  const prompt="Твой ход в ChessGame. Вызови chess_position для партии "+game+
    ", проверь план через chess_preview и сыграй чёрными через chess_black до передачи хода белым.";
  let pending=false, sent=false;
  async function submit(){
    if(pending) return;
    pending=true;
    controls.textContent="Передаю ход…";
    try {
      if(!sent) {
        const response=await app.callServerTool({name:"chess_white",arguments:{game,revision,actions}});
        if(response.isError) {
          controls.textContent="Доска устарела или ход не принят. Открой последнюю доску партии.";
          return;
        }
        sent=true;
        if(response.structuredContent.phase==="end") {
          controls.textContent="Партия завершена. Результат сохранён.";
          return;
        }
      }
      const response=await app.sendMessage({role:"user",content:[{type:"text",text:prompt}]});
      if(response.isError) throw Error();
      controls.textContent="Ход передан. Следующая доска появится в ответе ChatGPT.";
    } catch {
      if(sent){
        controls.textContent="Ход сохранён. Отправь в чат следующее сообщение";
        const text=document.createElement("p");
        text.textContent=prompt;
        controls.append(text);
      } else {
        controls.textContent="Нет подтверждения от сервера.";
        addButton("Повторить отправку");
      }
    } finally {pending=false;}
  }
  function addButton(label){
    const button=document.createElement("button");
    button.className="primary";
    button.textContent=label;
    button.onclick=submit;
    controls.append(button);
  }
  window.chessOpponent = getState => ({
    record([command,...args]){
      actions.push({command,args:command==="maneuver" ? [args[0][0],args[1]] : args});
    },
    render(){
      const s=getState();
      document.getElementById("goal").textContent="Вы — белые · ChatGPT — чёрные";
      if(s.phase==="end") {
        controls.querySelector("button")?.remove();
        if(actions.length) addButton("Сохранить результат");
      } else if(s.active===1){
        controls.textContent=actions.length ? "Ваш ход готов." : "ChatGPT продолжает ход. Дождитесь следующей доски.";
        if(actions.length) addButton("Передать ход ChatGPT");
      } else if(plan) {
        const note=document.createElement("p");
        note.textContent="Замысел чёрных · "+plan;
        controls.append(note);
      }
    }
  });
  mountBoard({...ChessRules,start:()=>structuredClone(state)});
};
app.connect().catch(()=>{controls.textContent="Открой игру через приложение в ChatGPT.";});
