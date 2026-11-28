/* LanguageBasics learner progress (LB-36; card ids since LB-56).
 *
 * Vanilla JS, no build step, no fetch, no framework. Works on file://.
 *
 * One global: window.LBProgress. Pure logic, DOM-free, so it is unit-testable
 * in a node:vm sandbox directly (same convention as store.js / prefs.js /
 * streak.js / game.js). It reads/writes THROUGH window.LBStore under the
 * `languagebasics.progress` key. It replaces the retired speed-tier mastery.js.
 *
 * THE RULE: the learner, not the clock, says what they knew.
 *   - Only a rating records anything. A reveal records nothing.
 *   - A card is KNOWN when its LAST rating was "knew" ("I knew it").
 *   - Any later "notyet" ("Not yet" button, or the timer running out in a test)
 *     makes it not known again. One rating is enough either way.
 *
 * Stored shape (LBStore stamps v; we never read or write any lb.* key):
 *   {
 *     v: 1,
 *     lessons: {
 *       "sq/lesson-1": {
 *         cards: { "7":            { r: "knew" | "notyet", t: <Date.now() ms> } },
 *         ids:   { "lesson-1.008": { r: "knew" | "notyet", t: <Date.now() ms> } },
 *         best:  { score: 9, of: 10, t: <Date.now() ms> }
 *       }
 *     }
 *   }
 * `cards` is keyed by String(prompt) (the LB-36 map, kept so a rollback to the
 * LB-36 release still finds every mark). `ids` (LB-56) is keyed by the card's
 * id and is written only when it holds at least one record. The version stays
 * 1 and there is no new top-level key, so the LB-36 release still reads it.
 *
 * WRITE RULE: a rating for a card with a valid id writes the SAME record to
 * ids[id] AND cards[prompt] in one write. A card with no id writes cards only.
 * Any later code that writes a rating must write both maps.
 *
 * READ RULE, per deck card: ids[id] when it exists; otherwise cards[prompt];
 * otherwise no mark. Timestamps are not compared (the LB-36 release drops the
 * whole ids map of a lesson it writes, so it never leaves a stale id record).
 *
 * CARRY-OVER (carryOver): opening a lesson copies each old cards[prompt] mark
 * to ids[id] for the deck cards that have no id record yet, with the original
 * rating and time. It never makes a new mark, never overwrites an id record,
 * never changes cards or best, and writes only when it copied something. This
 * is the one write that can happen on page load, and only for a learner who
 * already has old marks.
 *
 * TIMESTAMPS: Date.now() epoch ms, never performance.now(). Every write takes
 * an optional `now` (ms) so tests are deterministic.
 *
 * LOOP RESILIENCE: every read validates PER RECORD. One bad card record is
 * skipped (never counted, dropped on the next write of that lesson); it never
 * drops the rest of the lesson. Every per-card loop skips a bad card and goes
 * on. A missing/blocked LBStore means reads return empty and writes are
 * no-ops. Nothing here throws.
 */
(function () {
  "use strict";

  var STORE_KEY = "languagebasics.progress";
  var KNEW = "knew";
  var NOT_YET = "notyet";

  var hasOwn = Object.prototype.hasOwnProperty;

  /* LB-56: a card id is an opaque label written by the build (slug + "." +
   * at least 3 digits). The same pattern as CARD_ID_RE in scripts/build-data.js
   * (and engine.js / game.js); a test checks they match. It refuses "",
   * "__proto__", "constructor", spaces and text. */
  var CARD_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*\.[0-9]{3,}$/;

  function isCardId(id) {
    return typeof id === "string" && CARD_ID_RE.test(id);
  }

  // A stored or passed-in "__proto__" key is never used as a map key: on a
  // plain {} it would swap that object's prototype instead of adding a key.
  function isSafeKey(k) {
    return k !== "__proto__";
  }

  function hasStore() {
    return !!(typeof window !== "undefined" && window.LBStore &&
      typeof window.LBStore.get === "function" &&
      typeof window.LBStore.set === "function");
  }

  /* isPersistent() -> true when progress can really be saved (not a private
   * window / blocked storage). Drives the results-screen footer. */
  function isPersistent() {
    try {
      return !!(hasStore() && window.LBStore.persistent === true);
    } catch (err) {
      return false;
    }
  }

  function isPlainObject(o) {
    return o != null && typeof o === "object" && !Array.isArray(o);
  }

  function hasAnyKey(o) {
    for (var k in o) {
      if (hasOwn.call(o, k)) return true;
    }
    return false;
  }

  function nowMs(now) {
    var n = Number(now);
    if (now != null && isFinite(n) && n >= 0) return n;
    try { return Date.now(); } catch (err) { return 0; }
  }

  /* A valid card record: { r: "knew"|"notyet", t: finite ms >= 0 }. */
  function cleanCardRecord(rec) {
    if (!isPlainObject(rec)) return null;
    if (rec.r !== KNEW && rec.r !== NOT_YET) return null;
    var t = Number(rec.t);
    if (typeof rec.t !== "number" || !isFinite(t) || t < 0) return null;
    return { r: rec.r, t: t };
  }

  /* A valid personal best: whole numbers, 1 <= of, 0 <= score <= of. */
  function cleanBest(b) {
    if (!isPlainObject(b)) return null;
    var score = b.score, of = b.of, t = b.t;
    if (typeof score !== "number" || typeof of !== "number") return null;
    if (!isFinite(score) || !isFinite(of)) return null;
    if (Math.floor(score) !== score || Math.floor(of) !== of) return null;
    if (of < 1 || score < 0 || score > of) return null;
    var tt = (typeof t === "number" && isFinite(t) && t >= 0) ? t : 0;
    return { score: score, of: of, t: tt };
  }

  /* What a card argument names: { id: valid id or null, prompt: string ("" =
   * none) }. A card object (normalized by the engine) gives its id and prompt.
   * A bare string or number is an id-less prompt (the LB-36 call shape, kept so
   * old callers still work). Never throws. */
  function cardParts(card) {
    try {
      if (card != null && typeof card === "object") {
        var id = (hasOwn.call(card, "id") && isCardId(card.id)) ? card.id : null;
        var p = card.prompt;
        return { id: id, prompt: (p == null) ? "" : String(p) };
      }
      if (card == null) return { id: null, prompt: "" };
      return { id: null, prompt: String(card) };
    } catch (err) {
      return { id: null, prompt: "" };
    }
  }

  /* In-memory card key (never stored): "id:<id>" for a card with a valid id,
   * else "p:<prompt>"; null for a card with no usable prompt. The prefixes keep
   * a prompt that looks like an id (e.g. "3.141") from ever meeting one. The
   * same rule as LBGame.cardKey. */
  function cardKey(card) {
    var c = cardParts(card);
    if (c.prompt === "") return null;
    return (c.id !== null) ? "id:" + c.id : "p:" + c.prompt;
  }

  /* Read the whole progress object as a safe shape. Never throws. */
  function readAll() {
    if (!hasStore()) return { lessons: {} };
    var obj = null;
    try {
      obj = window.LBStore.get(STORE_KEY, null);
    } catch (err) {
      obj = null;
    }
    if (!isPlainObject(obj) || !isPlainObject(obj.lessons)) return { lessons: {} };
    return obj;
  }

  /* Copy the valid records of one stored map. keyOk decides which keys may
   * stay. A bad record or key is skipped; the rest survives. */
  function cleanMap(raw, keyOk) {
    var out = {};
    if (!isPlainObject(raw)) return out;
    for (var key in raw) {
      if (!hasOwn.call(raw, key) || !isSafeKey(key) || !keyOk(key)) continue;
      try {
        var rec = cleanCardRecord(raw[key]);
        if (rec) out[key] = rec;
      } catch (err) {
        // one bad record never aborts the lesson
      }
    }
    return out;
  }

  function anyKey() { return true; }

  /* One lesson's record, cleaned per record: { cards, ids, best }. Records for
   * cards no longer in the deck are kept. Never throws. */
  function readLesson(all, lessonId) {
    var out = { cards: {}, ids: {}, best: null };
    if (!lessonId || !isSafeKey(String(lessonId)) || !hasOwn.call(all.lessons, lessonId)) return out;
    var raw = all.lessons[lessonId];
    if (!isPlainObject(raw)) return out;
    out.cards = cleanMap(raw.cards, anyKey);
    out.ids = cleanMap(raw.ids, isCardId);
    out.best = cleanBest(raw.best);
    return out;
  }

  /* Writes { cards, ids (only when it has a record), best (only when set) }.
   * A lesson with no id records is stored exactly as the LB-36 release
   * stored it. */
  function writeLesson(all, lessonId, lesson) {
    if (!hasStore()) return false;
    var rec = { cards: lesson.cards };
    if (lesson.ids && hasAnyKey(lesson.ids)) rec.ids = lesson.ids;
    if (lesson.best) rec.best = lesson.best;
    all.lessons[lessonId] = rec;
    try {
      return window.LBStore.set(STORE_KEY, { lessons: all.lessons });
    } catch (err) {
      return false;
    }
  }

  /* The record that counts for one card (the read rule above), or null. */
  function effectiveRecord(lesson, c) {
    if (c.id !== null && hasOwn.call(lesson.ids, c.id)) return lesson.ids[c.id];
    if (c.prompt !== "" && isSafeKey(c.prompt) && hasOwn.call(lesson.cards, c.prompt)) {
      return lesson.cards[c.prompt];
    }
    return null;
  }

  function lessonIdOk(lessonId) {
    return !!lessonId && isSafeKey(String(lessonId));
  }

  /* getLesson(lessonId) -> the cleaned { cards, ids, best } record. */
  function getLesson(lessonId) {
    return readLesson(readAll(), lessonId);
  }

  /* record(lessonId, card, knew, now) — store ONE rating for one card.
   * card is a normalized card ({ id, prompt, ... }); a bare prompt (string or
   * number) is still accepted as an id-less card. knew === true => "knew";
   * anything else => "notyet". Returns true when it reached localStorage.
   * No-op (false) for a missing lesson id / prompt. */
  function record(lessonId, card, knew, now) {
    if (!lessonIdOk(lessonId)) return false;
    var c = cardParts(card);
    if (c.prompt === "") return false;
    var promptOk = isSafeKey(c.prompt);
    if (c.id === null && !promptOk) return false;
    if (!hasStore()) return false;
    var all = readAll();
    var lesson = readLesson(all, lessonId);
    var r = (knew === true) ? KNEW : NOT_YET;
    var t = nowMs(now);
    // A "__proto__" prompt is never a map key; an id'd card with that prompt
    // still keeps its mark under its id.
    if (promptOk) lesson.cards[c.prompt] = { r: r, t: t };
    if (c.id !== null) lesson.ids[c.id] = { r: r, t: t };
    return writeLesson(all, lessonId, lesson);
  }

  /* carryOver(lessonId, deck, now) -> how many old marks were copied.
   * For each deck card with a valid id and no id record, copy its
   * cards[prompt] record (same r, same t) to ids[id]. Never overwrites an id
   * record; never changes cards or best; writes only when it copied at least
   * one record. A second call copies 0. `now` is unused (the copy keeps the
   * original rating time). One bad deck card is skipped. */
  function carryOver(lessonId, deck, now) {
    if (!lessonIdOk(lessonId) || !hasStore()) return 0;
    var list = Array.isArray(deck) ? deck : [];
    if (!list.length) return 0;
    var all = readAll();
    var lesson = readLesson(all, lessonId);
    var copied = 0;
    for (var i = 0; i < list.length; i++) {
      try {
        var c = cardParts(list[i]);
        if (c.id === null || c.prompt === "" || !isSafeKey(c.prompt)) continue;
        if (hasOwn.call(lesson.ids, c.id)) continue;
        if (!hasOwn.call(lesson.cards, c.prompt)) continue;
        var old = lesson.cards[c.prompt];
        lesson.ids[c.id] = { r: old.r, t: old.t };
        copied++;
      } catch (err) {
        // skip a bad card, keep going
      }
    }
    if (copied > 0) writeLesson(all, lessonId, lesson);
    return copied;
  }

  /* knownMap(lessonId, deck) -> { "<card key>": true } for the deck cards
   * whose counted record (the read rule) is "knew". Used to put not-known
   * cards first in a test. Without a deck it is {}. */
  function knownMap(lessonId, deck) {
    var out = {};
    var list = Array.isArray(deck) ? deck : [];
    if (!list.length) return out;
    var lesson = getLesson(lessonId);
    for (var i = 0; i < list.length; i++) {
      try {
        var key = cardKey(list[i]);
        if (key === null) continue; // skip a bad card, keep going
        var rec = effectiveRecord(lesson, cardParts(list[i]));
        if (rec && rec.r === KNEW) out[key] = true;
      } catch (err) {
        // skip a bad card, keep going
      }
    }
    return out;
  }

  /* isKnown(lessonId, card) -> true iff the card's counted last rating was
   * "knew". card is a normalized card or a bare prompt. */
  function isKnown(lessonId, card) {
    var c = cardParts(card);
    if (c.prompt === "") return false;
    var rec = effectiveRecord(getLesson(lessonId), c);
    return !!rec && rec.r === KNEW;
  }

  /* knownCount(lessonId, deck) -> { known: N, total: M } for "N of M known".
   * M = the cards in the LOADED deck (already normalized by the engine).
   * N = those deck cards whose counted last rating is "knew". Stored records
   * for cards no longer in the deck are ignored. One bad deck entry is
   * skipped. */
  function knownCount(lessonId, deck) {
    var list = Array.isArray(deck) ? deck : [];
    var lesson = getLesson(lessonId);
    var known = 0, total = 0;
    for (var i = 0; i < list.length; i++) {
      try {
        var card = list[i];
        if (!card || typeof card !== "object" || card.prompt == null ||
            String(card.prompt) === "") continue; // skip a bad entry, keep going
        total++;
        var rec = effectiveRecord(lesson, cardParts(card));
        if (rec && rec.r === KNEW) known++;
      } catch (err) {
        // skip a bad entry, keep going
      }
    }
    return { known: known, total: total };
  }

  /* getBest(lessonId) -> { score, of, t } or null. */
  function getBest(lessonId) {
    return getLesson(lessonId).best;
  }

  /* recordTestResult(lessonId, score, of, now) — a FINISHED FULL test only
   * (never a practice round, never a stopped test; the engine enforces that).
   * Replaces the stored best when: none stored, OR stored.of !== of (the deck
   * changed size), OR score > stored.score. A tie keeps the old one.
   * Returns { status: "new" | "tie" | "lower", best } (best = what is stored
   * after the call). Bad input => { status: "lower", best: stored }. */
  function recordTestResult(lessonId, score, of, now) {
    var all = readAll();
    var lesson = readLesson(all, lessonId);
    var stored = lesson.best;
    var candidate = cleanBest({ score: score, of: of, t: nowMs(now) });
    if (!lessonIdOk(lessonId) || !candidate) return { status: "lower", best: stored };

    if (!stored || stored.of !== candidate.of || candidate.score > stored.score) {
      lesson.best = candidate;
      writeLesson(all, lessonId, lesson);
      return { status: "new", best: candidate };
    }
    if (candidate.score === stored.score) return { status: "tie", best: stored };
    return { status: "lower", best: stored };
  }

  window.LBProgress = {
    record: record,
    carryOver: carryOver,
    getLesson: getLesson,
    knownMap: knownMap,
    isKnown: isKnown,
    knownCount: knownCount,
    getBest: getBest,
    recordTestResult: recordTestResult,
    isPersistent: isPersistent,
    STORE_KEY: STORE_KEY,
    KNEW: KNEW,
    NOT_YET: NOT_YET,
    CARD_ID_RE: CARD_ID_RE
  };
})();
