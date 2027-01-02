const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const read = file => fs.readFileSync(__dirname + "/" + file, "utf8");
const { R, questions } = vm.runInNewContext(
  ["game-rules.js", "game-cards.js", "game-questions.js"].map(read).join("\n") +
  "\n;({R: ChessRules, questions: ChessQuestions})", { structuredClone });
const topics = [...read("index.html").matchAll(/<details[^>]*>\s*<summary>(.*?)<\/summary>([\s\S]*?)<\/details>/g)]
  .map(([, title, body]) => ({
    title: title.replace("<small></small>", ""),
    paragraphs: [...body.matchAll(/<(?:p|li)>(.*?)<\/(?:p|li)>/g)].map(match => match[1].replace(/<\/?strong>/g, ""))
  }));

test("Вопросы · выдержки взяты из справочника, для неизвестной темы ответа нет", () => {
  assert.equal(topics.length, 15);
  for (const [question, answer] of [
    ["Может ли пешка после разлета смотреть на ладью?", /может смотреть на ладью/],
    ["Можно ли разыграть Разлёт дважды за ход?", /не более одного раза/],
    ["Сколько раз за ход можно разыграть Разлёт?", /не более одного раза/],
    ["Как работает взрыв?", /горизонтали/],
    ["Когда можно повернуть пешку?", /90°/]
  ]) assert.match(questions.excerpt(question, topics).paragraph, answer);
  assert.equal(questions.excerpt("Рокировка?", topics), null);
});

test("Вопросы · вопрос и нужное правило идут первыми без полного справочника", () => {
  const question = "Что делает Манёвр?";
  const text = questions.prompt(question, topics);
  assert.equal(text.split("\n")[0], question);
  assert.match(text.split("\n")[1], /Манёвр и поворот.*90°/);
  assert.doesNotMatch(text, /Позиция в момент|Отключены карты|Взрыв|Вопрос игрока|приложенн/);
});

test("Вопросы · короткая вставка сохраняет ограничение Разлёта и прячет лишние разделы", () => {
  const question = "Можно ли разыграть Разлёт дважды за ход?";
  const text = questions.prompt(question, topics, R.start());
  assert.equal(text.split("\n")[0], question);
  assert.match(text.split("\n")[1], /каждую карту не более одного раза/);
  assert.doesNotMatch(text, /«Мост»|«Манёвр и поворот»/);
  assert.ok(text.length <= 2000 && text.split("\n").length <= 6);
});

test("Вопросы · при переполнении сохраняются вопрос и правило целиком", () => {
  const s = R.start();
  for (let i = 0; i < 80; i++) s.pieces.push({id: 20+i, x:i%8, y:1+Math.floor(i/8), kind:"pawn", dir:0, owner:1});
  const question = "Разлёт?\n" + "я".repeat(792);
  const text = questions.prompt(question, topics, s);
  assert.equal(text.split("\n")[0], question.replace("\n", " "));
  assert.ok(text.split("\n")[1].includes(questions.excerpt(question, topics).paragraph));
  assert.ok(text.length <= 2000 && text.split("\n").length <= 6);
  assert.match(text, /Часть данных о позиции опущена/);
});

test("Вопросы · учитывается незаконченный ход без изменения партии и передачи журнала", () => {
  const s = R.start();
  assert.ok(R.startAt(s, 2, 9));
  s.log.push("Не включать в запрос");
  const before = JSON.stringify(s);
  const text = questions.prompt("Кто ходит?", topics, s);
  assert.equal(JSON.stringify(s), before);
  assert.match(text, /Белые король C10/);
  assert.match(text, /Сейчас движется Белые ладья F12/);
  assert.match(text, /Отключены карты Мост/);
  assert.doesNotMatch(text, /Не включать/);
});

test("Вопросы · передаются только разрешённые варианты Разлёта на H6", () => {
  const s = R.start();
  s.phase = "clashes";
  Object.assign(s.pieces[1], {x: 7, y: 5, frozen: true});
  s.pieces.push({id: 5, x: 7, y: 5, owner: 0, dir: 0, kind: "pawn", frozen: true});
  const text = questions.prompt("Куда можно?", topics, s);
  assert.match(text, /ладья H7, пешка H5/);
  assert.match(text, /ладья H5, пешка H7/);
  assert.match(text, /ладья G6, пешка за край/);
  assert.match(text, /ладья за край, пешка G6/);
  assert.doesNotMatch(text, /ладья H5, пешка G6/);
});
