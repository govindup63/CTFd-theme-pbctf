/* PBCTF 5.0 — themed confirmation dialog.

   CTFd asks for hint/solution unlock confirmation with a native window.confirm(),
   which browsers draw as unstyleable OS chrome. CTFd deliberately exposes these
   on CTFd._functions.challenge so themes can override them, and every call site
   awaits the result, so returning a Promise<boolean> in place of a sync boolean
   is safe.

   Uses a native <dialog>: focus trapping, Esc-to-close and inert background come
   for free, and both the panel and ::backdrop are styleable. If <dialog> or the
   override point is missing we leave CTFd's native confirm alone. */
(function () {
  "use strict";

  var dlg, titleEl, bodyEl, costEl, okBtn, cancelBtn;

  function build() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "pb-confirm";
    dlg.setAttribute("aria-labelledby", "pb-confirm-title");
    dlg.innerHTML =
      '<div class="pb-confirm-inner">' +
      '<h5 class="pb-confirm-title" id="pb-confirm-title"></h5>' +
      '<p class="pb-confirm-body"></p>' +
      '<p class="pb-confirm-cost"></p>' +
      '<div class="pb-confirm-actions">' +
      '<button type="button" class="pb-confirm-btn pb-confirm-cancel">Cancel</button>' +
      '<button type="button" class="pb-confirm-btn pb-confirm-ok">Unlock</button>' +
      "</div>" +
      "</div>";
    document.body.appendChild(dlg);
    titleEl = dlg.querySelector(".pb-confirm-title");
    bodyEl = dlg.querySelector(".pb-confirm-body");
    costEl = dlg.querySelector(".pb-confirm-cost");
    okBtn = dlg.querySelector(".pb-confirm-ok");
    cancelBtn = dlg.querySelector(".pb-confirm-cancel");
    return dlg;
  }

  /* The unlock cost isn't passed to the confirm hook, but the <details> the user
     just opened is on screen and its summary carries it. Best-effort only. */
  function readCost() {
    try {
      var summaries = document.querySelectorAll("details[open] > summary");
      for (var i = summaries.length - 1; i >= 0; i--) {
        var m = /(\d+)\s*point/i.exec(summaries[i].textContent || "");
        if (m) return parseInt(m[1], 10);
      }
    } catch (e) {}
    return null;
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var supported =
        typeof window.HTMLDialogElement === "function" &&
        document.body &&
        typeof document.createElement("dialog").showModal === "function";
      if (!supported) {
        resolve(window.confirm(opts.body));
        return;
      }

      build();
      titleEl.textContent = opts.title;
      bodyEl.textContent = opts.body;
      okBtn.textContent = opts.confirmLabel || "Unlock";

      var cost = opts.cost;
      if (cost || cost === 0) {
        costEl.textContent = cost + (cost === 1 ? " point" : " points");
        costEl.hidden = false;
      } else {
        costEl.textContent = "";
        costEl.hidden = true;
      }

      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        okBtn.removeEventListener("click", onOk);
        cancelBtn.removeEventListener("click", onCancel);
        dlg.removeEventListener("cancel", onCancel);
        try {
          if (dlg.open) dlg.close();
        } catch (e) {}
        resolve(value);
      }
      function onOk() {
        finish(true);
      }
      function onCancel(e) {
        if (e) e.preventDefault();
        finish(false);
      }

      okBtn.addEventListener("click", onOk);
      cancelBtn.addEventListener("click", onCancel);
      dlg.addEventListener("cancel", onCancel);

      try {
        dlg.showModal();
        okBtn.focus();
      } catch (e) {
        finish(window.confirm(opts.body));
      }
    });
  }

  function patch() {
    var fns = window.CTFd && window.CTFd._functions && window.CTFd._functions.challenge;
    if (!fns) return false;
    if (fns.__pbPatched) return true;

    var nativeUnlock = fns.displayUnlock;
    var nativeHintUnlock = fns.displayHintUnlock;
    var nativeSolutionUnlock = fns.displaySolutionUnlock;

    function hintConfirm(original) {
      return function () {
        try {
          return confirmDialog({
            title: "Unlock this hint?",
            body: "Unlocking costs points and cannot be undone.",
            confirmLabel: "Unlock hint",
            cost: readCost(),
          });
        } catch (e) {
          /* never leave the user unable to unlock */
          return original.apply(this, arguments);
        }
      };
    }

    if (typeof nativeUnlock === "function") fns.displayUnlock = hintConfirm(nativeUnlock);
    if (typeof nativeHintUnlock === "function") fns.displayHintUnlock = hintConfirm(nativeHintUnlock);
    if (typeof nativeSolutionUnlock === "function") {
      fns.displaySolutionUnlock = function () {
        try {
          return confirmDialog({
            title: "Unlock the solution?",
            body: "Unlocking costs points and cannot be undone.",
            confirmLabel: "Unlock solution",
            cost: readCost(),
          });
        } catch (e) {
          return nativeSolutionUnlock.apply(this, arguments);
        }
      };
    }

    fns.__pbPatched = true;
    return true;
  }

  /* CTFd's bundle is a module, so it may define window.CTFd after this runs.
     Poll briefly rather than depending on script order. */
  if (!patch()) {
    var tries = 0;
    var timer = setInterval(function () {
      if (patch() || ++tries > 100) clearInterval(timer);
    }, 50);
  }

  /* ---------------------------------------------------------------------
     Header material: firm up the tint once content scrolls under the bar,
     and let a specular highlight follow the cursor across the glass. Both
     are decoration layered on top of a navbar that works without them.
     --------------------------------------------------------------------- */
  function initNav() {
    var nav = document.querySelector("nav.navbar");
    if (!nav) return;

    var reduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var scrollQueued = false;
    function applyScrollState() {
      scrollQueued = false;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      nav.classList.toggle("pb-nav-scrolled", y > 8);
    }
    window.addEventListener(
      "scroll",
      function () {
        if (scrollQueued) return;
        scrollQueued = true;
        window.requestAnimationFrame(applyScrollState);
      },
      { passive: true }
    );
    applyScrollState();

    if (reduced) return;

    /* only track while the pointer is actually over the bar, and coalesce to
       one write per frame so this never competes with the background canvas */
    var pending = null;
    function flush() {
      if (pending === null) return;
      nav.style.setProperty("--pb-nav-mx", pending + "%");
      pending = null;
    }
    nav.addEventListener(
      "pointermove",
      function (e) {
        var rect = nav.getBoundingClientRect();
        if (!rect.width) return;
        var next = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
        if (pending === null) window.requestAnimationFrame(flush);
        pending = next;
      },
      { passive: true }
    );
    nav.addEventListener("pointerleave", function () {
      pending = null;
      nav.style.setProperty("--pb-nav-mx", "50%");
    });
  }

  /* ---------------------------------------------------------------------
     Landing hero: live countdown and event spec.

     Every value comes from CTFd's own config, already exposed on window.init
     by base.html — nothing here is invented. If the organisers haven't set
     start/end dates the countdown removes itself rather than showing zeros.
     --------------------------------------------------------------------- */
  function initHero() {
    var root = document.getElementById("pb-countdown");
    var spec = document.getElementById("pb-spec");
    if (!root && !spec) return;

    var cfg = window.init || {};
    var start = cfg.start ? Number(cfg.start) * 1000 : null;
    var end = cfg.end ? Number(cfg.end) * 1000 : null;
    if (start && !isFinite(start)) start = null;
    if (end && !isFinite(end)) end = null;

    function pad(n) {
      return (n < 10 ? "0" : "") + n;
    }

    function phase() {
      var now = Date.now();
      if (start && now < start) return { key: "pre", target: start, label: "Starts in" };
      if (end && now < end) return { key: "live", target: end, label: "Ends in" };
      if (end && now >= end) return { key: "over", target: null, label: "Competition ended" };
      if (start && now >= start) return { key: "live", target: null, label: "Underway" };
      return { key: "none", target: null, label: null };
    }

    /* --- spec strip ------------------------------------------------------ */
    if (spec) {
      var p = phase();
      var statusText =
        p.key === "pre"
          ? "Registration open"
          : p.key === "live"
          ? "Live now"
          : p.key === "over"
          ? "Ended"
          : "Registration open";

      var rows = [
        { label: "Status", value: statusText, live: p.key === "live" },
      ];

      if (start) {
        rows.push({
          label: "Starts",
          value: new Date(start).toLocaleString(undefined, {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
      }

      if (cfg.userMode) {
        rows.push({ label: "Mode", value: cfg.userMode === "teams" ? "Teams" : "Solo" });
      }

      spec.innerHTML = rows
        .map(function (r) {
          return (
            '<div class="pb-spec-item"><span>' +
            r.label +
            '</span><b class="' +
            (r.live ? "is-live" : "") +
            '">' +
            r.value +
            "</b></div>"
          );
        })
        .join("");
      spec.hidden = false;
    }

    /* --- countdown ------------------------------------------------------- */
    if (!root) return;

    var p0 = phase();
    if (!p0.target) {
      root.remove();
      return;
    }

    var labelEl = root.querySelector(".pb-countdown-label");
    var clockEl = root.querySelector(".pb-countdown-clock");
    var UNITS = [
      ["Days", 86400000],
      ["Hrs", 3600000],
      ["Min", 60000],
      ["Sec", 1000],
    ];

    clockEl.innerHTML = UNITS.map(function (u, i) {
      return (
        (i ? '<div class="pb-countdown-sep">:</div>' : "") +
        '<div class="pb-countdown-unit"><b data-u="' +
        u[0] +
        '">--</b><span>' +
        u[0].toUpperCase() +
        "</span></div>"
      );
    }).join("");

    var cells = {};
    UNITS.forEach(function (u) {
      cells[u[0]] = clockEl.querySelector('[data-u="' + u[0] + '"]');
    });

    var timer = null;
    function tick() {
      var cur = phase();
      if (!cur.target) {
        labelEl.textContent = cur.label || "";
        clockEl.hidden = true;
        if (timer) clearInterval(timer);
        return;
      }
      labelEl.textContent = cur.label;
      var remaining = Math.max(0, cur.target - Date.now());
      UNITS.forEach(function (u) {
        var v = Math.floor(remaining / u[1]);
        remaining -= v * u[1];
        cells[u[0]].textContent = pad(v);
      });
    }

    tick();
    root.hidden = false;
    timer = setInterval(tick, 1000);
  }

  function boot() {
    initNav();
    initHero();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
