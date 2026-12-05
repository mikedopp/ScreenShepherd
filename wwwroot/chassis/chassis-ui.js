/* Chassis controls: switch, copy button, download button, bell and number stepper. Opt-in: load chassis-ui.css and
   chassis-ui.js, then call ChassisUI.<name>(element, options). Copied into wwwroot\chassis by Chassis\tools\install.py.
   Do not edit this copy: change Chassis, then reinstall.
   Adapted from UI Moments (github.com/guanmo-ai/ui-moments, a82d469), Copyright (c) 2026 guanmo-ai, MIT:
   the full notice is in NOTICE-ui-moments.txt beside this file. */
(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const moves = () => !reduced.matches;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const CHECK = '<path d="M4.5 10.5l3.5 3.5 7.5-8"/>';
  let live = null;

  function say(text) {
    if (!live) {
      live = document.createElement("span");
      live.className = "sr"; live.setAttribute("aria-live", "polite");
      document.body.append(live);
    }
    live.textContent = text;
  }

  /** One element, one control: attaching again (a page that gets hello twice) returns the first. */
  function once(el, build) {
    if (!el) throw new Error("ChassisUI: no element");
    return el.huiApi || (el.huiApi = build());
  }

  function span(cls, html) {
    const s = document.createElement("span");
    s.className = cls;
    if (html) s.innerHTML = html;
    return s;
  }

  // two labels in one cell; data-done slides the second one up into place
  function swap(first, second) {
    const s = span("hui-swap");
    const a = span(""), b = span("");
    a.textContent = first; b.textContent = second;
    b.setAttribute("aria-hidden", "true");
    s.append(a, b);
    return s;
  }

  /** A <button> as an on/off switch. options: label, checked, onChange(on). */
  function toggle(el, o = {}) {
    return once(el, () => {
      el.type = "button"; el.classList.add("hui-switch");
      el.setAttribute("role", "switch");
      if (o.label) el.setAttribute("aria-label", o.label);
      el.innerHTML = '<span class="hui-fill" aria-hidden="true"></span><span class="hui-knob" aria-hidden="true"></span>';
      const fill = el.firstChild, knob = el.lastChild;
      let motions = [];
      const set = (on) => el.setAttribute("aria-checked", String(!!on));
      const checked = () => el.getAttribute("aria-checked") === "true";
      set(o.checked);
      el.addEventListener("click", () => {
        const on = !checked();
        set(on);
        motions.forEach((m) => m.cancel()); motions = [];
        if (moves()) {
          motions.push(knob.animate([{ scale: "1 1" }, { scale: "1.3 .84", offset: 0.32 }, { scale: ".94 1.06", offset: 0.68 }, { scale: "1 1" }],
            { duration: 520, easing: "cubic-bezier(.3,.7,.4,1)" }));
          motions.push(fill.animate(on
            ? [{ clipPath: "circle(0px at 25% 50%)" }, { clipPath: "circle(120% at 25% 50%)" }]
            : [{ clipPath: "circle(120% at 75% 50%)" }, { clipPath: "circle(0px at 75% 50%)" }],
            { duration: on ? 560 : 420, easing: "cubic-bezier(.2,.75,.25,1)" }));
        }
        o.onChange && o.onChange(on);
      });
      return { get checked() { return checked(); }, set };
    });
  }

  /** A <button> that copies. options: text (string or function), copy(text) (pass chassis.copy in an app),
      label, done. It says done only when the copy did not fail. */
  function copy(el, o = {}) {
    return once(el, () => {
      const label = o.label || "Copy", doneText = o.done || "Copied";
      el.type = "button"; el.classList.add("hui-pill", "hui-copy");
      const icons = span("hui-icons",
        '<svg class="hui-clip" viewBox="0 0 20 20"><rect x="6.5" y="6.5" width="10" height="10" rx="2.5"/><path d="M13.5 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v7A1.5 1.5 0 0 0 5 13.5h1.5"/></svg>' +
        '<svg class="hui-check" viewBox="0 0 20 20">' + CHECK + "</svg>");
      icons.setAttribute("aria-hidden", "true");
      el.replaceChildren(icons, swap(label, doneText));
      let timer = 0;
      async function run() {
        const text = typeof o.text === "function" ? o.text() : o.text;
        if (!text) return false;
        try {
          const write = o.copy || ((t) => navigator.clipboard.writeText(t));
          if ((await write(String(text))) === false) return false;
        } catch { say("Copy failed"); return false; }
        el.dataset.done = ""; say(doneText);
        clearTimeout(timer);
        timer = setTimeout(() => { delete el.dataset.done; say(""); }, 1600);
        return true;
      }
      el.addEventListener("click", run);
      return { run };
    });
  }

  /** A <button> that becomes a progress ring. It never invents progress: the app reports it with
      progress(0..1), then done(), fail() or reset(). options: label, onStart(), onCancel() (without
      onCancel a click while loading does nothing). */
  function download(el, o = {}) {
    return once(el, () => {
      const label = o.label || "Download", length = 81.7;
      el.type = "button"; el.classList.add("hui-pill", "hui-dl");
      el.innerHTML = '<span class="hui-dl-label"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10m0 0-4-4m4 4 4-4M4 16.5h12"/></svg><span></span></span>' +
        '<svg class="hui-ring" viewBox="0 0 32 32" aria-hidden="true"><circle class="hui-rail" cx="16" cy="16" r="13"/><circle class="hui-bar" cx="16" cy="16" r="13"/></svg>' +
        '<svg class="hui-check" viewBox="0 0 20 20" aria-hidden="true">' + CHECK + "</svg>";
      el.querySelector(".hui-dl-label span").textContent = label;
      const bar = el.querySelector(".hui-bar");
      let timer = 0;
      const draw = (f) => { bar.style.strokeDashoffset = String(length * (1 - f)); };
      function state(next, name) {
        clearTimeout(timer);
        el.dataset.state = next;
        if (name) el.setAttribute("aria-label", name); else el.removeAttribute("aria-label");
      }
      const api = {
        get state() { return el.dataset.state; },
        start() { draw(0); state("loading", o.onCancel ? label + " in progress, click to cancel" : label + " in progress"); say(label + " started"); },
        progress(f) { if (el.dataset.state !== "loading") api.start(); draw(clamp(Number(f) || 0, 0, 1)); },
        done() { draw(1); state("done", label + " complete"); say(label + " complete"); timer = setTimeout(api.reset, 1700); },
        fail(text) { api.reset(); say(text || label + " failed"); },
        reset() { state("idle"); draw(0); },
      };
      el.addEventListener("click", () => {
        if (el.dataset.state === "idle") { api.start(); o.onStart && o.onStart(api); }
        else if (el.dataset.state === "loading" && o.onCancel) { api.reset(); say(label + " cancelled"); o.onCancel(); }
      });
      api.reset();
      return api;
    });
  }

  /** A <button> bell for notifications on/off, with an optional unread count. options: label, on, count,
      onChange(on). */
  function bell(el, o = {}) {
    return once(el, () => {
      const label = o.label || "Notifications";
      el.type = "button"; el.classList.add("hui-bell");
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="hui-body"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z"/><path d="M12 3v2"/></g>' +
        '<path class="hui-clapper" d="M10 20.5a2 2 0 0 0 4 0"/><path class="hui-slash" d="M4 4l16 16"/></svg><span class="hui-badge" aria-hidden="true"></span>';
      const badge = el.lastChild;
      let count = 0;
      const on = () => el.getAttribute("aria-pressed") === "true";
      function paint() {
        badge.textContent = count > 99 ? "99+" : String(count);
        badge.toggleAttribute("data-empty", !count);
        el.setAttribute("aria-label", count ? `${label}, ${count} unread` : label);
        el.title = `${label} ${on() ? "on" : "off"}`;
      }
      function ring() {
        if (!moves()) return;
        const swing = [0, 18, -15, 11, -7, 3, 0];
        el.querySelector(".hui-body").animate(swing.map((d) => ({ rotate: d + "deg" })), { duration: 760, easing: "ease-out" });
        el.querySelector(".hui-clapper").animate(swing.map((d) => ({ rotate: -d * 1.4 + "deg", translate: `${d * 0.08}px 0` })), { duration: 760, delay: 40, easing: "ease-out" });
      }
      const api = {
        get on() { return on(); },
        set(v) { el.setAttribute("aria-pressed", String(!!v)); paint(); },
        /** A new count rings the bell when it goes up and notifications are on. */
        setCount(n) { const next = Math.max(0, Math.floor(Number(n) || 0)); const up = next > count; count = next; paint(); if (up && on()) ring(); },
        ring,
      };
      el.addEventListener("click", () => {
        api.set(!on());
        say(`${label} ${on() ? "on" : "off"}`);
        if (on()) ring();
        o.onChange && o.onChange(on());
      });
      count = Math.max(0, Math.floor(Number(o.count) || 0));
      api.set(o.on !== false);
      return api;
    });
  }

  /** A <div> as a minus / rolling digits / plus stepper for whole numbers from 0 up. Hold a button to
      repeat; arrows, PageUp/Down, Home and End work on the number. options: label, min, max, value, step,
      onChange(value). */
  function stepper(el, o = {}) {
    return once(el, () => {
      const min = o.min ?? 0, max = o.max ?? 99, step = o.step ?? 1, label = o.label || "Value";
      if (![min, max, step].every(Number.isInteger) || min < 0 || max < min || step < 1)
        throw new Error("ChassisUI.stepper: min, max and step are whole numbers, 0 <= min <= max, step >= 1");
      const places = String(max).length;
      el.classList.add("hui-stepper");
      el.innerHTML = '<button class="hui-step" type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9"/></svg></button>' +
        '<span class="hui-reels" role="spinbutton" tabindex="0"></span>' +
        '<button class="hui-step" type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9"/></svg></button>';
      const [minus, reels, plus] = el.children;
      minus.setAttribute("aria-label", "Decrease " + label);
      plus.setAttribute("aria-label", "Increase " + label);
      reels.setAttribute("aria-label", label);
      reels.setAttribute("aria-valuemin", min);
      reels.setAttribute("aria-valuemax", max);
      // each reel is 0..9 plus a second 0, so 9 to 0 keeps rolling the same way
      const columns = Array.from({ length: places }, () => {
        const reel = span("hui-reel"), strip = span("hui-strip");
        reel.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 11; i++) { const d = span(""); d.textContent = i % 10; strip.append(d); }
        reel.append(strip); reels.append(reel);
        return { reel, strip, digit: 0 };
      });
      const at = (position) => `translateY(${(-position * 100) / 11}%)`;
      let value = null, timer = 0;

      function roll(column, digit, rising) {
        const from = column.digit;
        column.digit = digit;
        column.strip.getAnimations().forEach((a) => a.cancel());
        column.strip.style.transform = at(digit);
        if (!moves() || from === digit) return;
        let start = from, end = digit;
        if (rising && digit < from) end = 10;
        if (!rising && digit > from) start = 10;
        column.strip.animate([{ transform: at(start) }, { transform: at(end) }], { duration: 380, easing: "cubic-bezier(.2,.9,.3,1)" });
      }
      function set(next, rising) {
        next = clamp(Math.round(Number(next) || 0), min, max);
        const up = rising ?? next > (value ?? next);
        value = next;
        const digits = String(value).padStart(places, "0").split("").map(Number);
        columns.forEach((c, i) => {
          roll(c, digits[i], up);
          // leading zeros are dimmed
          c.reel.toggleAttribute("data-zero", i < places - 1 && value < 10 ** (places - 1 - i));
        });
        reels.setAttribute("aria-valuenow", value);
        minus.setAttribute("aria-disabled", String(value === min));
        plus.setAttribute("aria-disabled", String(value === max));
      }
      function change(delta) {
        const next = clamp(value + delta, min, max);
        if (next === value) {
          stop();
          if (moves()) { const x = delta > 0 ? 4 : -4; reels.animate([{ translate: "0" }, { translate: x + "px" }, { translate: -x / 2 + "px" }, { translate: "0" }], { duration: 300 }); }
          return;
        }
        set(next, delta > 0);
        o.onChange && o.onChange(value);
      }
      function stop() { clearTimeout(timer); timer = 0; }
      for (const [button, delta] of [[minus, -step], [plus, step]]) {
        button.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          stop(); change(delta);
          let wait = 140;
          const tick = () => { change(delta); if (!timer) return; wait = Math.max(45, wait * 0.86); timer = setTimeout(tick, wait); };
          if (button.getAttribute("aria-disabled") !== "true") timer = setTimeout(tick, 420);
        });
        for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"]) button.addEventListener(type, stop);
        // a keyboard press arrives as a click with no pointer behind it
        button.addEventListener("click", (e) => { if (e.detail === 0) change(delta); });
        button.addEventListener("contextmenu", (e) => e.preventDefault());
      }
      addEventListener("blur", stop);
      reels.addEventListener("keydown", (e) => {
        const delta = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: step * 10, PageDown: -step * 10,
          Home: min - value, End: max - value }[e.key];
        if (delta === undefined) return;
        e.preventDefault();
        if (delta) change(delta);
      });
      const first = clamp(Math.round(Number(o.value ?? min)), min, max);
      String(first).padStart(places, "0").split("").forEach((d, i) => { columns[i].digit = Number(d); });
      set(first);
      return { get value() { return value; }, set: (v) => set(v) };
    });
  }

  window.ChassisUI = { switch: toggle, copy, download, bell, stepper };
})();
