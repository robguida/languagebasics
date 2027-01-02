/* LB-64: "Reset my progress".
 *
 * Run:  node --test test/lb64-reset.test.js
 *
 * Covers LBStore.clearAll(), the Settings confirm and failure views, the order
 * "end the test, then erase", LBEngine.stopTest(), the time-out focus rule,
 * the fresh state after a reload, a page restored with Back, and the markup and
 * wording.
 *
 * Except for the store tests, each case boots the WHOLE app: src/index.html is
 * parsed into a small fake DOM and its scripts run in page order over one
 * in-memory storage, with a controllable clock and timers. Node built-ins only.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { makeLocalStorage, loadStore, STORE_SRC } = require("./helpers/local-storage-shim.js");

const SRC = path.resolve(__dirname, "..", "src");
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
const INDEX_HTML = read("index.html");

const PREFS = "languagebasics.prefs";
const PROGRESS = "languagebasics.progress";
const STREAK = "languagebasics.streak";
const OURS = [PREFS, PROGRESS, STREAK];
const OTHERS = {
  "lb.mastery": "another app",
  "lb.prefs": "another app",
  "languagebasics.backup": "not on the whitelist",
  "otherapp.settings": "another app",
};
const LOCK = 500;

/* ------------------------------ a small DOM ------------------------------- */

const VOID = new Set(["meta", "link", "input", "br", "img", "hr"]);
const decode = (s) => s.replace(/&times;/g, "×").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

class Text {
  constructor(data) { this.data = String(data); this.parentNode = null; }
  get textContent() { return this.data; }
}

class El {
  constructor(doc, tag, attrs) {
    this.doc = doc;
    this.tagName = tag.toUpperCase();
    this.attrs = Object.assign({}, attrs);
    this.childNodes = [];
    this.parentNode = null;
    this.hidden = "hidden" in this.attrs;
    this.value = this.attrs.value || "";
    this.style = {};
    this.offsetWidth = 0;
    this.onclick = null;
    this.listeners = [];
    const names = () => (this.attrs.class || "").split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (c) => names().includes(c),
      add: (c) => { if (!names().includes(c)) this.attrs.class = names().concat(c).join(" "); },
      remove: (c) => { this.attrs.class = names().filter((n) => n !== c).join(" "); },
    };
  }
  get id() { return this.attrs.id || ""; }
  set className(v) { this.attrs.class = String(v); }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes.filter((n) => n instanceof El); }
  appendChild(n) { n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) {
    const i = this.childNodes.indexOf(n);
    if (i >= 0) this.childNodes.splice(i, 1);
    n.parentNode = null;
    return n;
  }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(""); }
  set textContent(v) {
    this.childNodes = [];
    if (String(v) !== "") this.appendChild(new Text(v));
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  removeEventListener(type, fn) {
    const i = this.listeners.findIndex((l) => l.type === type && l.fn === fn);
    if (i >= 0) this.listeners.splice(i, 1);
  }
  /* Not rendered: hidden, or inside a .modal that is not open. */
  get shown() {
    for (let n = this; n instanceof El; n = n.parentNode) {
      if (n.hidden) return false;
      if (n.classList.contains("modal") && !n.classList.contains("open")) return false;
    }
    return true;
  }
  get offsetParent() { return this.shown ? this.doc.body : null; }
  contains(n) {
    for (; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  focus() { if (this.shown) this.doc.active = this; }
  /* Like a real pointer: something that is not shown cannot be clicked. */
  click() {
    if (!this.shown) return;
    const ev = { target: this, type: "click", preventDefault() {} };
    for (let n = this; n instanceof El; n = n.parentNode) {
      if (typeof n.onclick === "function") n.onclick(ev);
      for (const l of n.listeners.slice()) if (l.type === "click") l.fn(ev);
    }
  }
  all() {
    const out = [];
    for (const c of this.children) out.push(c, ...c.all());
    return out;
  }
  querySelectorAll(list) {
    const parts = String(list).split(",").map((s) => s.trim());
    return this.all().filter((el) => parts.some((p) => matches(el, p)));
  }
}

function matches(el, selector) {
  let s = selector;
  const nots = [];
  s = s.replace(/:not\(([^)]*)\)/g, (m, inner) => { nots.push(inner); return ""; });
  if (nots.some((n) => matches(el, n))) return false;
  const re = /^([a-z0-9]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/gi;
  let m, used = 0;
  while ((m = re.exec(s))) {
    used += m[0].length;
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && !el.classList.contains(m[2])) return false;
    if (m[3] && !(m[3] in el.attrs)) return false;
    if (m[3] && m[4] !== undefined && el.attrs[m[3]] !== m[4]) return false;
  }
  assert.equal(used, s.length, "unsupported selector: " + selector);
  return true;
}

function parsePage(html) {
  const doc = { active: null, listeners: [], title: "", readyState: "loading" };
  const root = new El(doc, "root", {});
  const stack = [root];
  const clean = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<!doctype[^>]*>/i, "");
  const re = /<script([^>]*)>([\s\S]*?)<\/script>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|[^>"])*)>|([^<]+)/g;
  const parseAttrs = (s) => {
    const out = {};
    for (const a of s.matchAll(/([\w:-]+)(?:\s*=\s*"([^"]*)")?/g)) out[a[1]] = decode(a[2] || "");
    return out;
  };
  let m;
  while ((m = re.exec(clean))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) {
      const s = top.appendChild(new El(doc, "script", parseAttrs(m[1])));
      s.code = m[2];
    } else if (m[6] !== undefined) {
      top.appendChild(new Text(decode(m[6])));
    } else if (m[3]) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tagName === m[4].toUpperCase()) { stack.length = i; break; }
      }
    } else {
      const el = top.appendChild(new El(doc, m[4], parseAttrs(m[5])));
      if (!VOID.has(m[4].toLowerCase()) && !/\/\s*$/.test(m[5])) stack.push(el);
    }
  }
  doc.root = root;
  doc.body = root.all().find((e) => e.tagName === "BODY");
  doc.getElementById = (id) => root.all().find((e) => e.id === id) || null;
  doc.querySelector = (sel) => root.querySelectorAll(sel)[0] || null;
  doc.querySelectorAll = (sel) => root.querySelectorAll(sel);
  doc.createElement = (tag) => new El(doc, tag, {});
  doc.createTextNode = (d) => new Text(d);
  doc.addEventListener = (type, fn, capture) => doc.listeners.push({ type, fn, capture: !!capture });
  doc.removeEventListener = (type, fn, capture) => {
    const i = doc.listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === !!capture);
    if (i >= 0) doc.listeners.splice(i, 1);
  };
  Object.defineProperty(doc, "activeElement", { get: () => doc.active || doc.body });
  return doc;
}

/* Compare elements by identity. assert.equal on two elements would try to
 * print both (circular) trees when it fails, and the run appears to hang. */
function sameEl(actual, expected) {
  const name = (el) => "<" + el.tagName + " #" + el.id + ">";
  assert.ok(actual === expected, "expected " + name(expected) + ", got " + name(actual));
}

/* ------------------------------ the whole app ----------------------------- */

/** Boot src/index.html over `storage`. opts: { storage, testing }. */
function loadPage(opts = {}) {
  const storage = opts.storage || makeLocalStorage();
  const document = parsePage(INDEX_HTML);
  const clock = { now: 1_000_000 };
  const timers = new Map();
  const written = [];
  let nextTimer = 1;
  let reloads = 0;
  const windowListeners = [];
  const window = {
    localStorage: storage,
    location: { search: "", reload() { reloads++; } },
    addEventListener: (type, fn) => windowListeners.push({ type, fn }),
    removeEventListener: (type, fn) => {
      const i = windowListeners.findIndex((l) => l.type === type && l.fn === fn);
      if (i >= 0) windowListeners.splice(i, 1);
    },
  };
  const sandbox = {
    window, document,
    console: { warn() {}, log() {} },
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, at: clock.now + (ms || 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    __now: () => clock.now,
  };
  window.setTimeout = sandbox.setTimeout; // the page's window and globals are one thing
  window.clearTimeout = sandbox.clearTimeout;
  vm.createContext(sandbox);
  vm.runInContext("Date.now = __now;", sandbox);
  document.write = (html) => written.push(/src="([^"]+)"/.exec(html)[1]);
  const run = (file) => {
    let code = read(file);
    if (file === "features.js" && opts.testing === false) {
      const off = code.replace("{ testing: true }", "{ testing: false }");
      assert.notEqual(off, code, "the testing switch was flipped");
      code = off;
    }
    vm.runInContext(code, sandbox, { filename: path.join(SRC, file) });
  };
  for (const s of document.querySelectorAll("script")) {
    if (s.attrs.src) run(s.attrs.src);
    else vm.runInContext(s.code, sandbox, { filename: "index.html inline" });
    while (written.length) run(written.shift());
  }
  document.readyState = "complete";
  for (const l of document.listeners.slice()) if (l.type === "DOMContentLoaded") l.fn({});

  const $ = (id) => {
    const el = document.getElementById(id);
    assert.ok(el, "#" + id + " is in the page");
    return el;
  };
  const app = {
    window, document, storage, $,
    get reloads() { return reloads; },
    get focused() { return document.activeElement; },
    click(id) { $(id).click(); },
    advance(ms) {
      const end = clock.now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        timers.delete(next[0]);
        clock.now = next[1].at;
        next[1].fn();
      }
      clock.now = end;
    },
    jumpClock(ms) { clock.now += ms; },
    /* The browser showing the page; persisted = restored with Back or Forward. */
    pageshow(persisted) {
      for (const l of windowListeners.slice()) if (l.type === "pageshow") l.fn({ type: "pageshow", persisted });
    },
    /* A key on the focused element, with the browser's own button activation. */
    key(key, extra) {
      const target = document.activeElement;
      let prevented = false;
      const ev = Object.assign({ key, target, repeat: false, shiftKey: false,
        preventDefault() { prevented = true; } }, extra);
      const ls = document.listeners.filter((l) => l.type === "keydown");
      for (const l of ls.filter((x) => x.capture).concat(ls.filter((x) => !x.capture))) l.fn(ev);
      if (!prevented && (key === "Enter" || key === " ") && target.tagName === "BUTTON" && target.shown) target.click();
      return prevented;
    },
    listeners(type) { return document.listeners.filter((l) => l.type === type).length; },
    view() {
      const shown = ["settingsMain", "resetConfirm", "resetFailed"].filter((id) => !$(id).hidden);
      assert.equal(shown.length, 1, "exactly one settings view");
      return { settingsMain: "main", resetConfirm: "confirm", resetFailed: "failed" }[shown[0]];
    },
    settingsOpen() { return $("settingsModal").classList.contains("open"); },
    openSettings() { app.click("settingsBtn"); },
    askReset() { if (!app.settingsOpen()) app.openSettings(); app.click("resetProgressBtn"); },
    reset() { app.askReset(); app.advance(LOCK); app.click("resetEraseBtn"); },
    /* One rated card in a test: reveal, wait out the lock, "I knew it". */
    rateOne() { app.click("toggleBtn"); app.advance(LOCK); app.click("rateKnewBtn"); },
    fullTest() {
      app.click("testMeBtn");
      for (let i = 0; i < 20 && !$("resultModal").classList.contains("open"); i++) app.rateOne();
      assert.ok($("resultModal").classList.contains("open"), "the test reached its results");
      app.advance(LOCK);
      app.click("resultDoneBtn");
    },
  };
  return app;
}

/** Storage as a learner leaves it: marks, best score, streak, timer, plus other apps' keys. */
function usedStorage() {
  const storage = makeLocalStorage();
  const first = loadPage({ storage });
  first.fullTest();
  first.openSettings();
  const slider = first.$("revealSeconds");
  slider.value = "12";
  for (const l of slider.listeners) if (l.type === "change") l.fn({ target: slider });
  for (const [k, v] of Object.entries(OTHERS)) storage.seedRaw(k, v);
  for (const k of OURS) assert.notEqual(storage.getItem(k), null, k + " was written by the app");
  return storage;
}

const snapshot = (storage) => {
  const out = {};
  for (let i = 0; i < storage.length; i++) out[storage.key(i)] = storage.getItem(storage.key(i));
  return out;
};
const assertErased = (storage) => {
  for (const k of OURS) assert.equal(storage.getItem(k), null, k + " must be gone");
  for (const [k, v] of Object.entries(OTHERS)) assert.equal(storage.getItem(k), v, k + " survives");
};
/** Make removeItem fail for one key (throws, or silently does nothing). */
function breakRemove(storage, badKey, how = "throw") {
  const real = storage.removeItem;
  storage.removeItem = (k) => {
    if (k !== badKey) return real.call(storage, k);
    if (how === "throw") throw new Error("SecurityError (test)");
  };
  return () => { storage.removeItem = real; };
}

/* ------------------------------ LBStore.clearAll -------------------------- */

test("clearAll removes exactly the three keys and never calls clear(), key() or length", () => {
  const { LBStore, storage } = loadStore();
  for (const k of OURS) storage.seedRaw(k, '{"v":1}');
  for (const [k, v] of Object.entries(OTHERS)) storage.seedRaw(k, v);
  const removed = [];
  const banned = [];
  const realRemove = storage.removeItem;
  const realClear = storage.clear;
  const realKey = storage.key;
  const length = Object.getOwnPropertyDescriptor(storage, "length");
  storage.removeItem = (k) => { removed.push(k); return realRemove.call(storage, k); };
  storage.clear = () => { banned.push("clear"); return realClear.call(storage); };
  storage.key = (i) => { banned.push("key"); return realKey.call(storage, i); };
  Object.defineProperty(storage, "length", { configurable: true, get() { banned.push("length"); return length.get.call(storage); } });

  const result = LBStore.clearAll();

  assert.equal(result.ok, true);
  assert.equal(result.failed.length, 0);
  assert.deepEqual(removed.slice().sort(), OURS.slice().sort());
  assert.deepEqual(banned, []);
  for (const k of OURS) assert.equal(storage.getItem(k), null);
  for (const [k, v] of Object.entries(OTHERS)) assert.equal(storage.getItem(k), v, k + " survives");
});

for (const bad of OURS) {
  for (const how of ["throw", "silent"]) {
    test(`clearAll: ${bad} failing (${how}) is named, and the other keys are still removed`, () => {
      const { LBStore, storage } = loadStore();
      for (const k of OURS) storage.seedRaw(k, '{"v":1}');
      breakRemove(storage, bad, how);
      const result = LBStore.clearAll();
      assert.equal(result.ok, false);
      assert.equal(result.failed.join(), bad);
      for (const k of OURS) assert.equal(storage.getItem(k), k === bad ? '{"v":1}' : null, k);
    });
  }
}

test("clearAll: storage FULL at start-up (setItem throws) still removes the real old keys", () => {
  const storage = makeLocalStorage({ throwOnSet: true });
  for (const k of OURS) storage.seedRaw(k, '{"v":1}');
  storage.seedRaw("lb.mastery", "another app");
  const window = { localStorage: storage };
  const sandbox = { window, console: { warn() {} } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(STORE_SRC, "utf8"), sandbox);
  assert.equal(window.LBStore.persistent, false, "the app fell back to memory");
  window.LBStore.set(PREFS, { lessons: {} });

  assert.equal(window.LBStore.clearAll().ok, true);
  for (const k of OURS) assert.equal(storage.getItem(k), null, k);
  assert.equal(window.LBStore.get(PREFS, "gone"), "gone", "the memory copy is cleared too");
  assert.equal(storage.getItem("lb.mastery"), "another app");
});

for (const kind of ["blocked (access throws)", "missing"]) {
  test(`clearAll: storage ${kind} gives ok:false, never throws, and clears the memory copy`, () => {
    const window = {};
    if (kind !== "missing") {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("SecurityError (test)"); } });
    }
    const sandbox = { window, console: { warn() {} } };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(STORE_SRC, "utf8"), sandbox);
    for (const k of OURS) window.LBStore.set(k, { a: 1 });
    assert.notEqual(window.LBStore.get(PROGRESS), null, "memory holds the value first");

    const result = window.LBStore.clearAll();
    assert.equal(result.ok, false);
    assert.deepEqual([...result.failed].sort(), OURS.slice().sort());
    for (const k of OURS) assert.equal(window.LBStore.get(k), null, k);
  });
}

/* ------------------------------ the confirm step -------------------------- */

test("Reset opens the confirm view, names the dialog after it, and puts focus on Cancel", () => {
  const app = loadPage({ storage: usedStorage() });
  app.openSettings();
  assert.equal(app.view(), "main");
  app.click("resetProgressBtn");
  assert.equal(app.view(), "confirm");
  sameEl(app.focused, app.$("resetCancelBtn"));
  assert.equal(app.$("settingsModal").getAttribute("aria-labelledby"), "resetConfirmTitle");
  assert.deepEqual(["settingsTitle", "resetConfirmTitle", "resetFailedTitle"].map((i) => app.$(i).hidden), [true, false, true]);
});

const WAYS_OUT = {
  Cancel: (app) => { app.click("resetCancelBtn"); },
  Escape: (app) => { app.key("Escape"); },
  "the X": (app) => { app.click("settingsClose"); },
  "a click on the backdrop": (app) => { app.click("settingsModal"); },
};
for (const [name, leave] of Object.entries(WAYS_OUT)) {
  test(`${name} at the confirm step erases nothing, and Settings reopens on the normal view`, () => {
    const storage = usedStorage();
    const before = snapshot(storage);
    const app = loadPage({ storage });
    app.askReset();
    app.advance(LOCK);
    leave(app);
    if (name === "Cancel") {
      assert.equal(app.view(), "main");
      sameEl(app.focused, app.$("resetProgressBtn"));
      app.click("settingsClose");
    }
    assert.equal(app.settingsOpen(), false);
    app.openSettings();
    assert.equal(app.view(), "main");
    assert.equal(app.$("settingsModal").getAttribute("aria-labelledby"), "settingsTitle");
    assert.equal(app.reloads, 0);
    assert.deepEqual(snapshot(storage), before);
  });
}

test("Cancel and Erase ignore clicks for 500 ms after the step opens, then work", () => {
  const storage = usedStorage();
  const before = snapshot(storage);
  const app = loadPage({ storage });
  app.askReset();
  for (const wait of [0, LOCK - 1]) {
    app.advance(wait);
    app.click("resetEraseBtn");
    app.click("resetCancelBtn");
    assert.equal(app.view(), "confirm");
  }
  assert.deepEqual(snapshot(storage), before);
  assert.equal(app.reloads, 0);
  app.advance(1);
  app.click("resetCancelBtn");
  assert.equal(app.view(), "main");

  app.click("resetProgressBtn"); // the lock starts again on the next visit
  app.click("resetEraseBtn");
  assert.deepEqual(snapshot(storage), before);
  app.advance(LOCK);
  app.click("resetEraseBtn");
  assertErased(storage);
  assert.equal(app.reloads, 1);
});

test("a device clock that jumps backwards does not keep the confirm buttons locked", () => {
  const app = loadPage({ storage: usedStorage() });
  app.askReset();
  app.jumpClock(-60_000);
  app.click("resetCancelBtn");
  assert.equal(app.view(), "main");
  app.click("resetProgressBtn");
  app.jumpClock(-60_000);
  app.click("resetEraseBtn");
  assert.equal(app.reloads, 1);
});

for (const key of ["Enter", " "]) {
  test(`a held ${JSON.stringify(key)} is swallowed on Reset, Cancel and Erase`, () => {
    const storage = usedStorage();
    const before = snapshot(storage);
    const app = loadPage({ storage });
    app.openSettings();
    app.$("resetProgressBtn").focus();
    assert.equal(app.key(key, { repeat: true }), true);
    assert.equal(app.view(), "main");
    app.key(key); // one real press opens the step
    assert.equal(app.view(), "confirm");
    app.advance(LOCK);
    for (const id of ["resetCancelBtn", "resetEraseBtn"]) {
      app.$(id).focus();
      assert.equal(app.key(key, { repeat: true }), true, id);
      assert.equal(app.view(), "confirm");
    }
    assert.deepEqual(snapshot(storage), before);
    app.key(key); // a fresh press on Erase does act
    assertErased(storage);
    assert.equal(app.reloads, 1);
  });
}

/* ------------------------------ erasing ----------------------------------- */

test("success: the three keys go, other apps' keys stay, and the page reloads exactly once", () => {
  const storage = usedStorage();
  const app = loadPage({ storage });
  let calls = 0;
  const real = app.window.LBStore.clearAll;
  app.window.LBStore.clearAll = () => { calls++; return real(); };
  app.reset();
  app.click("resetEraseBtn");
  app.advance(5000);
  app.click("resetEraseBtn");
  assert.equal(calls, 1, "erase acts once");
  assert.equal(app.reloads, 1);
  assertErased(storage);
});

test("success: the numbers are redrawn before reload() is called, with the dialog still up", () => {
  const app = loadPage({ storage: usedStorage() });
  assert.notEqual(app.$("masteryLesson").textContent, "This lesson: 0 of 11 known.");
  assert.match(app.$("streakCount").textContent, /1-day streak/);
  const atReload = [];
  app.window.location.reload = () => atReload.push({
    known: app.$("masteryLesson").textContent,
    streak: app.$("streakCount").textContent,
    open: app.settingsOpen(),
    view: app.view(),
  });
  app.reset();
  assert.deepEqual(atReload, [{ known: "This lesson: 0 of 11 known.", streak: "No streak yet.", open: true, view: "confirm" }]);
});

test("success, page still there: a second click does nothing, the dialog closes after 5 s and reset works again", () => {
  const storage = usedStorage();
  const app = loadPage({ storage });
  let calls = 0;
  const real = app.window.LBStore.clearAll;
  app.window.LBStore.clearAll = () => { calls++; return real(); };
  app.reset(); // the fake reload() leaves the page up
  app.advance(LOCK);
  app.click("resetEraseBtn");
  app.click("resetCancelBtn");
  app.advance(5000 - LOCK - 1);
  app.click("resetEraseBtn");
  assert.equal(calls, 1);
  assert.equal(app.reloads, 1);
  assert.equal(app.settingsOpen(), true, "still up just before 5 s");
  assert.equal(app.view(), "confirm");
  app.advance(1);
  assert.equal(app.settingsOpen(), false, "closed at 5 s");

  app.openSettings();
  assert.equal(app.view(), "main");
  app.click("resetProgressBtn");
  app.advance(LOCK);
  app.click("resetCancelBtn");
  assert.equal(app.view(), "main", "Cancel works again");
  app.reset();
  assert.equal(calls, 2);
  assert.equal(app.reloads, 2);
});

test("success: a redraw that throws never stops the reload", () => {
  const storage = usedStorage();
  const app = loadPage({ storage });
  let tried = 0;
  app.window.LBEngine.refreshReadouts = () => { tried++; throw new Error("boom (test)"); };
  app.reset();
  assert.equal(tried, 1, "the redraw was attempted");
  assert.equal(app.reloads, 1);
  assert.equal(app.view(), "confirm", "no failure message: the erase worked");
  assertErased(storage);
});

const FAILURES = {
  "one key cannot be removed": (app) => { breakRemove(app.storage, PROGRESS); },
  "a removal silently does nothing": (app) => { breakRemove(app.storage, STREAK, "silent"); },
  "the store is missing": (app) => { delete app.window.LBStore; },
  "clearAll throws": (app) => { app.window.LBStore.clearAll = () => { throw new Error("boom"); }; },
};
for (const [name, sabotage] of Object.entries(FAILURES)) {
  test(`failure (${name}): no reload, the failure view, and no success claim`, () => {
    const app = loadPage({ storage: usedStorage() });
    sabotage(app);
    app.reset();
    assert.equal(app.reloads, 0);
    assert.equal(app.settingsOpen(), true);
    assert.equal(app.view(), "failed");
    sameEl(app.focused, app.$("resetFailedCloseBtn"));
    assert.equal(app.$("settingsModal").getAttribute("aria-labelledby"), "resetFailedTitle");
    const shown = app.$("settingsModal").all().filter((e) => e.shown && e.tagName === "P").map((e) => e.textContent).join(" ");
    assert.match(shown, /couldn't confirm that everything was removed/);
    assert.doesNotMatch(shown, /successfully|has been (reset|erased|removed)|was reset|all (done|clear)/i);
  });
}

test("failure: the readouts show what is really left", () => {
  const app = loadPage({ storage: usedStorage() });
  assert.match(app.$("masteryLesson").textContent, /11 of 11|10 of 11/);
  breakRemove(app.storage, PREFS);
  app.reset();
  assert.equal(app.$("masteryLesson").textContent, "This lesson: 0 of 11 known.");
  assert.equal(app.$("streakCount").textContent, "No streak yet.");
});

test("failure: Close is locked for 500 ms, swallows held keys, then closes; a retry works", () => {
  const app = loadPage({ storage: usedStorage() });
  const repair = breakRemove(app.storage, PROGRESS);
  app.reset();
  app.click("resetFailedCloseBtn");
  app.advance(LOCK - 1);
  app.click("resetFailedCloseBtn");
  assert.equal(app.key("Enter"), false);
  assert.equal(app.settingsOpen(), true);
  assert.equal(app.view(), "failed");
  assert.equal(app.key("Enter", { repeat: true }), true);
  assert.equal(app.key(" ", { repeat: true }), true);
  app.advance(1);
  app.click("resetFailedCloseBtn");
  assert.equal(app.settingsOpen(), false);

  repair();
  app.openSettings();
  assert.equal(app.view(), "main");
  app.reset();
  assert.equal(app.reloads, 1);
  assertErased(app.storage);
});

const OUTSIDE_WAYS = {
  "the X": (app) => { app.click("settingsClose"); },
  "a click on the backdrop": (app) => { app.click("settingsModal"); },
};
const failedPage = () => {
  const app = loadPage({ storage: usedStorage() });
  breakRemove(app.storage, PROGRESS);
  app.reset();
  assert.equal(app.view(), "failed");
  return app;
};

for (const [name, leave] of Object.entries(OUTSIDE_WAYS)) {
  test(`failure view: ${name} is ignored for 500 ms, then closes`, () => {
    const app = failedPage();
    for (const wait of [0, LOCK - 1]) {
      app.advance(wait);
      leave(app);
      assert.equal(app.settingsOpen(), true);
      assert.equal(app.view(), "failed");
    }
    app.advance(1);
    leave(app);
    assert.equal(app.settingsOpen(), false);
  });

  test(`${name} closes at once on the normal and confirm views, also right after a failure`, () => {
    const app = loadPage({ storage: usedStorage() });
    app.openSettings();
    leave(app);
    assert.equal(app.settingsOpen(), false, "normal view");
    app.askReset();
    leave(app);
    assert.equal(app.settingsOpen(), false, "confirm view");

    const after = failedPage();
    after.key("Escape");
    after.openSettings();
    leave(after);
    assert.equal(after.settingsOpen(), false, "the lock does not follow to the normal view");
  });

  test(`failure view: a clock that jumps backwards does not lock ${name}`, () => {
    const app = failedPage();
    app.jumpClock(-60_000);
    leave(app);
    assert.equal(app.settingsOpen(), false);
  });
}

test("failure view: Escape closes it at once", () => {
  const app = failedPage();
  app.key("Escape");
  assert.equal(app.settingsOpen(), false);
});

test("failure: a clock that jumps backwards does not keep Close locked", () => {
  const app = loadPage();
  delete app.window.LBStore;
  app.reset();
  app.jumpClock(-60_000);
  app.click("resetFailedCloseBtn");
  assert.equal(app.settingsOpen(), false);
});

/* ------------------------------ Tab trap ---------------------------------- */

const STOPS = {
  main: (app) => [app.$("settingsClose"), app.$("revealSeconds"), app.$("resetProgressBtn"), app.$("settingsPrivacyLink")],
  confirm: (app) => [app.$("settingsClose"), app.$("resetCancelBtn"), app.$("resetEraseBtn")],
  failed: (app) => [app.$("settingsClose"), app.$("resetFailedCloseBtn")],
};
for (const [view, stops] of Object.entries(STOPS)) {
  test(`Tab trap, ${view} view: focus wraps both ways inside the visible controls`, () => {
    const app = loadPage();
    if (view === "failed") delete app.window.LBStore;
    app.openSettings();
    if (view === "confirm") app.askReset();
    if (view === "failed") app.reset();
    assert.equal(app.view(), view);
    const els = stops(app);
    const first = els[0], last = els[els.length - 1];
    last.focus();
    assert.equal(app.key("Tab"), true);
    sameEl(app.focused, first);
    assert.equal(app.key("Tab", { shiftKey: true }), true);
    sameEl(app.focused, last);
    app.document.active = null; // focus fell out of the dialog
    assert.equal(app.key("Tab"), true);
    sameEl(app.focused, first);
    for (const el of els.slice(0, -1)) {
      el.focus();
      assert.equal(app.key("Tab"), false, "the browser moves on from " + el.id);
    }
  });
}

/* ------------------------------ a running test ---------------------------- */

/** Record the order of "end the test" and "erase". */
function spyOrder(app) {
  const order = [];
  const engine = app.window.LBEngine, store = app.window.LBStore;
  const stop = engine.stopTest, clear = store.clearAll;
  engine.stopTest = (l) => { const ended = stop(l); order.push("stopTest:" + ended); return ended; };
  store.clearAll = () => { order.push("clearAll"); return clear(); };
  return order;
}

for (const when of ["before a reveal", "after a reveal, waiting for a rating"]) {
  test(`reset during a test (${when}): the test ends first and nothing is saved afterwards`, () => {
    const storage = usedStorage();
    const app = loadPage({ storage });
    const order = spyOrder(app);
    app.click("testMeBtn");
    app.rateOne();
    if (when.startsWith("after")) app.click("toggleBtn");
    app.reset();

    assert.deepEqual(order, ["stopTest:true", "clearAll"]);
    assert.equal(app.$("stopTestBtn").hidden, true, "back in study");
    assert.equal(app.$("rateControls").hidden, true);
    app.advance(LOCK);
    assert.ok(app.$("rateKnewBtn").onclick === null, "the rating buttons are disconnected");
    assert.ok(app.$("rateNotYetBtn").onclick === null);
    app.advance(60_000); // the old test timer would have run out
    assertErased(storage);
  });
}

test("reset after a time-out in a test leaves nothing saved", () => {
  const storage = usedStorage();
  const app = loadPage({ storage });
  app.click("testMeBtn");
  app.advance(13_000); // the saved 12 s timer runs out
  app.reset();
  app.advance(60_000);
  assertErased(storage);
});

test("old prompt-only marks are not copied back by ending the test after the erase", () => {
  const storage = makeLocalStorage();
  const old = JSON.stringify({ v: 1, lessons: { "sq/lesson-1": { cards: { 1: { r: "knew", t: 1 } } } } });
  storage.seedRaw(PROGRESS, old);
  for (const [k, v] of Object.entries(OTHERS)) storage.seedRaw(k, v);
  const app = loadPage({ storage });
  assert.match(storage.getItem(PROGRESS), /"ids"/, "the load-time copy ran, so there is something to copy");
  app.click("testMeBtn");
  storage.seedRaw(PROGRESS, old); // prompt-only marks again, as an older tab would leave them
  app.reset();
  app.advance(60_000);
  assertErased(storage);
});

test("stopTest with no test running does nothing: same listeners, one click is one action", () => {
  const app = loadPage();
  const count = () => [app.listeners("keydown"),
    app.$("toggleBtn").listeners.filter((l) => l.type === "click").length];
  const before = count();
  const prompt = app.$("number").textContent;
  assert.equal(app.window.LBEngine.stopTest(app.window.LB_LESSON), false);
  assert.equal(app.window.LBEngine.stopTest(app.window.LB_LESSON), false);
  assert.deepEqual(count(), before);
  assert.equal(app.$("number").textContent, prompt);
  app.click("toggleBtn");
  assert.equal(app.$("word").hidden, false, "one click reveals and stays revealed");
});

test("a reset outside a test does not double the study listeners", () => {
  const app = loadPage({ storage: usedStorage() });
  breakRemove(app.storage, PREFS); // no reload, so the page stays up to inspect
  const keys = app.listeners("keydown");
  app.reset();
  app.advance(LOCK);
  app.click("resetFailedCloseBtn");
  assert.equal(app.listeners("keydown"), keys);
  app.click("toggleBtn");
  assert.equal(app.$("word").hidden, false);
});

test("stopTest ends a running test once and restores the study listeners", () => {
  const app = loadPage();
  const keys = app.listeners("keydown");
  app.click("testMeBtn");
  assert.equal(app.window.LBEngine.stopTest(app.window.LB_LESSON), true);
  assert.equal(app.window.LBEngine.stopTest(app.window.LB_LESSON), false);
  assert.equal(app.listeners("keydown"), keys);
  app.click("toggleBtn");
  assert.equal(app.$("word").hidden, false);
});

/* ------------------------------ focus on time-out ------------------------- */

test("a test time-out while Settings is open does not move focus", () => {
  const app = loadPage();
  app.click("testMeBtn");
  app.openSettings();
  const held = app.focused;
  sameEl(held, app.$("settingsClose"));
  app.advance(5000);
  assert.equal(app.$("word").hidden, false, "the time-out happened");
  sameEl(app.focused, held);
});

test("a test time-out with Settings closed still moves focus to the Next card button", () => {
  const app = loadPage();
  app.click("testMeBtn");
  app.$("stopTestBtn").focus();
  app.advance(5000);
  sameEl(app.focused, app.$("toggleBtn"));
});

/* ------------------------------ fresh state ------------------------------- */

test("after a reset, a newly loaded page shows 0 known, no best, no streak and the default timer", () => {
  const storage = usedStorage();
  const before = loadPage({ storage });
  assert.notEqual(before.$("masteryLesson").textContent, "This lesson: 0 of 11 known.");
  assert.equal(before.$("streakCount").textContent.includes("1-day streak"), true);
  assert.notEqual(before.window.LBProgress.getBest("sq/lesson-1"), null);
  before.openSettings();
  assert.equal(before.$("revealSeconds").value, "12");
  before.reset();

  const after = loadPage({ storage });
  assert.equal(after.$("masteryLesson").textContent, "This lesson: 0 of 11 known.");
  assert.equal(after.$("streakCount").textContent, "No streak yet.");
  assert.equal(after.window.LBProgress.getBest("sq/lesson-1"), null);
  after.openSettings();
  assert.equal(after.$("revealSeconds").value, "5");
  assert.equal(after.$("revealSecondsValue").textContent, "5");
  for (const k of OURS) assert.equal(storage.getItem(k), null, k + ": loading a page writes nothing back");
});

/* ------------------------------ restored with Back ------------------------ */

test("pageshow from the back/forward cache redraws known and streak from storage; a normal one does not", () => {
  const storage = usedStorage();
  const app = loadPage({ storage });
  const readouts = () => [app.$("masteryLesson").textContent, app.$("streakCount").textContent];
  const old = readouts();
  assert.notEqual(old[0], "This lesson: 0 of 11 known.");
  assert.match(old[1], /1-day streak/);
  for (const k of OURS) storage.removeItem(k); // reset on a later page

  app.pageshow(false);
  assert.deepEqual(readouts(), old, "persisted false does nothing");
  app.pageshow(true);
  assert.deepEqual(readouts(), ["This lesson: 0 of 11 known.", "No streak yet."]);
  for (const k of OURS) assert.equal(storage.getItem(k), null, k + ": redrawing writes nothing");
});

test("pageshow from the back/forward cache with testing off does nothing and does not throw", () => {
  const storage = usedStorage();
  const app = loadPage({ storage, testing: false });
  const before = snapshot(storage);
  app.pageshow(true);
  assert.deepEqual(snapshot(storage), before);
});

/* ------------------------------ markup and wording ------------------------ */

const RESET_IDS = ["resetProgressBtn", "resetProgressHelp", "resetConfirm", "resetConfirmTitle",
  "resetCancelBtn", "resetEraseBtn", "resetFailed", "resetFailedTitle", "resetFailedCloseBtn"];

test("nothing of the reset sits inside data-feature=testing", () => {
  const doc = parsePage(INDEX_HTML);
  for (const id of RESET_IDS) {
    let el = doc.getElementById(id);
    assert.ok(el, id);
    for (; el; el = el.parentNode) assert.equal(el.getAttribute("data-feature"), null, id + " is under a feature tag");
  }
});

test("with testing switched off the button is there and erases", () => {
  const storage = usedStorage();
  const app = loadPage({ storage, testing: false });
  assert.ok(app.document.getElementById("testMeBtn") === null, "testing really is off");
  app.openSettings();
  assert.equal(app.$("resetProgressBtn").shown, true);
  app.reset();
  assert.equal(app.reloads, 1);
  assertErased(storage);
});

const WORDING = {
  resetProgressBtn: "Reset my progress",
  resetProgressHelp: "Erases your card marks, best scores, streak and timer settings, in every language.",
  resetConfirmTitle: "Reset all progress?",
  resetConfirmText: 'This erases your "I knew it" and "Not yet" marks, best test scores, practice streak and timer settings. ' +
    "It covers every lesson in every language. Other apps on bengusa.pro keep their data. You can't undo this.",
  resetCancelBtn: "Cancel",
  resetEraseBtn: "Erase my progress",
  resetFailedTitle: "Reset not confirmed",
  resetFailedText: "We couldn't confirm that everything was removed. Your browser may be blocking storage. Some saved data may already be gone. " +
    "To clear it yourself, open your browser settings and clear the site data for bengusa.pro. This also wipes saved data for the other apps on bengusa.pro.",
  resetFailedCloseBtn: "Close",
};

test("the approved wording is on the page, word for word", () => {
  const doc = parsePage(INDEX_HTML);
  for (const [id, want] of Object.entries(WORDING)) {
    assert.equal(doc.getElementById(id).textContent.replace(/\s+/g, " ").trim(), want, id);
  }
});
