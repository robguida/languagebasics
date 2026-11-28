/* LB-56 (part 1): the engine keeps each card's id.
 *
 * Run:  node --test
 *
 * 1. The engine's card id pattern is the same as the build's CARD_ID_RE.
 * 2. normalizeCard keeps a valid id. A missing id gives id null with no
 *    warning. A present but invalid id (empty, number, object, "__proto__",
 *    bad pattern) gives id null with one warning, and the card still plays.
 * 3. buildDeck: a duplicate id inside one deck gives the later card id null;
 *    both cards play. One bad card never aborts the deck.
 * 4. Every real generated lesson, loaded through the engine, keeps every
 *    card's id in order.
 *
 * Nothing reads the id yet (saved progress still uses the prompt); that is
 * part 2. Loads the REAL src/engine.js in a vm. Built-ins only.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const build = require("../scripts/build-data.js");
const { repoWorld } = require("./helpers/load-data.js");

const ENGINE_PATH = path.resolve(__dirname, "..", "src", "engine.js");
const ENGINE_SRC = fs.readFileSync(ENGINE_PATH, "utf8");

function loadEngine() {
  const warnings = [];
  const sandbox = {
    window: { LB_LESSONS: [] },
    document: { getElementById: () => null, addEventListener() {} },
    console: { warn: (...a) => warnings.push(a), log() {} },
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(ENGINE_SRC, sandbox, { filename: ENGINE_PATH });
  return { engine: sandbox.window.LBEngine, warnings };
}

/** The deck as plain objects (the vm's objects have another realm's prototype). */
function deckOf(engine, cards) {
  return JSON.parse(JSON.stringify(engine._buildDeck({ id: "xx/t", title: "T", cards })));
}

// "3.141" matches the pattern on purpose: a prompt can look like an id, which is
// why the in-memory card key (part 2) prefixes ids and prompts differently.
const GOOD = ["lesson-1.001", "alphabet-vowels.001", "words-5.010", "a.1234", "x1.000", "phrases-1-b.999", "3.141"];
const BAD = ["", "__proto__", "constructor", "lesson-1", "lesson-1.01", "Lesson-1.001", "lesson_1.001",
  "lesson 1.001", " lesson-1.001", "lesson-1.001 ", "-lesson.001", "lesson-.001", "lesson--1.001",
  "lesson-1.001.002", "lesson-1.00a", "Hello", "1,250,000", "3.14"];

test("the engine's card id pattern is the build's CARD_ID_RE", () => {
  const { engine } = loadEngine();
  const re = engine.CARD_ID_RE;
  assert.equal(re.source, build.CARD_ID_RE.source);
  assert.equal(re.flags, build.CARD_ID_RE.flags);
  for (const id of GOOD) {
    assert.equal(re.test(id), true, `good: ${id}`);
    assert.equal(build.CARD_ID_RE.test(id), true, `build good: ${id}`);
  }
  for (const id of BAD) {
    assert.equal(re.test(id), false, `bad: ${JSON.stringify(id)}`);
    assert.equal(build.CARD_ID_RE.test(id), false, `build bad: ${JSON.stringify(id)}`);
  }
});

test("normalizeCard keeps a valid id; every other field is as before", () => {
  const { engine, warnings } = loadEngine();
  const deck = deckOf(engine, [
    { id: "lesson-1.001", prompt: 0, answer: "zero", hint: "Zee", audio: "" },
    { id: "words-1.002", prompt: "Hi", answer: "a | b" },
  ]);
  assert.deepEqual(deck, [
    { id: "lesson-1.001", prompt: "0", answer: "zero", hint: "Zee", audio: "", recallPrompt: null },
    { id: "words-1.002", prompt: "Hi", answer: "a | b", hint: "", audio: "", recallPrompt: null },
  ]);
  assert.equal(warnings.length, 0);
});

test("normalizeCard: a missing id gives id null and no warning", () => {
  const { engine, warnings } = loadEngine();
  const deck = deckOf(engine, [
    { prompt: 1, answer: "one" },
    { id: undefined, prompt: 2, answer: "two" },
    { id: null, prompt: 3, answer: "three" },
  ]);
  assert.deepEqual(deck.map((c) => [c.id, c.prompt]), [[null, "1"], [null, "2"], [null, "3"]]);
  assert.equal(warnings.length, 0, "a missing id is normal, not a problem");
});

test("normalizeCard: an invalid id gives id null with one warning; the card still plays", () => {
  const bad = ["", "__proto__", "constructor", "lesson-1", "Lesson-1.001", "lesson 1.001", "1,250,000",
    7, 1.001, true, {}, ["lesson-1.001"], { toString: () => "lesson-1.001" }];
  const { engine, warnings } = loadEngine();
  const cards = bad.map((id, i) => ({ id, prompt: "p" + i, answer: "a" + i }));
  const deck = deckOf(engine, cards);
  assert.equal(deck.length, bad.length, "every card still plays");
  deck.forEach((c, i) => {
    assert.equal(c.id, null, `id ${JSON.stringify(bad[i])} must give null`);
    assert.equal(c.prompt, "p" + i);
  });
  assert.equal(warnings.length, bad.length, "one warning per invalid id");
});

test('normalizeCard: an own "__proto__" key (from JSON) gives id null and pollutes nothing', () => {
  const { engine, warnings } = loadEngine();
  const raw = JSON.parse('{ "prompt": 1, "answer": "one", "__proto__": { "id": "lesson-1.001" } }');
  const deck = deckOf(engine, [raw, { id: "__proto__", prompt: 2, answer: "two" }]);
  assert.deepEqual(deck.map((c) => c.id), [null, null]);
  assert.equal(({}).id, undefined, "Object.prototype is untouched");
  assert.equal(warnings.length, 1, "only the card whose own id is '__proto__' warns");
});

test("buildDeck: a duplicate id inside one deck gives the later card id null; both cards play", () => {
  const { engine, warnings } = loadEngine();
  const deck = deckOf(engine, [
    { id: "lesson-1.001", prompt: 1, answer: "one" },
    { id: "lesson-1.002", prompt: 2, answer: "two" },
    { id: "lesson-1.001", prompt: 3, answer: "three" },
    { id: "lesson-1.001", prompt: 4, answer: "four" },
  ]);
  assert.deepEqual(deck.map((c) => [c.id, c.prompt]),
    [["lesson-1.001", "1"], ["lesson-1.002", "2"], [null, "3"], [null, "4"]]);
  assert.equal(warnings.length, 2, "one warning per dropped duplicate");
  // A new deck starts fresh: the same id is fine in another lesson.
  const other = deckOf(engine, [{ id: "lesson-1.001", prompt: 9, answer: "nine" }]);
  assert.equal(other[0].id, "lesson-1.001");
});

test("buildDeck: a bad card next to id'd cards is skipped and the deck goes on", () => {
  const { engine } = loadEngine();
  const throwing = { prompt: 5, answer: "five" };
  Object.defineProperty(throwing, "id", { enumerable: true, get() { throw new Error("boom"); } });
  const deck = deckOf(engine, [
    { id: "lesson-1.001", prompt: 1, answer: "one" },
    null,
    throwing,
    { id: "lesson-1.002", prompt: 3 },            // missing answer: skipped
    { id: "lesson-1.003", prompt: 4, answer: "four" },
  ]);
  assert.deepEqual(deck.map((c) => [c.id, c.prompt]), [["lesson-1.001", "1"], ["lesson-1.003", "4"]]);
});

test("every real lesson, loaded through the engine, keeps each card's id in order", () => {
  const world = repoWorld();
  const { engine } = loadEngine();
  let lessons = 0;
  for (const row of world.data.lessons) {
    const { lesson } = world.loadLesson(row);
    const raw = JSON.parse(JSON.stringify(lesson.cards.map((c) => c.id)));
    const deck = deckOf(engine, lesson.cards);
    assert.equal(deck.length, row.count, `${row.id}: every card plays`);
    assert.deepEqual(deck.map((c) => c.id), raw, `${row.id}: ids kept, in order`);
    assert.ok(deck.every((c) => typeof c.id === "string" && build.CARD_ID_RE.test(c.id)), `${row.id}: no null id`);
    lessons++;
  }
  assert.ok(lessons > 0);
});
