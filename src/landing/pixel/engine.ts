/**
 * A tiny pixel-art engine: scenes draw into a low-resolution RGBA buffer, and
 * colours come from small palettes with ordered (Bayer) dithering, which gives
 * the grainy, printed look. The canvas is scaled up with crisp pixels.
 */
export type RGB = readonly [number, number, number];

export function hex(h: string): RGB {
  return [Number.parseInt(h.slice(1, 3), 16), Number.parseInt(h.slice(3, 5), 16), Number.parseInt(h.slice(5, 7), 16)];
}
export const pal = (...cs: string[]): RGB[] => cs.map(hex);

// 8x8 Bayer matrix, as thresholds in (0, 1).
const B8 = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map((v) => (v + 0.5) / 64);

export function bayer(x: number, y: number): number {
  return B8[((y & 7) << 3) | (x & 7)] ?? 0.5;
}

const BLACK: RGB = [0, 0, 0];

/** Picks a palette colour for t in [0, 1], dithering between neighbours. */
export function ramp(p: readonly RGB[], t: number, x: number, y: number): RGB {
  const n = p.length - 1;
  const v = Math.min(n, Math.max(0, t * n));
  const i = Math.floor(v);
  const f = v - i;
  return (f > bayer(x, y) ? p[Math.min(n, i + 1)] : p[i]) ?? BLACK;
}

/** True with probability a, dithered (for soft edges between two colours). */
export function mix(a: number, x: number, y: number): boolean {
  return a > bayer(x, y);
}

export function hash(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Value noise in [0, 1]. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

export type Pointer = { x: number; y: number; vx: number; vy: number; inside: boolean; down: boolean };

export type Scene = {
  resize(w: number, h: number): void;
  step(dt: number, t: number, p: Pointer): void;
  draw(buf: Uint8ClampedArray, w: number, h: number, t: number): void;
  /** A tap or click at a cell. */
  tap?(x: number, y: number): void;
  /** True while something is still moving because of the person (keeps drawing under reduced motion). */
  busy?(): boolean;
  /** True when nothing would change if we skipped frames. */
  idle?(): boolean;
};

export function put(buf: Uint8ClampedArray, i: number, c: RGB) {
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
  buf[i + 3] = 255;
}

/**
 * A damped 2D wave equation on a grid: the physics behind every ripple.
 * Each cell is pulled toward its neighbours' average and loses a little energy.
 */
export class Waves {
  w = 1;
  h = 1;
  cur = new Float32Array(1);
  prev = new Float32Array(1);
  constructor(private damping = 0.985) {}
  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.cur = new Float32Array(this.w * this.h);
    this.prev = new Float32Array(this.w * this.h);
  }
  poke(x: number, y: number, amount: number, radius = 1) {
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const xx = Math.round(x) + dx;
        const yy = Math.round(y) + dy;
        if (xx < 1 || yy < 1 || xx >= this.w - 1 || yy >= this.h - 1 || dx * dx + dy * dy > radius * radius) continue;
        const i = yy * this.w + xx;
        this.cur[i] = (this.cur[i] ?? 0) + amount;
      }
  }
  step() {
    const { w, h, cur, prev } = this;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const v = ((cur[i - 1] ?? 0) + (cur[i + 1] ?? 0) + (cur[i - w] ?? 0) + (cur[i + w] ?? 0)) / 2 - (prev[i] ?? 0);
        prev[i] = v * this.damping;
      }
    this.prev = cur;
    this.cur = prev;
  }
  at(x: number, y: number): number {
    const xx = Math.min(this.w - 1, Math.max(0, Math.round(x)));
    const yy = Math.min(this.h - 1, Math.max(0, Math.round(y)));
    return this.cur[yy * this.w + xx] ?? 0;
  }
  /** Horizontal slope, used to bend reflections. */
  slope(x: number, y: number): number {
    return this.at(x + 1, y) - this.at(x - 1, y);
  }
}
