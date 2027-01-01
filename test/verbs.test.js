/* LB-62 verbs-section guards: the 5 Albanian verb decks (four decks of cards
 * plus verbs-all, which mixes the 24 verb-form cards).
 *
 * Run:  node --test
 *
 * What it checks:
 *   1. Card counts per deck (12, 8, 12, 8, 24) and the reveal times.
 *   2. verbs-all holds exactly the 24 form cards, by id, in order.
 *   3. Prompts fit on one line (30 characters at most) and never repeat inside
 *      a deck.
 *   4. Every hint is filled in and holds no engine separator.
 *   5. rollup:false on BOTH the LB_LESSON object and the LB_LESSONS entry.
 *   6. The "Verbs" group comes last in the Albanian lesson list.
 *   7. The he-or-she cards split into exactly two non-empty lines.
 *
 * Built-ins only: node:test, node:assert (+ the shared vm lesson loader).
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadLesson, loadManifest } = require("./helpers/load-lesson.js");

const DECKS = [
  { slug: "verbs-am-have", label: "Lesson 1 — Am & Have", count: 12, revealMs: 5000 },
  { slug: "verbs-am-have-sentences", label: "Lesson 2 — Am & Have: Sentences", count: 8, revealMs: 8000 },
  { slug: "verbs-want-was", label: "Lesson 3 — Want & Was", count: 12, revealMs: 5000 },
  { slug: "verbs-want-was-sentences", label: "Lesson 4 — Want & Was: Sentences", count: 8, revealMs: 8000 },
  { slug: "verbs-all", label: "Lesson 5 — All verbs mixed (24)", count: 24, revealMs: 5000 },
];
const TOTAL_CARDS = 12 + 8 + 12 + 8 + 24;

const PROMPT_MAX = 30;
const ANSWER_SEP = " | "; // engine renderAnswer line separator
const HINT_DELIM = " / "; // engine alphabet hint-rotation delimiter

const load = (slug) => loadLesson(`${slug}.js`);
// Copied out of the vm sandbox so deepEqual compares plain host objects.
const plain = (value) => JSON.parse(JSON.stringify(value));

test("verbs: card counts and reveal times", () => {
  for (const deck of DECKS) {
    const { lesson } = load(deck.slug);
    assert.equal(lesson.id, `sq/${deck.slug}`);
    assert.equal(lesson.cards.length, deck.count, `${deck.slug}: card count`);
    assert.equal(lesson.revealMs, deck.revealMs, `${deck.slug}: revealMs`);
  }
});

test("verbs: verbs-all holds exactly the 24 verb-form cards, in order", () => {
  const forms = [
    ...load("verbs-am-have").lesson.cards,
    ...load("verbs-want-was").lesson.cards,
  ];
  const mixed = load("verbs-all").lesson.cards;
  assert.equal(forms.length, 24);
  assert.equal(mixed.length, 24);
  assert.deepEqual(plain(mixed.map((c) => c.id)), plain(forms.map((c) => c.id)));
  assert.equal(new Set(mixed.map((c) => c.id)).size, 24, "no card twice");
  assert.deepEqual(plain(mixed), plain(forms), "same prompt, answer and hint as the source card");
});

test("verbs: prompts are at most 30 characters and never repeat inside a deck", () => {
  let scanned = 0;
  for (const deck of DECKS) {
    const seen = new Set();
    for (const card of load(deck.slug).lesson.cards) {
      scanned++;
      const prompt = String(card.prompt);
      assert.ok(prompt.trim().length > 0, `${deck.slug} ${card.id}: empty prompt`);
      assert.ok(prompt.length <= PROMPT_MAX, `${deck.slug} ${card.id}: prompt too long: ${prompt}`);
      assert.ok(!seen.has(prompt), `${deck.slug}: repeated prompt ${prompt}`);
      seen.add(prompt);
    }
  }
  assert.equal(scanned, TOTAL_CARDS);
});

test('verbs: every hint is filled in and holds no " / " or " | "', () => {
  let scanned = 0;
  for (const deck of DECKS) {
    for (const card of load(deck.slug).lesson.cards) {
      scanned++;
      const hint = String(card.hint);
      assert.ok(hint.trim().length > 0, `${deck.slug} ${card.id}: empty hint`);
      assert.ok(!hint.includes(HINT_DELIM), `${deck.slug} ${card.id}: hint has " / "`);
      assert.ok(!hint.includes(ANSWER_SEP), `${deck.slug} ${card.id}: hint has " | "`);
    }
  }
  assert.equal(scanned, TOTAL_CARDS);
});

test("verbs: every deck carries rollup:false on LB_LESSON AND its registry entry", () => {
  let scanned = 0;
  for (const deck of DECKS) {
    const { lesson, lessonsIndex } = load(deck.slug);
    scanned++;
    assert.equal(lesson.rollup, false, `${deck.slug}: LB_LESSON.rollup`);
    assert.equal(lessonsIndex.length, 1, `${deck.slug}: one registry entry`);
    assert.equal(lessonsIndex[0].rollup, false, `${deck.slug}: registry rollup`);
  }
  assert.equal(scanned, 5);
});

test("verbs: the Verbs group is last in the Albanian lesson list", () => {
  const { languages, LBManifest } = loadManifest();
  const groups = LBManifest.buildPickerModel(languages, "sq").groups;
  const last = groups[groups.length - 1];
  assert.equal(last.label, "Verbs");
  assert.deepEqual(
    plain(last.options),
    DECKS.map((d) => ({ value: `sq/${d.slug}`, label: d.label, count: d.count, rollup: false }))
  );
});

test("verbs: the he-or-she answers split into exactly two non-empty lines", () => {
  const twoForm = [];
  let scanned = 0;
  for (const deck of DECKS) {
    for (const card of load(deck.slug).lesson.cards) {
      scanned++;
      const answer = String(card.answer);
      if (!answer.includes("|")) continue;
      const parts = answer.split(ANSWER_SEP);
      assert.equal(parts.length, 2, `${deck.slug} ${card.id}: ${answer}`);
      for (const part of parts) {
        assert.ok(part.trim().length > 0, `${deck.slug} ${card.id}: empty line`);
        assert.ok(!part.includes("|"), `${deck.slug} ${card.id}: stray bar`);
      }
      assert.ok(String(card.prompt).startsWith("he or she "), `${deck.slug} ${card.id}: unexpected two-line card`);
      twoForm.push(`${deck.slug}:${card.id}`);
    }
  }
  assert.equal(scanned, TOTAL_CARDS);
  assert.deepEqual(twoForm, [
    "verbs-am-have:verbs-am-have.003",
    "verbs-am-have:verbs-am-have.009",
    "verbs-want-was:verbs-want-was.003",
    "verbs-want-was:verbs-want-was.009",
    "verbs-all:verbs-am-have.003",
    "verbs-all:verbs-am-have.009",
    "verbs-all:verbs-want-was.003",
    "verbs-all:verbs-want-was.009",
  ]);
});
