import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * A moonlit engraving for the sign-in page. Mountain ranges are drawn once
 * per size as an etcher would: thousands of fine strokes running down the
 * fall lines, bright where the moon catches a face, sparse in shadow. Then
 * each frame only the living parts move: the ranges drift in parallax, stars
 * twinkle, mist slides between ranges, birds cross, a night train runs past,
 * and on a far hill Mummy's window glows, smoke rises, and her call goes out.
 */

const INK = "#0E0B09";
const PAPER = [243, 233, 218] as const;
const ORANGE = "#FF6600";

/* ---------- Noise ---------- */

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function valueNoise(seed: number) {
  const r = rng(seed);
  const table = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = table[((i % 512) + 512) % 512] ?? 0;
    const b = table[(((i + 1) % 512) + 512) % 512] ?? 0;
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  };
}

/** Sharp ridges: folded fractal noise, 0..1. */
function ridged(seed: number) {
  const octaves = [valueNoise(seed), valueNoise(seed + 11), valueNoise(seed + 23), valueNoise(seed + 37), valueNoise(seed + 51)];
  return (x: number) => {
    let sum = 0;
    let amp = 0.55;
    let freq = 1;
    let norm = 0;
    for (const n of octaves) {
      const v = 1 - Math.abs(n(x * freq));
      sum += v * v * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  };
}

/* ---------- Static layers ---------- */

type Layer = {
  canvas: HTMLCanvasElement;
  /** How much it moves with the camera: far ranges barely, near ones more. */
  depth: number;
  /** Extra width on each side, for panning. */
  margin: number;
  ridgeAt: (x: number) => number;
  /** Fully etched; until then it isn't drawn. */
  ready: boolean;
};

type LayerSpec = { base: number; amp: number; freq: number; seed: number; depth: number; light: number; spacing: number; trees?: number; house?: boolean };

function strokeColor(a: number): string {
  return `rgba(${PAPER[0]},${PAPER[1]},${PAPER[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function drawPine(g: CanvasRenderingContext2D, x: number, y: number, h: number, r: () => number) {
  g.strokeStyle = strokeColor(0.75);
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - h);
  g.stroke();
  const tiers = Math.max(5, Math.round(h / 5));
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers;
    const ty = y - h * 0.12 - k * h * 0.86;
    const w = (1 - k) * h * 0.32 + 1.5;
    for (let s = -1; s <= 1; s += 2) {
      const n = Math.max(2, Math.round(w / 2.2));
      for (let j = 0; j < n; j++) {
        const len = (w * (j + 1)) / n;
        g.strokeStyle = strokeColor(s < 0 ? 0.85 : 0.38 + r() * 0.2);
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(x, ty - j * 0.6);
        g.lineTo(x + s * len, ty + len * 0.45 + r() * 1.5);
        g.stroke();
      }
    }
  }
}

function buildLayer(spec: LayerSpec, w: number, h: number, dpr: number, narrow: boolean): { layer: Layer; job: Generator<void> } {
  const margin = Math.round(w * 0.06 * (0.4 + spec.depth));
  const cw = w + margin * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d");
  const noise = ridged(spec.seed);
  const detail = ridged(spec.seed + 101);
  // Sample once, normalise to the full height range, then sharpen into peaks.
  const n = Math.ceil(cw) + 2;
  const raw = new Float32Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const u = (i / cw) * spec.freq + spec.seed * 0.37;
    const v = noise(u) ** 2.2 + detail(u * 4.3) * 0.12;
    raw[i] = v;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const heights = raw.map((v) => ((v - lo) / (hi - lo || 1)) ** 1.35);
  const ridgeAt = (x: number) => {
    const i = Math.max(0, Math.min(n - 2, x));
    const i0 = Math.floor(i);
    const f = i - i0;
    const hv = (heights[i0] ?? 0) * (1 - f) + (heights[i0 + 1] ?? 0) * f;
    return h * (spec.base - spec.amp * hv);
  };
  const layer: Layer = { canvas, depth: spec.depth, margin, ridgeAt, ready: false };
  // The etching is drawn a slice at a time (see the frame loop), so it never blocks the page.
  function* paint(): Generator<void> {
  if (!g) return;
  g.scale(dpr, dpr);
  const r = rng(spec.seed * 977);

  // The silhouette hides the ranges behind it.
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= cw; x += 2) g.lineTo(x, ridgeAt(x));
  g.lineTo(cw, h);
  g.closePath();
  g.fillStyle = INK;
  g.fill();
  g.save();
  g.clip();

  // Etched faces: many short strokes laid parallel to the slope above them (wider slope
  // further down, so valleys follow the big shapes). Faces that fall toward the moon,
  // up and to the right, are bright and dense; the far sides stay dark.
  const slopeAt = (x: number, below: number) => {
    const span = 4 + below * 0.45;
    return (ridgeAt(x + span) - ridgeAt(x - span)) / (2 * span);
  };
  const area = cw * h * spec.amp * 1.6;
  const count = Math.round(area / (narrow ? 34 : 22));
  for (let i = 0; i < count; i++) {
    const x = r() * cw;
    const top = ridgeAt(x);
    const below = (r() ** 1.6) * (h - top);
    const y = top + below;
    const sl = slopeAt(x, below);
    const facing = Math.max(-1, Math.min(1, sl * 1.8));
    const lit = facing > 0 ? 0.3 + 0.7 * facing ** 0.55 : 0.08 + 0.2 * (1 + facing);
    const fade = Math.exp(-below / ((h - top) * 0.55 + 1));
    const a = spec.light * lit * (0.35 + 0.65 * fade) * (0.7 + r() * 0.45);
    if (i % 600 === 599) yield;
    if (a < 0.06) continue;
    // Direction: along the slope, always heading downhill.
    const dir = Math.abs(sl) < 0.25 ? (r() < 0.5 ? -0.25 : 0.25) : sl;
    const len = 4 + r() * (8 + lit * 18);
    const ux = Math.sign(dir) / Math.hypot(1, dir);
    const uy = Math.abs(dir) / Math.hypot(1, dir);
    g.strokeStyle = strokeColor(a);
    g.lineWidth = 0.45 + a * 0.75;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + ux * len * 0.5 + (r() - 0.5) * 1.5, y + uy * len * 0.5, x + ux * len, y + uy * len + len * 0.15);
    g.stroke();
  }
  g.restore();
  // A bright crest line.
  g.beginPath();
  for (let x = 0; x <= cw; x += 2) (x === 0 ? g.moveTo.bind(g) : g.lineTo.bind(g))(x, ridgeAt(x));
  g.strokeStyle = strokeColor(spec.light * 0.95);
  g.lineWidth = 1.1;
  g.stroke();

  if (spec.trees) {
    for (let i = 0; i < spec.trees; i++) {
      const x = r() * cw;
      drawPine(g, x, ridgeAt(x) + 6 + r() * 8, 14 + r() * (narrow ? 22 : 38), r);
    }
  }
  if (spec.house) {
    // Mummy's house on a far hill (its window and smoke are drawn live).
    const hx = cw * 0.24;
    const hy = ridgeAt(hx);
    g.fillStyle = INK;
    g.fillRect(hx - 9, hy - 12, 18, 13);
    g.strokeStyle = strokeColor(0.8);
    g.lineWidth = 0.8;
    g.strokeRect(hx - 9, hy - 12, 18, 13);
    g.beginPath();
    g.moveTo(hx - 12, hy - 11);
    g.lineTo(hx, hy - 21);
    g.lineTo(hx + 12, hy - 11);
    g.closePath();
    g.fillStyle = INK;
    g.fill();
    g.stroke();
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.moveTo(hx - 10 + k * 2, hy - 11 - k * 1.6);
      g.lineTo(hx + 10 - k * 2, hy - 11 - k * 1.6);
      g.strokeStyle = strokeColor(0.35);
      g.stroke();
    }
    g.strokeStyle = strokeColor(0.8);
    g.strokeRect(hx + 4, hy - 20, 3, 6);
  }
  layer.ready = true;
  }
  return { layer, job: paint() };
}

/* ---------- The living parts ---------- */

type World = {
  jobs: Generator<void>[];
  w: number;
  h: number;
  layers: Layer[];
  stars: { x: number; y: number; r: number; p: number }[];
  moon: HTMLCanvasElement;
  houseLayer: number;
  trackY: number;
};

function buildMoon(dpr: number, r: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = Math.round(r * 2 * dpr + 4);
  const g = c.getContext("2d");
  if (!g) return c;
  g.scale(dpr, dpr);
  const cx = r + 1;
  g.beginPath();
  g.arc(cx, cx, r, 0, Math.PI * 2);
  g.fillStyle = "rgba(243,233,218,0.92)";
  g.fill();
  // Engraved moon: concentric fine lines, darker toward the lower left.
  for (let i = 0; i < r; i += 1.6) {
    g.beginPath();
    g.arc(cx, cx, r - i, 0, Math.PI * 2);
    g.strokeStyle = `rgba(120,104,86,${(0.04 + (i / r) * 0.22).toFixed(3)})`;
    g.lineWidth = 0.7;
    g.stroke();
  }
  const rr = rng(7);
  for (let i = 0; i < 9; i++) {
    const a = rr() * Math.PI * 2;
    const d = rr() * r * 0.6;
    g.beginPath();
    g.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, 2 + rr() * r * 0.14, 0, Math.PI * 2);
    g.strokeStyle = strokeColor(0.25);
    g.stroke();
  }
  return c;
}

function buildWorld(w: number, h: number, dpr: number): World {
  const narrow = w < 700;
  // Leave the sky free for the words: more on phones.
  const sky = narrow ? 0.3 : 0.6;
  const at = (k: number) => sky + (1 - sky) * k;
  /** Phones are tall and narrow: gentler peaks. */
  const tall = narrow ? 0.62 : 1;
  const specs: LayerSpec[] = [
    { base: at(0.3), amp: 0.3 * (1 - sky) * 2.2 * tall, freq: 1.7, seed: 3, depth: 0.12, light: 0.62, spacing: 3.2 },
    { base: at(0.44), amp: 0.24 * (1 - sky) * 2.2 * tall, freq: 2.3, seed: 9, depth: 0.24, light: 0.62, spacing: 2.8, house: true },
    { base: at(0.6), amp: 0.2 * (1 - sky) * 2.2 * tall, freq: 2.9, seed: 17, depth: 0.42, light: 0.78, spacing: 2.5 },
    { base: at(0.78), amp: 0.12 * (1 - sky) * 2.2 * tall, freq: 3.6, seed: 29, depth: 0.68, light: 0.9, spacing: 2.3, trees: narrow ? 6 : 12 },
    { base: at(0.93), amp: 0.04 * (1 - sky) * 2.2 * tall, freq: 5, seed: 41, depth: 1, light: 1, spacing: 2.2, trees: narrow ? 4 : 9 },
  ];
  const built = specs.map((s) => buildLayer(s, w, h, dpr, narrow));
  const layers = built.map((b) => b.layer);
  const jobs = built.map((b) => b.job);
  const r = rng(99);
  const stars = Array.from({ length: Math.round((w * h * sky) / 2600) }, () => ({ x: r() * w, y: r() * h * sky * 0.95, r: 0.4 + r() * 1.1, p: r() * 10 }));
  return { jobs, w, h, layers, stars, moon: buildMoon(dpr, Math.max(26, Math.min(48, w * 0.03))), houseLayer: 1, trackY: h * at(0.86) };
}

function draw(g: CanvasRenderingContext2D, world: World, t: number, px: number, py: number, dpr: number, mode: "all" | "static" | "dynamic" = "all", drift = true) {
  const stat = mode !== "dynamic";
  const dyn = mode !== "static";
  const { w, h } = world;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (stat) {
  // Sky
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, INK);
  sky.addColorStop(0.6, "#100C0A");
  sky.addColorStop(1, INK);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  }
  if (dyn) for (const s of world.stars) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.3 + s.p * 3));
    g.fillStyle = strokeColor(tw * 0.8);
    g.fillRect(s.x + px * 2, s.y + py * 2, s.r, s.r);
  }
  // Moon and its halo, upper right.
  if (stat) {
  const mr = world.moon.width / dpr / 2;
  const mx = w * (w < 700 ? 0.82 : 0.8) + px * 4;
  const my = h * (w < 700 ? 0.1 : 0.14) + Math.sin(t * 0.05) * 4;
  const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 5);
  halo.addColorStop(0, "rgba(243,233,218,0.22)");
  halo.addColorStop(1, "rgba(243,233,218,0)");
  g.fillStyle = halo;
  g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
  g.drawImage(world.moon, mx - mr, my - mr, mr * 2, mr * 2);

  }
  // Birds, a loose V crossing now and then.
  const bt = (t % 26) / 26;
  if (dyn && bt < 0.6) {
    const bx = -60 + (bt / 0.6) * (w + 120);
    const by = h * 0.22 + Math.sin(t * 0.4) * 12;
    for (let i = 0; i < 5; i++) {
      const ox = bx - Math.abs(i - 2) * 16;
      const oy = by + (i - 2) * 9;
      const flap = Math.sin(t * 8 + i) * 3;
      g.strokeStyle = strokeColor(0.7);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(ox - 6, oy - flap);
      g.quadraticCurveTo(ox - 2, oy - 2, ox, oy);
      g.quadraticCurveTo(ox + 2, oy - 2, ox + 6, oy - flap);
      g.stroke();
    }
  }

  // Ranges, back to front, with mist between them.
  const pan = drift ? Math.sin(t * 0.045) * 0.9 : 0;
  world.layers.forEach((L, i) => {
    const off = -L.margin + (pan + px) * L.margin * 0.9;
    if (stat && L.ready) g.drawImage(L.canvas, off, py * 6 * L.depth, L.canvas.width / dpr, h);
    if (dyn && i === world.houseLayer) {
      const hx = (L.canvas.width / dpr) * 0.24 + off;
      const hy = L.ridgeAt((L.canvas.width / dpr) * 0.24) + py * 6 * L.depth;
      // Her window, warm and flickering a little.
      g.fillStyle = ORANGE;
      g.globalAlpha = 0.85 + Math.sin(t * 7) * 0.08;
      g.fillRect(hx - 4, hy - 8, 6, 5);
      g.globalAlpha = 1;
      const glow = g.createRadialGradient(hx - 1, hy - 6, 1, hx - 1, hy - 6, 26);
      glow.addColorStop(0, "rgba(255,102,0,0.35)");
      glow.addColorStop(1, "rgba(255,102,0,0)");
      g.fillStyle = glow;
      g.fillRect(hx - 30, hy - 32, 60, 52);
      // Chimney smoke.
      for (let k = 0; k < 6; k++) {
        const ph = (t * 0.18 + k / 6) % 1;
        g.beginPath();
        g.arc(hx + 6 + Math.sin(ph * 6 + t) * 4 + ph * 18, hy - 22 - ph * 46, 2 + ph * 6, 0, Math.PI * 2);
        g.strokeStyle = strokeColor((1 - ph) * 0.45);
        g.lineWidth = 0.8;
        g.stroke();
      }
      // Her call going out: rings from the window, every few seconds.
      const cp = (t % 5.5) / 5.5;
      for (let k = 0; k < 3; k++) {
        const p = cp - k * 0.12;
        if (p <= 0 || p >= 1) continue;
        g.beginPath();
        g.arc(hx - 1, hy - 6, 8 + p * 90, -Math.PI * 0.95, -Math.PI * 0.05);
        g.strokeStyle = `rgba(255,102,0,${((1 - p) * 0.55).toFixed(3)})`;
        g.lineWidth = 1.2;
        g.stroke();
      }
    }
    if (dyn && i < world.layers.length - 1) {
      // Mist: faint drifting dashes along the range's foot.
      const next = world.layers[i + 1];
      const y0 = next ? next.ridgeAt(w / 2 + next.margin) : h;
      for (let k = 0; k < 18; k++) {
        const x = ((k * 97 + t * (6 + i * 4)) % (w + 120)) - 60;
        const y = y0 - 10 - ((k * 37) % 30);
        g.strokeStyle = strokeColor(0.08 + (k % 3) * 0.03);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 30 + (k % 5) * 12, y);
        g.stroke();
      }
    }
    if (dyn && i === world.layers.length - 2) {
      // The night train, running along the valley: lit windows, a long tail of smoke.
      const L2 = world.layers[world.layers.length - 1];
      const cars = 7;
      const carW = Math.max(26, w * 0.028);
      const total = cars * (carW + 3);
      const tx = w + 40 - (((t * 38) % (w + total + 200)) + 0);
      const ty = world.trackY + py * 6 * (L2?.depth ?? 1) * 0.8;
      g.strokeStyle = strokeColor(0.35);
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(0, ty + 5);
      g.lineTo(w, ty + 5);
      g.stroke();
      for (let c = 0; c < cars; c++) {
        const x = tx + c * (carW + 3);
        if (x > w + 10 || x + carW < -10) continue;
        g.fillStyle = INK;
        g.fillRect(x, ty - 11, carW, 14);
        g.strokeStyle = strokeColor(0.75);
        g.strokeRect(x, ty - 11, carW, 14);
        for (let k = 0; k < 4; k++) {
          g.beginPath();
          g.moveTo(x + 1, ty - 9 + k * 3.5);
          g.lineTo(x + carW - 1, ty - 9 + k * 3.5);
          g.strokeStyle = strokeColor(0.18);
          g.stroke();
        }
        if (c > 0) {
          for (let wdw = 0; wdw < 3; wdw++) {
            g.fillStyle = (c + wdw) % 4 === 0 ? "rgba(243,233,218,0.85)" : "rgba(255,138,46,0.9)";
            g.fillRect(x + 4 + wdw * ((carW - 8) / 3), ty - 8, (carW - 8) / 3 - 3, 4);
          }
        } else {
          // Engine lamp.
          const lamp = g.createRadialGradient(x - 2, ty - 4, 1, x - 2, ty - 4, 30);
          lamp.addColorStop(0, "rgba(255,220,170,0.7)");
          lamp.addColorStop(1, "rgba(255,220,170,0)");
          g.fillStyle = lamp;
          g.fillRect(x - 34, ty - 34, 64, 60);
          for (let k = 0; k < 8; k++) {
            const ph = k / 8;
            g.beginPath();
            g.arc(x + 6 + ph * 70, ty - 18 - ph * 22 - Math.sin(t * 2 + k) * 2, 2 + ph * 7, 0, Math.PI * 2);
            g.strokeStyle = strokeColor((1 - ph) * 0.4);
            g.lineWidth = 0.8;
            g.stroke();
          }
        }
      }
    }
  });

  // Fade the top of the ranges into the sky, and a soft vignette.
  if (!stat) return;
  const vig = g.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.8);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
}

/** Runs etching slices for up to `budget` ms. Returns true when everything is etched. */
function work(world: World, budget: number): boolean {
  const end = performance.now() + budget;
  while (world.jobs.length > 0 && performance.now() < end) {
    const job = world.jobs[0];
    if (!job || job.next().done) world.jobs.shift();
  }
  return world.jobs.length === 0;
}

export function Engraving({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    let world: World | null = null;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let t = 18;
    let drawn = 0;
    let timer = 0;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    // Parallax only for a mouse on a wide screen; elsewhere the etched ranges are baked into one
    // still image and only the small living parts are drawn each frame.
    const parallax = window.matchMedia("(pointer: fine)").matches && window.innerWidth >= 900;
    let base: HTMLCanvasElement | null = null;
    const startAt = performance.now() + 600;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      world = buildWorld(w, h, dpr);
      base = null;
      draw(g, world, t, 0, 0, dpr);
      if (reduce) {
        // No animation: etch in slices, then show one still frame.
        const built = world;
        const step = () => {
          if (world !== built) return;
          const done = work(built, 12);
          draw(g, built, t, 0, 0, dpr);
          if (!done) timer = window.setTimeout(step, 16);
        };
        timer = window.setTimeout(step, 16);
      }
    };
    const loop = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      t += dt;
      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 2);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 2);
      // Etch after the first paint, a few milliseconds a frame.
      if (world && now > startAt && world.jobs.length > 0 && work(world, 6) && !parallax) {
        const b = document.createElement("canvas");
        b.width = canvas.width;
        b.height = canvas.height;
        const bg = b.getContext("2d");
        if (bg) {
          draw(bg, world, t, 0, 0, dpr, "static", false);
          base = b;
        }
      }
      if (world && now - drawn > 32) {
        drawn = now;
        if (base) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.drawImage(base, 0, 0);
          draw(g, world, t, 0, 0, dpr, "dynamic", false);
        } else draw(g, world, t, parallax ? pointer.x : 0, parallax ? pointer.y : 0, dpr, "all", parallax);
      }
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 0.6;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 0.6;
    };
    const onVis = () => {
      if (!document.hidden && !raf && !reduce) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    if (!reduce) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("visibilitychange", onVis);
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reduce]);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
