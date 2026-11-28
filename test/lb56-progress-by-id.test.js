/* LB-56 (part 2): saved progress finds each card by its card id.
 *
 * Run:  node --test
 *
 * Covers the key switch:
 *   - a rating writes the same { r, t } to ids[id] AND cards[prompt];
 *   - on read the id record wins (timestamps are not compared); no id record
 *     -> the prompt record; neither -> not known;
 *   - carryOver copies old prompt marks to ids once, never overwrites, never
 *     touches cards or best, and writes only when it copied something;
 *   - a reworded prompt keeps its mark; swapped prompts keep their own marks
 *     (after carry-over); a card with no id still works by prompt;
 *   - the game pools and "Practice these again" use the card key;
 *   - the storage key, v: 1, the top-level shape and the personal best are
 *     unchanged; no lb.* key is touched;
 *   - ROLLBACK: the LB-36 progress.js (a frozen, byte-exact copy) reads marks
 *     made by this code, and moving forward again after a rating on the old
 *     code keeps every mark on the right card.
 *
 * Loads the REAL src files in node:vm sandboxes over in-memory storage.
 * Built-ins only.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const build = require("../scripts/build-data.js");
const { makeLocalStorage, STORE_SRC } = require("./helpers/local-storage-shim.js");
const { makeEngineEnv } = require("./helpers/engine-dom.js");

const SRC = path.resolve(__dirname, "..", "src");
const PROGRESS_PATH = path.join(SRC, "progress.js");
const GAME_PATH = path.join(SRC, "game.js");
// The LB-36 release's src/progress.js, byte for byte, from commit
// 1f829eb7178467fdc2a7747d056174375d1274aa (the main merge that is live; the
// file is the same at f011d36). Stored as .txt so `node --test` never runs it.
const OLD_PROGRESS_PATH = path.join(__dirname, "fixtures", "progress-lb36.js.txt");
const OLD_PROGRESS_SHA256 = "717c6864c70083d964acb0c30c04d436054c8db13867d5a4f44994c4821a8cb6";

const KEY = "languagebasics.progress";
const MODULES = ["store.js", "prefs.js", "game.js", "progress.js", "streak.js"];

/* One progress module (new or old) over a GIVEN storage, so two releases can
 * share one browser's storage. */
function loadOn(storage, srcPath) {
  const sandbox = { window: { localStorage: storage }, console: { warn() {}, log() {} } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(STORE_SRC, "utf8"), sandbox, { filename: STORE_SRC });
  vm.runInContext(fs.readFileSync(srcPath, "utf8"), sandbox, { filename: srcPath });
  return sandbox.window.LBProgress;
}
const loadNew = (storage) => loadOn(storage, PROGRESS_PATH);
const loadOld = (storage) => loadOn(storage, OLD_PROGRESS_PATH);

function loadGame() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(GAME_PATH, "utf8"), sandbox, { filename: GAME_PATH });
  return sandbox.window.LBGame;
}

/** Plain-object copy (vm objects carry another realm's prototype). */
const plain = (o) => JSON.parse(JSON.stringify(o));
const saved = (storage) => JSON.parse(storage.getItem(KEY));
/** Deep-equal across realms: both sides as plain JSON values. */
const same = (actual, expected, msg) => assert.deepStrictEqual(plain(actual), plain(expected), msg);

/** Count setItem calls for the progress key, from now on. */
function countWrites(storage) {
  const counter = { n: 0 };
  const real = storage.setItem.bind(storage);
  storage.setItem = (k, v) => { if (String(k) === KEY) counter.n++; return real(k, v); };
  return counter;
}

/** Normalized-style cards: id "<slug>.NNN", prompt "1".."n". */
function idDeck(slug, n) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push({ id: slug + "." + String(i).padStart(3, "0"), prompt: String(i), answer: "w" + i });
  return out;
}

/* ------------------------------- write rule -------------------------------- */

test("record: an id'd card writes the same { r, t } to ids[id] and cards[prompt] in one write", () => {
  const storage = makeLocalStorage();
  const P = loadNew(storage);
  const writes = countWrites(storage);
  const card = { id: "lesson-1.008", prompt: "7", answer: "shtatë" };
  assert.equal(P.record("sq/lesson-1", card, true, 1763000000000), true);
  assert.equal(writes.n, 1, "one write");
  const rec = saved(storage).lessons["sq/lesson-1"];
  same(rec.ids["lesson-1.008"], { r: "knew", t: 1763000000000 });
  same(rec.cards["7"], { r: "knew", t: 1763000000000 });
  same(Object.keys(rec), ["cards", "ids"], "no best yet; ids written beside cards");
});

test("record: an id-less card or a bare prompt writes cards only, and no ids key at all", () => {
  const storage = makeLocalStorage();
  const P = loadNew(storage);
  P.record("sq/lesson-1", { id: null, prompt: "1" }, true, 5);
  P.record("sq/lesson-1", { prompt: "2" }, false, 6);
  P.record("sq/lesson-1", 3, true, 7);
  P.record("sq/lesson-1", { id: "not an id", prompt: "4" }, true, 8);
  const rec = saved(storage).lessons["sq/lesson-1"];
  same(Object.keys(rec), ["cards"]);
  same(Object.keys(rec.cards), ["1", "2", "3", "4"]);
});

test("an id-less lesson is stored byte for byte as the LB-36 release stores it", () => {
  const ops = (P) => {
    P.record("sq/lesson-1", 1, true, 10);
    P.record("sq/lesson-1", "2", false, 11);
    P.recordTestResult("sq/lesson-1", 1, 2, 12);
    P.record("es/lesson-1", 5, true, 13);
  };
  const a = makeLocalStorage(), b = makeLocalStorage();
  ops(loadNew(a));
  ops(loadOld(b));
  assert.equal(a.getItem(KEY), b.getItem(KEY));
});

/* -------------------------------- read rule -------------------------------- */

test("read rule: the id record wins over the prompt record whatever their times", () => {
  for (const [idT, promptT] of [[1, 99], [99, 1], [5, 5]]) {
    const storage = makeLocalStorage();
    storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/lesson-1": {
      cards: { "1": { r: "notyet", t: promptT }, "2": { r: "knew", t: promptT } },
      ids: { "lesson-1.001": { r: "knew", t: idT }, "lesson-1.002": { r: "notyet", t: idT } },
    } } }));
    const P = loadNew(storage);
    const d = idDeck("lesson-1", 2);
    assert.equal(P.isKnown("sq/lesson-1", d[0]), true, "id says knew");
    assert.equal(P.isKnown("sq/lesson-1", d[1]), false, "id says not yet");
    same(P.knownCount("sq/lesson-1", d), { known: 1, total: 2 });
    same(Object.keys(P.knownMap("sq/lesson-1", d)), ["id:lesson-1.001"]);
  }
});

test("read rule: no id record -> the prompt record; neither -> not known", () => {
  const storage = makeLocalStorage();
  storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/lesson-1": {
    cards: { "1": { r: "knew", t: 1 } },
  } } }));
  const P = loadNew(storage);
  const d = idDeck("lesson-1", 2);
  assert.equal(P.isKnown("sq/lesson-1", d[0]), true, "falls back to the prompt");
  assert.equal(P.isKnown("sq/lesson-1", d[1]), false, "no mark at all");
  assert.equal(P.isKnown("sq/lesson-1", "1"), true, "a bare prompt still works");
});

test("readLesson: bad records, '__proto__' keys and bad-pattern id keys are skipped; the rest survives", () => {
  const storage = makeLocalStorage();
  storage.seedRaw(KEY, '{"v":1,"lessons":{"sq/lesson-1":{' +
    '"cards":{"__proto__":{"r":"knew","t":1},"1":{"r":"knew","t":2},"2":{"r":"maybe","t":2}},' +
    '"ids":{"__proto__":{"r":"knew","t":1},"constructor":{"r":"knew","t":1},"Lesson-1.003":{"r":"knew","t":1},' +
    '"lesson-1.004":{"r":"knew","t":"x"},"lesson-1.005":null,"lesson-1.006":{"r":"knew","t":3}}}}}');
  const P = loadNew(storage);
  const lesson = plain(P.getLesson("sq/lesson-1"));
  same(lesson.cards, { "1": { r: "knew", t: 2 } });
  same(lesson.ids, { "lesson-1.006": { r: "knew", t: 3 } });
  assert.equal(({}).r, undefined, "no global pollution");
  const d = idDeck("lesson-1", 6);
  same(P.knownCount("sq/lesson-1", d), { known: 2, total: 6 }, "cards 1 (by prompt) and 6 (by id)");
});

test('"__proto__": a prompt never becomes a map key; an id\'d card with that prompt keeps its mark by id', () => {
  const storage = makeLocalStorage();
  const P = loadNew(storage);
  assert.equal(P.record("sq/lesson-1", "__proto__", true, 1), false, "a bare __proto__ prompt is refused");
  assert.equal(P.record("sq/lesson-1", { id: "__proto__", prompt: "__proto__" }, true, 1), false, "no usable key at all");
  assert.equal(storage.getItem(KEY), null);
  const card = { id: "words-1.001", prompt: "__proto__" };
  assert.equal(P.record("sq/words-1", card, true, 2), true);
  const rec = saved(storage).lessons["sq/words-1"];
  same(Object.keys(rec.cards), [], "nothing under the prompt");
  same(rec.ids, { "words-1.001": { r: "knew", t: 2 } });
  assert.equal(P.isKnown("sq/words-1", card), true);
  assert.equal(P.carryOver("sq/words-1", [card]), 0);
  assert.equal(({}).r, undefined);
});

/* -------------------------------- carry-over ------------------------------- */

function seedOldMarks(storage) {
  // What the LB-36 release leaves behind: prompt marks and a best, no ids.
  storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: {
    "sq/lesson-1": {
      cards: { "1": { r: "knew", t: 101 }, "2": { r: "notyet", t: 102 }, "3": { r: "knew", t: 103 }, "gone": { r: "knew", t: 104 } },
      best: { score: 2, of: 3, t: 105 },
    },
    "es/lesson-1": { cards: { "1": { r: "knew", t: 201 } } },
  } }));
}

test("carryOver: copies cards[prompt] to ids[id] with the original r and t; cards and best byte-identical", () => {
  const storage = makeLocalStorage();
  seedOldMarks(storage);
  const before = saved(storage);
  const P = loadNew(storage);
  const writes = countWrites(storage);
  const d = idDeck("lesson-1", 4); // card 4 has no old mark
  assert.equal(P.carryOver("sq/lesson-1", d, 999999), 3);
  assert.equal(writes.n, 1, "one write");
  const after = saved(storage);
  const rec = after.lessons["sq/lesson-1"];
  same(rec.ids, {
    "lesson-1.001": { r: "knew", t: 101 },
    "lesson-1.002": { r: "notyet", t: 102 },
    "lesson-1.003": { r: "knew", t: 103 },
  }, "same rating, same time (not now)");
  assert.equal(JSON.stringify(rec.cards), JSON.stringify(before.lessons["sq/lesson-1"].cards), "cards byte-identical");
  assert.equal(JSON.stringify(rec.best), JSON.stringify(before.lessons["sq/lesson-1"].best), "best byte-identical");
  assert.equal(JSON.stringify(after.lessons["es/lesson-1"]), JSON.stringify(before.lessons["es/lesson-1"]), "other lessons untouched");
  same(Object.keys(after).sort(), ["lessons", "v"], "no new top-level key");
  assert.equal(after.v, 1);
});

test("carryOver: never overwrites an id record; once done, a second run copies 0 and writes nothing", () => {
  const storage = makeLocalStorage();
  storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/lesson-1": {
    cards: { "1": { r: "knew", t: 50 }, "2": { r: "knew", t: 50 } },
    ids: { "lesson-1.001": { r: "notyet", t: 10 } },
  } } }));
  const P = loadNew(storage);
  const d = idDeck("lesson-1", 2);
  assert.equal(P.carryOver("sq/lesson-1", d), 1, "only card 2 is copied");
  const ids = saved(storage).lessons["sq/lesson-1"].ids;
  same(ids["lesson-1.001"], { r: "notyet", t: 10 }, "the id record is kept, though older");
  const writes = countWrites(storage);
  assert.equal(P.carryOver("sq/lesson-1", d), 0);
  assert.equal(P.carryOver("sq/lesson-1", d), 0);
  assert.equal(writes.n, 0, "idempotent: no write");
});

test("carryOver writes nothing when there is nothing to copy", () => {
  const cases = [
    ["empty storage", () => {}, idDeck("lesson-1", 3)],
    ["id-less deck", seedOldMarks, [{ prompt: "1" }, { prompt: "3" }]],
    ["no matching prompts", seedOldMarks, [{ id: "lesson-1.009", prompt: "9" }]],
    ["empty deck", seedOldMarks, []],
    ["no deck", seedOldMarks, null],
  ];
  for (const [name, seed, d] of cases) {
    const storage = makeLocalStorage();
    seed(storage);
    const before = storage.getItem(KEY);
    const P = loadNew(storage);
    const writes = countWrites(storage);
    assert.equal(P.carryOver("sq/lesson-1", d), 0, name);
    assert.equal(P.carryOver("", idDeck("lesson-1", 3)), 0, name + ": no lesson id");
    assert.equal(P.carryOver("__proto__", idDeck("lesson-1", 3)), 0, name + ": __proto__ lesson id");
    assert.equal(writes.n, 0, name + ": no setItem call");
    assert.equal(storage.getItem(KEY), before, name + ": storage unchanged");
  }
});

test("carryOver: a bad deck entry is skipped and the copy goes on", () => {
  const storage = makeLocalStorage();
  seedOldMarks(storage);
  const P = loadNew(storage);
  const throwing = { prompt: "2" };
  Object.defineProperty(throwing, "id", { enumerable: true, get() { throw new Error("boom"); } });
  const d = [null, "junk", { id: "lesson-1.001", prompt: "1" }, throwing, { id: "lesson-1.002" },
    { id: 7, prompt: "2" }, { id: "lesson-1.003", prompt: "3" }];
  assert.equal(P.carryOver("sq/lesson-1", d), 2);
  same(Object.keys(saved(storage).lessons["sq/lesson-1"].ids), ["lesson-1.001", "lesson-1.003"]);
});

/* ----------------------- rewording and swapping prompts --------------------- */

test("a reworded prompt keeps its mark (after carry-over)", () => {
  const storage = makeLocalStorage();
  storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/words-1": {
    cards: { "Hello": { r: "knew", t: 1 }, "Thanks": { r: "notyet", t: 2 } },
  } } }));
  const P = loadNew(storage);
  const v1 = [{ id: "words-1.001", prompt: "Hello" }, { id: "words-1.002", prompt: "Thanks" }];
  P.carryOver("sq/words-1", v1); // the learner opens the lesson on this release
  const v2 = [{ id: "words-1.001", prompt: "Hello!" }, { id: "words-1.002", prompt: "Thank you" }];
  assert.equal(P.isKnown("sq/words-1", v2[0]), true, "reworded card keeps 'knew'");
  assert.equal(P.isKnown("sq/words-1", v2[1]), false);
  same(P.knownCount("sq/words-1", v2), { known: 1, total: 2 });
  assert.equal(P.carryOver("sq/words-1", v2), 0, "nothing to copy for the new texts");
});

test("swapped prompts keep their own marks after carry-over; a card never carried over follows its prompt", () => {
  const seed = (storage) => storage.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/words-1": {
    cards: { "Yes": { r: "knew", t: 1 }, "No": { r: "notyet", t: 2 } },
  } } }));
  const v1 = [{ id: "words-1.001", prompt: "Yes" }, { id: "words-1.002", prompt: "No" }];
  const swapped = [{ id: "words-1.001", prompt: "No" }, { id: "words-1.002", prompt: "Yes" }];

  const a = makeLocalStorage(); seed(a);
  const P = loadNew(a);
  P.carryOver("sq/words-1", v1);
  assert.equal(P.isKnown("sq/words-1", swapped[0]), true, "card 1 keeps its own 'knew'");
  assert.equal(P.isKnown("sq/words-1", swapped[1]), false, "card 2 keeps its own 'not yet'");

  // The same swap reached by a learner who never opened the lesson on an
  // id-aware release: the mark follows the text (today's behaviour, design 2.5).
  const b = makeLocalStorage(); seed(b);
  const Q = loadNew(b);
  assert.equal(Q.isKnown("sq/words-1", swapped[0]), false);
  assert.equal(Q.isKnown("sq/words-1", swapped[1]), true);
});

test("a rating after a swap keeps every other card's mark where it belongs", () => {
  const storage = makeLocalStorage();
  const P = loadNew(storage);
  const v1 = [{ id: "words-1.001", prompt: "Yes" }, { id: "words-1.002", prompt: "No" }];
  P.record("sq/words-1", v1[0], true, 10);
  P.record("sq/words-1", v1[1], false, 11);
  const swapped = [{ id: "words-1.001", prompt: "No" }, { id: "words-1.002", prompt: "Yes" }];
  P.record("sq/words-1", swapped[1], false, 12); // card 2, now showing "Yes", rated again
  assert.equal(P.isKnown("sq/words-1", swapped[0]), true, "card 1 is still known, though its old prompt record was overwritten");
  assert.equal(P.isKnown("sq/words-1", swapped[1]), false);
});

/* -------------------------- mixed decks and keys --------------------------- */

test("a mixed deck: id'd cards by id, id-less cards by prompt", () => {
  const storage = makeLocalStorage();
  const P = loadNew(storage);
  const d = [{ id: "lesson-1.001", prompt: "1" }, { prompt: "2" }, { id: "lesson-1.003", prompt: "3" }, { id: null, prompt: "4" }];
  for (const c of d) P.record("sq/lesson-1", c, true, 1);
  P.record("sq/lesson-1", d[3], false, 2);
  const rec = saved(storage).lessons["sq/lesson-1"];
  same(Object.keys(rec.ids), ["lesson-1.001", "lesson-1.003"]);
  same(Object.keys(rec.cards), ["1", "2", "3", "4"]);
  same(plain(P.knownMap("sq/lesson-1", d)), { "id:lesson-1.001": true, "p:2": true, "id:lesson-1.003": true });
  same(P.knownCount("sq/lesson-1", d), { known: 3, total: 4 });
});

test("the card id pattern in progress.js and game.js is the build's CARD_ID_RE", () => {
  const G = loadGame();
  const P = loadNew(makeLocalStorage());
  const good = ["lesson-1.001", "alphabet-vowels.001", "words-5.010", "a.1234", "3.141"];
  const bad = ["", "__proto__", "constructor", "lesson-1", "lesson-1.01", "Lesson-1.001", "lesson 1.001", "1,250,000", "3.14"];
  for (const re of [P.CARD_ID_RE, G.CARD_ID_RE]) {
    assert.equal(re.source, build.CARD_ID_RE.source);
    assert.equal(re.flags, build.CARD_ID_RE.flags);
    for (const id of good) assert.equal(re.test(id), true, id);
    for (const id of bad) assert.equal(re.test(id), false, JSON.stringify(id));
  }
});

test("game cardKey: id: / p: / null; a prompt that looks like an id never meets that id", () => {
  const G = loadGame();
  assert.equal(G.cardKey({ id: "lesson-1.001", prompt: "1" }), "id:lesson-1.001");
  assert.equal(G.cardKey({ id: null, prompt: 1 }), "p:1");
  assert.equal(G.cardKey({ prompt: "Hi" }), "p:Hi");
  assert.equal(G.cardKey({ id: "bad id", prompt: "x" }), "p:x", "an invalid id falls back to the prompt");
  assert.equal(G.cardKey({ id: "lesson-1.001" }), null, "no usable prompt");
  assert.equal(G.cardKey({ id: "lesson-1.001", prompt: "" }), null);
  for (const junk of [null, undefined, "1", 7]) assert.equal(G.cardKey(junk), null);
  const lookalike = { id: null, prompt: "3.141" };
  const real = { id: "3.141", prompt: "pi" };
  assert.notEqual(G.cardKey(lookalike), G.cardKey(real));
  const pool = G.buildRetryPool([lookalike, real], [G.cardKey(real)]);
  same(pool.map((c) => c.prompt), ["pi"], "only the real id'd card");
  // The progress module builds the same keys.
  const P = loadNew(makeLocalStorage());
  P.record("x/y", real, true, 1);
  P.record("x/y", lookalike, true, 1);
  same(Object.keys(P.knownMap("x/y", [lookalike, real])).sort(), [G.cardKey(lookalike), G.cardKey(real)].sort());
});

test("game pools by card key: unknown first, practice-again by key, a reworded prompt still matches", () => {
  const G = loadGame();
  const P = loadNew(makeLocalStorage());
  const d = idDeck("words-2", 12).concat([{ prompt: "plain" }]);
  for (const c of d.slice(0, 8)) P.record("sq/words-2", c, true, 1);
  const pool = G.buildTestPool(d, P.knownMap("sq/words-2", d), Math.random);
  assert.equal(pool.length, 10);
  same(pool.slice(0, 5).map((c) => c.prompt).sort(), ["10", "11", "12", "9", "plain"], "the 5 not known lead");

  const events = [{ card: d[2], gotIt: false }, { card: d[12], gotIt: false }, { card: d[4], gotIt: true }];
  const review = G.reviewList(events);
  same(Array.from(review), ["id:words-2.003", "p:plain"]);
  same(G.missedCards(events).map((c) => c.prompt), ["3", "plain"]);
  const reworded = d.map((c) => (c.id === "words-2.003" ? Object.assign({}, c, { prompt: "three" }) : c));
  const retry = G.buildRetryPool(reworded, review);
  same(retry.map((c) => c.prompt).sort(), ["plain", "three"]);
});

/* -------------------- storage key, version, personal best ------------------ */

test("unchanged: one storage key, v 1, top level { lessons }, best shape; no lb.* key touched", () => {
  const storage = makeLocalStorage();
  storage.seedRaw("lb.mastery", '{"v":1,"cards":{}}');
  seedOldMarks(storage);
  const P = loadNew(storage);
  const touched = [];
  for (const fn of ["getItem", "setItem", "removeItem"]) {
    const real = storage[fn].bind(storage);
    storage[fn] = (k, v) => { touched.push(String(k)); return real(k, v); };
  }
  const d = idDeck("lesson-1", 3);
  P.carryOver("sq/lesson-1", d);
  P.record("sq/lesson-1", d[1], true, 300);
  const r = P.recordTestResult("sq/lesson-1", 3, 3, 301);
  P.knownCount("sq/lesson-1", d);
  P.knownMap("sq/lesson-1", d);
  P.isKnown("sq/lesson-1", d[0]);
  assert.ok(touched.length > 0);
  assert.ok(touched.every((k) => k === KEY), "touched: " + touched.join(","));
  assert.equal(P.STORE_KEY, KEY);
  assert.equal(r.status, "new");
  const all = saved(storage);
  assert.equal(all.v, 1);
  same(Object.keys(all).sort(), ["lessons", "v"]);
  same(all.lessons["sq/lesson-1"].best, { score: 3, of: 3, t: 301 });
  same(Object.keys(all.lessons["sq/lesson-1"]), ["cards", "ids", "best"]);
  assert.equal(storage.getItem("lb.mastery"), '{"v":1,"cards":{}}');
});

/* ---------------------------- engine integration --------------------------- */

function idLesson(n, opts) {
  opts = opts || {};
  const cards = [];
  for (let i = 1; i <= n; i++) {
    const prompt = (opts.reword && opts.reword[i]) || i;
    cards.push({ id: "lesson-4." + String(i).padStart(3, "0"), prompt, answer: "w" + i, hint: "h" + i, audio: "" });
  }
  return { id: "sq/lesson-4", title: "L4", revealMs: 5000, cards };
}

function play(h, ratings) {
  for (const r of ratings) {
    if (r === "timeout") { h.fireTimer(); h.click("toggleBtn"); continue; }
    h.click("toggleBtn");
    h.advance(500);
    h.click(r ? "rateKnewBtn" : "rateNotYetBtn");
  }
}

test("engine: page load copies old marks once (testing on); never with testing off or empty storage", () => {
  // Testing OFF: no write, whatever is stored.
  const off = makeLocalStorage();
  seedOldMarks(off);
  const offBefore = off.getItem(KEY);
  const offWrites = countWrites(off);
  const hOff = makeEngineEnv({ modules: MODULES, storage: off, window: { LB_FEATURES: { testing: false } } });
  hOff.engine.start(idLesson(3));
  assert.equal(offWrites.n, 0, "testing off: nothing written");
  assert.equal(off.getItem(KEY), offBefore);

  // Empty storage: load + a reveal stores nothing.
  const empty = makeLocalStorage();
  const hEmpty = makeEngineEnv({ modules: MODULES, storage: empty });
  hEmpty.engine.start(idLesson(3));
  hEmpty.click("toggleBtn");
  assert.equal(empty.getItem(KEY), null, "page load + reveal with empty storage stores nothing");
  assert.notEqual(empty.getItem("languagebasics.streak"), null, "a manual study reveal marks the day (unchanged)");

  // Old marks, testing on: exactly one write, then none on the next load.
  const old = makeLocalStorage();
  old.seedRaw(KEY, JSON.stringify({ v: 1, lessons: { "sq/lesson-4": { cards: { "1": { r: "knew", t: 7 }, "2": { r: "notyet", t: 8 } } } } }));
  const writes = countWrites(old);
  const h1 = makeEngineEnv({ modules: MODULES, storage: old });
  h1.engine.start(idLesson(3));
  assert.equal(writes.n, 1, "one write on the first load");
  assert.equal(old.getItem("languagebasics.streak"), null, "the streak is not marked on load");
  same(saved(old).lessons["sq/lesson-4"].ids, { "lesson-4.001": { r: "knew", t: 7 }, "lesson-4.002": { r: "notyet", t: 8 } });
  const h2 = makeEngineEnv({ modules: MODULES, storage: old });
  h2.engine.start(idLesson(3));
  assert.equal(writes.n, 1, "no write on the next load");
  same(h2.engine.knownSummary(idLesson(3)), { known: 1, total: 3 }, "N of M known unchanged");
});

test("engine: a test on id'd cards; reload; N of M known; unknown first; practice again; results list", () => {
  const storage = makeLocalStorage();
  const h = makeEngineEnv({ modules: MODULES, storage });
  h.engine.start(idLesson(12));
  h.engine.startTest(idLesson(12));
  const first = [];
  for (let i = 0; i < 10; i++) {
    first.push(h.elements.number.textContent);
    play(h, [i % 3 !== 0]); // cards 1, 4, 7, 10 of the test are missed
  }
  assert.equal(h.elements.resultScore.textContent, "You knew 6 of 10.");
  assert.equal(h.elements.resultLesson.textContent, "This lesson: 6 of 12 known.");
  const missedShown = [first[0], first[3], first[6], first[9]];
  same(h.listTexts().map((t) => t.split(" → ")[0]), missedShown, "results list = missed cards in order");
  const rec = saved(storage).lessons["sq/lesson-4"];
  assert.equal(Object.keys(rec.ids).length, 10);
  assert.equal(Object.keys(rec.cards).length, 10);
  for (const id of Object.keys(rec.ids)) {
    same(rec.ids[id], rec.cards[String(Number(id.slice(-3)))], id + ": same record in both maps");
  }

  // Practice these again: exactly the missed cards.
  h.advance(500);
  h.click("resultPracticeBtn");
  assert.equal(h.elements.testProgress.textContent, "Card 1 of 4");
  const practice = [];
  for (let i = 0; i < 4; i++) { practice.push(h.elements.number.textContent); play(h, [true]); }
  same(practice.slice().sort(), missedShown.slice().sort());
  assert.equal(h.elements.resultLesson.textContent, "This lesson: 10 of 12 known.");

  // Reload with the cards' prompts reworded: marks stay with the cards.
  const reworded = idLesson(12, { reword: { 1: "one", 2: "two", 11: "eleven" } });
  const h2 = makeEngineEnv({ modules: MODULES, storage });
  h2.engine.start(reworded);
  same(h2.engine.knownSummary(reworded), { known: 10, total: 12 });
  h2.engine.startTest(reworded);
  const lead = [];
  for (let i = 0; i < 2; i++) { lead.push(h2.elements.number.textContent); play(h2, [true]); }
  const untested = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((n) => !first.includes(String(n)))
    .map((n) => String((reworded.cards[n - 1]).prompt));
  same(lead.slice().sort(), untested.slice().sort(), "the two never-rated cards come first");
});

/* --------------------------------- rollback -------------------------------- */

test("rollback fixture is a byte-exact copy of the LB-36 progress.js", () => {
  const text = fs.readFileSync(OLD_PROGRESS_PATH, "utf8").replace(/\r\n/g, "\n");
  assert.equal(crypto.createHash("sha256").update(text, "utf8").digest("hex"), OLD_PROGRESS_SHA256);
  assert.ok(!fs.readdirSync(path.dirname(OLD_PROGRESS_PATH)).includes("progress-lb36.js"), "never stored as .js");
});

test("rollback (a): marks made on this release are seen by the LB-36 release", () => {
  const storage = makeLocalStorage();
  const N = loadNew(storage);
  const d = idDeck("lesson-1", 5);
  N.carryOver("sq/lesson-1", d);
  N.record("sq/lesson-1", d[0], true, 1);
  N.record("sq/lesson-1", d[1], false, 2);
  N.record("sq/lesson-1", d[2], true, 3);
  N.recordTestResult("sq/lesson-1", 2, 3, 4);
  const O = loadOld(storage);
  const oldDeck = d.map((c) => ({ prompt: c.prompt, answer: c.answer }));
  same(plain(O.knownCount("sq/lesson-1", oldDeck)), plain(N.knownCount("sq/lesson-1", d)));
  same(plain(O.knownCount("sq/lesson-1", oldDeck)), { known: 2, total: 5 });
  for (let i = 0; i < 5; i++) assert.equal(O.isKnown("sq/lesson-1", d[i].prompt), N.isKnown("sq/lesson-1", d[i]), "card " + (i + 1));
  same(plain(O.getBest("sq/lesson-1")), { score: 2, of: 3, t: 4 });
});

test("rollback (b): a rating on the LB-36 release, then forward again: every mark on the right card", () => {
  const storage = makeLocalStorage();
  const N1 = loadNew(storage);
  const a = idDeck("lesson-1", 4), b = idDeck("lesson-2", 3);
  N1.record("sq/lesson-1", a[0], true, 1);
  N1.record("sq/lesson-1", a[1], true, 2);
  N1.record("sq/lesson-2", b[0], true, 3);
  N1.record("sq/lesson-2", b[1], false, 4);

  // Rolled back: the old release rates in lesson 1 only.
  const O = loadOld(storage);
  O.record("sq/lesson-1", "2", false, 10); // un-knows card 2
  O.record("sq/lesson-1", "3", true, 11);  // a new mark on card 3
  let all = saved(storage);
  assert.equal(all.lessons["sq/lesson-1"].ids, undefined, "the old release dropped lesson 1's ids");
  same(Object.keys(all.lessons["sq/lesson-2"].ids), ["lesson-2.001", "lesson-2.002"], "lesson 2's ids remain");

  // Forward again: the new release opens lesson 1 (carry-over).
  const N2 = loadNew(storage);
  assert.equal(N2.carryOver("sq/lesson-1", a), 3, "cards 1, 2, 3 copied again");
  assert.equal(N2.carryOver("sq/lesson-2", b), 0, "lesson 2 already held by id");
  same([0, 1, 2, 3].map((i) => N2.isKnown("sq/lesson-1", a[i])), [true, false, true, false],
    "the rollback-era ratings count, each on its own card");
  same([0, 1, 2].map((i) => N2.isKnown("sq/lesson-2", b[i])), [true, false, false]);
  all = saved(storage);
  same(all.lessons["sq/lesson-1"].ids, {
    "lesson-1.001": { r: "knew", t: 1 },
    "lesson-1.002": { r: "notyet", t: 10 },
    "lesson-1.003": { r: "knew", t: 11 },
  });
  assert.equal(all.v, 1);
  // And the old release still reads the result.
  const O2 = loadOld(storage);
  same(plain(O2.knownCount("sq/lesson-1", a)), { known: 2, total: 4 });
});
