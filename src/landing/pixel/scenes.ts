import { bayer, clamp, hash, mix, noise, pal, put, ramp, Waves, type Pointer, type RGB, type Scene } from "./engine";

/* ------------------------------------------------------------------ */
/* Sunset over water: a sun, hills, and a sea you can ripple. The      */
/* boat floats on the wave field (buoyancy as a damped spring).         */
/* ------------------------------------------------------------------ */

export type SunsetPalette = { sky: RGB[]; sun: RGB; hill: RGB[]; boat: RGB };

export const sunsetOrange: SunsetPalette = {
  sky: pal("#2a0a12", "#5e1121", "#9c1f1c", "#d9480f", "#ff7a1a", "#ffb35c", "#ffe0a3"),
  sun: pal("#fff6d8")[0] ?? [255, 246, 216],
  hill: pal("#16050b", "#2e0a14", "#4a1219"),
  boat: pal("#12040a")[0] ?? [18, 4, 10],
};
export const sunsetSteel: SunsetPalette = {
  sky: pal("#0e0e0e", "#2b2b2b", "#555555", "#8c8c8c", "#c4c4c4", "#ece9e2"),
  sun: pal("#ffffff")[0] ?? [255, 255, 255],
  hill: pal("#050505", "#151515", "#262626"),
  boat: pal("#000000")[0] ?? [0, 0, 0],
};

export function sunsetScene(p: SunsetPalette = sunsetOrange): Scene {
  let w = 1;
  let h = 1;
  let horizon = 1;
  const sea = new Waves(0.986);
  const boat = { x: 0, y: 0, vy: 0 };
  let rainClock = 0;

  const sunR = () => Math.max(4, h * 0.17);
  const sunX = () => w * 0.5;
  const sunY = () => horizon - sunR() * 0.25;
  const skyT = (x: number, y: number) => {
    const base = 1 - y / horizon;
    const d = Math.hypot(x - sunX(), (y - sunY()) * 1.4);
    return clamp(0.15 + (1 - base) * 0.55 + Math.exp(-d / (h * 0.32)) * 0.45);
  };
  const hillTop = (x: number) => {
    const edge = clamp(Math.abs(x - w / 2) / (w * 0.42));
    return horizon - (noise(x * 0.045, 3) * 0.6 + 0.4) * h * 0.2 * edge * edge;
  };

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      horizon = Math.round(h * 0.56);
      sea.resize(w, h - horizon);
      boat.x = w * 0.3;
      boat.y = 0;
    },
    step(dt, _t, ptr: Pointer) {
      if (ptr.inside && ptr.y > horizon) {
        const speed = Math.hypot(ptr.vx, ptr.vy);
        if (speed > 0.5 || ptr.down) sea.poke(ptr.x, ptr.y - horizon, ptr.down ? 3 : Math.min(2.5, speed * 0.05), 1.5);
      }
      rainClock += dt;
      if (rainClock > 0.7) {
        rainClock = 0;
        sea.poke(Math.random() * w, 2 + Math.random() * (h - horizon - 4), 1.2, 1);
      }
      sea.step();
      // Boat: drifts right, and its height is a spring pulled toward the local wave.
      boat.x += dt * 1.6;
      if (boat.x > w + 8) boat.x = -8;
      const target = sea.at(boat.x, 3) * 1.5;
      boat.vy += (target - boat.y) * 30 * dt - boat.vy * 4 * dt;
      boat.y += boat.vy * dt;
    },
    tap(x, y) {
      if (y > horizon) sea.poke(x, y - horizon, 8, 2.5);
    },
    draw(buf, _w, _h, t) {
      const r = sunR();
      const sx = sunX();
      const sy = sunY();
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (y < horizon) {
            const top = hillTop(x);
            if (y >= top) {
              put(buf, i, ramp(p.hill, clamp((y - top) / (horizon - top + 1)) * 0.4 + 0.3 * (1 - clamp(Math.abs(x - w / 2) / w)), x, y));
              continue;
            }
            const dy = y - sy;
            const inSun = Math.hypot(x - sx, dy) < r;
            // The classic striped sun: thin gaps in its lower half.
            const gap = dy > 0 && Math.floor(dy) % Math.max(2, Math.round(5 - dy / 3)) === 0;
            if (inSun && !gap) put(buf, i, p.sun);
            else put(buf, i, ramp(p.sky, skyT(x, y), x, y));
            continue;
          }
          // Water: reflect the sky, bent by the wave slope.
          const wy = y - horizon;
          const k = wy / Math.max(1, h - horizon);
          const slope = sea.slope(x, wy);
          const dx = Math.round(slope * 3 + Math.sin(t * 1.3 + wy * 0.9) * (0.4 + k * 1.6));
          const rx = x + dx;
          const ry = Math.max(0, horizon - 1 - wy * 1.2);
          const sunCol = Math.abs(rx - sx) < r * (1.1 - k * 0.6) * (0.75 + 0.25 * Math.sin(wy * 1.7 + t * 2));
          const glint = sunCol && (wy + Math.floor(t * 4)) % 3 !== 0;
          if (glint) put(buf, i, mix(0.85 - k * 0.5, x, y) ? p.sun : (p.sky[p.sky.length - 2] ?? p.sun));
          else {
            const shine = clamp(sea.at(x, wy) * 0.6);
            put(buf, i, ramp(p.sky, clamp(skyT(rx, ry) * (0.78 - k * 0.35) + shine), x, y));
          }
        }
      // Boat silhouette.
      const bx = Math.round(boat.x);
      const by = horizon + 3 + Math.round(boat.y);
      for (let dy = -6; dy <= 1; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const hull = dy >= 0 && Math.abs(dx) <= 4 - dy;
          const sail = dy < 0 && dx >= 0 && dx <= Math.floor((dy + 7) * 0.6) && dy > -7;
          const mast = dx === 0 && dy < 0;
          const xx = bx + dx;
          const yy = by + dy;
          if ((hull || sail || mast) && xx >= 0 && xx < w && yy >= 0 && yy < h) put(buf, (yy * w + xx) * 4, p.boat);
        }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Night city: stars, a crescent moon, lit windows, a passing train.    */
/* Tap the sky for a shooting star (a particle under gravity).          */
/* ------------------------------------------------------------------ */

const nightSky = pal("#0a0620", "#160c3a", "#2a1563", "#47208a", "#7a2fa3", "#b24aa8", "#e27bb8");
const nightFar = pal("#2a1458", "#35196b");
const nightNear = pal("#0b061c", "#120a29");
const windowLit = pal("#ffd27a", "#ffb347");

export function nightScene(): Scene {
  let w = 1;
  let h = 1;
  let ground = 1;
  let blocks: { x0: number; x1: number; top: number; far: boolean }[] = [];
  const meteors: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  let clock = 0;

  const build = () => {
    blocks = [];
    for (const far of [true, false]) {
      let x = far ? -2 : 0;
      let n = far ? 11 : 37;
      while (x < w) {
        const bw = 4 + Math.floor(hash(n, 7) * (far ? 9 : 7));
        const top = Math.round(ground - h * ((far ? 0.25 : 0.12) + hash(n, 3) * (far ? 0.3 : 0.28)));
        blocks.push({ x0: x, x1: x + bw, top, far });
        x += bw + (far ? 0 : Math.floor(hash(n, 9) * 3));
        n++;
      }
    }
  };
  const blockAt = (x: number, far: boolean) => blocks.find((b) => b.far === far && x >= b.x0 && x < b.x1);

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      ground = Math.round(h * 0.82);
      build();
    },
    step(dt) {
      clock += dt;
      if (Math.random() < dt * 0.15) meteors.push({ x: w * (0.3 + Math.random() * 0.7), y: 2, vx: -26 - Math.random() * 10, vy: 8, life: 1.4 });
      for (const m of meteors) {
        m.vy += 14 * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.life -= dt;
      }
      for (let i = meteors.length - 1; i >= 0; i--) if ((meteors[i]?.life ?? 0) <= 0) meteors.splice(i, 1);
    },
    tap(x, y) {
      meteors.push({ x, y: Math.min(y, ground * 0.5), vx: -30, vy: 6, life: 1.6 });
    },
    draw(buf, _w, _h, t) {
      const moonX = w * 0.74;
      const moonY = h * 0.4;
      const moonR = Math.max(3, h * 0.085);
      const trainX = ((clock * 14) % (w + 70)) - 60;
      const bridgeY = ground;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // Train on the bridge.
          if (y >= bridgeY - 4 && y < bridgeY && x >= trainX && x < trainX + 56) {
            const lit = (x - Math.floor(trainX)) % 4 !== 0 && y === bridgeY - 3;
            put(buf, i, lit ? (windowLit[0] ?? [255, 210, 122]) : (nightNear[0] ?? [0, 0, 0]));
            continue;
          }
          if (y >= bridgeY) {
            const arch = y > bridgeY + 1 && Math.abs(((x + 6) % 18) - 9) < 6 - (y - bridgeY - 2) * 0.6;
            if (y === bridgeY || !arch) {
              put(buf, i, nightNear[1] ?? [0, 0, 0]);
              continue;
            }
            // Water under the bridge reflects the lit windows above it.
            const ry = 2 * bridgeY - y;
            const nb = blockAt(x, false);
            const refl = nb && ry >= nb.top && x % 3 === 1 && ry % 3 === 1 && hash(x, ry + Math.floor(t * 0.2) * 31) > 0.55;
            put(buf, i, refl && mix(0.5, x, y) ? (windowLit[1] ?? [255, 179, 71]) : ramp(nightSky, 0.1 + (y - bridgeY) / (h - bridgeY + 1) * 0.15, x, y));
            continue;
          }
          const near = blockAt(x, false);
          if (near && y >= near.top) {
            const win = x > near.x0 && x < near.x1 - 1 && (x - near.x0) % 3 === 1 && (y - near.top) % 3 === 1;
            const on = win && hash(x, y + Math.floor(t * 0.25 + hash(x, y) * 3) * 97) > 0.55;
            put(buf, i, on ? (windowLit[hash(x, y) > 0.7 ? 1 : 0] ?? [255, 210, 122]) : (nightNear[0] ?? [0, 0, 0]));
            continue;
          }
          const far = blockAt(x, true);
          if (far && y >= far.top) {
            put(buf, i, ramp(nightFar, (y - far.top) / (ground - far.top + 1), x, y));
            continue;
          }
          // Sky, moon, stars.
          const dm = Math.hypot(x - moonX, y - moonY);
          if (dm < moonR && Math.hypot(x - moonX - moonR * 0.45, y - moonY + moonR * 0.25) > moonR * 0.85) {
            put(buf, i, [255, 244, 214]);
            continue;
          }
          const sky = clamp(y / ground) * 0.9 + Math.exp(-dm / (h * 0.18)) * 0.15;
          const star = y < ground * 0.7 && hash(x, y) > 0.992 && Math.sin(t * 2 + hash(y, x) * 20) > -0.2;
          put(buf, i, star ? [255, 255, 240] : ramp(nightSky, sky, x, y));
        }
      for (const m of meteors)
        for (let k = 0; k < 9; k++) {
          const xx = Math.round(m.x - m.vx * k * 0.012);
          const yy = Math.round(m.y - m.vy * k * 0.012);
          if (xx >= 0 && xx < w && yy >= 0 && yy < ground && mix(clamp(m.life) * (1 - k / 9), xx, yy)) put(buf, (yy * w + xx) * 4, [255, 240, 220]);
        }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Koi pond: two fish steer by wander, seek and wall avoidance, their   */
/* bodies follow the head as a chain, and they leave wakes on the       */
/* wave field. Tap to drop food: they come for it.                      */
/* ------------------------------------------------------------------ */

const water = pal("#032724", "#06403a", "#0d5e55", "#177a6e", "#2e9d8d", "#5cc2ae", "#a5e3d2");
const pad = pal("#1b4d25", "#2f7434", "#5fa047");
const koiOrange = pal("#ff6600", "#ff8a2a");
const koiWhite = pal("#fff3e2");

type Koi = { x: number; y: number; vx: number; vy: number; wander: number; seg: { x: number; y: number }[]; seed: number };

export function koiScene(): Scene {
  let w = 1;
  let h = 1;
  const pond = new Waves(0.975);
  let fish: Koi[] = [];
  let food: { x: number; y: number; ttl: number } | null = null;
  let pads: { x: number; y: number; r: number }[] = [];

  const makeFish = (seed: number): Koi => {
    const x = w * (0.3 + 0.4 * hash(seed, 1));
    const y = h * (0.3 + 0.4 * hash(seed, 2));
    return { x, y, vx: 6, vy: 0, wander: hash(seed, 3) * 6.28, seg: Array.from({ length: 9 }, () => ({ x, y })), seed };
  };

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      pond.resize(w, h);
      fish = [makeFish(1), makeFish(2)];
      pads = [
        { x: w * 0.12, y: h * 0.22, r: Math.max(4, h * 0.1) },
        { x: w * 0.86, y: h * 0.72, r: Math.max(5, h * 0.13) },
        { x: w * 0.78, y: h * 0.16, r: Math.max(3, h * 0.07) },
      ];
    },
    step(dt, _t, ptr) {
      if (food) {
        food.ttl -= dt;
        if (food.ttl <= 0) food = null;
      }
      for (const f of fish) {
        // Steering: wander, plus seek the food, the finger or the cursor.
        f.wander += (Math.random() - 0.5) * 3 * dt;
        let ax = Math.cos(f.wander) * 8;
        let ay = Math.sin(f.wander) * 8;
        const goal = food ?? (ptr.inside ? { x: ptr.x, y: ptr.y } : null);
        if (goal) {
          const dx = goal.x - f.x;
          const dy = goal.y - f.y;
          const d = Math.hypot(dx, dy) || 1;
          const want = Math.min(22, d * 1.5);
          ax += (dx / d) * want - f.vx;
          ay += (dy / d) * want - f.vy;
        }
        // Stay in the pond.
        const m = 6;
        if (f.x < m) ax += 30;
        if (f.x > w - m) ax -= 30;
        if (f.y < m) ay += 30;
        if (f.y > h - m) ay -= 30;
        f.vx += ax * dt * 1.6;
        f.vy += ay * dt * 1.6;
        const sp = Math.hypot(f.vx, f.vy);
        const max = goal ? 24 : 12;
        if (sp > max) {
          f.vx = (f.vx / sp) * max;
          f.vy = (f.vy / sp) * max;
        }
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        // The body follows the head, one fixed-length link at a time.
        const first = f.seg[0];
        if (first) {
          first.x = f.x;
          first.y = f.y;
        }
        for (let i = 1; i < f.seg.length; i++) {
          const a = f.seg[i - 1];
          const b = f.seg[i];
          if (!a || !b) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy) || 1;
          const len = 1.6;
          if (d > len) {
            b.x = a.x - (dx / d) * len;
            b.y = a.y - (dy / d) * len;
          }
        }
        if (Math.random() < 0.5) pond.poke(f.x, f.y, Math.min(1.2, sp * 0.05), 1);
      }
      if (ptr.inside && Math.hypot(ptr.vx, ptr.vy) > 2) pond.poke(ptr.x, ptr.y, 0.8, 1);
      pond.step();
    },
    tap(x, y) {
      food = { x, y, ttl: 4 };
      pond.poke(x, y, 10, 2.5);
    },
    draw(buf, _w, _h, t) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const n = noise(x * 0.07 + t * 0.12, y * 0.07) * 0.55 + noise(x * 0.18 - t * 0.2, y * 0.18 + t * 0.1) * 0.35;
          const ripple = pond.slope(x, y) * 0.7 + pond.at(x, y) * 0.15;
          put(buf, i, ramp(water, clamp(n * 0.8 + ripple + 0.05), x, y));
        }
      for (const pd of pads)
        for (let y = Math.floor(pd.y - pd.r); y <= pd.y + pd.r; y++)
          for (let x = Math.floor(pd.x - pd.r); x <= pd.x + pd.r; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const dx = x - pd.x;
            const dy = y - pd.y;
            const d = Math.hypot(dx, dy);
            const notch = dx > 0 && Math.abs(dy) < dx * 0.35;
            if (d <= pd.r && !notch) put(buf, (y * w + x) * 4, ramp(pad, 1 - d / pd.r + 0.1, x, y));
          }
      for (const f of fish)
        f.seg.forEach((s, k) => {
          const rad = [2.4, 2.8, 2.8, 2.5, 2.1, 1.7, 1.3, 1, 1.4][k] ?? 1;
          for (let y = Math.floor(s.y - rad); y <= s.y + rad; y++)
            for (let x = Math.floor(s.x - rad); x <= s.x + rad; x++) {
              if (x < 0 || y < 0 || x >= w || y >= h) continue;
              const d = Math.hypot(x - s.x, y - s.y) / rad;
              if (d > 1 || (d > 0.75 && !mix(1.8 - d * 1.6, x, y))) continue;
              const white = hash(f.seed * 13 + k, Math.floor((x - s.x) / 2)) > 0.62;
              put(buf, (y * w + x) * 4, white ? (koiWhite[0] ?? [255, 243, 226]) : ramp(koiOrange, 1 - d, x, y));
            }
        });
      if (food && Math.floor(food.ttl * 6) % 2 === 0) {
        const fx = Math.round(food.x);
        const fy = Math.round(food.y);
        if (fx >= 0 && fy >= 0 && fx < w && fy < h) put(buf, (fy * w + fx) * 4, [255, 230, 160]);
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Field: drifting clouds, rolling hills, a tree, and grass blades as   */
/* damped springs pushed by gusts and by the pointer's motion.          */
/* ------------------------------------------------------------------ */

const fieldSky = pal("#1c57c4", "#2f74dc", "#5a9be8", "#94c3f2", "#d6ecff");
const cloud = pal("#e9f3ff", "#ffffff");
const hills = pal("#0f3d1c", "#1c5e27", "#2f8530", "#58ad3a", "#9ad25a", "#d4f08a");
const bark = pal("#3b2414");
const flowers = pal("#fff7e6", "#ffd23f", "#ff7aa8");

export function fieldScene(): Scene {
  let w = 1;
  let h = 1;
  let blades: { x: number; len: number; a: number; v: number; seed: number }[] = [];

  const hillY = (x: number) => h * 0.55 + Math.sin(x * 0.035 + 1) * h * 0.06 + noise(x * 0.05, 9) * h * 0.06;

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      blades = Array.from({ length: Math.round(w * 1.6) }, (_, i) => ({ x: (i / 1.6) % w, len: h * (0.08 + hash(i, 5) * 0.12), a: 0, v: 0, seed: i }));
    },
    step(dt, t, ptr) {
      const gust = Math.sin(t * 0.7) * 0.25 + Math.sin(t * 1.9) * 0.1;
      for (const b of blades) {
        let force = gust * 6 + (noise(b.x * 0.08 + t * 0.8, 2) - 0.5) * 4;
        if (ptr.inside) {
          const d = Math.abs(ptr.x - b.x);
          if (d < 14 && ptr.y > h * 0.6) force += clamp(ptr.vx * 0.03, -6, 6) * (1 - d / 14) * 6;
        }
        // Damped spring back to upright.
        b.v += (force - b.a * 40 - b.v * 5) * dt;
        b.a += b.v * dt;
        b.a = clamp(b.a, -1.2, 1.2);
      }
    },
    draw(buf, _w, _h, t) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const hy = hillY(x);
          if (y >= hy) {
            const shade = 1 - clamp((y - hy) / (h - hy + 1)) * 0.75 - noise(x * 0.2, y * 0.2) * 0.15;
            put(buf, i, ramp(hills, shade, x, y));
            continue;
          }
          const c = noise((x + t * 3) * 0.045, y * 0.11) * clamp(1.4 - y / (h * 0.45));
          if (c > 0.52) put(buf, i, ramp(cloud, (c - 0.52) * 4, x, y));
          else put(buf, i, ramp(fieldSky, y / hy, x, y));
        }
      // Tree on the hill.
      const tx = Math.round(w * 0.3);
      const ty = Math.round(hillY(tx));
      const cr = Math.max(4, h * 0.11);
      for (let y = ty - Math.round(cr * 2.2); y < ty; y++)
        for (let x = tx - Math.round(cr * 1.4); x <= tx + cr * 1.4; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const trunk = Math.abs(x - tx) <= 1 && y > ty - cr * 1.2;
          const crown = Math.hypot((x - tx) / 1.3, y - (ty - cr * 1.5)) < cr * (0.85 + noise(x * 0.4, y * 0.4) * 0.3);
          if (crown) put(buf, (y * w + x) * 4, ramp(hills, 0.1 + clamp((ty - cr * 1.5 - y) / cr) * 0.35, x, y));
          else if (trunk) put(buf, (y * w + x) * 4, bark[0] ?? [59, 36, 20]);
        }
      // Grass in front.
      for (const b of blades) {
        const base = h - 1;
        const steps = Math.ceil(b.len);
        for (let k = 0; k < steps; k++) {
          const f = k / steps;
          const x = Math.round(b.x + Math.sin(b.a) * f * f * b.len);
          const y = Math.round(base - k * Math.cos(b.a * 0.5));
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const tip = k === steps - 1 && hash(b.seed, 1) > 0.93;
          put(buf, (y * w + x) * 4, tip ? (flowers[Math.floor(hash(b.seed, 2) * 3)] ?? [255, 255, 255]) : ramp(hills, 0.2 + f * 0.7 + hash(b.seed, 4) * 0.1, x, y));
        }
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Rice: a falling-sand simulation. Grains fall, slide off slopes and   */
/* pile up in a steel katori. Press and hold (or drag) to pour.         */
/* ------------------------------------------------------------------ */

const riceBg = pal("#120d0a", "#1d1510", "#2a1f17", "#3a2b1f");
const steel = pal("#4a4744", "#7d7873", "#b3ada6", "#e2ddd6", "#fbf8f3");
const grains = pal("#f4ecdc", "#fffaf0", "#e6d9c0");

export function riceScene(opts: { onCount?: (n: number) => void; maxGrains?: number } = {}): Scene & { reset(): void; handful(): void } {
  let w = 1;
  let h = 1;
  let cell = new Uint8Array(1); // 0 empty, 1 grain, 2 steel
  let shade = new Uint8Array(1);
  let count = 0;
  let moved = true;
  let pouring = false;
  let auto = 2.5; // a short stream at the start, so it's obvious what to do
  let src = { x: 0, y: 0 };
  let reported = -1;
  const max = opts.maxGrains ?? 6000;

  const bowl = () => {
    cell.fill(0);
    shade.fill(0);
    count = 0;
    const cx = w / 2;
    const rx = Math.min(w * 0.3, h * 0.75);
    const ry = h * 0.36;
    const top = h - 3 - ry;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - top) / ry;
        const d = Math.hypot(dx, dy);
        const wall = dy >= 0 && d >= 1 && d < 1 + 2.2 / rx;
        const rim = y >= top - 1 && y <= top && Math.abs(Math.abs(x - cx) - rx) < 2.5;
        const floor = y >= h - 2;
        if (wall || rim || floor) cell[y * w + x] = 2;
      }
  };

  const spawn = (x: number, y: number, n: number) => {
    for (let k = 0; k < n && count < max; k++) {
      const xx = Math.round(x + (Math.random() - 0.5) * 3);
      const yy = Math.round(y + (Math.random() - 0.5) * 2);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = yy * w + xx;
      if (cell[i] === 0) {
        cell[i] = 1;
        shade[i] = Math.floor(Math.random() * 3);
        count++;
      }
    }
    moved = true;
  };

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      cell = new Uint8Array(w * h);
      shade = new Uint8Array(w * h);
      bowl();
      src = { x: w / 2, y: 2 };
    },
    step(dt, t, ptr) {
      pouring = ptr.inside && ptr.down;
      if (pouring) {
        src = { x: ptr.x, y: ptr.y };
        spawn(ptr.x, ptr.y, 6);
      } else if (auto > 0) {
        auto -= dt;
        spawn(w / 2 + Math.sin(t * 1.3) * w * 0.15, 2, 4);
      }
      moved = false;
      // Two sweeps per frame, bottom-up, alternating direction so piles stay even.
      for (let pass = 0; pass < 2; pass++) {
        const ltr = (Math.floor(t * 60) + pass) % 2 === 0;
        for (let y = h - 2; y >= 0; y--)
          for (let k = 0; k < w; k++) {
            const x = ltr ? k : w - 1 - k;
            const i = y * w + x;
            if (cell[i] !== 1) continue;
            const below = i + w;
            let to = -1;
            if (cell[below] === 0) to = below;
            else {
              const dir = Math.random() < 0.5 ? -1 : 1;
              for (const d of [dir, -dir]) {
                const nx = x + d;
                if (nx < 0 || nx >= w) continue;
                if (cell[below + d] === 0 && cell[i + d] === 0) {
                  to = below + d;
                  break;
                }
              }
            }
            if (to >= 0) {
              cell[to] = 1;
              shade[to] = shade[i] ?? 0;
              cell[i] = 0;
              moved = true;
            }
          }
      }
      if (count !== reported && Math.floor(t * 4) !== Math.floor((t - dt) * 4)) {
        reported = count;
        opts.onCount?.(count);
      }
    },
    tap(x, y) {
      spawn(x, y, 40);
    },
    handful() {
      spawn(w / 2 + (Math.random() - 0.5) * w * 0.2, 3, 60);
    },
    reset() {
      bowl();
      auto = 0;
      reported = 0;
      opts.onCount?.(0);
    },
    busy: () => moved || pouring || auto > 0,
    idle: () => !moved && !pouring && auto <= 0,
    draw(buf, _w, _h) {
      const cx = w / 2;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const c = cell[i];
          if (c === 1) put(buf, i * 4, grains[shade[i] ?? 0] ?? [255, 255, 255]);
          else if (c === 2) put(buf, i * 4, ramp(steel, clamp(0.85 - Math.abs(x - cx) / w - (y / h) * 0.35 + (x < cx ? 0.12 : -0.05)), x, y));
          else {
            const glow = Math.exp(-Math.hypot(x - src.x, (y - src.y) * 0.6) / (h * 0.5)) * 0.4;
            put(buf, i * 4, ramp(riceBg, clamp(0.55 - y / h * 0.4 + glow + (bayer(x, y) - 0.5) * 0.05), x, y));
          }
        }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Band: a still, dithered colour field for card headers. A soft light  */
/* follows the pointer while it's over the card.                        */
/* ------------------------------------------------------------------ */

export const bands = {
  orange: pal("#3a0d0a", "#8a1e12", "#d9480f", "#ff7a1a", "#ffc070", "#fff0cf"),
  purple: pal("#0e0726", "#2a1563", "#5a2496", "#9b3fb0", "#e27bb8", "#ffd6ea"),
  teal: pal("#02231f", "#0b4f47", "#177a6e", "#3fae9a", "#9ee0cd", "#effff8"),
  green: pal("#0d2e14", "#1f5e27", "#3f9a34", "#8acb4a", "#d9f28c", "#fbffe6"),
  haldi: pal("#2e1a02", "#7a4a00", "#c98a00", "#f5b400", "#ffe07a", "#fff8dc"),
  mirchi: pal("#2a0506", "#6e0f12", "#b3221c", "#e0352b", "#ff8a6e", "#ffe2d6"),
} as const;

export function bandScene(p: readonly RGB[], seed = 1): Scene {
  let w = 1;
  let h = 1;
  let light = { x: -99, y: -99, on: false };
  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
    },
    step(_dt, _t, ptr) {
      light = { x: ptr.x, y: ptr.y, on: ptr.inside };
    },
    idle: () => !light.on,
    draw(buf) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const glow = light.on ? Math.exp(-Math.hypot(x - light.x, (y - light.y) * 1.3) / (h * 0.6)) * 0.35 : 0;
          const t = (x / w) * 0.45 + (1 - y / h) * 0.35 + (noise(x * 0.09 + seed * 17, y * 0.09) - 0.5) * 0.4 + glow;
          put(buf, (y * w + x) * 4, ramp(p, clamp(t), x, y));
        }
    },
  };
}
