/* Chassis painted skies: 20 textured gradients and 10 flowing halftones for the Sky look. chassis.js loads this file only for
   apps that offer the Sky look. Copied into wwwroot\chassis by Chassis\tools\install.py; do not edit the copy.
   Everything is drawn here, from colours and a seed: no pictures, nothing from the network, the same picture every time.
   Palettes and pattern ideas: "20 textured gradients" (@oiharshit) and the halftone set (@himanshubuildss). */
(function () {
  "use strict";

  // key: name, text on it ("dark" = light text), pattern, colours (top to bottom; halftones: paper, then light to deep)
  const TEXTURED = {
    lapis: ["Lapis", "dark", "stipple", "060f2e 11256e 2b4db8 7ea2ec"],
    cobalt: ["Cobalt Glass", "dark", "led", "030a24 05297f 1f6bff b8daff"],
    indigo: ["Indigo Dye", "dark", "riso", "f1ede2 ff6b9b 2b3fa0 161b45"],
    amethyst: ["Amethyst", "dark", "mosaic", "150a2a 412079 8a5fd5 e8ddff"],
    opal: ["Opal", "light", "guilloche", "e9f0ff d3e1fe f4d8ef fff0d3"],
    rosequartz: ["Rose Quartz", "light", "grain", "fbeff1 f4c6d1 dd93ac 9d5676"],
    coral: ["Coral", "dark", "rings", "2b0a13 a52f52 ff6f6f ffd5c5"],
    carnelian: ["Carnelian", "dark", "dots", "240703 7e220d d9561e ffb377"],
    terracotta: ["Terracotta", "dark", "truchet", "3e160c 9c4126 de8259 f6d2ba"],
    sandstone: ["Sandstone", "dark", "strata", "4e2511 a85a29 e3a366 f6dfc0"],
    saffron: ["Saffron", "light", "bayer", "fff2cd fec93d f3850a a93b06"],
    ochre: ["Ochre", "dark", "engraving", "f4e2b0 d3a23c 8a5914 352005"],
    citrine: ["Citrine", "dark", "ascii", "1e1800 7b5e00 e8b800 fef4af"],
    jade: ["Jade", "dark", "plus", "04231d 0e6650 4fb88f ddf3e7"],
    malachite: ["Malachite", "dark", "agate", "062c21 0e5c44 1f9467 a0ddbb"],
    verdigris: ["Verdigris", "light", "crosshatch", "ddf0ea 7fc9b8 2e8f86 0e3437"],
    tourmaline: ["Tourmaline", "dark", "crt", "0e3a2b 2a8a5a f0a2b8 c7426f"],
    moonstone: ["Moonstone", "light", "lines", "f3f4f9 bcc7dd 6f7c9e 252a3d"],
    basalt: ["Basalt", "dark", "diffusion", "a7a5b2 5a5866 2a292f 0a0a0c"],
    obsidian: ["Obsidian", "dark", "fluted", "050507 17171f 34354a 8c8ab1"],
  };
  const HALFTONE = {
    ht_sun: ["Halftone Sun", "light", "flow", "fff4e0 ffe9c4 ffd23f ef6f26 a32d0c"],
    ht_ember: ["Ember Halftone", "dark", "flow", "120806 1a0b07 b8481c ff9b3d ffe1bb"],
    ht_tide: ["Halftone Tide", "light", "flow", "f3ece0 efe2cc d99a86 e2452f 1a2440"],
    ht_riso: ["Riso Halftone", "light", "flow", "f6f1e7 ffc4d6 ffb800 7d74e6 3a5bff"],
    ht_cyan: ["Halftone Cyan", "light", "flow", "ffffff eef6ff 8fcdef 00a3d9 0b3d91"],
    ht_night: ["Night Halftone", "dark", "flow", "08090c 0f1218 1f3fff 47c6ff d9fbff"],
    ht_sage: ["Sage Halftone", "light", "flow", "eef0e6 e3e7d6 a8c79a 5c8a6b 2f4a3a"],
    ht_forest: ["Halftone Forest", "light", "flow", "eef3e4 dfe9d0 b8e04b 2f7a44 16341f"],
    ht_mono: ["Halftone Mono", "light", "flow", "f7f5f1 ece9e3 9a9a9a 3d3d3d 111111"],
    ht_dot: ["Dot Screen", "light", "flow", "f3efe6 e8e2d4 3a3a3a 2b2b2b 1a1a1a"],
  };
  const ALL = Object.assign({}, TEXTURED, HALFTONE);

  // ---- colour
  const rgb = (h) => [0, 2, 4].map((j) => parseInt(h.slice(j, j + 2), 16));
  const hex = (c) => c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  // a ramp through colours, as a table so a pixel loop only indexes it
  function ramp(colors) {
    const out = [];
    for (let i = 0; i < 512; i++) {
      const p = (i / 511) * (colors.length - 1), k = Math.min(Math.floor(p), colors.length - 2);
      out.push(mix(colors[k], colors[k + 1], p - k));
    }
    return (t) => out[t <= 0 ? 0 : t >= 1 ? 511 : (t * 511) | 0];
  }

  // ---- noise (seeded, so a picture never changes between runs)
  const hash = (x, y) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  const fbm = (x, y) => noise(x, y) * 0.57 + noise(x * 2.03 + 17, y * 2.03 + 5) * 0.29 + noise(x * 4.11 + 3, y * 4.11 + 31) * 0.14;
  // slow-changing fields are worked out on a coarse grid and interpolated
  function field(w, h, step, fn) {
    const cols = Math.ceil(w / step) + 2, rows = Math.ceil(h / step) + 2, v = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) v[j * cols + i] = fn(i * step, j * step);
    return (x, y) => {
      const gx = x / step, gy = y / step, i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * cols + i;
      const top = v[k] + (v[k + 1] - v[k]) * fx, bot = v[k + cols] + (v[k + cols + 1] - v[k + cols]) * fx;
      return top + (bot - top) * fy;
    };
  }
  const frac = (v) => v - Math.floor(v);
  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  // coverage of a dot in a rotated screen: 1 inside, 0 outside, soft over about a pixel
  function screen(u, v, cell, cos, sin, amount, soft) {
    const a = (u * cos + v * sin) / cell, b = (v * cos - u * sin) / cell;
    const d = Math.hypot(frac(a) - 0.5, frac(b) - 0.5), r = Math.sqrt(clamp(amount)) * 0.68;
    return clamp((r - d) / soft + 0.5);
  }
  const C45 = Math.SQRT1_2;

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const GLYPHS = [ // 5x5, from sparse to full: . : - + * #
    [0, 0, 0, 0, 4], [0, 4, 0, 4, 0], [0, 0, 14, 0, 0], [0, 4, 14, 4, 0], [0, 21, 14, 21, 0], [10, 31, 10, 31, 10]];

  // each pattern returns pixel(u, v, t, s) -> [r, g, b]; u, v are CSS pixels, t = 0 top .. 1 bottom, s = 0..1 across
  const PATTERNS = {
    stipple(c, W, H) {
      const g = ramp(c), cloud = field(W, H, 6, (u, v) => fbm(u / 150, v / 120)), fleck = rgb("d9cc96");
      return (u, v, t) => {
        const n = cloud(u, v), base = g(t + (n - 0.5) * 0.28);
        return hash(u / 1.6, v / 1.6) > 0.996 - Math.max(0, n - 0.45) * 0.09 ? mix(base, fleck, 0.35 + hash(u, v) * 0.5) : base;
      };
    },
    led(c) {
      const g = ramp(c), dark = c[0];
      return (u, v, t) => {
        const cell = 9, d = Math.hypot(frac(u / cell) - 0.5, frac(v / cell) - 0.5) * cell, r = 0.5 + t * 3.1;
        return mix(mix(dark, c[1], t * 0.5), g(0.18 + t * 0.82), clamp(r - d + 0.5));
      };
    },
    riso() {
      const g = ramp(["f1ede2", "c993b4", "5a3170", "36428f", "4a4c90"].map(rgb)), pink = rgb("ff6b9b"), blue = rgb("2b3fa0");
      return (u, v, t) => {
        let col = g(t);
        const a = screen(u, v, 4.2, 0.966, 0.259, 0.34 * (1 - Math.abs(t - 0.22) * 1.8), 0.22);
        if (a > 0) col = mix(col, pink, a * 0.75);
        const b = screen(u + 3, v + 2, 4.2, 0.259, 0.966, 0.1 + t * 0.2, 0.22);
        return b > 0 ? mix(col, blue, b * 0.55) : col;
      };
    },
    mosaic(c) {
      const g = ramp(c);
      return (u, v, t, s, H) => {
        const cx = Math.floor(u / 13), cy = Math.floor(v / 13);
        return g((cy * 13 + 6) / H + (hash(cx, cy) - 0.5) * 0.17);
      };
    },
    guilloche(c) {
      const g = ramp(c), ink = rgb("7b86c4");
      return (u, v, t) => {
        const a = frac((v + 7 * Math.sin(u / 29 + 2.6 * Math.sin(v / 97))) / 8), b = frac((v - 9 * Math.sin(u / 41 + 1.9 * Math.sin(v / 63))) / 11);
        const line = Math.max(clamp(1 - Math.abs(a - 0.5) * 11), clamp(1 - Math.abs(b - 0.5) * 15));
        return mix(g(t), ink, line * 0.2);
      };
    },
    grain(c, W, H) {
      const g = ramp(c), soft = field(W, H, 8, (u, v) => fbm(u / 190, v / 160));
      return (u, v, t) => {
        const base = g(t + (soft(u, v) - 0.5) * 0.12), n = (hash(u * 1.3, v * 1.3) - 0.5) * 26;
        return [base[0] + n, base[1] + n, base[2] + n];
      };
    },
    rings(c, W, H) {
      const g = ramp(c);
      return (u, v, t) => {
        const r = Math.hypot(u + W * 0.35, v + H * 0.2), line = clamp((Math.abs(frac(r / 5) - 0.5) - 0.5 + 0.28) * 5 + 0.5);
        return mix(g(t), g(t - 0.3), line * 0.75);
      };
    },
    dots(c) {
      const g = ramp(c);
      return (u, v, t) => mix(g(t * 0.93), g(t + 0.28), screen(u, v, 5.5, C45, C45, 0.04 + t * 0.3, 0.2) * 0.8);
    },
    truchet(c) {
      const g = ramp(c);
      return (u, v, t) => {
        const cell = 17, cx = Math.floor(u / cell), cy = Math.floor(v / cell);
        let x = frac(u / cell), y = frac(v / cell);
        if (hash(cx, cy) > 0.5) x = 1 - x;
        const d = Math.min(Math.abs(Math.hypot(x, y) - 0.5), Math.abs(Math.hypot(1 - x, 1 - y) - 0.5)) * cell;
        return mix(g(t), g(Math.min(1, t + 0.45)), clamp(2.1 - d) * 0.5);
      };
    },
    strata(c, W, H) {
      const g = ramp(c), bend = field(W, H, 3, (u, v) => v + 46 * fbm(u / 170, v / 210) + 5 * noise(u / 22, v / 40)), ink = c[0];
      return (u, v, t) => {
        const n = bend(u, v) / 31, band = hash(Math.floor(n), 7) - 0.5, d = Math.abs(frac(n) - 0.5);
        return mix(g(t + band * 0.05), ink, clamp((d - 0.475) * 40) * 0.34);
      };
    },
    bayer(c) {
      const levels = ramp(c), steps = 9;
      return (u, v, t) => {
        const x = (u / 3) | 0, y = (v / 3) | 0, p = t * steps, k = Math.floor(p);
        return levels((k + (p - k > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 ? 1 : 0)) / steps);
      };
    },
    engraving(c, W, H) {
      const g = ramp(c), wob = field(W, H, 4, (u, v) => 9 * fbm(u / 90, v / 70) + 4 * Math.sin(u / 64 + v / 190));
      return (u, v, t) => {
        const d = Math.abs(frac((v + wob(u, v)) / 4.4) - 0.5), thick = 0.1 + t * 0.2;
        return mix(g(t * 0.9), g(Math.min(1, t + 0.42)), clamp((thick - d) * 4.4 + 0.5) * 0.7);
      };
    },
    ascii(c, W, H) {
      const base = ramp(["0d0a00", "2a2100", "4a3a00", "6e6538"].map(rgb)), ink = ramp([c[1], c[2], c[3]]);
      const cloud = field(W, H, 7, (u, v) => fbm(u / 120, v / 90));
      return (u, v, t) => {
        const cx = Math.floor(u / 7), cy = Math.floor(v / 8), amount = clamp(t * 1.15 + (cloud(cx * 7, cy * 8) - 0.5) * 0.9 - 0.12);
        const x = Math.floor(u - cx * 7) - 1, y = Math.floor(v - cy * 8) - 1;
        if (amount < 0.08 || x < 0 || x > 4 || y < 0 || y > 4) return base(t);
        const glyph = GLYPHS[Math.min(5, (amount * 6 + hash(cx, cy) - 0.5) | 0)] || GLYPHS[0];
        return glyph[y] & (16 >> x) ? mix(base(t), ink(amount), 0.62) : base(t);
      };
    },
    plus(c) {
      const g = ramp([c[0], c[1], rgb("3f7a62"), rgb("8ba89c")]), ink = rgb("63c9a0");
      return (u, v, t) => {
        const x = frac(u / 8) * 8 - 4, y = frac(v / 8) * 8 - 4;
        const on = (Math.abs(x) < 0.6 && Math.abs(y) < 2.4) || (Math.abs(y) < 0.6 && Math.abs(x) < 2.4);
        return on ? mix(g(t), t < 0.7 ? ink : rgb("ddf3e7"), 0.3 + t * 0.35) : g(t);
      };
    },
    agate(c, W, H) {
      const g = ramp(c), flow = field(W, H, 3, (u, v) => v / 33 + 3.4 * fbm(u / 130, v / 100) + 0.55 * noise(u / 17, v / 26)), ink = c[0];
      return (u, v, t) => {
        const n = flow(u, v), edge = clamp((frac(n) - 0.88) * 14);
        return mix(g(t + (hash(Math.floor(n), 3) - 0.5) * 0.07), ink, edge * 0.5);
      };
    },
    crosshatch(c) {
      const g = ramp(c);
      return (u, v, t) => {
        const a = clamp(1.4 - Math.abs(frac((u + v) / 6) - 0.5) * 6), b = clamp(1.4 - Math.abs(frac((u - v) / 6) - 0.5) * 6) * clamp((t - 0.38) * 5);
        const e = clamp(1.2 - Math.abs(frac(v / 5) - 0.5) * 5) * clamp((t - 0.65) * 5);
        return mix(g(t), g(t + 0.35 - clamp((t - 0.45) * 3.5) * 0.65), Math.max(a, b, e) * 0.42);
      };
    },
    crt() {
      const g = ramp([[0, "0e3a2b"], [1, "2a8a5a"], [2, "b8869a"], [3, "c7426f"]].map((p) => rgb(p[1])));
      return (u, v, t) => {
        const base = g(t), dim = (v % 3) < 1 ? 0.7 : 1.04, sub = Math.floor(u) % 3;
        return [base[0] * dim * (sub === 0 ? 1.18 : 0.9), base[1] * dim * (sub === 1 ? 1.14 : 0.92), base[2] * dim * (sub === 2 ? 1.18 : 0.9)];
      };
    },
    lines(c) {
      const g = ramp(c);
      return (u, v, t) => {
        const d = Math.abs(frac((v + 1.6 * Math.sin(u / 47 + v / 130)) / 5) - 0.5), thick = 0.12 + 0.14 * Math.abs(Math.sin(t * 5.3));
        return mix(g(t), g(t + 0.3 - clamp((t - 0.55) * 3.5) * 0.65), clamp((thick - d) * 5 + 0.5) * 0.6);
      };
    },
    diffusion(c, W, H) {
      // Floyd-Steinberg on a 2px grid between the dark and the light stop
      const cols = Math.ceil(W / 2) + 1, rows = Math.ceil(H / 2) + 1, v2 = new Float32Array(cols * rows), bit = new Uint8Array(cols * rows);
      const cloud = field(W, H, 6, (u, v) => fbm(u / 130, v / 110));
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
        v2[y * cols + x] = clamp(1.05 - (y / rows) * 1.2 + (cloud(Math.min(W, x * 2), Math.min(H, y * 2)) - 0.5) * 0.75);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const k = y * cols + x, on = v2[k] >= 0.5 ? 1 : 0, err = (v2[k] - on) / 16;
        bit[k] = on;
        if (x + 1 < cols) v2[k + 1] += err * 7;
        if (y + 1 < rows) { if (x > 0) v2[k + cols - 1] += err * 3; v2[k + cols] += err * 5; if (x + 1 < cols) v2[k + cols + 1] += err; }
      }
      return (u, v, t) => (bit[((v / 2) | 0) * cols + ((u / 2) | 0)] ? mix(c[0], c[2], t * 0.55) : mix(c[2], c[3], 0.4 + t * 0.6));
    },
    fluted(c, W, H) {
      const g = ramp(c), light = rgb("bcb6ea");
      const glow = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
      return (u, v, t) => {
        const f = frac(u / 13), bent = u + (f - 0.5) * 34, s = bent / W;
        const a = glow(s, t, 0.68, 0.24, 0.2, 0.15) + 0.55 * glow(s, t, 0.18, 0.62, 0.24, 0.17);
        const col = mix(g(t), light, clamp(a) * 0.85), shade = 0.8 + 0.28 * Math.sin(f * Math.PI);
        return [col[0] * shade, col[1] * shade, col[2] * shade];
      };
    },
    flow(c, W, H, key) {
      // above 1 leans a halftone toward its light inks
      const lean = { ht_sun: 2.1, ht_tide: 1.9, ht_cyan: 1.2, ht_sage: 1.3, ht_forest: 1.2 }[key] || 1;
      const paper = c[0], g = ramp(c.slice(1)), seed = Object.keys(HALFTONE).indexOf(key) * 13.7;
      const flow = field(W, H, 4, (u, v) => {
        const x = u / 330 + seed, y = v / 300 + seed;
        const wx = fbm(x + 3.1, y + 1.7), wy = fbm(x + 8.3, y + 2.8);
        return Math.pow(clamp((fbm(x + wx * 2.4, y + wy * 2.4) - 0.5) * 1.8 + 0.5), lean);
      });
      const cell = key === "ht_dot" ? 6 : 4.6;
      return (u, v, t) => {
        const f = flow(u, v), under = g(f), dot = screen(u, v, cell, C45, C45, 0.08 + 0.5 * frac(f * 2.2), 0.22);
        const col = mix(under, g(f + 0.3), dot * 0.85);
        // fades into the paper at the very top and bottom
        const edge = clamp(Math.min(t / 0.16, (1 - t) / 0.14));
        return mix(paper, col, edge * edge * (3 - 2 * edge));
      };
    },
  };

  // Text sits straight on the sky in places: rows too bright for light text are deepened and rows too dark for dark
  // text are lifted. A gamma on each channel does it, so pale cream turns a rich amber rather than grey; rows that
  // already read are left alone.
  function veil(data, w, h, mode) {
    const dark = mode === "dark", limit = dark ? 0.17 : 0.4;
    const over = (c) => (dark ? lum(c) > limit : lum(c) < limit);
    const power = (c, g) => c.map((v) => 255 * Math.pow(v / 255, g));
    const need = new Float32Array(h), scale = new Float32Array(h);   // the gamma, then (dark only) what is left over
    for (let y = 0; y < h; y++) {
      const mean = [0, 0, 0]; let n = 0;
      for (let x = 0; x < w; x += 7) { const k = (y * w + x) * 4; mean[0] += data[k]; mean[1] += data[k + 1]; mean[2] += data[k + 2]; n++; }
      for (let i = 0; i < 3; i++) mean[i] /= n;
      let g = 1;
      while (over(power(mean, g)) && (dark ? g < 2.4 : g > 0.35)) g *= dark ? 1.06 : 0.95;
      // past that gamma a pale colour turns neon, so the rest is plain darkening
      let k = 1;
      const eased = power(mean, g);
      while (dark && k > 0.4 && over(eased.map((v) => v * k))) k *= 0.96;
      need[y] = Math.log(g); scale[y] = k;
    }
    const reach = Math.max(1, Math.round(h / 24)), before = new Float64Array(h + 1), kept = new Float64Array(h + 1);
    for (let y = 0; y < h; y++) { before[y + 1] = before[y] + need[y]; kept[y + 1] = kept[y] + scale[y]; }
    const table = new Uint8Array(256);
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - reach), b = Math.min(h, y + reach + 1), g = Math.exp((before[b] - before[a]) / (b - a)), k = (kept[b] - kept[a]) / (b - a);
      if (Math.abs(g - 1) < 0.01 && k > 0.99) continue;
      for (let v = 0; v < 256; v++) table[v] = Math.round(255 * k * Math.pow(v / 255, g));
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = table[data[i]]; data[i + 1] = table[data[i + 1]]; data[i + 2] = table[data[i + 2]];
      }
    }
  }

  /** Draws a sky over the whole canvas. unit = canvas pixels per pattern pixel. readable = ease it for text. */
  function paint(canvas, key, unit, readable) {
    const [, mode, pattern, list] = ALL[key], colors = list.split(" ").map(rgb);
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return;
    const W = w / unit, H = h / unit, g = canvas.getContext("2d"), img = g.createImageData(w, h), data = img.data;
    const pixel = PATTERNS[pattern](colors, W, H, key);
    for (let y = 0, i = 0; y < h; y++) {
      const v = (y + 0.5) / unit, t = (y + 0.5) / h;
      for (let x = 0; x < w; x++, i += 4) {
        const u = (x + 0.5) / unit, c = pixel(u, v, t, u / W, H);
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
      }
    }
    if (readable) veil(data, w, h, mode);
    g.putImageData(img, 0, 0);
  }

  /** The four plain stops behind a painted sky, for panels, cards and apps that draw from --s0..--s3: the sky's own
      colours, darkened (or lightened) until the theme's text reads on them. */
  function stops(key) {
    const [, mode, pattern, list] = ALL[key];
    let c = list.split(" ").map(rgb);
    if (pattern === "flow") c = c.slice(1);
    const dark = mode === "dark";
    c = c.slice().sort((a, b) => (dark ? lum(b) - lum(a) : lum(a) - lum(b))); // the strongest colour first (top)
    return c.slice(0, 4).map((col) => {
      let out = col;
      for (let n = 0; n < 40 && (dark ? lum(out) > 0.06 : lum(out) < 0.55); n++) out = mix(out, dark ? [0, 0, 0] : [255, 255, 255], 0.08);
      return hex(out);
    }).join(" ");
  }

  const entries = (set) => Object.keys(set).map((k) => ({ key: k, name: set[k][0], mode: set[k][1], pattern: set[k][2] }));
  window.ChassisArt = { textured: entries(TEXTURED), halftone: entries(HALFTONE), has: (k) => Object.prototype.hasOwnProperty.call(ALL, k),
    mode: (k) => ALL[k][1], name: (k) => ALL[k][0], paint, stops };
})();
