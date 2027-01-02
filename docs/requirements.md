# LanguageBasics — requirements (plain English)

Last updated: 2027-01-02 (LB-68). Update this file whenever a requirement changes.
This file describes what is true on the current branch. For code layout and commands, see `CLAUDE.md`.

## 1. What the app is
1. A free flashcard web app for learning the basics of a language.
2. A card shows a prompt. You say the answer out loud. A timer runs. Then the answer and its pronunciation appear.
3. It is static files only. No accounts, no backend, no pricing. It works when opened straight from disk or over the web.

## 2. Languages and lessons
1. Five languages: Albanian (Tosk), Spanish, Japanese, Bengali, and Klingon.
2. Every language has the same sections (LB-54): number lessons 1 to 6, an alphabet or script section, Words 1 to 5 and Phrases 1 to 5. Deck sizes may differ by language.
3. The number lessons, in every language:
   1. Lesson 1: 0–10 (11 cards).
   2. Lesson 2: 11–19 (9 cards).
   3. Lesson 3: tens, 20–90 (8 cards).
   4. Lesson 4: 20–99 compounds (80 cards).
   5. Lesson 5, Big Number Roots: 56 cards in Albanian, Spanish and Japanese; 64 in Bengali. Reveal time 5 seconds.
   6. Lesson 6, Number Builder: 20 compound cards (for example 101, 1,500, 44,444, 2,500,000), in value order. Reveal time 10 seconds.
4. Lesson 5 covers 100–900, 1,000–9,000, 10,000, 100,000, 1M–9M, billions, trillions and quadrillions (Klingon stops at 9 million, see item 6). Bengali adds 200,000–900,000, because Bengali counts in lakh.
5. Nothing is parked now. A lesson can still be parked (hidden from learners and never deployed) and brought back later.
6. Klingon (LB-44) is the fifth language. It shows in the picker as exactly "Klingon (tlhIngan Hol)". Its code is `tlh`.
   1. Klingon has every section (LB-54): Numbers, Alphabet (vowels 5 cards, consonants 17, letter groups 4, all 26), Words 1 to 5 and Phrases 1 to 5. Some decks are smaller than in the other languages, because only real Klingon is used.
   2. Lessons 1 to 4 have the same card counts as the other languages (11, 9, 8 and 80).
   3. Lesson 5, Big Number Roots: 45 cards. It covers the hundreds, thousands, ten-thousands, hundred-thousands and millions, and the digits 1–9. Nothing goes above 9 million, because the language has no word above a million.
   4. Lesson 6, Number Builder: 20 cards, the same numbers as the other languages.
   5. Klingon is Latin letters only. There is no Klingon script.
   6. Klingon is a free app only. It never goes in anything that is sold.
   7. To switch Klingon off, remove its data file (`data/tlh.json`), run the build, then the tests. The build deletes the generated Klingon files and its picker row (the empty `src/content/tlh/` folder may stay). The Klingon test file skips itself, with a stated reason. Once Klingon has shipped, taking its lines out of the two fixture files of shipped lesson ids and card id marks needs the owner's go. That is the one exception to "never lower or remove a line".
7. Albanian also has a Verbs section (LB-62): am, have, want and was. It is last in the Albanian lesson list.
   1. The five decks:

      | Deck | Name in the list | Cards | Reveal time |
      |---|---|---|---|
      | `verbs-am-have` | Lesson 1 — Am & Have | 12 | 5 seconds |
      | `verbs-am-have-sentences` | Lesson 2 — Am & Have: Sentences | 8 | 8 seconds |
      | `verbs-want-was` | Lesson 3 — Want & Was | 12 | 5 seconds |
      | `verbs-want-was-sentences` | Lesson 4 — Want & Was: Sentences | 8 | 8 seconds |
      | `verbs-all` | Lesson 5 — All verbs mixed (24) | 24 (the cards of lessons 1 and 3) | 5 seconds |

   2. "(casual)" means talking to one person you know well. "(formal/group)" means being polite, or talking to more than one person.
   3. He and she share one card. The answer shows on two lines.
   4. Sentences leave out the pronoun, because Albanian normally does. The he and she sentences keep it.
   5. Only Albanian has this section. It is an exception the owner made. The rule that all languages have the same sections still stands.
8. Albanian also has a "Numbers 100–999,999" section (LB-68), for the range used in shopping, rent and pay. It is right after "Numbers" in the Albanian lesson list.
   1. The five decks (62 new cards):

      | Deck | Name in the list | Cards | Reveal time |
      |---|---|---|---|
      | `numbers-100-999` | Lesson 1 — 100–999 | 14 | 7 seconds |
      | `numbers-1000-9999` | Lesson 2 — 1,000–9,999 | 12 | 10 seconds |
      | `numbers-10000-99999` | Lesson 3 — 10,000–99,999 | 12 | 10 seconds |
      | `numbers-100000-999999` | Lesson 4 — 100,000–999,999 | 10 | 10 seconds |
      | `numbers-prices` | Lesson 5 — Prices | 14 | 8 seconds |

   2. Lesson 5, Prices, has 14 cards: 8 in lek, 2 in euros and 4 about old and new lek.
   3. Only Albanian has this section, at the owner's request. The rule that all languages have the same sections still stands.

## 3. Number prompts
1. Every language shows numbers the same way: Western comma strings, such as "1,250,000".
2. A number or price prompt is frozen once shipped. Never reword it. (Saved progress now finds a card by its card id, see 4a. The freeze stays for number and price prompts.)
3. On a phone, a big number shrinks to fit the card on one line. It is never split in the middle.
4. Bengali teaches lakh in the answer.
5. Japanese answers use one script line and one reading line for each 万 group.
6. An answer has at most four lines.
7. The prompts in one lesson must all be different.
8. Albanian's price prompts (LB-68) are not plain numbers. Each is an amount with "lek" or "euros", or a short phrase or question about old and new lek.

## 4. Score mode ("Test me")
1. A test is 10 cards, or the whole lesson if it is smaller. Cards not yet known come first.
2. Showing the answer never scores. Only the learner's own rating counts: "I knew it" or "Not yet".
3. The rating buttons ignore clicks for half a second after the answer appears.
4. If the timer runs out, the card counts as "Not yet".
5. The results screen lists missed cards and offers "Practice these again". A practice round never counts toward the personal best.
6. Each lesson shows "N of M known". The personal best shows on the results screen only.
7. A calm streak is marked on the first manual reveal or rating of a day, never on page load.
8. One switch turns score mode off. Saved progress stays and returns when it is turned back on.

### 4a. Saved progress finds a card by its id (LB-56)
1. If a card's wording is changed, your "I knew it" mark stays, as long as you have opened that lesson since this release went live. If you have not, your mark is still saved under the old wording, so rewording that card loses your mark for it.
2. Each saved mark is kept twice: once under the card's id, and once under its prompt text. An older release of the app reads the prompt copy, so going back to it loses no marks.
3. When both copies exist, the id copy is used.
4. The first time you open a lesson, marks saved before this change are copied under their card ids. Nothing is changed or removed, and nothing is saved if there was nothing to copy. With score mode off, nothing is saved either.
5. The combined alphabet deck keeps its own marks, apart from the decks its cards come from. The mixed verb deck does the same.
6. The storage key and its version do not change.
7. Rewording rule: a prompt that is not a number or price prompt may be reworded once this release is live. One limit: a learner who has not opened that lesson since this release went live still has the mark saved under the old wording, so rewording that card loses their mark for it. Leave time after the release before rewording. Never reword a prompt to a text that another card in the same lesson ever had. Number and price prompts stay frozen (section 3). Until this release is live, Klingon Words and Phrases prompts stay frozen too.

## 5. Settings
1. A settings menu opens from a hamburger button.
2. The reveal timer is set per lesson, from 1 to 20 seconds. The default is 5.

### 5a. Reset my progress (LB-64)
1. Settings has a "Reset my progress" button.
2. It erases everything the app saved, for every lesson in every language:
   1. Card marks ("I knew it" and "Not yet").
   2. Best test scores.
   3. The practice streak.
   4. Saved lesson timer settings. The owner decided on 2027-01-01 that these go too.
3. A confirm step comes first, in the same dialog.
   1. Focus starts on Cancel.
   2. Cancel, Escape, the X and a click outside erase nothing.
   3. The confirm buttons ignore input for the first half second, so a double-click cannot erase.
4. It removes only the three keys `languagebasics.prefs`, `languagebasics.progress` and `languagebasics.streak`. Other apps on bengusa.pro keep their data.
5. It always tries the real browser storage, even when the app fell back to memory. Full storage looks the same as blocked storage to the app, and still holds the old marks.
6. A running test is ended first. Then the keys are removed. Then the numbers on the page are redrawn and the page reloads to show the fresh state. If the reload never comes, the dialog closes by itself after 5 seconds.
7. Each key is checked after removal. If any removal cannot be confirmed, the page does not reload. The dialog says so and points to the browser route. It never claims success. For the first half second, Close, the X and a click outside do nothing, so a double-click cannot dismiss the message. Escape still closes it.
8. The button shows and works the same when score mode is switched off.
9. Known limits. A second open tab shows old numbers until it is used, and a test open there can still save its result. The browser's Back button can bring back an earlier page: its known count and streak are redrawn, but it may keep an old timer setting until it is reloaded, and a test left running there can still save.
10. There is no undo, no backup, and no reset of one lesson or one language.

## 6. Privacy
1. Progress, settings and streak are saved in the browser only. Nothing is sent anywhere.
2. A plain privacy page is linked from the study screen, the test screen, the results dialog and Settings.
3. The page counter is built but off. Turning it on needs the site code, updated page rules, a referrer header, a changed privacy page and the owner's go.
4. The app never reads, writes or deletes browser storage keys that belong to other apps on the same site.
5. Under "How to delete it", the privacy page names the "Reset my progress" button first (section 5a). The browser route is second. The warning that it also wipes other apps' data stays right after the browser route.

### 6a. Klingon notice
1. A short notice line shows whenever a Klingon lesson is open, and only then: "Klingon is a trademark of CBS Studios Inc. Fan-made; not affiliated with or endorsed by CBS or Paramount. Language created by Marc Okrand."
2. The full notice is on the privacy page, in the README, and as comment lines at the top of every Klingon lesson file.

## 7. Lesson data format
1. Each language is one JSON file in `data/`. This is the only place lesson content is edited.
2. A build step writes the files the browser loads. The build and the tests must both pass before a deploy.
3. Every card has a stable id that never changes, even when the card is reworded or moved. A deleted card's id is retired and never reused. Since LB-56 the build writes the id first on every generated card line. A card in a combined alphabet deck or the mixed verb deck carries the id of the card it comes from. Ids are opaque labels with no content, and the picker list (`languages.js`) holds none.
4. A language needs no code change and no test change to be added. One new JSON file is enough.
5. Lesson ids that have shipped cannot be removed, renamed or reordered.
6. Language content is owned by the language review. Engineers apply it and do not change it.
7. The data format is version 2 (`formatVersion` is 2). A version 1 file is refused, and the error says how to move it up.
8. Every language must have the same sections (LB-54): lessons 1 to 6, at least one alphabet deck, words 1 to 5 and phrases 1 to 5. A parked lesson counts. A file missing any is refused, the error names what is missing, and nothing is written. Only a missing section is refused. An extra one, like Albanian's Verbs or "Numbers 100–999,999", is allowed.
9. The release tool's outside check also needs every language to serve lesson 1, an alphabet deck, words 1 and phrases 1. A numbers-only language fails it.

### 7a. The `ip` block (every language file)
1. Every language file has an `ip` block. A file without one is refused.
2. `ip.status` is one of: `natural`, `free`, `owned`, `licensed`.
3. A real language is `{ "status": "natural" }` and nothing else. Any other key in a natural block is an error.
4. The other three statuses need all of these:
   1. `freeOnly`: true or false. For `owned` and `licensed` it must be true.
   2. `notice.full`: a list of notice lines, at most 8 lines of at most 160 characters each. For `owned` and `licensed` it needs at least one line. For `free` it may be empty.
   3. `notice.short`: one line of at most 200 characters. For `owned` and `licensed` it cannot be empty. For `free` it may be empty.
   4. `ruling`: an `id` and a `date`. The id is `IP-` and four digits, such as `IP-0007`. It is only a label and carries no meaning. The date must be a real calendar date, written YYYY-MM-DD.
5. Unknown keys inside `ip`, `notice` or `ruling` are errors.
6. A language marked free only never goes in anything that is sold.
7. The status, the free-only flag and the ruling stay in the JSON. They are never written to `src/`.

### 7b. Notice text
1. The notice lines are the disclaimer and the creator credit.
2. The build writes the lines `notice.full` as comment lines. In each lesson file they come right after the 2-line GENERATED banner. In `src/content/languages.js` they sit above that language's block.
3. `notice.short` is checked, and since LB-44 the app shows it (see section 6a).
4. A free language with a non-empty `notice.full` has its notice written too.
5. A language with no notice, which is every real language today, gets no extra lines. Its generated files are exactly what they were before.
6. The build refuses a notice line (and a card note) that holds any of these:
   1. A control character. This includes TAB, carriage return and line feed.
   2. A hidden formatting character: text-direction controls, zero-width characters (including the joiner and non-joiner), or a byte-order mark.
   3. A broken character (a lone surrogate) or a code point that is not assigned.
   4. A line or paragraph separator.
   5. The two characters `*/` together, or the character `<`.
   6. Text that is not in Unicode NFC form.
   7. Anything that is not a string.
   8. A blank or empty notice line, or a blank `notice.short` (spaces only), or an empty `notice.short` for an owned or licensed language, or a blank card note.
   9. In notice text only: an invisible filler character (the Hangul fillers, the braille blank, and non-ASCII spaces).
   10. In notice text only: text with no letter or number in it, such as a notice made only of invisible marks.
7. A notice line also cannot hold a Private Use character.
8. Lengths count characters as people see them in code points, so an emoji counts as one.
9. This guard covers the notice and the card note only. Titles, answers and hints are not held to it. Bengali, for example, needs the joiner characters there.
10. Do not widen the guard to titles, answers, hints or names without a ticket.

### 7c. Card note
1. A card may have one optional `note`: at most 280 characters, and it must pass the same text guard as the notice (Private Use is allowed here).
2. The note is data only. It is never written to `src/` and never shown to learners.
3. Klingon has card notes (the ones on 10,000 and 100,000). They stay in the data and are never written to `src/` or shown.

### 7d. Made-up languages
1. Klingon is the first made-up language to ship (LB-44). More are planned. Each one is one new JSON file, like any other language.
2. Spelling is exact. Capital and small letters are different letters (q and Q are not the same). The straight apostrophe (') is a letter. The app never changes case, and never swaps or strips the apostrophe.
3. Capital I and small l look alike in the normal font. Klingon answers therefore use a fixed-width font, where they look different. On a Klingon Alphabet deck the letter shown as the prompt uses it too.
4. Klingon pronunciation hints use the owner's own syllable notation, approved on 2026-11-28. Examples: 9 is "Khoot", 8 is "Chorgh".
5. Two made-up test languages prove the format. They are built in memory by the tests and never shipped:
   1. `qaa`: status `owned`, with a 3-line notice and a ruling, and every section. It must pass.
   2. `qab`: Numbers only, status `free`, empty notice (`test/fixtures/data-refused/qab.json`). The build must refuse it, naming each missing section. The old lesson-5 exemption is gone.

## 8. Deploy
1. Only the `src/` folder is served.
2. Every deploy needs the owner's go, naming that release.
3. A failed check rolls the release back on its own. A rollback can also be run by hand.

## 9. Not done yet / known gaps
1. Bengali stacked answer lines sit tight together. Left as is by the owner's choice.
2. The timer slider shows 5 seconds on Lesson 6, which really runs 10 seconds. Left as is by the owner's choice. It also shows 5 seconds on the two Albanian verb sentence decks, which really run 8. And it shows 5 seconds on the five "Numbers 100–999,999" decks, which really run 7, 10, 10, 10 and 8.
3. A very long answer can push the buttons down on a small phone. Left as is by the owner's choice.
4. (Done by LB-56: progress is now saved by card id, see section 4a.)
5. More made-up languages are planned (see section 7d). A second script is not needed yet.
6. (Retired by LB-54: Klingon now has alphabet, words and phrases decks.)
