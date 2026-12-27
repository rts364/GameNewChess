const test = require("node:test");
const assert = require("node:assert/strict");
const server = require("./agent");
const white = [["startAt",2,9], ["moveTo",2,5,9], ["launch",1,0], ["endPawns"]];
const black = [["startsMove",2], ["moveTo",3,5,2], ["moveTo",4,2,2],
  ["launch",3,2], ["launch",4,1], ["endPawns"]];

test("Локальная партия · проверка очереди, источника и действий модели", async t => {
  let calls = 0;
  let actions = [...black, ["startsMove",2]];
  const app = server(async (url, options) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.ok(options.headers.Authorization.startsWith("Bearer "));
    assert.ok(!options.body.includes("fake-test-token"));
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    assert.match(body.input[0].content[1].image_url, /^data:image\/png;base64,iVBOR/);
    const text = JSON.stringify({plan:"Вперёд", actions:actions.map(([command,...args]) => ({command,args}))});
    return Response.json({output:[{content:[{type:"output_text",text}]}]});
  });
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const base = "http://127.0.0.1:" + app.address().port;
  const post = (history, origin = base) => fetch(base + "/move", {
    method:"POST", headers:{origin,"Content-Type":"application/json"},
    body:JSON.stringify({history,key:"fake-test-token"})
  });
  assert.equal((await post(white,"https://example.org")).status,403);
  assert.equal((await fetch(base+"/agent.js")).status,403);
  assert.ok((await (await post([])).json()).error);
  assert.ok((await (await post([["notAllowed"]])).json()).error);
  assert.equal(calls,0);
  assert.deepEqual((await (await post(white)).json()).actions, black);
  actions = [["startsMove",2], ["moveTo",3,99,99]];
  assert.deepEqual((await (await post(white)).json()).actions, [black[0]]);
  actions = black.slice(1);
  assert.deepEqual((await (await post([...white,black[0]])).json()).actions, actions);
  assert.equal(calls,3);
});
