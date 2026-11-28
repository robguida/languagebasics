/* LB-37: tests for scripts/deploy/deploy.sh when the outside checks (through the CDN) fail after a
 * release went live: every kind of failure rolls the release back automatically. Fakes only.
 *
 * Run:  node --test        (needs bash 4+ with git; on Windows, Git Bash. Without it these
 *                           tests are skipped and the skip reason is printed.)
 *
 * The suite builds one world (test/helpers/deploy-world.js): release A goes live and passes,
 * then each new release passes the server smoke but fails one outside check. The fake curl
 * makes the failure: a header baseline file with a header missing or a cookie added
 * (FAKE_HEADERS), changed bytes for one file (FAKE_CORRUPT), or a private path answered 200
 * (FAKE_SERVE).
 *
 * Covered, each with exit code, message, live release and log rows:
 *  - a missing header, a Set-Cookie, a wrong file hash, a 404-list path served: OUTSIDE FAIL
 *    names the problem, the release is rolled back automatically to A (server marks it bad),
 *    exit 1 "failed the outside checks and was rolled back";
 *  - the automatic rollback switched to a release that fails smoke (rc 3): exit 3 naming the
 *    release live now;
 *  - the connection is lost during the automatic rollback (rc 255): exit 1, the new release may
 *    still be live.
 *  (the server refusing the automatic rollback, rc 1: deploy-sh-outside-rc.test.js)
 *  - LB-54, own world: every language must serve lesson 1, an alphabet deck, words-1.js and
 *    phrases-1.js. A numbers-only language fails and is rolled back; so does a language with no
 *    phrases-1.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const H = require("./helpers/deploy-env.js");
const { DECKS, HEADERS, builtId, suiteWorld, hasRow, localRows, write } = require("./helpers/deploy-world.js");

const BASH = H.findBash();
const SKIP = BASH.bash ? (H.gitAvailable() ? false : "git is not installed") : BASH.reason;

const BASELINE = fs.readFileSync(path.join(H.KIT, "expected-headers.txt"), "utf8").replace(/\r\n/g, "\n");

describe("deploy.sh: a failed outside check rolls the new release back", { skip: SKIP }, () => {
  const S = suiteWorld({ files: DECKS });
  let A = "";

  /* A header file for the fake curl, in the world's folder. */
  function headerFile(name, text) {
    const f = path.join(S.w.root, name);
    write(f, text);
    return H.toBash(f);
  }

  it("release A goes live and passes the outside checks", () => {
    const w = S.w;
    const r = w.run([], { LB_EXPECT_SHA: w.sha, FAKE_HEADERS: HEADERS });
    assert.equal(r.code, 0, r.all);
    A = builtId(r);
    assert.equal(w.boxLive(), A);
    assert.match(BASELINE, /^X-Frame-Options: DENY$/m, "the baseline holds the header the first case removes");
    assert.match(BASELINE, /^!Set-Cookie$/m, "the baseline forbids cookies");
  });

  const cases = [
    ["a missing header", () => ({ FAKE_HEADERS: headerFile("no-xfo.txt", BASELINE.replace(/^X-Frame-Options: DENY\n/m, "")) }),
      /headers of \/: x-frame-options is '', want 'DENY'/],
    ["a Set-Cookie header", () => ({ FAKE_HEADERS: headerFile("cookie.txt", BASELINE + "Set-Cookie: sid=1\n") }),
      /headers of \/privacy\.html: set-cookie must not be sent/],
    ["a file with the wrong hash", () => ({ FAKE_HEADERS: HEADERS, FAKE_CORRUPT: "engine.js" }),
      /file engine\.js: HTTP 200, hash [0-9a-f]{64} \(want 200 and the release hash\)/],
    ["a 404-list path served", () => ({ FAKE_HEADERS: HEADERS, FAKE_SERVE: "package.json" }),
      /package\.json: HTTP 200 \(want 404\)/],
  ];
  for (const [label, extra, re] of cases) {
    it(`${label}: OUTSIDE FAIL names it, automatic rollback to the last good release, exit 1, logged`, () => {
      const w = S.w;
      const env = extra();
      const sha = w.commit(label);
      const r = w.run([], Object.assign({ LB_EXPECT_SHA: sha }, env));
      assert.equal(r.code, 1, r.all);
      const id = builtId(r);
      assert.ok(id.endsWith(sha.slice(0, 12)), r.out);
      assert.ok(r.err.includes(`OUTSIDE FAIL for release ${id} (`), r.err);
      assert.match(r.err, re);
      assert.match(r.err, /outside checks failed; rolling back automatically/);
      assert.ok(r.err.includes(`FAILED: release ${id} failed the outside checks and was rolled back`), r.err);
      assert.ok(r.server.some((c) => c.endsWith(` rollback ${id} outside-check-failed`)), "the server rollback names the new release");
      assert.equal(w.boxLive(), A, "the last good release is live again");
      hasRow(w.boxLog(), [undefined, "bad", id, "rolled-back: outside-check-failed"]);
      hasRow(w.boxLog(), [undefined, "live", A, `rollback from ${id}`]);
      const rows = localRows(w, "deploy");
      assert.ok(rows.some((t) => t.startsWith(`${id} sha=${sha} `) && t.endsWith(" install rc=0")), rows.join("\n"));
      assert.equal(rows[rows.length - 1], `${id} outside FAIL, auto-rollback rc=0`);
    });
  }

  it("the automatic rollback switches to a release that fails smoke (rc 3): exit 3, names the release live now", () => {
    const w = S.w;
    const sha = w.commit("F");
    // no FAKE_HEADERS: the outside checks fail; FAKE_SMOKE_FAIL_ID: A fails smoke once it is live again
    const r = w.run([], { LB_EXPECT_SHA: sha, FAKE_SMOKE_FAIL_ID: A });
    assert.equal(r.code, 3, r.all);
    const F = builtId(r);
    assert.ok(r.err.includes(`OUTSIDE FAIL for release ${F} (`), r.err);
    assert.ok(r.err.includes(`SWITCHED, BUT SMOKE FAILS: the automatic rollback after failed outside checks switched the live release away from ${F}, which is now marked bad.`), r.err);
    assert.ok(r.err.includes(`live now: ${A}. It FAILS the server smoke checks. Check the server now.`), r.err);
    assert.doesNotMatch(r.err, /was rolled back$/m);
    assert.equal(w.boxLive(), A);
    hasRow(w.boxLog(), [undefined, "bad", F, "rolled-back: outside-check-failed"]);
    const rows = localRows(w, "deploy");
    assert.deepEqual(rows.slice(-2), [`${F} outside FAIL, auto-rollback rc=3`,
      `live now ${A}, smoke FAIL: the automatic rollback after failed outside checks switched the live release away from ${F}, which is now marked bad.`]);
  });

  it("the connection is lost during the automatic rollback (rc 255): exit 1, the new release may still be live", () => {
    const w = S.w;
    const sha = w.commit("G");
    const r = w.run([], { LB_EXPECT_SHA: sha, FAKE_SSH_RC: "rollback=255" });
    assert.equal(r.code, 1, r.all);
    const G = builtId(r);
    assert.ok(r.err.includes(`the connection to the server was lost during the automatic rollback; release ${G} may still be live; run --list now`), r.err);
    assert.doesNotMatch(r.err, /nothing was switched/);
    assert.equal(w.boxLive(), G);
    assert.equal(localRows(w, "deploy").pop(), `${G} outside FAIL, auto-rollback rc=255`);
  });
});

/* LB-54: every language must serve every section. With four full languages live (release A), a
 * release that adds a numbers-only language fails the per-language check, names each missing deck,
 * and is rolled back; so does a language with an alphabet deck and words-1.js but no phrases-1.js.
 * Own world, so the suite above keeps its own last good release. */
describe("deploy.sh: per-language check, numbers-only and half-set languages", { skip: SKIP }, () => {
  const S = suiteWorld({ files: DECKS });
  let A = "";

  /* Commit the given files on top of the checkout, push, return the new commit id. */
  function commitFiles(files, msg) {
    const w = S.w;
    for (const [rel, text] of Object.entries(files)) write(path.join(w.checkout, ...rel.split("/")), text);
    w.git("add", "-A");
    w.git("commit", "-q", "-m", msg);
    w.git("push", "-q", "origin", "HEAD:main");
    return w.git("rev-parse", "HEAD");
  }

  it("release A (four full languages) goes live and passes the outside checks", () => {
    const w = S.w;
    const r = w.run([], { LB_EXPECT_SHA: w.sha, FAKE_HEADERS: HEADERS });
    assert.equal(r.code, 0, r.all);
    A = builtId(r);
    assert.equal(w.boxLive(), A);
  });

  it("a numbers-only language (lesson 1, no alphabet, words or phrases deck) fails, names each deck, and is rolled back", () => {
    const w = S.w;
    const sha = commitFiles({ "src/content/tlh/lesson-1.js": "window.LB_LESSON = { l: \"tlh\" };\n" }, "numbers only");
    const r = w.run([], { LB_EXPECT_SHA: sha, FAKE_HEADERS: HEADERS });
    assert.equal(r.code, 1, r.all);
    const id = builtId(r);
    const err = r.err.replace(/\r\n/g, "\n");
    assert.ok(err.includes(`OUTSIDE FAIL for release ${id} (3 problem(s)):`), err);
    assert.match(err, /^ {2}- language tlh: content\/tlh\/alphabet-\(none\) is not in the release$/m);
    assert.match(err, /^ {2}- language tlh: content\/tlh\/words-1\.js is not in the release$/m);
    assert.match(err, /^ {2}- language tlh: content\/tlh\/phrases-1\.js is not in the release$/m);
    assert.ok(err.includes(`FAILED: release ${id} failed the outside checks and was rolled back`), err);
    assert.equal(w.boxLive(), A, "the full release is live again");
  });

  it("a language with an alphabet deck and words-1.js but no phrases-1.js fails, names phrases-1.js, and is rolled back", () => {
    const w = S.w;
    const sha = commitFiles({
      "src/content/tlh/alphabet-1.js": "window.LB_LESSON = { a: \"tlh\" };\n",
      "src/content/tlh/words-1.js": "window.LB_LESSON = { w: \"tlh\" };\n",
    }, "half set");
    const r = w.run([], { LB_EXPECT_SHA: sha, FAKE_HEADERS: HEADERS });
    assert.equal(r.code, 1, r.all);
    const id = builtId(r);
    const err = r.err.replace(/\r\n/g, "\n");
    assert.ok(err.includes(`OUTSIDE FAIL for release ${id} (1 problem(s)):`), err);
    assert.match(err, /^ {2}- language tlh: content\/tlh\/phrases-1\.js is not in the release$/m);
    assert.ok(err.includes(`FAILED: release ${id} failed the outside checks and was rolled back`), err);
    assert.equal(w.boxLive(), A, "the full release is live again");
  });
});
