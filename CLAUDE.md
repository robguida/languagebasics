# LanguageBasics — project orientation (CLAUDE.md)

Read this first to orient on the codebase: what it is, the stack, layout, conventions, how to test, how to deploy, and the rules that matter.

---

## What it is

LanguageBasics is a hobby **language flashcard web app**. RandBMedia-owned (Rob's own product surface).

- **Live at:** `https://bengusa.pro/languagebasics/` (on bengusa.pro's Lightsail box). For the old address, see "Old host" under Deploy.
- **5 languages:** Albanian (`sq`, Tosk), Spanish (`es`), Japanese (`ja`), Bengali (`bn`) and Klingon (`tlh`). Every language has the same sections (LB-54): number lessons 1 to 6, an Alphabet / script section, and Words 1 to 5 + Phrases 1 to 5 decks. The build refuses a language that lacks any (see "Adding a language").
- **Albanian also has a Verbs section (LB-62):** 4 decks of 12, 8, 12 and 8 cards, plus a mixed deck of 24. The owner allowed this exception for verbs. The same-sections rule still stands.
- **Albanian also has a "Numbers 100–999,999" section (LB-68):** 5 decks of 14, 12, 12, 10 and 14 cards (62 in all). Four go up by size of number, and the fifth is prices. It sits right after "Numbers", and Verbs stays last. It is for Albanian only, at the owner's request. The same-sections rule still stands.
- **Klingon (`tlh`, LB-44, LB-54) has every section.** Numbers lessons 1 to 6 (11, 9, 8, 80, 45 and 20 cards), Alphabet (4 decks: vowels 5, consonants 17, letter groups 4, all 26), Words 1 to 5 (6, 7, 10, 15 and 10 cards) and Phrases 1 to 5 (3, 4, 8, 8 and 6 cards). Some decks are smaller than in the other languages because only real Klingon is used. The linguist owns every Klingon form, hint and the notice text. See "Klingon (LB-44)".
- **Live number lessons (each language):**
  1. Lesson 1 — Numbers 0–10 (11 cards)
  2. Lesson 2 — Numbers 11–19 (9 cards)
  3. Lesson 3 — Tens 20–90 (8 cards)
  4. Lesson 4 — Numbers 20–99 compounds (80 cards)
  5. Lesson 5 — Big Number Roots (LB-45): 56 cards in `sq`, `es` and `ja`; 64 in `bn` (adds 200,000–900,000, because Bengali counts in lakh). `revealMs` 5000.
  6. Lesson 6 — Number Builder (LB-45): 20 compound cards in every language (e.g. 101, 1,500, 44,444, 2,500,000), in value order. `revealMs` 10000.
- **Nothing is parked now.** Lessons 5 and 6 were parked in LB-34 and came back live in LB-45. Parking still works the same way (see "Parked lessons").
- **Number prompts:** every language uses one prompt format, Western comma strings such as `"1,250,000"`. A shipped number or price prompt is frozen: never reword it (see "Progress by card id (LB-56)" under Score mode). Bengali teaches lakh in the answer. Japanese answers use one script line and one reading line per 万 group. Answers have at most 4 lines. Albanian's price prompts (LB-68) are different: an amount with "lek" or "euros", or a short phrase or question about old and new lek.
- A flashcard shows a prompt, you say it out loud, a timer runs, then the answer + pronunciation reveal.

---

## Stack

- **Vanilla JavaScript. No deploy-time build. No framework. No runtime dependencies.**
- Lesson data lives in **`data/<code>.json`** (one file per language). The lesson files under `src/content/` and `parked/content/` and `src/content/languages.js` are **generated** from it by `npm run build:data` and **committed**, so a deploy just uploads `src/` as before (LB-41).
- Served as **static files**. Works on `file://` (double-click `index.html` and it runs) and over HTTP identically.
- No backend, no server-side rendering, no fetch — lesson data loads as plain `<script>` globals.

---

## File layout

Served files live under **`src/`** — only `src/` reaches the live site (see Deploy).

```
src/
  index.html              # the single shell: lesson picker + card UI + bootstrap
  privacy.html            # LB-39: static privacy note (no script), linked from the study and test screens, the results dialog and Settings
  features.js             # LB-34 feature flags (window.LB_FEATURES) — loads first
  engine.js               # shared flashcard engine (window.LBEngine)
  manifest.js             # picker / whitelist / count helpers over the manifest
  settings.js, prefs.js, store.js     # settings modal + localStorage prefs
  game.js                 # score-mode test logic (pure, no DOM)
  progress.js             # LB-36: per-card ratings, "N of M known", personal best
  streak.js               # calm streak
  counter.js              # LB-36: page counter (ships dark, see "Page counter")
  hint.js                 # hint rotation
  styles.css              # all styling
  content/                # GENERATED from data/*.json — do not hand-edit
    languages.js          # GENERATED manifest: every language + live lesson (id, count, rollup)
    sq/ es/ ja/ bn/ tlh/  # GENERATED per-language lesson files (window.LB_LESSON):
                          #   lesson-1..6, alphabet-*, words-1..5, phrases-1..5
                          #   (sq only: verbs-* from LB-62, numbers-* from LB-68)
data/                     # LB-41: lesson data, one JSON file per language — edit HERE. NOT served
  sq.json es.json ja.json bn.json tlh.json
scripts/                  # dev tools, NOT served
  build-data.js           # data/*.json -> src/content + parked/content (build:data / check:data)
  deploy/                 # LB-37: the deploy kit (deploy.sh, lb-release.sh, preflight.js pre-upload
                          #   checks, deploy.env.example, expected-headers.txt, README.md). Private settings live OUTSIDE the repo
parked/                   # parked lessons — GENERATED, NOT served, never deploys. Empty today (LB-45 brought lessons 5 and 6 back)
  content/<lang>/         # a parked lesson's file lands here
test/                     # node --test suite (NOT served)
  schema.test.js          # per-lesson schema + card-count checks (incl. parked), read from the data
  build-data.test.js      # LB-41: generated files match the JSON; validator rules
  lb34-testing-flag.test.js  # testing flag + parked-lesson checks
                          # LB-45 adds: prompts unique within every lesson; number prompts in the
                          #   "Numbers" group are whole numbers and the roots lesson covers 100, 1,000, 10,000 and 1,000,000;
                          #   a unit test for the prompt fit (fitPrompt)
  ...                     # engine, manifest, game, progress, streak, counter,
                          # test-mode, score-integration, etc.
  verbs.test.js           # LB-62: verb deck counts, the mixed deck, prompts up to 30 characters and
                          #   not repeated in a deck, hints filled in with no " / "
  numbers-commerce.test.js  # LB-68: builds each Albanian answer and hint from the digits, using the cards
                          #   of lessons 1, 2, 3 and 5 (the money words are typed in the test); pins
                          #   deck counts, labels, reveal times, order, prompts and the old/new lek
                          #   cards word for word
  helpers/load-lesson.js  # vm sandbox loader (src/content or parked/content)
  helpers/load-data.js    # LB-42: reads data/*.json with the build's own parser
  lb56-card-ids.test.js   # LB-56: every generated card carries its id; the engine's id pattern matches the build's
  lb56-progress-by-id.test.js  # LB-56: progress by card id, the one-time copy, going back a release; the game and progress id patterns match the build's
  lb64-reset.test.js      # LB-64: the reset button: only the three keys go, Cancel erases nothing, failure never reads as success
  fixtures/progress-lb36.js.txt  # LB-56: a frozen copy of the older progress code, used to test going back a release.
                          #   It must stay .txt: every .js file under test/ runs as a test
  fixtures/shipped-lesson-ids.json  # lesson ids that have shipped (see "Adding a language")
  fixtures/card-id-high-marks.json  # each lesson's highest card id, locked (see "Card counts")
  fixtures/data-extra/    # made-up test language (qaa, all sections); proves a new language needs no test edits
  fixtures/data-refused/  # LB-54: qab (numbers only); the build must refuse it
docs/                     # concept/source files, NOT served (see Docs)
package.json              # name, test / build:data / check:data scripts — no deps
```

### Score mode (LB-36) — built and ON

- One switch: `src/features.js`, `window.LB_FEATURES = { testing: true }` (shipped ON).
- **How it works for the learner:**
  1. A **"Test me"** button starts a test (10 cards, or the whole lesson if smaller). Cards not yet known come first.
  2. **Revealing a card never scores.** Only the learner's own rating counts: **"I knew it"** or **"Not yet"**. The rating buttons ignore clicks for 500 ms after the reveal.
  3. If the timer runs out, the card counts as **"Not yet"**.
  4. The results screen lists the missed cards and offers **"Practice these again"**. A practice round never counts toward the personal best.
  5. Each lesson shows **"N of M known"** near the picker (a card is known when its last rating was "I knew it"). The **personal best** shows on the results screen only.
  6. A **calm streak** is marked on the first manual reveal or rating of a day, never on page load.
- **Storage:** browser `localStorage` only. Data lives in three keys: `languagebasics.prefs`, `languagebasics.progress`, `languagebasics.streak`. At start-up the store also writes and then removes one test key, `languagebasics.__probe__`, to check that storage works; it holds no data. ⛔ Never read, write or delete any `lb.*` key — bengusa.pro shares browser storage across its apps.
- **Progress by card id (LB-56):** each lesson's saved progress keeps two maps: `ids` (by card id) and `cards` (by prompt text), plus `best`.
  1. **Every rating is saved in both maps** (same mark, same time). Going back to an older release therefore keeps every mark. A card with no valid id is saved by prompt only.
  2. **When both exist, the id record wins.** Times are not compared.
  3. **One-time copy:** when a lesson opens (only when testing is on, and the deck is not empty), old prompt-keyed marks are copied into `ids`. It copies only what is missing, never overwrites, and writes only if it copied something. With empty storage, or testing off, nothing is written.
  4. **The storage key and its version do not change. Never bump the version** (an older release would read the progress as empty and wipe it). No new top-level key either.
  5. Marks stay per lesson. The combined alphabet deck keeps its own marks, apart from the decks its cards come from. The mixed verb deck (`verbs-all`) does the same.
  6. **Rewording rule:** once the card-id progress release (LB-56) is live, a card's prompt may be reworded, and learners who have opened that lesson since then keep their marks. One limit: a learner who has not opened that lesson since this release went live still has the mark saved under the old wording, so rewording that card loses their mark for it. Leave time after the release before rewording. Two more limits stay: never reword a prompt to a text that another card in the same lesson ever had (that would swap marks), and shipped number and price prompts stay frozen. Until the card-id progress release is live, Klingon Words and Phrases prompts stay frozen, as do all other shipped prompts.
- **Retired in LB-36:** `mastery.js`, `leitner.js`, the quiz-count setting, speed levels, the overall rollup and the Test mode switch.
- **To turn testing off:** change `testing: true` to `testing: false` in `src/features.js`. The testing markup (tagged `data-feature="testing"`) is then removed from the page, and nothing is recorded. Saved progress stays and comes back when it is turned on again.

### Reset my progress (LB-64)

- A button in Settings erases everything the app saved, for every lesson in every language: card marks, best test scores, the practice streak and the lesson timer settings. A confirm step in the same dialog comes first. The learner-facing behaviour is in `docs/requirements.md` section 5.
- **Whitelist only.** It removes the three saved keys listed in `src/store.js` and nothing else. ⛔ Never call `localStorage.clear()`: other apps share this storage.
- It always tries the real browser storage, even when the store has fallen back to memory. Full storage looks the same as blocked storage to the app and still holds the old marks.
- **Order:** end any running test, remove the keys, redraw the numbers, reload the page. If the reload never comes, a 5-second timer closes the dialog, so its buttons do not stay dead.
- **Failure rule:** each key is checked after removal. If any removal cannot be confirmed, the page does not reload, the dialog says so and points to the browser route. It never claims success.
- It shows and works the same with testing switched off.
- **Known limits:** a second open tab shows old numbers until it is used, and a test open there can still save its result. A page restored by Back redraws its known count and streak (`pageshow` in `index.html`), but may keep an old timer until reloaded, and a test left running there can still save. It is not ended on purpose: that would also end a test on every ordinary Back.
- **A new saved key must be added to the whitelist in `src/store.js`**, so the reset covers it. Any new saved data also needs its line on the privacy page.

### Page counter (LB-36) — built, ships DARK

- `src/counter.js` counts page views with GoatCounter, using one plain image request. No cookies.
- It is **off**: `GOATCOUNTER_CODE` is empty, so it sends nothing.
- It only ever sends the lesson page name and, for visitors from another site, that site's name. Never the query string.
- **To turn it on later, all of these are needed:**
  1. The site code set in `GOATCOUNTER_CODE` (one line).
  2. The page's image rules (CSP `img-src` for `/languagebasics/`) updated to allow the GoatCounter host.
  3. A Referrer-Policy header set.
  4. The privacy page updated: add a line containing the words "We count page visits" (the test looks for that phrase), and remove "It is never sent to us or anyone else." (it stops being true). `test/lb39-privacy.test.js` guards this pairing and fails until both are done.
  5. The owner's go.
- This repo is public. Never write account names, emails, server paths, addresses or keys here.

### Klingon (LB-44)

- **Data:** `data/tlh.json`. It is the only franchise language: `ip.status` is `owned`, with a full notice and a short one.
- **Short notice:** shown in a line above the card (`#ipNotice` in `index.html`) on any lesson whose manifest entry has a `notice`. Today that is Klingon only. It comes from `notice` in `languages.js` (the build writes `notice.short` there, when it is not empty) and is set with `textContent`.
- **Full notice:** written as `//` comment lines under the banner of every `src/content/tlh/` lesson file, and as `  //` lines above the Klingon block in `languages.js`. It is also on the privacy page and README. No other generated file has comment lines.
- **Font:** the answer line (`#word`) gets `lang="tlh"` on a Klingon lesson, and on a Klingon Alphabet deck the prompt (`#number`) gets it too (LB-54). So does each row of the results list's missed cards. `styles.css` sets a system monospace stack for `:lang(tlh)`, so a capital I is not mistaken for a small l. No font file, no external request, no case-changing rule anywhere.
- **Answers are byte-exact:** case matters (`Soch`, `loS`, `wa'maH`) and the apostrophe is always the straight one (U+0027). Millions keep their double apostrophe (`wa''uy'`). Never retype, trim or "fix" quotes in Klingon text. `test/klingon.test.js` guards this.
- **Cards with a one-line `note`** (10,000 and 100,000) keep it in the data only. It is never written to a generated file or shown.
- **To switch Klingon off:** remove `data/tlh.json`, run `npm run build:data`, then `npm test`. The build deletes the generated Klingon files and the manifest row (the empty `src/content/tlh/` folder may stay). The same-sections rule only checks files that exist, so removing the whole file is fine; the release tool's outside check only checks languages in the release. `test/klingon.test.js` skips itself with a stated reason, and the data-keyed checks in `test/ip-format.test.js` and `test/lb44-notice.test.js` follow the data. Once Klingon has shipped, also taking its lines out of `test/fixtures/shipped-lesson-ids.json` and `card-id-high-marks.json` needs the owner's go. That is the one exception to "never lower or remove a line".
- **Pinned counts:** `test/klingon.test.js` pins the lesson list (in picker order) and every card count on purpose (Numbers 11, 9, 8, 80, 45, 20; Alphabet 5, 17, 4, 26; Words 6, 7, 10, 15, 10; Phrases 3, 4, 8, 8, 6), as an acceptance check. So changing these cards needs a test edit too. Some Albanian decks are also pinned, by `test/numbers-commerce.test.js`, `test/verbs.test.js`, `test/words.test.js`, `test/phrases.test.js` and `test/alphabet-combined.test.js` (see "Card counts").
- **Release:** all 20 Klingon lessons are in `test/fixtures/shipped-lesson-ids.json`; 19 are in `test/fixtures/card-id-high-marks.json`, because `alphabet-all` is built from references and has no cards of its own. When a new Klingon lesson ships, add its lesson id to `test/fixtures/shipped-lesson-ids.json` and its highest card id to `test/fixtures/card-id-high-marks.json`.

### Parked lessons (LB-34)

- **Nothing is parked today.** Lessons 5 and 6 were parked in LB-34 and are live again since LB-45. This section is the how-to for parking or un-parking a lesson.
- A lesson marked `"parked": true` in `data/<code>.json` stays in its group, so it comes back in the same place. The build writes it to `parked/content/<lang>/`, outside `src/`, so it never deploys. It is left out of `content/languages.js`, so it is not in the picker, the `?lesson=` whitelist or the "N of M known" counts.
- The tests still run the full schema checks on parked lessons, so they stay valid.
- **To bring one back:**
  1. Set `"parked": false` on the lesson in `data/<code>.json`.
  2. Run `npm run build:data` (it moves the file to `src/content/<lang>/` and adds its row, with its count, to `languages.js`).
  3. Run `npm test`. The tests read which lessons are parked from the data, so no test edits are needed.
  4. Once it has shipped, add its id to `test/fixtures/shipped-lesson-ids.json` (see "Adding a language").

### How a lesson loads (no fetch, file:// safe)

`index.html` reads `?lesson=sq/lesson-N` from the URL, validates it against a whitelist, then `document.write`s a `<script src="content/sq/lesson-N.js">` so the data loads **synchronously** before `engine.js` runs. The dropdown just rewrites `?lesson=` and reloads. One shell, one data file, zero server.

### Adding a language

`sq` is the Albanian namespace. A new language is **one new file, `data/<code>.json`** (format version 2, with its `ip` block), then `npm run build:data` — **no engine change and no edit to `index.html`**. The build writes its lesson files and its entry in `src/content/languages.js`; the picker, the `?lesson=` whitelist, the default lesson and the card counts all come from that file. `language.order` sets where it sits in the language list. The engine is language-agnostic.

**No test edits are needed (LB-42).** The tests read the languages, lessons, card counts and parked flags from `data/*.json` through the build's own parser (`test/helpers/load-data.js`). Every data-driven test also runs once with the made-up test language (qaa) added (`test/fixtures/data-extra/`, built in memory, never shipped), which proves a new language passes with no test edits. Run `npm test` after `npm run build:data`.

**The `ip` block (LB-43).** Every language file needs one. Full rules are in `docs/requirements.md` section 7; the checks are in `scripts/build-data.js`.
1. `ip.status` is `natural`, `free`, `owned` or `licensed`. A real language is `{ "status": "natural" }` and nothing else (any extra key is an error).
2. Any other status needs `freeOnly` (true or false; must be true for `owned` and `licensed`), `notice` (`full`: up to 8 lines of up to 160 characters; `short`: up to 200 characters) and `ruling` (`id` like `IP-0007`, an opaque label, plus a real date `YYYY-MM-DD`). For `owned` and `licensed`, `notice.full` needs at least one line and `notice.short` cannot be empty. A `free` language may have both empty. A free language with a non-empty notice is written too.
3. **What the build writes:** the `notice.full` lines as `// ` comment lines after the 2-line banner in each of that language's lesson files, and as `  // ` lines above its block in `src/content/languages.js`. `notice.short` is written to `src/content/languages.js` as the entry's `notice` (only when it is not empty), and nowhere else. Status, `freeOnly` and the ruling stay in the JSON. A language with no notice gets no extra lines, so every real language's generated files are unchanged.
4. **Text guard** on notice lines and card notes: refused are control characters (TAB, CR and LF included), hidden formatting characters (text-direction controls, zero-width characters including ZWJ and ZWNJ, BOM), lone surrogates, unassigned code points, line and paragraph separators, `*/` and `<`; the text must be in NFC form and a string. Notice text (full lines and short) also refuses Private Use characters, invisible filler characters (Hangul fillers, the braille blank, non-ASCII spaces), blank text (spaces only), and text with no letter or number in it. A blank card note is refused too. Lengths count code points. The guard covers notice and note text only. Do not widen it to titles, answers, hints or names without a ticket (Bengali needs ZWJ and ZWNJ there).
5. A language marked free only never goes in anything that is sold.

**Same sections in every language (LB-54).** Every language file must have lesson-1 to lesson-6, words-1 to words-5, phrases-1 to phrases-5 and at least one `alphabet-*` lesson. A parked lesson counts. Only missing sections are refused, so an extra one passes (Albanian's Verbs and "Numbers 100–999,999"). A file missing any is refused: the error names what is missing, it is listed with the other errors, and nothing is written. Deck sizes may differ by language. The lesson-5 exemption is gone.

**Made-up test languages.** The tests build them in memory, next to the real data, and they never ship. `qaa` (status `owned`, a 3-line notice and a ruling, all sections; `test/fixtures/data-extra/qaa.json`) must pass. `qab` (Numbers only, `free`, empty notice; `test/fixtures/data-refused/qab.json`) must be refused, with each missing section named.

**Shipped lesson ids:** `test/fixtures/shipped-lesson-ids.json` lists every lesson id that has shipped, in picker order. Saved progress and `?lesson=` links use these ids. Adding lessons is fine anywhere. Removing or renaming a shipped lesson, or changing their order, fails `test/manifest.test.js`. Once a new lesson ships, add its id to that file.

---

## Card-data schema

**Edits happen in `data/<code>.json`, never in the generated `.js` files.** One JSON file per language:

```json
{ "format": "languagebasics-lessons", "formatVersion": 2,
  "language": { "code": "sq", "name": "Albanian", "order": 1, "defaultLesson": "lesson-1" },
  "ip": { "status": "natural" },
  "notes": [], "retiredCardIds": [],
  "groups": [ { "label": "Numbers", "notes": [], "lessons": [
    { "slug": "lesson-1", "label": "Lesson 1 — 0–10", "title": "Albanian Tosk Numbers: 0–10",
      "revealMs": 5000, "rollup": true, "notes": ["..."],
      "cards": [ { "id": "lesson-1.001", "prompt": 0, "answer": "zero", "hint": "Zeh rō" } ] } ] } ] }
```

- Lesson id = `code/slug`; the output file is `<slug>.js`. The picker count is the number of cards.
- `code` must match `^[a-z][a-z0-9]{1,7}$` and equal the file name; `slug` must match `^[a-z0-9]+(-[a-z0-9]+)*$` and be unique in the file. They are strict because the lesson id is written into a script tag. Unknown keys fail (catches typos).
- `order` is a unique positive number and sets the language order. `defaultLesson` must be a live (not parked) lesson. `rollup` is required (true/false). `revealMs`, `recallPrompt`, `parked` and `notes` are optional.
- On each card, `id`, `prompt`, `answer` and `hint` are required. The build accepts any string as `hint`, even `""`, but the tests require a non-empty hint on every card. `audio` is optional.
- **`formatVersion` is 2 (LB-43).** A version 1 file is refused, and the error says how to move it up. Every language file has an `ip` block (see "The `ip` block" below).
- Every language has the same sections (see "Same sections in every language"). A language may not drop a group. Each language keeps its own deck sizes and topic labels. The two extra groups are Albanian's "Numbers 100–999,999" (LB-68, right after "Numbers") and Verbs (LB-62, last). "Numbers 100–999,999" is its own group because the plain-numbers test applies to the group named "Numbers", where a price such as "1,700 lek" would fail.
- Each lesson has exactly one of `cards` or `cardRefs`. The combined alphabet decks (`alphabet-all`) use `cardRefs`: a list of card ids from the other alphabet decks, so their cards are never copied. Albanian's `verbs-all` works the same way: it points at the 24 cards of `verbs-am-have` and `verbs-want-was`.
- **Card `id`** (LB-56: the build writes it as the first field of every generated card line; a `cardRefs` deck card carries its source card's id; `languages.js` holds no ids): `<slug>.<NNN>`, NNN = the card's place when the data was converted, padded to 3 digits. It is never taken from the card text and is frozen: rewording or moving a card keeps its id. A new card gets the highest NNN used for that slug (counting retired ids) + 1. A deleted card's id goes into `retiredCardIds` and is never reused. Ids are opaque labels (the slug plus a number) and carry no content.
- `notes` hold the comments that used to sit in the `.js` files. They are never written to `src/`.
- After editing, run `npm run build:data`. If any data file has an error, the build lists every error with its file and place and writes nothing.

Each generated lesson file assigns one global and pushes one registry entry:

```js
window.LB_LESSON = {
  id: "sq/lesson-1",                 // string, matches the ?lesson= value
  title: "Albanian Tosk Numbers: 0–10",
  revealMs: 5000,                    // optional; engine default 5000 (lesson 6 = 10000, verb sentence decks = 8000, numbers-* = 7000 to 10000)
  // recallPrompt: "...",            // reserved: accepted, never read or shown today
  cards: [
    { id: "lesson-1.001", prompt: 0, answer: "zero", hint: "Zeh rō", audio: "" },
    // ...
  ]
};
(window.LB_LESSONS = window.LB_LESSONS || []).push({ id: "sq/lesson-1", title: "..." });
```

**Card fields** (engine normalizes/validates each):

| Field    | Type          | Required | Notes |
|----------|---------------|----------|-------|
| `prompt` | string\|number | yes      | the number shown first |
| `answer` | string         | yes      | the target-language word(s); `" \| "` splits into stacked lines |
| `hint`   | string         | optional* | pronunciation (plain-English syllables) |
| `audio`  | string         | optional  | reserved future slot; currently `""`. May be left out of the JSON (written as `""`) |
| `id`     | string         | yes | stable card id; the build writes it first on every generated card line (LB-56). Saved progress finds the card by it |
| `recallPrompt` | string   | optional  | reserved: the engine accepts it but never shows it today |
| `note`   | string         | optional (JSON only) | one note for the card, 1–280 characters, passes the notice text guard (Private Use allowed). Data only: never written to `src/`, never shown to learners (LB-43) |

\* The engine treats `hint`/`audio` as optional, but the **current dataset fills `hint` on every card** and the schema test enforces non-empty hints app-wide (including the parked lessons).

**Multi-part answers:** `sq/lesson-2` and every Japanese (`ja`) and Bengali (`bn`) numbers, words and phrases deck use `" | "` as a line separator, as do lesson 6 in all 5 languages and lesson 5 in `ja` and `bn` (Klingon lesson 5 does not use it). `sq/verbs-am-have`, `sq/verbs-want-was` and `sq/verbs-all` use it on the he/she cards. `sq/numbers-1000-9999` uses it too, as do some cards in `sq/numbers-10000-99999`, `sq/numbers-100000-999999` and `sq/numbers-prices`. The engine renders it as `<br>`. The engine also auto-shrinks the font for long answers so they fit the card. For big-number prompts, `fitPrompt` in `src/engine.js` (LB-45) shrinks the prompt to fit the card width on one line, so a number never splits in the middle.

---

## How to test

```bash
npm test          # runs: node --test  (Node built-in runner, no deps)
npm run check:data   # the generated files match data/*.json (writes nothing)
npm run build:data   # regenerate after editing data/ — then commit the JSON AND the generated files
```

- **Run `npm run build:data` after every edit in `data/`.** `npm test` includes the same check (`test/build-data.test.js`), so a stale generated file fails the tests.

- Tests live in `test/` and load the real `src/` files (engine + lesson data) inside a `node:vm` sandbox with a minimal `window`/DOM shim — Node built-ins only (`node:test`, `node:assert`, `node:fs`, `node:vm`, `node:path`).
- Coverage: per-lesson schema + exact card counts, the reveal/next toggle state machine, loop-resilience (one bad card is skipped, never aborts the deck), score mode (ratings, the 500 ms lock, results, practice rounds, personal best), progress, streak, prefs, store and the page counter.
- **Card counts:** the cards in `data/<code>.json` are the truth; `npm run build:data` writes each lesson's `count` into `languages.js`, and the tests read the same counts from the JSON (LB-42), so changing a lesson's cards usually needs no test edit. Some decks are pinned, so update these tests along with their cards: `test/klingon.test.js` (all Klingon decks), `test/numbers-commerce.test.js` (Albanian "Numbers 100–999,999", 62 cards: counts, labels, reveal times, order, prompts; it also takes its words from lessons 1, 2, 3 and 5 and checks itself on the cards below 1,000,000 in lessons 4, 5 and 6, so rewording or retiring those can fail it), `test/verbs.test.js` (Albanian Verbs: counts, labels, reveal times, Verbs is last), `test/words.test.js` (Albanian Words, 62 cards), `test/phrases.test.js` (Albanian Phrases, 32 cards) and `test/alphabet-combined.test.js` (Albanian Alphabet, 36 cards). **To delete a card, put its `id` in `retiredCardIds`.** `test/schema.test.js` guards this two ways: the "no gap below the highest id" test fails on a card deleted from the middle of a lesson, and the "every locked id" test fails on any deleted card up to the lesson's locked highest id in `test/fixtures/card-id-high-marks.json`, the last card included. Adding cards needs no edit there. Once new cards ship, raise that lesson's id in the file to its new highest one (add a line for a new lesson or language). Only ever raise or add; never lower or remove a line.

---

## How to deploy

**Only the contents of `src/` ship to the live site.** `data/`, `scripts/`, `parked/`, `test/`, `docs/` and `package.json` never ship.

The deploy kit lives in **`scripts/deploy/`**. Full steps are in `scripts/deploy/README.md`. **Every deploy needs the owner's go, naming that release.**

Live address: `https://bengusa.pro/languagebasics/`.

**Setup (once).** The server details live in a private settings file **outside the repo**. Copy `scripts/deploy/deploy.env.example` to a private place and fill it in. The work folder in it must also be outside the repo. The kit refuses a settings file or work folder that sits inside the repo. Never commit the settings file, and never write server details in this repo.

**Run it** from a clean checkout. The deploy, `--dry-run` and `--preflight` need the full id of the approved `main` commit in `LB_EXPECT_SHA`. `--rollback` needs `LB_EXPECT_CURRENT` instead (see Rollback below):

| Mode | What it does |
|---|---|
| `--preflight` | Local checks only. No server contact. |
| `--dry-run` | Local checks plus server checks. No release uploaded and no release change; it may upload the server script (stored by its hash) and create the server's incoming folder. |
| *(no flag)* | The real deploy. Needs the owner's go. |
| `--list` | Shows the live release, the rollback target and every release. |
| `--smoke` | Server-side check of the live release. |
| `--verify` | Outside checks of the live release. |
| `--rollback` | Goes back to the last good release, then checks from outside. Needs `LB_EXPECT_CURRENT=<live release id from --list>`; nothing moves if another release is live. |

How a deploy works:
1. Check the settings, the commit id and that the checkout is clean. Refuse if anything is wrong.
2. Take the approved commit from `main`. Run `npm test` and `npm run check:data` on **that exact commit**. Both must pass, or nothing is uploaded.
3. Build `src/` from that commit and check every file against git.
4. Upload the **contents of `src/`** as a new dated release folder. The app has its own folder on the server, outside bengusa.pro's own release folder, so bengusa.pro deploys never touch it.
5. A `current` link points at the live release. The server checks it, then the kit checks the files from outside.
6. If any check fails, the release **rolls back on its own**.

**Rollback** points `current` back at the last good release. A rollback marks the release it leaves as **bad**. Later rollbacks skip bad releases. Run `--list` first to see the live release and the target, then run `--rollback` with `LB_EXPECT_CURRENT` set to that live release id.

No backend, no server-side build. Static files only.

**Old host (as of 2026-11-13):** `languagebasics.robguida.com` still exists but is not where releases go, and it currently fails with an untrusted-certificate error.

### Hosting

- **RandBMedia AWS Lightsail** — Lightsail instance + Lightsail-managed networking/DNS. **NOT standard AWS** (no EC2/ALB/Route53 here). A Lightsail LB looks like standard AWS from outside (`awselb`, `awsdns`, ACM cert) — it is still Lightsail. Manage infra in the Lightsail console.
- A CDN sits in front of bengusa.pro. It does not pass `?lesson=` to the server. That is fine: the browser reads `?lesson=` itself. Files are served with `Cache-Control: no-cache`.

---

## Conventions

### Branch / PR flow
- Branch off **`development`**. One ticket → one branch. Branch name prefixed with the ticket (e.g. `LB-9-...` or `issue-...`).
- `main` = production. Ticket PRs go to `development`. A release PR then goes `development` → `main`.
- **`development` must never be deleted** (it is protected). Delete a ticket branch only after its PR shows Merged.

### Language correctness (Albanian)
- Phonetics use **Rob's own plain-English-syllable notation** (e.g. `Nyuh`, `Jyosht`), **Tosk dialect only**.
- The Albanian-language truth (spellings, forms, pronunciations) is **owned by the linguistics advisor**. Engineers **apply** the dataset — they do **not** invent or alter Albanian forms. Dataset changes flow from the linguistics review, not from code.
- The linguist (any language) edits **`data/<code>.json`**; then `npm run build:data` writes the app files.

### Loop resilience
- Per-item loops (e.g. the engine's deck builder) **skip a bad item and continue** — one malformed card never aborts the deck. New/modified loops follow continue-on-error; see `loop-resilience.test.js`.

### User-facing copy
- Lead with the answer. Short sentences, scannable structure.

---

## Docs folder

`docs/` holds **concept/source material, not served to the site**:
- `requirements.md` — what the app does, in plain English. Kept current on every requirements change.
- `Albanian.md` — language/source notes.
- the Albanian dataset review notes (gitignored, reference only).
- `ConceptFiles/` — the original standalone lesson HTML files the app was ported from.

These are reference/history. They never deploy.

---

## Status — personalize/gamify features (all built)

All **client-side** (browser `localStorage`; no accounts, no backend, no pricing — personal use):
- A **settings modal**, opened from a hamburger menu — live.
- A **per-lesson reveal timer** (1–20s, default 5s) — live.
- A **"Reset my progress"** button in Settings (LB-64) — built. See "Reset my progress".
- **Score mode** ("Test me", self-rated, "N of M known", personal best, calm streak) — built and ON (LB-36). See "Score mode".
- **Page counter** — built, ships dark (LB-36). See "Page counter".
