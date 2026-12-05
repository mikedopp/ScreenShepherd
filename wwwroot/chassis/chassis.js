/* Chassis page kit: the bridge to the host, the Gleam version button, the version pop-out (Settings, Dependencies,
   Help, Diagnostics, Credentials when the app has any), glass on/off/opacity/blur with the solid fallback, and the
   busy/done status line. Copied into wwwroot\chassis by Chassis\tools\install.py. Do not edit this copy: change Chassis, reinstall.

   const chassis = Chassis.start({
     slot: "#versionSlot",            // where the version button goes (default [data-chassis-version], else top right)
     help: "<h3>..</h3><p>..</p>",     // Help tab (string or function returning HTML)
     keys: "F5 refreshes.",            // added to Help
     settings: { html: (s, app) => "...rows...", bind: (s, app, save) => {} },  // the app's own Settings rows
     diag: () => "<h3>..</h3>",         // extra Diagnostics HTML
     onHello: (hello) => {}, onMessage: (m) => {},
     manualSnapshot: false,             // true: call chassis.ready() when the page is fully drawn
     art: "art/hero.webp",              // the app's picture: faint behind the glass, a banner atop the pop-out; Settings can turn it off
     rim: "halo",                       // Gleam's Halo rim on the version button (rimColors: "rainbow" for one spectrum);
                                        // success lands a comet and the digits roll on the first open after an update
     looks: { default: "sky", sky: "orion" },  // offers the Sky look (Inter, a sky gradient tinting the glass) beside the
   });                                         // app's own "Original"; Settings picks look and sky. Without it nothing changes.
                                               // The sky can also be one of the painted ones in chassis-art.js ("lapis", "ht_night").
   Tray pop-up apps (ChassisOptions.Popup): mark the title bar part data-chassis-drag, every part whose height makes up the
   window data-chassis-size, and a pin button data-chassis-pin. Chassis does the rest (size, pin, Esc, Settings, Help).
   chassis.post({ cmd }); chassis.busy(t); chassis.done(t, error); chassis.log(t); chassis.save(); chassis.app (the app settings bag)
   chassis.copy(text) puts plain text on the Windows clipboard through the host (no page clipboard permission needed)
   chassis.idle() drops the status line without calling it done (the user cancelled)
   See-through window (ChassisOptions.SeeThroughChoice): Chassis draws the title strip and its buttons, and sets
   body.chassis-framed and --chassis-bar so the app can leave room for it.
   chassis.refresh() draws the open pop-out tab again; chassis.tab is the open tab (null when closed)
*/
(function () {
  "use strict";
  const VERSION = "0.14.0";
  const SELF = document.currentScript && document.currentScript.src;   // chassis-art.js is loaded from beside this file
  const host = window.chrome && window.chrome.webview;
  const post = (m) => { if (host) host.postMessage(m); };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const logLines = [];
  const log = (t) => { logLines.push(new Date().toLocaleTimeString() + "  " + t); if (logLines.length > 120) logLines.shift(); };

  addEventListener("error", (e) => post({ cmd: "pageError", text: (e.message || "error") + " @ " + (e.filename || "").split("/").pop() + ":" + (e.lineno || 0) }));
  addEventListener("unhandledrejection", (e) => post({ cmd: "pageError", text: "unhandled promise: " + (e.reason && e.reason.message || e.reason) }));

  function blurWorks() {
    if (!(CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"))) return false;
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;left:-99px;width:1px;height:1px;backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe), ok = (cs.backdropFilter || cs.webkitBackdropFilter || "none") !== "none";
    probe.remove();
    return ok;
  }

  // the Sky look's eleven gradients, top to bottom: name, light or dark text, four stops
  const SKIES = {
    sunrise: ["Sunrise", "light", "FEE2CE FDD2C7 FCA3A4 E78DA5"], cloud: ["Cloud Line", "light", "B7E3FB ABE0FD B7CAFA E4C3EA"],
    cruising: ["Cruising", "light", "64C5FC 59BEFD 4B9EF4 3A86EB"], strato: ["Stratosphere", "light", "6F96F0 628DEC 626ACE 4854B7"],
    karman: ["Karman Line", "dark", "21569E 174A8D 123E82 0D306F"], orbit: ["Low Orbit", "dark", "1C458E 11387D 102C6B 0E235E"],
    pleiades: ["Pleiades", "dark", "443784 322B71 252266 1C195A"], orion: ["Orion Nebula", "dark", "5C3976 4E2F6A 2A1E5B 1D164D"],
    andromeda: ["Andromeda", "dark", "283167 19234F 0A1845 061242"], edge: ["Edge of Light", "dark", "0D1D46 051333 02102F 000829"],
    dusk: ["Dusk Field", "dark", "4A3E68 343252 1D2A26 0C130F"],
  };
  const gradient = (key) => { const c = SKIES[key][2].split(" "); return `linear-gradient(180deg,#${c[0]},#${c[1]} 33%,#${c[2]} 67%,#${c[3]})`; };

  function start(opts) {
    opts = opts || {};
    const st = { hello: null, settings: { glass: true, opacity: 0.62, blur: 22, closeToTray: true, art: true, app: {} }, forcedSolid: false, tab: "settings", diag: null };
    const art = typeof opts.art === "string" && opts.art ? opts.art : null;
    let badge = null, statusTimer = 0, snapped = false;

    // ---- DOM: haze, version button, panel, status line
    if (!document.querySelector(".chassis-haze")) {
      const h = document.createElement("div"); h.className = "chassis-haze"; h.setAttribute("aria-hidden", "true"); h.innerHTML = "<i></i><i></i><i></i>";
      document.body.prepend(h);
    }
    if (art) {
      // one CSS variable feeds the haze and the pop-out banner. Made absolute here: a relative url() in a custom property
      // resolves against the stylesheet that uses it (chassis/chassis.css), not the page. Characters that could end url("") are escaped.
      const artUrl = new URL(art, document.baseURI).href;
      document.documentElement.style.setProperty("--chassis-art", `url("${artUrl.replace(/["\\\s]/g, encodeURIComponent)}")`);
      const probe = new Image();
      probe.onerror = () => post({ cmd: "pageError", text: "app picture not found: " + art });
      probe.src = artUrl;
      document.body.classList.add("chassis-has-art");
      const pic = document.createElement("b"); pic.className = "chassis-art";
      document.querySelector(".chassis-haze").appendChild(pic);
    }
    let slot = typeof opts.slot === "string" ? document.querySelector(opts.slot) : opts.slot || document.querySelector("[data-chassis-version]");
    if (!slot) { slot = document.createElement("div"); slot.style.cssText = "position:fixed;top:14px;right:16px;z-index:45"; document.body.appendChild(slot); }
    slot.innerHTML = `<button id="chassisVersion" class="version-button gleam-version" type="button" data-preset="aurora" data-state="idle"
      aria-haspopup="dialog" aria-controls="chassisPanel" aria-expanded="false" title="Settings, dependencies, help and diagnostics">
      <span class="gleam-dot" aria-hidden="true"></span><span class="gleam-label" id="chassisVersionText">v…</span></button>`;
    const btn = document.getElementById("chassisVersion");

    const panel = document.createElement("aside");
    panel.className = "chassis-panel"; panel.id = "chassisPanel"; panel.hidden = true;
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "false"); panel.setAttribute("aria-labelledby", "chassisPanelTitle");
    if (art) panel.classList.add("chassis-has-banner");
    panel.innerHTML = `<div class="chassis-panel-head"><span class="chassis-title" id="chassisPanelTitle">App</span>
        <button class="chassis-x" id="chassisClose" type="button" aria-label="Close">&times;</button></div>
      <div class="chassis-tabs" role="tablist" id="chassisTabs"></div>
      <div class="chassis-body" id="chassisBody" role="tabpanel" tabindex="-1"></div>`;
    document.body.appendChild(panel);
    const status = document.createElement("div");
    status.className = "chassis-status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    status.innerHTML = "<i></i><span></span>";
    document.body.appendChild(status);
    const $b = () => document.getElementById("chassisBody");

    // ---- looks: the app's own styles ("original"), or the Sky look on top of them
    const looks = opts.looks || null;
    const lookNow = () => (st.settings.app.chassisLook || looks.default || "sky") === "sky" ? "sky" : "original";
    const known = (k) => !!(k && (SKIES[k] || (window.ChassisArt && ChassisArt.has(k))));
    // ?chassisSky=name (a --query on a snapshot) shows a sky without saving it
    const skyNow = () => [new URLSearchParams(location.search).get("chassisSky"), st.settings.app.chassisSky, looks.sky].find(known) || "orion";
    let paintTimer = 0, painted = "";
    function applyLook() {
      if (!looks) return;
      const root = document.documentElement, key = skyNow(), art = !SKIES[key], on = lookNow() === "sky";
      const mode = art ? ChassisArt.mode(key) : SKIES[key][1], stops = art ? ChassisArt.stops(key) : SKIES[key][2];
      if (on) { root.dataset.chassisLook = "sky"; root.dataset.chassisTheme = mode; }
      else { delete root.dataset.chassisLook; delete root.dataset.chassisTheme; }
      if (on && art) root.dataset.chassisPaint = key; else delete root.dataset.chassisPaint;
      stops.split(" ").forEach((h, i) => root.style.setProperty("--s" + i, [0, 2, 4].map((j) => parseInt(h.slice(j, j + 2), 16)).join(", ")));
      paintSky();
    }
    // a painted sky is drawn once per size onto a canvas behind everything
    function paintSky() {
      const key = document.documentElement.dataset.chassisPaint;
      if (!key || !window.ChassisArt || !innerWidth || !innerHeight) return;
      let canvas = document.querySelector("canvas.chassis-paint");
      if (!canvas) { canvas = document.createElement("canvas"); canvas.className = "chassis-paint"; canvas.setAttribute("aria-hidden", "true"); document.body.prepend(canvas); }
      const unit = Math.min(devicePixelRatio || 1, Math.sqrt(1800000 / (innerWidth * innerHeight)));
      const w = Math.round(innerWidth * unit), h = Math.round(innerHeight * unit), now = key + " " + w + "x" + h;
      if (now === painted) return;
      const from = performance.now();
      canvas.width = w; canvas.height = h;
      ChassisArt.paint(canvas, key, unit, true);
      painted = now;
      log("sky " + now + " painted in " + Math.round(performance.now() - from) + " ms");
    }
    const artLoaded = !looks ? Promise.resolve() : new Promise((ok) => {
      const tag = document.createElement("script");
      tag.src = new URL("chassis-art.js", SELF || new URL("chassis/chassis.js", document.baseURI)).href;
      tag.onload = () => {
        if (st.hello) { applyLook(); if (!panel.hidden && st.tab === "settings") render(); }
        addEventListener("resize", () => { clearTimeout(paintTimer); paintTimer = setTimeout(paintSky, 160); });
        ok();
      };
      tag.onerror = () => { post({ cmd: "pageError", text: "chassis-art.js not found: the painted skies are missing" }); ok(); };
      document.head.appendChild(tag);
    });
    // the picker: the ten plain skies, then the painted sets with small pictures of themselves
    const swatches = new Map();
    function swatch(key) {
      if (!swatches.has(key)) {
        const c = document.createElement("canvas"); c.width = 144; c.height = 88;
        ChassisArt.paint(c, key, 1, false);
        swatches.set(key, c);
      }
      return swatches.get(key);
    }
    function skyPicker() {
      const button = (k, name, style) => `<button type="button" data-chassis-sky="${k}" title="${name}" aria-label="${name}" aria-pressed="${k === skyNow()}"${style ? ` style="background:${style}"` : ""}></button>`;
      const group = (title, html, cls) => `<div class="chassis-skyset">${title}</div><div class="chassis-skies${cls || ""}" role="group" aria-label="${title} skies">${html}</div>`;
      const art = window.ChassisArt, key = skyNow();
      return group("Plain", Object.keys(SKIES).map((k) => button(k, SKIES[k][0], gradient(k))).join(""))
        + (art ? group("Textured", art.textured.map((e) => button(e.key, e.name)).join(""), " painted")
          + group("Halftone", art.halftone.map((e) => button(e.key, e.name)).join(""), " painted") : "")
        + `<div class="chassis-skyname">${esc(SKIES[key] ? SKIES[key][0] : art.name(key))}</div>`;
    }
    function native(on) { document.body.classList.toggle("chassis-native", !!on); }

    // ---- the see-through window's title strip (ChassisOptions.SeeThroughChoice)
    function frame(app, maximized) {
      let bar = document.querySelector(".chassis-bar");
      if (!bar) {
        bar = document.createElement("div"); bar.className = "chassis-bar";
        const cap = (id, name, glyph) => `<button type="button" data-cap="${id}" aria-label="${name}" title="${name}">${glyph}</button>`;
        bar.innerHTML = `<span class="chassis-bar-title">${esc(app)}</span>${cap("min", "Minimize", "\uE921")}${cap("max", "Maximize", "\uE922")}${cap("close", "Close", "\uE8BB")}`;
        bar.addEventListener("click", (e) => { const b = e.target.closest("[data-cap]"); if (b) post({ cmd: "chassis." + b.dataset.cap }); });
        document.body.appendChild(bar);
        document.body.classList.add("chassis-framed");
      }
      const max = bar.querySelector('[data-cap="max"]'), name = maximized ? "Restore" : "Maximize";
      max.textContent = maximized ? "\uE923" : "\uE922"; max.title = name; max.setAttribute("aria-label", name);
    }

    // ---- the see-through window's resize edge lies outside the page: tell the host what colour the page's background is
    let edgeSent = "", edgeCanvas = null, edgeWatch = null;
    function sendEdge() {
      edgeCanvas = edgeCanvas || Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
      edgeCanvas.clearRect(0, 0, 1, 1);
      edgeCanvas.fillStyle = "transparent";
      edgeCanvas.fillStyle = getComputedStyle(document.body).backgroundColor;
      edgeCanvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = edgeCanvas.getImageData(0, 0, 1, 1).data, key = [r, g, b, a].join();
      if (key === edgeSent) return;
      edgeSent = key;
      post({ cmd: "chassis.edge", r, g, b, a });
    }
    // theme, glass and opacity changes all show up as attribute changes on <html> or <body>
    function watchEdge() {
      if (!edgeWatch) {
        edgeWatch = new MutationObserver(() => setTimeout(sendEdge, 0));
        [document.documentElement, document.body].forEach((n) => edgeWatch.observe(n, { attributes: true }));
      }
      setTimeout(sendEdge, 0);
    }

    // ---- glass
    function applyGlass() {
      const s = st.settings, solid = !s.glass || st.forcedSolid;
      document.body.classList.toggle("chassis-solid", solid);
      document.body.classList.toggle("chassis-art-off", !s.art);
      const r = document.documentElement.style;
      r.setProperty("--alpha", s.opacity);
      r.setProperty("--blur", s.blur + "px");
    }
    function save() { post({ cmd: "settings", glass: st.settings.glass, opacity: st.settings.opacity, blur: st.settings.blur, closeToTray: st.settings.closeToTray, art: st.settings.art, seeThrough: st.settings.seeThrough, app: st.settings.app }); }

    // ---- tabs
    function tabs() {
      const t = [["settings", "Settings"], ["deps", "Dependencies"], ["help", "Help"], ["diag", "Diagnostics"]];
      if (st.hello && Array.isArray(st.hello.credentials)) t.push(["creds", "Credentials"]);
      return t;
    }
    function drawTabs() {
      document.getElementById("chassisTabs").innerHTML = tabs().map(([id, name]) =>
        `<button role="tab" type="button" data-tab="${id}" aria-selected="${id === st.tab}" tabindex="${id === st.tab ? 0 : -1}">${name}</button>`).join("");
    }
    document.getElementById("chassisTabs").addEventListener("click", (e) => { const t = e.target.dataset && e.target.dataset.tab; if (t) show(t); });
    document.getElementById("chassisTabs").addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const ids = tabs().map((x) => x[0]), i = ids.indexOf(st.tab);
      show(ids[(i + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length]);
      document.querySelector(`#chassisTabs [data-tab="${st.tab}"]`).focus();
    });
    function show(tab) { st.tab = tab; drawTabs(); render(); }
    function open(tab) {
      if (tab) st.tab = tab;
      panel.hidden = false; btn.setAttribute("aria-expanded", "true");
      requestAnimationFrame(() => panel.classList.add("open"));
      drawTabs(); render();
    }
    function close() {
      panel.classList.remove("open"); btn.setAttribute("aria-expanded", "false");
      setTimeout(() => { panel.hidden = true; }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260);
      btn.focus();
    }
    btn.addEventListener("click", () => (panel.hidden ? open() : close()));
    document.getElementById("chassisClose").addEventListener("click", close);
    addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (!panel.hidden) close();
      else if (st.hello && st.hello.popup) post({ cmd: "hide" });
    });

    // ---- tray pop-up (ChassisOptions.Popup)
    const pinned = () => !!st.settings.app.pinned;
    function drawPin() {
      document.querySelectorAll("[data-chassis-pin]").forEach((b) => {
        b.setAttribute("aria-pressed", pinned());
        b.setAttribute("aria-label", "Keep open");
        b.textContent = pinned() ? "\uE840" : "\uE718";
        b.title = pinned() ? "Pinned open. Click to unpin." : "Keep open";
      });
    }
    function setPinned(on) {
      st.settings.app.pinned = on; save(); drawPin();
      if (!panel.hidden && st.tab === "settings") render();
    }
    let popped = false;
    function setupPopup() {
      drawPin();
      if (popped) return;
      popped = true;
      document.body.classList.add("chassis-popup");
      document.querySelectorAll("[data-chassis-pin]").forEach((b) => b.addEventListener("click", () => setPinned(!pinned())));
      // the window is as tall as the marked parts together
      const parts = [...document.querySelectorAll("[data-chassis-size]")];
      if (!parts.length) return;
      let last = "";
      const size = () => {
        const h = parts.reduce((sum, p) => sum + p.offsetHeight, 2), open = !panel.hidden, key = h + "|" + open;
        if (key === last) return;
        last = key;
        post({ cmd: "chassis.size", h, panel: open });
      };
      const watch = new ResizeObserver(size);
      parts.forEach((p) => watch.observe(p));
      new MutationObserver(size).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
      size();
    }

    const seeSaved = () => typeof st.settings.seeThrough === "boolean" ? st.settings.seeThrough : !!(st.hello && st.hello.seeThroughSaved);

    function render() {
      const h = st.hello || {}, s = st.settings, body = $b(), app = h.app || "App";
      if (st.tab === "settings") {
        body.innerHTML = `
          ${st.forcedSolid ? `<div class="chassis-notice">${st.forcedReason}, so ${esc(app)} uses solid surfaces.</div>` : ""}
          ${looks ? `<h3>Look</h3>
          <div class="chassis-row"><label for="hgLook">Style<small>Original is this app's own look. Sky adds Inter and a background.</small></label><select id="hgLook" class="chassis-ghost">
            <option value="sky" ${lookNow() === "sky" ? "selected" : ""}>Sky</option><option value="original" ${lookNow() === "original" ? "selected" : ""}>Original</option></select></div>
          ${lookNow() === "sky" ? skyPicker() : ""}` : ""}
          <h3>Glass</h3>
          <div class="chassis-row"><label for="hgGlass">Glass surfaces<small>${h.desktopGlass ? "Windows blurs what is behind the window." : "Frosted surfaces over a soft glow."} Off gives solid surfaces.</small></label><input id="hgGlass" class="chassis-switch" type="checkbox" ${s.glass ? "checked" : ""} ${st.forcedSolid ? "disabled" : ""}></div>
          <div class="chassis-row"><label for="hgOp">Opacity<small id="hgOpV">${Math.round(s.opacity * 100)}%</small></label><input id="hgOp" type="range" min="0.25" max="0.95" step="0.01" value="${s.opacity}"></div>
          ${h.desktopGlass ? `<div class="chassis-row"><label for="hgBlOn">Blur<small>Windows sets how strong it is. Off leaves the window clear.</small></label><input id="hgBlOn" class="chassis-switch" type="checkbox" ${s.blur >= 0.5 ? "checked" : ""}></div>`
            : `<div class="chassis-row"><label for="hgBl">Blur<small id="hgBlV">${s.blur} px</small></label><input id="hgBl" type="range" min="0" max="40" step="1" value="${s.blur}"></div>`}
          ${art ? `<div class="chassis-row"><label for="hgArt">${esc(app)} picture<small>Shows ${esc(app)}'s picture faintly behind the glass and across the top of this panel.</small></label><input id="hgArt" class="chassis-switch" type="checkbox" ${s.art ? "checked" : ""}></div>` : ""}
          <div class="chassis-actions"><button id="hgReset" class="chassis-ghost small" type="button">Reset glass</button></div>
          ${h.popup ? `<h3>Pop-up</h3>
          <div class="chassis-row"><label for="hgPin">Keep open<small>Off: it closes when you click somewhere else.</small></label><input id="hgPin" class="chassis-switch" type="checkbox" ${pinned() ? "checked" : ""}></div>
          <div class="chassis-actions"><button id="hgPlace" class="chassis-ghost small" type="button">Move back above the clock</button></div>`
            : `<h3>Window</h3>
          ${h.seeThroughChoice ? `<div class="chassis-row"><label for="hgSee">See-through window<small>Your desktop shows, blurred, behind ${esc(app)}. Off uses the normal Windows title bar. Takes effect after a restart.</small></label><input id="hgSee" class="chassis-switch" type="checkbox" ${seeSaved() ? "checked" : ""}></div>
          ${seeSaved() !== !!h.seeThrough ? `<div class="chassis-actions"><button id="hgRestart" class="chassis-ghost small primary" type="button">Restart now</button></div>` : ""}` : ""}
          <div class="chassis-row"><label for="hgTray">Close to tray<small>The close button hides ${esc(app)} to its tray icon. Turn it off to make close quit. Tray menu &rarr; Exit always quits.</small></label><input id="hgTray" class="chassis-switch" type="checkbox" ${s.closeToTray ? "checked" : ""}></div>`}
          ${h.readout ? `<h3>Taskbar readout</h3>
          ${h.readout.problem ? `<div class="chassis-notice">It isn't showing: ${esc(h.readout.problem)}.</div>` : ""}
          <div class="chassis-row"><label for="hgRead">Show in the taskbar<small>Left of the notification area. Click it to open ${esc(app)}, right-click for the menu.</small></label><input id="hgRead" class="chassis-switch" type="checkbox" ${s.app.readout ? "checked" : ""}></div>
          ${s.app.readout ? h.readout.fields.map((f, i) => `<div class="chassis-row"><label for="hgRead${i}">${esc(f.name)}</label><input id="hgRead${i}" data-chassis-field="${esc(f.key)}" class="chassis-switch" type="checkbox" ${(s.app.readoutOff || []).includes(f.key) ? "" : "checked"}></div>`).join("") : ""}` : ""}
          ${opts.settings && opts.settings.html ? `<div id="hgApp">${opts.settings.html(s.app, h)}</div>` : ""}
          <h3>Data</h3>
          <div class="chassis-actions"><button id="hgFolder" class="chassis-ghost small" type="button">Open data folder</button></div>`;
        const g = document.getElementById.bind(document);
        g("hgGlass").onchange = (e) => { s.glass = e.target.checked; applyGlass(); save(); };
        g("hgOp").oninput = (e) => { s.opacity = +e.target.value; g("hgOpV").textContent = Math.round(s.opacity * 100) + "%"; applyGlass(); };
        g("hgOp").onchange = save;
        if (g("hgBl")) {
          g("hgBl").oninput = (e) => { s.blur = +e.target.value; g("hgBlV").textContent = s.blur + " px"; applyGlass(); };
          g("hgBl").onchange = save;
        }
        if (g("hgBlOn")) g("hgBlOn").onchange = (e) => { s.blur = e.target.checked ? 22 : 0; applyGlass(); save(); };
        if (g("hgLook")) g("hgLook").onchange = (e) => { s.app.chassisLook = e.target.value; applyLook(); save(); render(); g("hgLook").focus(); };
        body.querySelectorAll("[data-chassis-sky]").forEach((b) => {
          if (!SKIES[b.dataset.chassisSky]) b.appendChild(swatch(b.dataset.chassisSky));
          b.onclick = () => { s.app.chassisSky = b.dataset.chassisSky; applyLook(); save(); render(); body.querySelector(`[data-chassis-sky="${s.app.chassisSky}"]`).focus(); };
        });
        if (g("hgArt")) g("hgArt").onchange = (e) => { s.art = e.target.checked; applyGlass(); save(); };
        g("hgReset").onclick = () => { Object.assign(s, { glass: true, opacity: 0.62, blur: 22, art: true }); applyGlass(); save(); render(); };
        if (g("hgTray")) g("hgTray").onchange = (e) => { s.closeToTray = e.target.checked; save(); };
        if (g("hgSee")) g("hgSee").onchange = (e) => { s.seeThrough = e.target.checked; save(); render(); g("hgSee").focus(); };
        if (g("hgRestart")) g("hgRestart").onclick = () => post({ cmd: "chassis.restart" });
        if (g("hgPin")) g("hgPin").onchange = (e) => setPinned(e.target.checked);
        if (g("hgPlace")) g("hgPlace").onclick = () => post({ cmd: "chassis.resetPlace" });
        if (g("hgRead")) g("hgRead").onchange = (e) => { s.app.readout = e.target.checked; save(); render(); g("hgRead").focus(); };
        body.querySelectorAll("[data-chassis-field]").forEach((b) => {
          b.onchange = () => {
            const off = (s.app.readoutOff || []).filter((k) => k !== b.dataset.chassisField);
            if (!b.checked) off.push(b.dataset.chassisField);
            s.app.readoutOff = off; save();
          };
        });
        g("hgFolder").onclick = () => post({ cmd: "openDataFolder" });
        if (opts.settings && opts.settings.bind) opts.settings.bind(s.app, h, save);
      } else if (st.tab === "deps") {
        const deps = h.deps || [];
        const groups = [["runtime", "Runtime"], ["package", "Packages"], ["kit", "Our kits"], ["tool", "Tools"], ["model", "Models"],
          ["service", "Services"], ["file", "Files"], ["folder", "Folders"], ["variable", "Environment variables"], ["host", "Network"]];
        const known = new Set(groups.map((g) => g[0]));
        const other = deps.filter((d) => !known.has(d.kind));
        body.innerHTML = groups.map(([k, title]) => {
          const list = deps.filter((d) => d.kind === k);
          return list.length ? `<h3>${title}</h3>` + list.map(dep).join("") : "";
        }).join("") + (other.length ? "<h3>Other</h3>" + other.map(dep).join("") : "")
          + (Array.isArray(h.credentials) ? "" : `<h3>Credentials</h3><p>None: ${esc(app)} uses no sign-ins, API keys or tokens.</p>`);
      } else if (st.tab === "help") {
        const help = typeof opts.help === "function" ? opts.help(h) : opts.help || "";
        const windowHelp = h.seeThrough
          ? `This is the see-through window: drag it by the strip at the top, resize it from its edges, and use the buttons at the top right. ${s.closeToTray ? "Closing hides it to the tray; tray menu &rarr; Exit quits." : "Closing quits."} Settings &rarr; Window switches back to the normal Windows title bar.`
          : h.popup
          ? `Click the tray icon to open or close the pop-up. Esc or a click elsewhere closes it unless it is pinned open. Drag it by its title to move it. Tray menu &rarr; Exit quits. Starting ${esc(app)} again opens it.`
          : `The window is a normal Windows window: snap, resize and maximise work as usual. ${s.closeToTray ? "Closing hides it to the tray; tray menu &rarr; Exit quits." : "Closing quits."} Starting ${esc(app)} again brings this window back.`;
        body.innerHTML = help + `<h3>Keys</h3><p>${opts.keys ? esc(opts.keys) + " " : ""}Esc closes this panel${h.popup ? ", and pressed again the pop-up" : ""}. Arrow keys move between its tabs.</p>
          <h3>Window</h3><p>${windowHelp}</p>`
          + (h.readout ? `<h3>Taskbar readout</h3><p>Switch it on in Settings or the tray menu. It sits in the taskbar left of the notification area; click it to open ${esc(h.app || "App")}, right-click for the menu. Windows 10 only.</p>` : "");
      } else if (st.tab === "creds") {
        const list = h.credentials || [];
        body.innerHTML = `<h3>Credentials</h3><p>Where each one is kept and whether it is set. Values are never shown here.</p>`
          + list.map((c) => `<div class="chassis-dep"><b>${esc(c.name)}</b><span class="chassis-pill ${c.isSet ? "" : "missing"}">${c.isSet ? "set" : "not set"}</span><span class="where">${esc(c.where)}</span>${c.note ? `<span class="note">${esc(c.note)}</span>` : ""}</div>`).join("");
      } else {
        body.innerHTML = `<h3>Versions</h3><dl class="chassis-kv" id="hdVers"><dt>Loading</dt><dd>&hellip;</dd></dl>
          <h3>Paths</h3><dl class="chassis-kv">${Object.entries(h.paths || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
          ${opts.diag ? opts.diag(h) : ""}
          <div class="chassis-actions"><button id="hdCopy" class="chassis-ghost small" type="button">Copy diagnostics</button></div>
          <h3>Run log</h3><pre class="chassis-log" id="hdLog">Loading&hellip;</pre>`;
        post({ cmd: "diag" });
      }
    }
    function dep(d) {
      return `<div class="chassis-dep"><b>${esc(d.name)}</b><span class="kind">${esc(d.kind)}</span><span class="where">${esc(d.where)}</span>${d.note ? `<span class="note">${esc(d.note)}</span>` : ""}</div>`;
    }
    function renderDiag(m) {
      st.diag = m;
      if (st.tab !== "diag" || panel.hidden) return;
      const v = Object.assign({}, m.versions, { "Chassis page kit": "Chassis " + VERSION });
      document.getElementById("hdVers").innerHTML = Object.entries(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x || "—")}</dd>`).join("");
      const lines = (m.log || []).concat(["--- page ---"], logLines);
      document.getElementById("hdLog").textContent = lines.join("\n");
      const text = Object.entries(v).map(([k, x]) => k + ": " + (x || "-")).join("\n")
        + "\nProcess: " + JSON.stringify(m.process) + "\nGlass: " + JSON.stringify({ glass: st.settings.glass, opacity: st.settings.opacity, blur: st.settings.blur, solid: document.body.classList.contains("chassis-solid") })
        + "\n\n" + lines.join("\n");
      document.getElementById("hdCopy").onclick = () => { post({ cmd: "copy", text }); document.getElementById("hdCopy").textContent = "Copied"; };
    }

    // ---- status line and orb state
    function orb(state) { try { badge && badge.setState(state); } catch (e) { log("orb: " + e.message); } }
    function busy(text) {
      clearTimeout(statusTimer);
      status.className = "chassis-status show busy"; status.lastChild.textContent = text || "Working";
      orb("thinking");
    }
    function done(text, error) {
      clearTimeout(statusTimer);
      status.className = "chassis-status show " + (error ? "error" : "ok"); status.lastChild.textContent = text || (error ? "That didn't work" : "Done");
      orb(error ? "error" : "success");
      statusTimer = setTimeout(() => { status.classList.remove("show"); orb("idle"); }, error ? 6000 : 2600);
      log((error ? "error: " : "done: ") + text);
    }

    function idle() {
      clearTimeout(statusTimer);
      status.classList.remove("show");
      orb("idle");
    }

    function ready() {
      if (snapped || !st.hello || !st.hello.snapshot) return;
      snapped = true;
      artLoaded.then(() => setTimeout(() => post({ cmd: "snapshotReady" }), 700));
    }

    function setForced(m) {
      const noBlur = !blurWorks();
      st.forcedSolid = !!m.reducedTransparency || noBlur;
      st.forcedReason = m.highContrast ? "Windows is using a high-contrast theme" : m.reducedTransparency ? "Windows has transparency effects turned off" : "This system can't draw the blur";
    }

    // Halo apps roll the old digits into the new after an update. A hidden start counts as visible to the page until
    // Chassis hides the window, so wait for that first; announceVersion then waits for the window to be opened.
    function announce(version, startingHidden) {
      if (!badge || !badge.announceVersion) return;
      if (!startingHidden) { setTimeout(() => badge.announceVersion(version), 400); return; }
      const gone = () => {
        if (!document.hidden) return;
        document.removeEventListener("visibilitychange", gone);
        badge.announceVersion(version);
      };
      document.addEventListener("visibilitychange", gone);
      gone();
    }

    // ---- host messages
    if (host) host.addEventListener("message", (e) => {
      const m = e.data || {};
      switch (m.type) {
        case "chassis.hello":
          st.hello = m;
          st.settings = Object.assign({ art: true, app: {} }, m.settings || {});
          if (!st.settings.app) st.settings.app = {};
          setForced(m);
          applyLook();
          native(m.native);
          if (m.seeThrough) frame(m.app, m.maximized);
          applyGlass();
          edgeSent = "";
          if (m.seeThrough) watchEdge();
          if (m.popup) setupPopup();
          document.getElementById("chassisVersionText").textContent = "v" + m.version;
          document.getElementById("chassisPanelTitle").textContent = m.app + " v" + m.version;
          // a pinned preset, or (preset null or "auto") the orb seeded from hello.seed or the app name (Gleam 0.10.0+)
          const pinned = m.preset && m.preset !== "auto" ? m.preset : null;
          if (pinned) btn.dataset.preset = pinned; else delete btn.dataset.preset;
          document.title = document.title || m.app;
          try {
            if (!badge && window.GleamBadge) {
              badge = GleamBadge.attach(btn, { app: m.app, seed: m.seed || undefined, preset: pinned || "auto", rim: opts.rim, rimColors: opts.rimColors });
              if (opts.rim === "halo") announce(String(m.version), m.startingHidden);
            }
          } catch (err) { log("badge: " + err.message); }
          if (!window.GleamBadge) log("Gleam badge not loaded");
          try { opts.onHello && opts.onHello(m); } catch (err) { post({ cmd: "pageError", text: "onHello: " + err.message }); }
          if (m.panel) open(m.panel === "creds" && !Array.isArray(m.credentials) ? "deps" : m.panel);
          if (m.exec) post({ cmd: m.exec });
          if (!opts.manualSnapshot) ready();
          break;
        case "chassis.system":
          setForced(m); applyGlass(); if (!panel.hidden && st.tab === "settings") render();
          break;
        case "chassis.native": native(m.on); if (st.hello) st.hello.native = m.on; break;
        case "chassis.window": if (st.hello && st.hello.seeThrough) frame(st.hello.app, m.maximized); break;
        // the tray menu changed a setting: keep this page's copy in step, or its next save would undo it
        case "chassis.app": Object.assign(st.settings.app, m.app); if (!panel.hidden && st.tab === "settings") render(); break;
        case "chassis.readout":
          if (st.hello && st.hello.readout) st.hello.readout.problem = m.problem;
          if (!panel.hidden && st.tab === "settings") render();
          break;
        case "chassis.diag": renderDiag(m); break;
        case "chassis.busy": busy(m.text); break;
        case "chassis.done": done(m.text, m.error); break;
        default:
          try { opts.onMessage && opts.onMessage(m); } catch (err) { post({ cmd: "pageError", text: "onMessage: " + err.message }); }
      }
    });

    const api = {
      version: VERSION,
      post, busy, done, idle, log, ready, save, open, close, esc,
      /** Plain text onto the Windows clipboard through the host. */
      copy(text) { const t = String(text == null ? "" : text); if (!t) return false; post({ cmd: "copy", text: t }); return true; },
      /** Draws the open pop-out tab again (after the app's own data behind it changed). */
      refresh() { if (!panel.hidden) { drawTabs(); render(); } },
      get tab() { return panel.hidden ? null : st.tab; },
      get hello() { return st.hello; },
      /** The --query options (the page address's own, so they work in a plain browser too). */
      get query() { return new URLSearchParams(location.search); },
      get app() { return st.settings.app; },
      get settings() { return st.settings; },
      setOrb: orb,
    };
    // let the app finish wiring its own handlers before the host replies
    setTimeout(() => post({ cmd: "ready" }), 0);
    if (!host) log("no host: open this page inside the app");
    return api;
  }

  window.Chassis = { start, version: VERSION };
})();
