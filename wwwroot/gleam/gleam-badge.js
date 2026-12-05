/*! Gleam badge runtime 0.13.0 | MIT | (c) 2026 mikedopp */
"use strict";
var GleamBadge = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/badge-runtime.ts
  var badge_runtime_exports = {};
  __export(badge_runtime_exports, {
    Badge: () => Badge,
    attach: () => attach,
    motionKinds: () => motionKinds,
    presetMotion: () => presetMotion,
    savedLook: () => savedLook,
    seedBadge: () => seedBadge,
    seedLook: () => seedLook,
    seedOrbLink: () => seedOrbLink,
    version: () => version
  });

  // src/seed.ts
  var motionKinds = ["swirl", "pulse", "bands", "orbit", "ticks"];
  var presetMotion = {
    sonar: "pulse",
    contour: "bands",
    rings: "ticks",
    particleRibbon: "orbit"
  };
  function seedHash(seed) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      let c = seed.charCodeAt(i);
      if (c === 32 || c === 45 || c === 95 || c === 46) continue;
      if (c >= 65 && c <= 90) c += 32;
      h = Math.imul(h ^ c, 16777619);
    }
    return h >>> 0;
  }
  function pcg(v) {
    const s = Math.imul(v >>> 0, 747796405) + 2891336453 >>> 0;
    const w = Math.imul((s >>> (s >>> 28) + 4 ^ s) >>> 0, 277803737) >>> 0;
    return (w >>> 22 ^ w) >>> 0;
  }
  function pick(hash, k, n) {
    const r = pcg(hash + Math.imul(k + 1, 2654435769) >>> 0);
    return Math.floor((r >>> 8) * n / 16777216);
  }
  var toSrgb = (v) => v <= 31308e-7 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  function oklabToLinear(L, a, b) {
    const l = L + 0.3963377774 * a + 0.2158037573 * b;
    const m = L - 0.1055613458 * a - 0.0638541728 * b;
    const s = L - 0.0894841775 * a - 1.291485548 * b;
    const l3 = l * l * l, m3 = m * m * m, s3 = s * s * s;
    return [
      4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
      -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
      -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3
    ];
  }
  function oklchHex(lightness, chroma, hueDegrees) {
    const h = hueDegrees * Math.PI / 180;
    const ch = Math.cos(h), sh = Math.sin(h);
    let c = chroma;
    let rgb = oklabToLinear(lightness, c * ch, c * sh);
    for (let i = 0; i < 24 && rgb.some((v) => v < -5e-4 || v > 1.0005); i++) {
      c *= 0.92;
      rgb = oklabToLinear(lightness, c * ch, c * sh);
    }
    return `#${rgb.map((v) => Math.round(toSrgb(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  }
  var safeHue = (hue) => {
    const h = (hue % 360 + 360) % 360;
    return h > 10 && h < 45 ? h < 28 ? 8 : 48 : h;
  };
  var schemeSteps = [32, 64, 120, 150, 180];
  var moods = ["deep", "bright", "dusk"];
  var swirlStyles = ["aurora", "siri", "opal", "nebula", "spectrum", "voiceWave", "plasma"];
  var kindStyles = {
    pulse: "sonar",
    bands: "contour",
    orbit: "particleRibbon",
    ticks: "rings"
  };
  function seedLook(seed) {
    const h = seedHash(seed);
    const h1 = (45 + pick(h, 0, 326)) % 360;
    const step = schemeSteps[pick(h, 1, schemeSteps.length)];
    const h2 = safeHue(h1 + step);
    const h3 = safeHue(step === 180 ? h1 + 28 : h1 + 2 * step);
    const mood = moods[pick(h, 2, moods.length)];
    const kind = motionKinds[pick(h, 3, motionKinds.length)];
    const motion = {
      kind,
      tempo: (75 + pick(h, 4, 61)) / 100,
      reverse: pick(h, 5, 2) === 1,
      start: pick(h, 6, 360)
    };
    const style = kind === "swirl" ? swirlStyles[pick(h, 7, swirlStyles.length)] : kindStyles[kind];
    const body = mood === "deep" ? [oklchHex(0.17, 0.05, h1), oklchHex(0.85, 0.15, h1), oklchHex(0.7, 0.18, h2), oklchHex(0.6, 0.21, h3)] : mood === "bright" ? [oklchHex(0.95, 0.04, h1), oklchHex(0.87, 0.13, h1), oklchHex(0.75, 0.17, h2), oklchHex(0.62, 0.21, h3)] : [oklchHex(0.14, 0.04, h3), oklchHex(0.42, 0.15, h3), oklchHex(0.7, 0.19, h2), oklchHex(0.91, 0.09, h1)];
    return {
      seed,
      style,
      mood,
      hues: [h1, h2, h3],
      motion,
      colors: {
        colorA: body[0],
        colorB: body[1],
        colorC: body[2],
        colorD: body[3],
        highlightColor: oklchHex(0.97, 0.03, h1),
        shellInner: "#FFFFFF",
        shellMid: oklchHex(0.88, 0.08, h1),
        shellEdge: oklchHex(0.66, 0.16, h2),
        sheenColor: oklchHex(0.95, 0.03, h1),
        specColor: oklchHex(0.93, 0.04, h2),
        canvasColor: oklchHex(0.07, 0.02, mood === "dusk" ? h3 : h1),
        glowColor: oklchHex(0.72, 0.17, h2)
      }
    };
  }
  var linkKeys = [
    "colorA",
    "colorB",
    "colorC",
    "colorD",
    "highlightColor",
    "shellInner",
    "shellMid",
    "shellEdge",
    "sheenColor",
    "specColor",
    "canvasColor",
    "glowColor"
  ];
  function seedOrbLink(look) {
    return `style=${look.style}${linkKeys.map((k) => `&${k}=%23${look.colors[k].slice(1)}`).join("")}`;
  }

  // src/states.ts
  function parseHex(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Gleam: invalid colour ${hex}`);
    return [
      Number.parseInt(hex.slice(1, 3), 16) / 255,
      Number.parseInt(hex.slice(3, 5), 16) / 255,
      Number.parseInt(hex.slice(5, 7), 16) / 255
    ];
  }
  var toLinear = (v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  var toSrgb2 = (v) => v <= 31308e-7 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  function formatHex(linear) {
    return `#${linear.map((c) => Math.min(255, Math.max(0, Math.round(toSrgb2(Math.min(1, Math.max(0, c))) * 255)))).map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  }
  function mixHex(from, to, amount) {
    if (amount <= 0) return from;
    if (amount >= 1) return to;
    const a = parseHex(from).map(toLinear);
    const b = parseHex(to).map(toLinear);
    return formatHex(a.map((c, i) => c + (b[i] - c) * amount));
  }

  // src/badge.ts
  var tints = {
    success: {
      colorA: "#1BE39A",
      colorB: "#3DF2D0",
      colorC: "#B5FFCB",
      colorD: "#0C9C72",
      highlightColor: "#F2FFF8",
      glowColor: "#22E39A",
      shellMid: "#7DFFD2",
      shellEdge: "#3DF2D0"
    },
    error: {
      colorA: "#FF4A4A",
      colorB: "#FF8A4C",
      colorC: "#FF3B6E",
      colorD: "#B3122E",
      highlightColor: "#FFE4DE",
      glowColor: "#FF4545",
      shellMid: "#FF9C8A",
      shellEdge: "#FF5A6E"
    }
  };
  function badgeColors(p) {
    return {
      a: p.colorA,
      b: p.colorB,
      c: p.colorC,
      d: p.colorD,
      hi: p.highlightColor,
      glow: p.glowColor,
      canvas: p.canvasColor,
      rimA: p.shellMid,
      rimB: p.shellEdge
    };
  }
  function badgeTint(p, state) {
    const out = { ...p };
    for (const [key, color] of Object.entries(tints[state])) {
      out[key] = key === "glowColor" ? color : mixHex(p[key], color, 0.82);
    }
    return out;
  }
  function badgeStateColors(thinking, success = thinking, error = thinking) {
    return {
      base: badgeColors(thinking),
      success: badgeColors(badgeTint(success, "success")),
      error: badgeColors(badgeTint(error, "error"))
    };
  }
  function seedBadge(seed) {
    const look = seedLook(seed);
    return { look, colors: badgeStateColors(look.colors), motion: look.motion };
  }
  var cssNames = {
    a: "a",
    b: "b",
    c: "c",
    d: "d",
    hi: "hi",
    glow: "glow",
    canvas: "canvas",
    rimA: "rim-a",
    rimB: "rim-b"
  };
  function badgeCustomProperties(colors) {
    const out = {};
    for (const state of ["base", "success", "error"]) {
      const prefix = state === "base" ? "--gdx-" : `--gdx-${state}-`;
      for (const k of Object.keys(cssNames)) {
        out[`${prefix}${cssNames[k]}`] = colors[state][k];
      }
    }
    return out;
  }

  // src/badge-halo.ts
  var still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function el(className, text) {
    const node = document.createElement("span");
    node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function addBloom(button) {
    if (button.querySelector(":scope > .gleam-halo-bloom")) return;
    const bloom = el("gleam-halo-bloom");
    bloom.setAttribute("aria-hidden", "true");
    bloom.append(document.createElement("i"));
    button.append(bloom);
  }
  function removeBloom(button) {
    button.querySelector(":scope > .gleam-halo-bloom")?.remove();
  }
  function onLightSurface(button) {
    const parent = button.parentElement;
    if (!parent) return false;
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.canvas.width = context.canvas.height = 1;
    context.fillStyle = getComputedStyle(parent).color;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  }
  function watchSurface(button) {
    let timer = 0;
    const read = () => {
      button.dataset.haloSurface = onLightSurface(button) ? "light" : "dark";
    };
    const soon = () => {
      read();
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 500);
    };
    const observer = new MutationObserver(soon);
    const watched = { attributes: true };
    observer.observe(document.documentElement, watched);
    if (document.body) observer.observe(document.body, watched);
    const scheme = window.matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", soon);
    button.addEventListener("pointerenter", read);
    soon();
    requestAnimationFrame(read);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      scheme.removeEventListener("change", soon);
      button.removeEventListener("pointerenter", read);
      delete button.dataset.haloSurface;
    };
  }
  function comet(button) {
    const box = button.getBoundingClientRect();
    if (still() || document.hidden || box.width === 0) return;
    const style = getComputedStyle(button);
    const em = parseFloat(style.fontSize) || 13;
    const layer = el("gleam-comet-layer");
    layer.setAttribute("aria-hidden", "true");
    (button.closest("dialog[open]") ?? document.body).append(layer);
    const origin = layer.getBoundingClientRect();
    const tail = el("gleam-comet");
    tail.style.fontSize = `${em}px`;
    tail.style.setProperty("--gl-h2", style.getPropertyValue("--gl-h2").trim() || "#ff6fae");
    tail.style.setProperty("--gl-h4", style.getPropertyValue("--gl-h4").trim() || "#5cc8ff");
    if (button.dataset.haloSurface === "light" || button.dataset.surface === "light") tail.classList.add("is-light");
    const sx = box.right + 3.6 * em <= window.innerWidth ? 1 : -1;
    const sy = box.top >= 2.4 * em ? -1 : 1;
    const endX = box.left - origin.left + box.width * (sx > 0 ? 0.62 : 0.38);
    const endY = box.top - origin.top + (sy < 0 ? 0 : box.height);
    const edge = box.left - origin.left + (sx > 0 ? box.width : 0);
    tail.style.offsetPath = `path("M ${edge + sx * 3.4 * em} ${endY + sy * 1.9 * em} C ${edge + sx * 1.6 * em} ${endY + sy * 2.2 * em}, ${endX + sx * box.width * 0.33} ${endY + sy * 1.1 * em}, ${endX} ${endY}")`;
    layer.append(tail);
    const flight = tail.animate(
      [{ offsetDistance: "0%", opacity: 0 }, { opacity: 1, offset: 0.25 }, { offsetDistance: "100%", opacity: 1 }],
      { duration: 650, easing: "cubic-bezier(.45,.05,.3,1)", fill: "forwards" }
    );
    const land = () => {
      layer.remove();
      button.classList.remove("gleam-halo-flare");
      void button.offsetWidth;
      button.classList.add("gleam-halo-flare");
      window.setTimeout(() => button.classList.remove("gleam-halo-flare"), 950);
    };
    flight.finished.then(land, () => layer.remove());
  }
  function labelOf(button) {
    const named = button.querySelector(".gleam-label");
    if (named) return named;
    const own = [...button.children].filter(
      (child) => !child.matches(".gleam-dot, .gleam-halo-bloom") && child.textContent?.trim()
    );
    if (own.length) return own[own.length - 1];
    const text = [...button.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (!text.length) return null;
    const wrap = el("gleam-label", text.map((node) => node.textContent).join("").trim());
    text[0].parentNode?.insertBefore(wrap, text[0]);
    for (const node of text) node.remove();
    return wrap;
  }
  function rollVersion(button, previous, current) {
    const label = labelOf(button);
    const shown = label?.textContent ?? "";
    if (!label || still() || !shown.includes(current)) return false;
    const before = shown.replace(current, previous);
    const width = Math.max(before.length, shown.length);
    const from = [...before.padEnd(width)];
    const to = [...shown.padEnd(width)];
    const rolling = el("gleam-rolling");
    rolling.setAttribute("aria-hidden", "true");
    let step = 0;
    for (let i = 0; i < width; i++) {
      if (from[i] === to[i]) {
        rolling.append(el("gleam-ch", to[i]));
        continue;
      }
      const column = el("gleam-roll");
      const strip = el("gleam-strip");
      strip.append(el("gleam-ch", from[i]), el("gleam-ch", to[i]));
      column.append(strip);
      rolling.append(column);
      strip.animate([{ transform: "translateY(0)" }, { transform: "translateY(-1.25em)" }], {
        duration: 700,
        delay: 250 + step++ * 70,
        easing: "cubic-bezier(.2,.8,.2,1)",
        fill: "both"
      });
    }
    const spoken = el("gleam-spoken", shown);
    label.replaceChildren(rolling, spoken);
    window.setTimeout(() => {
      if (label.contains(rolling)) label.textContent = shown;
    }, 1100 + step * 70);
    return true;
  }

  // src/badge-runtime.ts
  var version = "0.11.1";
  var scriptBase = (() => {
    const src = document.currentScript?.src;
    return src ? src.slice(0, src.lastIndexOf("/") + 1) : "gleam/";
  })();
  var storageKey = (app) => `gleam-badge:${app}`;
  function savedLook(app) {
    try {
      const raw = window.localStorage.getItem(storageKey(app));
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.v === 1 && parsed.colors ? parsed : null;
    } catch {
      return null;
    }
  }
  function store(app, look) {
    try {
      if (look) window.localStorage.setItem(storageKey(app), JSON.stringify(look));
      else window.localStorage.removeItem(storageKey(app));
    } catch {
    }
  }
  var Badge = class {
    constructor(button, options) {
      this.button = button;
      this.options = options;
      this.overlay = null;
      this.frame = null;
      this.onMessage = (event) => this.handleMessage(event);
      this.onKey = (event) => {
        if (event.key === "Escape") this.closeEditor();
      };
      this.appliedProps = [];
      this.seeded = null;
      this.stopSurface = null;
      this.stateWatch = null;
      /** announceVersion is waiting for a hidden window to be shown. */
      this.pendingVersion = null;
      const preset = options.preset ?? button.dataset.preset ?? "auto";
      this.pinned = preset === "auto" || preset === "" ? null : preset;
      const motion = options.motion ?? button.dataset.motion;
      this.hostMotion = motion && motionKinds.includes(motion) ? motion : null;
      button.classList.add("gleam-version");
      if (!button.querySelector(".gleam-dot")) {
        const dot = document.createElement("span");
        dot.className = "gleam-dot";
        dot.setAttribute("aria-hidden", "true");
        button.prepend(dot);
      }
      if (!button.dataset.state) button.dataset.state = "idle";
      this.setChase(options.chase ?? button.dataset.chase === "google");
      this.apply(savedLook(options.app));
      if (options.surface && options.surface !== "auto") button.dataset.surface = options.surface;
      if (options.rimColors === "rainbow") button.dataset.rimColors = "rainbow";
      else if (options.rimColors === "app") delete button.dataset.rimColors;
      this.setRim(options.rim ?? (button.dataset.rim === "halo" ? "halo" : "none"));
      if (options.contextMenu !== false) {
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          this.openEditor();
        });
      }
    }
    get state() {
      return this.button.dataset.state || "idle";
    }
    /** Turn the Google colour chase border on or off. */
    setChase(on) {
      if (on) this.button.dataset.chase = "google";
      else delete this.button.dataset.chase;
      return this;
    }
    /** Turn the Halo rim on or off, and optionally pick its colours. The Google chase waits while it is on. */
    setRim(rim, colors) {
      if (colors === "rainbow") this.button.dataset.rimColors = "rainbow";
      else if (colors === "app") delete this.button.dataset.rimColors;
      if (rim === "halo") {
        this.button.dataset.rim = "halo";
        addBloom(this.button);
        this.stopSurface ?? (this.stopSurface = watchSurface(this.button));
        if (!this.stateWatch) {
          this.stateWatch = new MutationObserver((changes) => {
            if (this.state === "success" && changes[0].oldValue !== "success") comet(this.button);
          });
          this.stateWatch.observe(this.button, { attributeFilter: ["data-state"], attributeOldValue: true });
        }
      } else {
        delete this.button.dataset.rim;
        removeBloom(this.button);
        this.stopSurface?.();
        this.stopSurface = null;
        this.stateWatch?.disconnect();
        this.stateWatch = null;
      }
      return this;
    }
    /** Land a comet on the Halo rim now, without changing state. Nothing without the rim. */
    celebrate() {
      if (this.button.dataset.rim === "halo") comet(this.button);
      return this;
    }
    /**
     * Call with the build's version once the label shows it. On the first launch after that version changed,
     * the old digits roll into the new ones (with a comet on a Halo badge) and this returns true. The first
     * ever launch only remembers the version. In a hidden window (a start-in-tray app) nothing is remembered
     * yet and it runs by itself when the window is first shown; that call returns false.
     */
    announceVersion(version2) {
      if (document.hidden) {
        const waiting = this.pendingVersion !== null;
        this.pendingVersion = version2;
        if (!waiting) this.announceWhenShown();
        return false;
      }
      if (this.button.getBoundingClientRect().width === 0) return false;
      const key = `gleam-version:${this.options.app}`;
      let previous = null;
      try {
        previous = window.localStorage.getItem(key);
        window.localStorage.setItem(key, version2);
      } catch {
        return false;
      }
      if (!previous || previous === version2) return false;
      rollVersion(this.button, previous, version2);
      this.celebrate();
      return true;
    }
    announceWhenShown() {
      const shown = () => {
        if (document.hidden) return;
        document.removeEventListener("visibilitychange", shown);
        window.setTimeout(() => {
          const version2 = this.pendingVersion;
          this.pendingVersion = null;
          if (version2 !== null) this.announceVersion(version2);
        }, 400);
      };
      document.addEventListener("visibilitychange", shown);
    }
    setState(state) {
      this.button.dataset.state = state;
      return this;
    }
    /** The current saved look, or null when showing the pinned preset or the seeded orb. */
    get look() {
      return savedLook(this.options.app);
    }
    /** What the generated orb is seeded from. */
    get seed() {
      return this.options.seed ?? this.options.app;
    }
    /** How the dot is moving: the seed's motion, a preset's, or the one the host forced. */
    get motion() {
      return this.button.dataset.motion ?? presetMotion[this.button.dataset.preset ?? ""] ?? "swirl";
    }
    /** Forget the custom look and go back to the pinned preset or the seeded orb. */
    reset() {
      store(this.options.app, null);
      this.apply(null);
      this.options.onChange?.(null);
      return this;
    }
    apply(look) {
      const style = this.button.style;
      for (const prop of this.appliedProps) style.removeProperty(prop);
      this.appliedProps = [];
      const set = (prop, value) => {
        style.setProperty(prop, value);
        this.appliedProps.push(prop);
      };
      const preset = look ? look.preset ?? null : this.pinned;
      let motion = null;
      if (preset) {
        this.button.classList.remove("gleam-custom");
        this.button.dataset.preset = preset;
      } else {
        this.seeded ?? (this.seeded = seedBadge(this.seed));
        motion = this.seeded.motion;
        this.button.classList.add("gleam-custom");
        delete this.button.dataset.preset;
        for (const [prop, value] of Object.entries(badgeCustomProperties(look ? look.colors : this.seeded.colors))) {
          set(prop, value);
        }
      }
      const kind = this.hostMotion ?? motion?.kind;
      if (kind) this.button.dataset.motion = kind;
      else delete this.button.dataset.motion;
      if (motion) {
        set("--gd-tempo", String(motion.tempo));
        set("--gd-start", `${motion.start}deg`);
        if (motion.reverse) {
          set("--gd-dir", "reverse");
          set("--gd-flip", "-1");
        }
      }
    }
    /** Open the full orb editor over the app. Apply saves the look for this app. */
    openEditor() {
      if (this.overlay) return;
      const look = this.look;
      const hash = look?.hash ?? (this.pinned ? `style=${encodeURIComponent(this.pinned)}` : seedOrbLink((this.seeded ?? (this.seeded = seedBadge(this.seed))).look));
      const base = this.options.editorUrl ?? `${scriptBase}editor/index.html`;
      const url = `${base}?embed=1&app=${encodeURIComponent(this.options.app)}#${hash}`;
      const overlay = document.createElement("div");
      overlay.className = "gleam-editor-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-label", "Orb editor");
      const loading = document.createElement("div");
      loading.className = "gleam-editor-loading";
      loading.textContent = "Loading the orb editor\u2026";
      const frame = document.createElement("iframe");
      frame.className = "gleam-editor-frame";
      frame.title = "Orb editor";
      frame.src = url;
      frame.addEventListener("load", () => overlay.classList.add("is-loaded"));
      overlay.append(loading, frame);
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) this.closeEditor();
      });
      document.body.append(overlay);
      this.overlay = overlay;
      this.frame = frame;
      window.addEventListener("message", this.onMessage);
      window.addEventListener("keydown", this.onKey);
      frame.focus();
    }
    closeEditor() {
      if (!this.overlay) return;
      window.removeEventListener("message", this.onMessage);
      window.removeEventListener("keydown", this.onKey);
      this.overlay.remove();
      this.overlay = null;
      this.frame = null;
      this.button.focus();
    }
    handleMessage(event) {
      if (!this.frame || event.source !== this.frame.contentWindow) return;
      const data = event.data;
      if (data?.type === "gleam:cancel") {
        this.closeEditor();
      } else if (data?.type === "gleam:apply" && data.hash && data.colors) {
        const look = {
          v: 1,
          hash: data.hash,
          preset: data.preset ?? null,
          colors: data.colors,
          savedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        store(this.options.app, look);
        this.apply(look);
        this.options.onChange?.(look);
        this.closeEditor();
        this.setState("success");
        window.setTimeout(() => {
          if (this.state === "success") this.setState("idle");
        }, 1400);
      }
    }
  };
  function attach(button, options) {
    return new Badge(button, options);
  }
  return __toCommonJS(badge_runtime_exports);
})();
