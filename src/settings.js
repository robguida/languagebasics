/* LanguageBasics settings modal (LB-9).
 *
 * Vanilla JS, no build step, no fetch, no framework. Works on file://.
 *
 * Wires the hamburger button + the static settings modal that already lives in
 * index.html (hidden by default, shown by toggling the `.open` class — NEVER
 * document.write; that would wipe the page). Provides:
 *   - open/close with the .open class toggle
 *   - keyboard accessibility: focus moves in on open, focus trap while open,
 *     Esc closes, focus returns to the hamburger on close
 *   - the per-lesson reveal-timer control (1-20s, default 5s) -> LBPrefs
 *     (LB-36: the only setting; card order and quiz count were retired)
 *   - LB-64: "Reset my progress", with a confirm step and a failure message
 *     that replace the Settings content inside the same dialog
 *
 * This module never touches the engine's live card flow, with one exception:
 * a reset (LB-64) ends a running test. The timer override is
 * read by the engine at start() via LBPrefs; a changed value applies on the
 * next deck/card build (i.e. next reload / lesson switch), which matches the
 * "per-lesson, read at build" contract.
 */
(function () {
  "use strict";

  // Read the active lesson id the same way index.html resolves it, so the modal
  // configures the lesson currently on screen. Falls back to the default.
  function currentLessonId() {
    try {
      if (window.LB_LESSON && window.LB_LESSON.id) return window.LB_LESSON.id;
      var m = /[?&]lesson=([^&]+)/.exec(window.location.search);
      if (m) return decodeURIComponent(m[1]);
    } catch (err) { /* fall through */ }
    return "sq/lesson-1";
  }

  function init() {
    var hamburger = document.getElementById("settingsBtn");
    var modal = document.getElementById("settingsModal");
    var closeBtn = document.getElementById("settingsClose");
    var timerInput = document.getElementById("revealSeconds");
    var timerValue = document.getElementById("revealSecondsValue");
    var resetBtn = document.getElementById("resetProgressBtn");
    var cancelBtn = document.getElementById("resetCancelBtn");
    var eraseBtn = document.getElementById("resetEraseBtn");
    var failedCloseBtn = document.getElementById("resetFailedCloseBtn");

    // If the static modal markup is absent for any reason, degrade silently
    // rather than throw — the flashcards still work without settings.
    if (!hamburger || !modal) {
      return;
    }

    var prefs = window.LBPrefs || null;
    var lessonId = currentLessonId();
    var lastFocused = null;

    // ----- seed the controls from stored prefs (or defaults) -----
    function seedControls() {
      var defaults = (prefs && prefs.DEFAULTS) || { revealMs: 5000 };

      var ms = (prefs && prefs.getRevealMs) ? prefs.getRevealMs(lessonId) : null;
      var seconds = Math.round((ms != null ? ms : defaults.revealMs) / 1000);
      if (prefs && prefs.clampSeconds) seconds = prefs.clampSeconds(seconds);

      if (timerInput) timerInput.value = String(seconds);
      if (timerValue) timerValue.textContent = String(seconds);
    }

    // ----- persistence wiring -----
    function persistTimer() {
      if (!timerInput) return;
      var seconds = (prefs && prefs.clampSeconds)
        ? prefs.clampSeconds(timerInput.value)
        : Math.round(Number(timerInput.value) || 5);
      // Reflect the (possibly clamped) value back to the UI.
      timerInput.value = String(seconds);
      if (timerValue) timerValue.textContent = String(seconds);
      if (prefs && prefs.setRevealMs) prefs.setRevealMs(lessonId, seconds * 1000);
    }

    if (timerInput) {
      // input -> live value readout; change -> persist (covers slider + number)
      timerInput.addEventListener("input", function () {
        if (timerValue) timerValue.textContent = String(timerInput.value);
      });
      timerInput.addEventListener("change", persistTimer);
    }

    // ----- LB-64: reset my progress -----
    var VIEWS = {
      main: { body: "settingsMain", title: "settingsTitle" },
      confirm: { body: "resetConfirm", title: "resetConfirmTitle" },
      failed: { body: "resetFailed", title: "resetFailedTitle" }
    };
    var view = "main";
    var stepOpenedAt = 0;
    var erasing = false;

    function showView(name) {
      view = name;
      for (var key in VIEWS) {
        var body = document.getElementById(VIEWS[key].body);
        var title = document.getElementById(VIEWS[key].title);
        if (body) body.hidden = (key !== name);
        if (title) title.hidden = (key !== name);
      }
      modal.setAttribute("aria-labelledby", VIEWS[name].title);
    }

    function focusOn(el) {
      if (el && typeof el.focus === "function") el.focus();
    }

    // The confirm buttons, and the failure view's Close, X and backdrop, ignore
    // input just after their view opens, so a double-click cannot go on to erase,
    // or to close the failure message unread. A device clock that jumps backwards
    // does not keep them locked.
    function stepLocked() {
      var lockMs = (window.LBEngine && window.LBEngine.RATING_LOCK_MS) || 500;
      var now = Date.now();
      return now >= stepOpenedAt && now < stepOpenedAt + lockMs;
    }

    function askReset() {
      stepOpenedAt = Date.now();
      showView("confirm");
      focusOn(cancelBtn);
    }

    function cancelReset() {
      if (erasing || stepLocked()) return;
      showView("main");
      focusOn(resetBtn);
    }

    function refreshReadouts() {
      try {
        if (window.LBEngine && typeof window.LBEngine.refreshReadouts === "function") {
          window.LBEngine.refreshReadouts();
        }
      } catch (err) {
        console.warn("[settings] readout refresh failed", err);
      }
    }

    function erase() {
      if (erasing || stepLocked()) return;
      erasing = true;
      try {
        // The test ends FIRST: going back to study can copy old marks into
        // storage again, and a live test could still save one.
        if (window.LBEngine && typeof window.LBEngine.stopTest === "function") {
          window.LBEngine.stopTest(window.LB_LESSON);
        }
        if (window.LBStore.clearAll().ok) {
          // Fresh numbers first, in case the reload is interrupted.
          refreshReadouts();
          window.location.reload(); // the dialog stays up until the page goes
          // Still here 5 seconds later: let the learner out.
          if (typeof window.setTimeout === "function") {
            window.setTimeout(function () {
              erasing = false;
              close();
            }, 5000);
          }
          return;
        }
      } catch (err) {
        console.warn("[settings] reset failed", err);
      }
      erasing = false;
      stepOpenedAt = Date.now();
      showView("failed");
      focusOn(failedCloseBtn);
      // Some keys may be gone: show what is actually left.
      refreshReadouts();
    }

    // Close button, X and backdrop: the failure view ignores them while locked.
    function closeUnlessLocked() {
      if (view === "failed" && stepLocked()) return;
      close();
    }

    if (resetBtn) resetBtn.addEventListener("click", askReset);
    if (cancelBtn) cancelBtn.addEventListener("click", cancelReset);
    if (eraseBtn) eraseBtn.addEventListener("click", erase);

    // ----- focus trap -----
    var FOCUSABLE = [
      'a[href]', 'button:not([disabled])', 'input:not([disabled])',
      'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])'
    ].join(",");

    function focusableEls() {
      var nodes = modal.querySelectorAll(FOCUSABLE);
      var out = [];
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        // Skip elements that are not actually visible/operable.
        if (el.offsetParent !== null || el === document.activeElement) out.push(el);
      }
      return out;
    }

    function trap(event) {
      if (event.key !== "Tab") return;
      var els = focusableEls();
      if (!els.length) {
        event.preventDefault();
        return;
      }
      var first = els[0];
      var last = els[els.length - 1];
      var active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !modal.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (active === last || !modal.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    function onKeydown(event) {
      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        close();
        return;
      }
      // LB-64: a held Enter/Space acts once around the reset buttons.
      if (event.repeat && (event.key === "Enter" || event.key === " ") &&
          (view !== "main" || event.target === resetBtn)) {
        event.preventDefault();
        return;
      }
      trap(event);
    }

    // ----- open / close -----
    function isOpen() {
      return modal.classList.contains("open");
    }

    function open() {
      if (isOpen()) return;
      lastFocused = document.activeElement;
      seedControls();
      showView("main"); // LB-64: never reopen on the confirm or failure view
      modal.classList.add("open");
      hamburger.setAttribute("aria-expanded", "true");
      document.addEventListener("keydown", onKeydown, true);
      // Move focus into the dialog (first focusable, else the dialog itself).
      var els = focusableEls();
      if (els.length) {
        els[0].focus();
      } else if (typeof modal.focus === "function") {
        modal.focus();
      }
    }

    function close() {
      if (!isOpen()) return;
      modal.classList.remove("open");
      hamburger.setAttribute("aria-expanded", "false");
      document.removeEventListener("keydown", onKeydown, true);
      // Return focus to the hamburger that opened the dialog.
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      } else if (typeof hamburger.focus === "function") {
        hamburger.focus();
      }
    }

    hamburger.addEventListener("click", function () {
      if (isOpen()) close(); else open();
    });
    if (closeBtn) closeBtn.addEventListener("click", closeUnlessLocked);
    if (failedCloseBtn) failedCloseBtn.addEventListener("click", closeUnlessLocked);

    // Click on the backdrop (the modal element itself, outside the dialog panel)
    // closes — a common, expected affordance.
    modal.addEventListener("click", function (event) {
      if (event.target === modal) closeUnlessLocked();
    });

    // Expose a tiny surface for tests / future tickets.
    window.LBSettings = { open: open, close: close, isOpen: isOpen };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
