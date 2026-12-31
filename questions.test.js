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
    paragraphs: [...body.matchAll(/<(?:p|li)>(.*?)<\/(?:p|li)>/g)].map(match => match[1])
  }));

test("Вопросы · выдержки взяты из справочника, для неизвестной темы ответа нет", () => {
  assert.equal(topics.length, 15);
  for (const [question, answer] of [
    ["Может ли пешка после разлета смотреть на ладью?", /уцелевшую фигуру/],
    ["Можно ли разыграть Разлёт дважды за ход?", /не более одного раза/],
    ["Сколько раз за ход можно разыграть Разлёт?", /не более одного раза/],
    ["Как работает взрыв?", /горизонтали/],
    ["Когда можно повернуть пешку?", /90°/]
  ]) assert.match(questions.excerpt(question, topics).paragraph, answer);
  assert.equal(questions.excerpt("Рокировка?", topics), null);
});

test("Вопросы · общий вопрос содержит все правила без позиции", () => {
  const text = questions.prompt("Что делает Манёвр?", topics);
  assert.match(text, /Что делает Манёвр/);
  for (const {title} of topics) assert.ok(text.includes(title));
  assert.doesNotMatch(text, /Позиция в момент|Отключены карты/);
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
  assert.doesNotMatch(text, /ладья H5, пешка H7/);
});
