/* LB-68 guards for the Albanian group "Numbers 100–999,999": four decks of
 * plain numbers by size and one deck of prices.
 *
 * Run:  node --test
 *
 * What it checks:
 *   1. Deck ids, card counts, reveal times, card ids, prompts, rollup:false.
 *   2. The group sits directly after "Numbers", and "Verbs" is still last.
 *   3. The answer and hint of every number card, and of every price card that
 *      is an amount, can be built from the digits. The words come from the
 *      cards of lessons 1, 2, 3 and 5; the money words are typed in the test.
 *      The builder first proves itself on the shipped cards below 1,000,000 in
 *      lessons 4, 5 and 6. It only checks cards; the cards are never written
 *      from it.
 *   4. Each plain number is in the deck for its size, in rising order, in
 *      comma form, and repeats no prompt of lesson 5, lesson 6 or these decks.
 *   5. The four old and new lek cards, word for word.
 *   6. Prompt length, repeats, hint spelling and separators, two-line answers.
 *
 * Built-ins only: node:test, node:assert (+ the shared vm lesson loader).
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadLesson, loadManifest } = require("./helpers/load-lesson.js");
const { loadData } = require("./helpers/load-data.js");

const GROUP = "Numbers 100–999,999";

// min and max are the number range of a plain-number deck.
const DECKS = [
  { slug: "numbers-100-999", label: "Lesson 1 — 100–999", count: 14, revealMs: 7000, min: 100, max: 999,
    prompts: [
      "108", "112", "246", "250", "305", "371", "415", "480", "529", "692", "719", "837", "860",
      "904",
    ] },
  { slug: "numbers-1000-9999", label: "Lesson 2 — 1,000–9,999", count: 12, revealMs: 10000, min: 1000, max: 9999,
    prompts: [
      "1,250", "1,906", "2,005", "2,050", "2,500", "3,600", "4,350", "5,118", "6,015", "7,045",
      "8,432", "9,781",
    ] },
  { slug: "numbers-10000-99999", label: "Lesson 3 — 10,000–99,999", count: 12, revealMs: 10000, min: 10000, max: 99999,
    prompts: [
      "12,000", "13,400", "15,000", "17,060", "20,000", "25,000", "38,750", "40,000", "50,000",
      "52,019", "71,386", "96,000",
    ] },
  { slug: "numbers-100000-999999", label: "Lesson 4 — 100,000–999,999", count: 10, revealMs: 10000, min: 100000, max: 999999,
    prompts: [
      "150,000", "208,000", "307,500", "400,020", "420,000", "500,000", "518,040", "764,000",
      "873,926", "999,999",
    ] },
  { slug: "numbers-prices", label: "Lesson 5 — Prices", count: 14, revealMs: 8000,
    prompts: [
      "110 lek", "190 lek", "450 lek", "800 lek", "1,700 lek", "3,500 lek", "45,000 lek",
      "90,000 lek", "720 euros", "145,000 euros", "new lek", "old lek", "New lek or old lek?",
      "5,000 old lek = ? new lek",
    ] },
];
const NUMBER_DECKS = DECKS.filter((d) => d.min !== undefined);
const NUMBER_CARDS = 14 + 12 + 12 + 10;
const AMOUNT_PRICE_CARDS = 10;
const TOTAL_CARDS = NUMBER_CARDS + 14;

const PROMPT_MAX = 30;
const ANSWER_SEP = " | "; // engine renderAnswer line separator
const HINT_DELIM = " / "; // engine alphabet hint-rotation delimiter
const COMMA_NUMBER = /^[1-9]\d{0,2}(,\d{3})*$/; // Western comma form

// A parked lesson's file is in parked/content, so ask the data which ones are.
const PARKED = new Set(loadData().parked.filter((l) => l.code === "sq").map((l) => l.slug));
const load = (slug) => loadLesson(`${slug}.js`, "sq", { parked: PARKED.has(slug) });
// Copied out of the vm sandbox so deepEqual compares plain host objects.
const plain = (value) => JSON.parse(JSON.stringify(value));
const toNumber = (text) => Number(text.replace(/,/g, ""));

/** Builds { answer, hint } for 1..999,999 out of the shipped word cards. */
function makeBuilder() {
  const words = new Map();
  for (const slug of ["lesson-1", "lesson-2", "lesson-3", "lesson-5"]) {
    for (const card of load(slug).lesson.cards) {
      const prompt = String(card.prompt);
      if (!/^[\d,]+$/.test(prompt)) continue;
      // Lesson 2 shows a teen on two lines; compounds write it as one word.
      const answer = slug === "lesson-2" ? card.answer.split(ANSWER_SEP).join("") : card.answer;
      words.set(toNumber(prompt), { answer, hint: card.hint });
    }
  }
  const word = (n) => {
    assert.ok(words.has(n), `no word card for ${n}`);
    return words.get(n);
  };

  // The word for "thousand" is what follows "one" on the 1,000 card.
  const afterOne = (key) => {
    const one = word(1)[key] + " ";
    assert.ok(word(1000)[key].startsWith(one), `1,000 card ${key} does not start with the word for 1`);
    return word(1000)[key].slice(one.length);
  };

  const join = (a, b) => ({ answer: `${a.answer} e ${b.answer}`, hint: `${a.hint} eh ${b.hint}` });

  const below100 = (n) => (words.has(n) ? word(n) : join(word(n - (n % 10)), word(n % 10)));

  const below1000 = (n) => {
    if (n < 100) return below100(n);
    const hundred = word(n - (n % 100));
    return n % 100 ? join(hundred, below100(n % 100)) : hundred;
  };

  return (n) => {
    assert.ok(Number.isInteger(n) && n > 0 && n < 1000000, `out of range: ${n}`);
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    if (!thousands) return below1000(rest);
    const count = below1000(thousands);
    let answer = `${count.answer} ${afterOne("answer")}`;
    let hint = `${count.hint} ${afterOne("hint")}`;
    if (rest) {
      const tail = below1000(rest);
      answer += `${ANSWER_SEP}e ${tail.answer}`;
      hint += ` eh ${tail.hint}`;
    }
    return { answer, hint };
  };
}

test("commerce numbers: ids, counts, reveal times and rollup", () => {
  let scanned = 0;
  for (const deck of DECKS) {
    const { lesson, lessonsIndex } = load(deck.slug);
    assert.equal(lesson.id, `sq/${deck.slug}`);
    assert.equal(lesson.cards.length, deck.count, `${deck.slug}: card count`);
    assert.equal(lesson.revealMs, deck.revealMs, `${deck.slug}: revealMs`);
    assert.equal(lesson.rollup, false, `${deck.slug}: LB_LESSON.rollup`);
    assert.equal(lessonsIndex.length, 1, `${deck.slug}: one registry entry`);
    assert.equal(lessonsIndex[0].rollup, false, `${deck.slug}: registry rollup`);
    assert.deepEqual(plain(lesson.cards.map((c) => c.prompt)), deck.prompts, `${deck.slug}: prompts`);
    lesson.cards.forEach((card, i) => {
      scanned++;
      assert.equal(card.id, `${deck.slug}.${String(i + 1).padStart(3, "0")}`);
    });
  }
  assert.equal(scanned, TOTAL_CARDS);
});

test("commerce numbers: the group follows Numbers and Verbs stays last", () => {
  const { languages, LBManifest } = loadManifest();
  const groups = LBManifest.buildPickerModel(languages, "sq").groups;
  const labels = plain(groups.map((g) => g.label));
  assert.equal(labels.indexOf(GROUP), labels.indexOf("Numbers") + 1, labels.join(", "));
  assert.ok(labels.includes("Numbers"));
  assert.equal(labels[labels.length - 1], "Verbs");
  assert.deepEqual(
    plain(groups[labels.indexOf(GROUP)].options),
    DECKS.map((d) => ({ value: `sq/${d.slug}`, label: d.label, count: d.count, rollup: false }))
  );
});

test("commerce numbers: answers and hints follow from the digits", () => {
  const build = makeBuilder();

  // First, the builder must reproduce the cards that are already shipped.
  let proven = 0;
  for (const slug of ["lesson-4", "lesson-5", "lesson-6"]) {
    for (const card of load(slug).lesson.cards) {
      const prompt = String(card.prompt);
      if (!/^[\d,]+$/.test(prompt) || toNumber(prompt) >= 1000000) continue;
      proven++;
      const built = build(toNumber(prompt));
      assert.equal(card.answer, built.answer, `${slug} ${card.id}: answer for ${prompt}`);
      assert.equal(card.hint, built.hint, `${slug} ${card.id}: hint for ${prompt}`);
    }
  }
  assert.ok(proven >= 100, `shipped cards compared: ${proven}`);

  let numbers = 0;
  for (const deck of NUMBER_DECKS) {
    for (const card of load(deck.slug).lesson.cards) {
      numbers++;
      const built = build(toNumber(String(card.prompt)));
      assert.equal(card.answer, built.answer, `${card.id}: answer for ${card.prompt}`);
      assert.equal(card.hint, built.hint, `${card.id}: hint for ${card.prompt}`);
    }
  }
  assert.equal(numbers, NUMBER_CARDS);

  const money = {
    lek: { answer: " lekë", hint: " lek" },
    euros: { answer: " euro", hint: " eh oo roh" },
  };
  let prices = 0;
  for (const card of load("numbers-prices").lesson.cards) {
    const amount = /^([\d,]+) (lek|euros)$/.exec(String(card.prompt));
    if (!amount) continue;
    prices++;
    assert.match(amount[1], COMMA_NUMBER, `${card.id}: comma form`);
    const built = build(toNumber(amount[1]));
    assert.equal(card.answer, built.answer + money[amount[2]].answer, `${card.id}: answer for ${card.prompt}`);
    assert.equal(card.hint, built.hint + money[amount[2]].hint, `${card.id}: hint for ${card.prompt}`);
  }
  assert.equal(prices, AMOUNT_PRICE_CARDS);
});

test("commerce numbers: each number is in the deck for its size, rising, never repeated", () => {
  const taken = new Set();
  for (const slug of ["lesson-5", "lesson-6"]) {
    for (const card of load(slug).lesson.cards) taken.add(String(card.prompt));
  }

  let scanned = 0;
  for (const deck of NUMBER_DECKS) {
    let previous = 0;
    for (const card of load(deck.slug).lesson.cards) {
      scanned++;
      assert.equal(typeof card.prompt, "string", `${card.id}: prompt must be a string`);
      assert.match(card.prompt, COMMA_NUMBER, `${card.id}: comma form`);
      const value = toNumber(card.prompt);
      assert.ok(value >= deck.min && value <= deck.max, `${card.id}: ${card.prompt} is not in ${deck.label}`);
      assert.ok(value > previous, `${card.id}: ${card.prompt} is out of order`);
      previous = value;
      assert.ok(!taken.has(card.prompt), `${card.id}: ${card.prompt} is already a prompt`);
      taken.add(card.prompt);
    }
  }
  assert.equal(scanned, NUMBER_CARDS);
});

test("commerce numbers: the four old and new lek cards", () => {
  const cards = load("numbers-prices").lesson.cards.slice(10);
  assert.deepEqual(plain(cards.map((c) => [c.id, c.prompt, c.answer, c.hint])), [
    ["numbers-prices.011", "new lek", "lekë të reja", "Lek tuh reh yah"],
    ["numbers-prices.012", "old lek", "lekë të vjetra", "Lek tuh vyet rah"],
    ["numbers-prices.013", "New lek or old lek?", "Lekë të reja apo të vjetra?", "Lek tuh reh yah ah poh tuh vyet rah"],
    ["numbers-prices.014", "5,000 old lek = ? new lek", "pesëqind lekë të reja", "Pes chind lek tuh reh yah"],
  ]);
});

test("commerce numbers: prompts, hints and two-line answers are well formed", () => {
  let scanned = 0;
  for (const deck of DECKS) {
    const seen = new Set();
    for (const card of load(deck.slug).lesson.cards) {
      scanned++;
      const prompt = String(card.prompt);
      assert.ok(prompt.trim().length > 0, `${card.id}: empty prompt`);
      assert.ok(prompt.length <= PROMPT_MAX, `${card.id}: prompt too long: ${prompt}`);
      assert.ok(!seen.has(prompt), `${deck.slug}: repeated prompt ${prompt}`);
      seen.add(prompt);

      const hint = String(card.hint);
      assert.ok(hint.trim().length > 0, `${card.id}: empty hint`);
      assert.ok(!hint.includes(HINT_DELIM), `${card.id}: hint has " / "`);
      assert.ok(!hint.includes("|"), `${card.id}: hint has a bar`);
      assert.ok(!hint.includes("Jyosht"), `${card.id}: old spelling`);

      const answer = String(card.answer);
      assert.ok(answer.trim().length > 0, `${card.id}: empty answer`);
      if (!answer.includes("|")) continue;
      const parts = answer.split(ANSWER_SEP);
      assert.equal(parts.length, 2, `${card.id}: ${answer}`);
      for (const part of parts) {
        assert.ok(part.trim().length > 0, `${card.id}: empty line`);
        assert.ok(!part.includes("|"), `${card.id}: stray bar`);
      }
    }
  }
  assert.equal(scanned, TOTAL_CARDS);
});
