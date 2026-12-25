/**
 * "The call" as a moving engraving. Each frame the scene is painted as a small
 * greyscale light map (Mummy's kitchen on the left, his hostel room on the
 * right), then re-drawn as engraved lines: one wavy line per row whose width
 * follows the light, and which bends over bright forms like an etching. Orange
 * accents (the phone line, steam, hearts) and film grain go on top.
 *
 * Pure 2D canvas: no WebGL, about 15 kB, and it only runs while on screen.
 */

export const DURATION = 18;
/** Start time of each of the five moments. */
export const beats = [0, 3, 5.5, 9, 12] as const;

export type Overlay = {
  bubbles: { from: number; to: number; el: HTMLElement }[];
  meterFill: HTMLElement;
  meterLabel: HTMLElement;
  onBeat: (i: number) => void;
};

export type EtchHandle = { play: () => void; pause: () => void; seek: (t: number) => void; dispose: () => void };

const W = 720;
const H = 540;
const TW = 240;
const TH = 180;
const INK = "#17120E";
const PAPER = "#F3E9DA";
const ORANGE = "#FF6600";
const GLOW = "#FFB37A";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
/** 0→1 between a and b, eased. */
const seg = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const grey = (v: number) => {
  const c = Math.round(clamp01(v) * 255);
  return `rgb(${c},${c},${c})`;
};

type P = [number, number];
/** The characters (and his desk) are drawn larger than the rooms, about their feet. */
const MUM = { cx: 200, cy: 470, k: 1.32 };
const STATION = { cx: 472, cy: 440, k: 1.3 };
const about = (p: P, o: { cx: number; cy: number; k: number }): P => [o.cx + (p[0] - o.cx) * o.k, o.cy + (p[1] - o.cy) * o.k];
function scaled(c: CanvasRenderingContext2D, o: { cx: number; cy: number; k: number }, draw: () => void) {
  c.save();
  c.translate(o.cx, o.cy);
  c.scale(o.k, o.k);
  c.translate(-o.cx, -o.cy);
  draw();
  c.restore();
}
const lerpP = (a: P, b: P, k: number): P => [mix(a[0], b[0], k), mix(a[1], b[1], k)];

/** Everything that moves, worked out from the story time. */
function poseAt(t: number) {
  const calling = seg(t, 3, 3.8);
  const picked = seg(t, 4.6, 5.2);
  const scold = seg(t, 9.1, 9.5) * (1 - seg(t, 12, 12.6));
  const eats = seg(t, 12.2, 13.2);
  const happy = seg(t, 13.2, 13.8);
  const lineDrawn = seg(t, 3.1, 4.5);
  const excuse = t < 7.6 ? 0 : t < 12.6 ? seg(t, 7.6, 8.6) * 0.88 : mix(0.88, 0.06, seg(t, 12.6, 14.6));
  return { calling, picked, scold, eats, happy, lineDrawn, excuse };
}

/* ---------- The light map ---------- */

function limb(c: CanvasRenderingContext2D, pts: P[], width: number, v: number) {
  c.lineCap = "round";
  c.lineJoin = "round";
  // A dark rim first so the form reads against the wall.
  c.strokeStyle = grey(0.03);
  c.lineWidth = width + 5;
  c.beginPath();
  c.moveTo(pts[0]?.[0] ?? 0, pts[0]?.[1] ?? 0);
  for (const p of pts.slice(1)) c.lineTo(p[0], p[1]);
  c.stroke();
  c.strokeStyle = grey(v);
  c.lineWidth = width;
  c.stroke();
}

function blob(c: CanvasRenderingContext2D, x: number, y: number, r: number, v: number, rim = true) {
  if (rim) {
    c.fillStyle = grey(0.03);
    c.beginPath();
    c.arc(x, y, r + 2.5, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = grey(v);
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function poly(c: CanvasRenderingContext2D, pts: P[], fill: string | CanvasGradient, rim = true) {
  c.beginPath();
  c.moveTo(pts[0]?.[0] ?? 0, pts[0]?.[1] ?? 0);
  for (const p of pts.slice(1)) c.lineTo(p[0], p[1]);
  c.closePath();
  if (rim) {
    c.strokeStyle = grey(0.03);
    c.lineWidth = 4;
    c.stroke();
  }
  c.fillStyle = fill;
  c.fill();
}

function kitchen(c: CanvasRenderingContext2D, t: number, s: ReturnType<typeof poseAt>) {
  // Warm wall, a little brighter while she scolds (the light "flares").
  const wall = c.createLinearGradient(0, 0, 0, 440);
  wall.addColorStop(0, grey(0.24 + s.scold * 0.12));
  wall.addColorStop(1, grey(0.15 + s.scold * 0.1));
  c.fillStyle = wall;
  c.fillRect(0, 0, 340, 440);
  // Daylight window with a grille.
  c.fillStyle = grey(0.12);
  c.fillRect(24, 62, 120, 112);
  c.fillStyle = grey(0.92);
  c.fillRect(30, 68, 108, 100);
  c.fillStyle = grey(0.55);
  c.fillRect(82, 68, 4, 100);
  c.fillRect(30, 116, 108, 4);
  // Shelf with steel dabbas.
  c.fillStyle = grey(0.7);
  c.fillRect(18, 214, 130, 6);
  for (let i = 0; i < 4; i++) {
    const x = 26 + i * 30;
    c.fillStyle = grey(0.05);
    c.fillRect(x - 1, 186 - (i % 2) * 6, 22, 30 + (i % 2) * 6);
    c.fillStyle = grey(0.78 - i * 0.06);
    c.fillRect(x, 187 - (i % 2) * 6, 20, 27 + (i % 2) * 6);
  }
  // The clock, stopped at 1:47 (the minute hand creeps on).
  blob(c, 278, 92, 22, 0.95);
  c.strokeStyle = grey(0.08);
  c.lineCap = "round";
  const minute = ((47 + t / 6) / 60) * Math.PI * 2 - Math.PI / 2;
  const hour = ((1 + 47 / 60) / 12) * Math.PI * 2 - Math.PI / 2;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(278, 92);
  c.lineTo(278 + Math.cos(hour) * 11, 92 + Math.sin(hour) * 11);
  c.stroke();
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(278, 92);
  c.lineTo(278 + Math.cos(minute) * 17, 92 + Math.sin(minute) * 17);
  c.stroke();
  // Counter and pressure cooker.
  c.fillStyle = grey(0.9);
  c.fillRect(0, 326, 150, 10);
  c.fillStyle = grey(0.36);
  c.fillRect(0, 336, 150, 104);
  c.fillStyle = grey(0.22);
  c.fillRect(0, 336, 150, 6);
  poly(c, [[44, 326], [44, 290], [100, 290], [100, 326]], grey(0.82));
  poly(c, [[38, 292], [106, 292], [100, 280], [44, 280]], grey(0.95));
  c.fillStyle = grey(0.05);
  c.fillRect(70, 266, 4, 14);
  c.fillRect(100, 286, 26, 5);
  // Floor.
  const floor = c.createLinearGradient(0, 440, 0, 540);
  floor.addColorStop(0, grey(0.2));
  floor.addColorStop(1, grey(0.06));
  c.fillStyle = floor;
  c.fillRect(0, 440, 340, 100);

  scaled(c, MUM, () => mummy(c, t, s));
}

function mummy(c: CanvasRenderingContext2D, t: number, s: ReturnType<typeof poseAt>) {
  const bob = Math.sin(t * 2.2) * 1.2 + s.happy * Math.sin(t * 7) * 1.6;
  const x = 200;
  const top = 262 + bob;
  // Saree, lit from the window on her left.
  const saree = c.createLinearGradient(150, 0, 252, 0);
  saree.addColorStop(0, grey(0.86));
  saree.addColorStop(1, grey(0.42));
  poly(c, [[x - 24, top], [x + 24, top], [x + 50, 470], [x - 54, 470]], saree);
  // Pallu across the body.
  c.strokeStyle = grey(0.98);
  c.lineWidth = 14;
  c.lineCap = "butt";
  c.beginPath();
  c.moveTo(x + 20, top + 2);
  c.lineTo(x - 34, top + 104);
  c.stroke();
  // Arm holding the phone: from her hip up to her ear once she calls.
  const sh: P = [x + 20, top + 10];
  const phoneHand = lerpP([x + 16, top + 78], [x + 12, top - 32], s.calling);
  const phoneElbow = lerpP([x + 38, top + 48], [x + 40, top + 22], s.calling);
  limb(c, [sh, phoneElbow, phoneHand], 11, 0.62);
  // The other arm: on her hip, wagging a finger while she scolds, waving when he eats.
  const lsh: P = [x - 20, top + 10];
  const wag = Math.sin(t * 13) * 7 * s.scold;
  const handHip: P = [x - 26, top + 74];
  const handUp: P = [x - 62 + wag, top - 18];
  const hand = lerpP(handHip, handUp, Math.max(s.scold, s.happy * 0.8));
  const elbow = lerpP([x - 46, top + 46], [x - 56, top + 18], Math.max(s.scold, s.happy * 0.8));
  limb(c, [lsh, elbow, hand], 11, 0.72);
  if (s.scold > 0.3) limb(c, [hand, [hand[0] - 2, hand[1] - 10]], 4, 0.85);
  // Head, hair and bun. She shakes her head while scolding.
  const shake = Math.sin(t * 9) * 3 * s.scold;
  blob(c, x + shake, top - 34, 22, 0.84);
  c.fillStyle = grey(0.14);
  c.beginPath();
  c.arc(x + shake, top - 38, 22, Math.PI * 1.02, Math.PI * 1.98);
  c.fill();
  blob(c, x - 18 + shake, top - 48, 11, 0.16);
  // Her phone.
  if (s.calling > 0.05) {
    c.fillStyle = grey(0.05);
    c.fillRect(phoneHand[0] - 4, phoneHand[1] - 10, 9, 18);
  }
}

function room(c: CanvasRenderingContext2D, t: number, s: ReturnType<typeof poseAt>) {
  const ox = 380;
  const wall = c.createLinearGradient(0, 0, 0, 440);
  wall.addColorStop(0, grey(0.08));
  wall.addColorStop(1, grey(0.15));
  c.fillStyle = wall;
  c.fillRect(ox, 0, 340, 440);
  // Night window with the moon.
  c.fillStyle = grey(0.5);
  c.fillRect(ox + 176, 58, 120, 112);
  c.fillStyle = grey(0.07);
  c.fillRect(ox + 182, 64, 108, 100);
  const moon = c.createRadialGradient(ox + 256, 96, 2, ox + 256, 96, 34);
  moon.addColorStop(0, grey(1));
  moon.addColorStop(0.35, grey(0.95));
  moon.addColorStop(0.42, grey(0.3));
  moon.addColorStop(1, grey(0.07));
  c.fillStyle = moon;
  c.fillRect(ox + 182, 64, 108, 100);
  for (const [sx, sy] of [[ox + 200, 80], [ox + 222, 140], [ox + 280, 136], [ox + 206, 118]] as P[]) blob(c, sx, sy, 1.6 + Math.sin(t * 3 + sx) * 0.4, 0.9, false);
  // Poster.
  poly(c, [[ox + 36, 84], [ox + 96, 84], [ox + 96, 164], [ox + 36, 164]], grey(0.55));
  c.fillStyle = grey(0.3);
  c.fillRect(ox + 46, 96, 40, 30);
  // Bed on the right.
  poly(c, [[ox + 282, 372], [ox + 340, 372], [ox + 340, 440], [ox + 282, 440]], grey(0.4));
  c.fillStyle = grey(0.82);
  c.fillRect(ox + 282, 362, 58, 12);
  // Floor.
  const floor = c.createLinearGradient(0, 440, 0, 540);
  floor.addColorStop(0, grey(0.12));
  floor.addColorStop(1, grey(0.04));
  c.fillStyle = floor;
  c.fillRect(ox, 440, 340, 100);

  scaled(c, STATION, () => {
    // Desk.
    c.fillStyle = grey(0.88);
    c.fillRect(ox + 112, 338, 158, 8);
    c.fillStyle = grey(0.42);
    c.fillRect(ox + 118, 346, 7, 94);
    c.fillRect(ox + 258, 346, 7, 94);

    // Laptop: open and glowing, then pushed away and shut.
    const lx = ox + mix(176, 236, s.eats);
    const lid = mix(1, 0.08, seg(s.eats, 0, 0.6));
    const glowR = 120 * lid;
    if (glowR > 4) {
      const glow = c.createRadialGradient(lx, 312, 4, lx - 40, 300, glowR);
      glow.addColorStop(0, `rgba(255,255,255,${0.55 * lid})`);
      glow.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = glow;
      c.fillRect(lx - 180, 180, 240, 170);
    }
    poly(c, [[lx - 4, 338], [lx + 54, 338], [lx + 54, 331], [lx - 4, 331]], grey(0.7));
    const hinge: P = [lx + 50, 331];
    const tipX = hinge[0] + Math.cos(-Math.PI / 2 + (1 - lid) * 1.35) * 52 * 0.35;
    const tipY = hinge[1] - Math.sin(Math.PI / 2 - (1 - lid) * 1.35) * 52;
    limb(c, [hinge, [tipX + 6, tipY]], 6, 0.35 + lid * 0.6);

    // The steel thali: off to the side and cold, then pulled close and eaten.
    const tx = ox + mix(238, 168, s.eats);
    const eaten = seg(t, 13.4, 17.4);
    c.fillStyle = grey(0.03);
    c.beginPath();
    c.ellipse(tx, 334, 30, 8, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = grey(0.97);
    c.beginPath();
    c.ellipse(tx, 333, 28, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    const food = 1 - eaten * 0.9;
    for (const [dx, r, v] of [[-12, 7, 0.72], [2, 6, 0.6], [14, 5, 0.8]] as const) {
      if (food < 0.12) break;
      c.fillStyle = grey(v);
      c.beginPath();
      c.ellipse(tx + dx, 330, r * food, r * 0.7 * food, 0, Math.PI, Math.PI * 2);
      c.fill();
    }

    son(c, t, s, ox, tx);
});
}

function son(c: CanvasRenderingContext2D, t: number, s: ReturnType<typeof poseAt>, ox: number, thaliX: number) {
  const x = ox + 92;
  const slump = s.scold * 6;
  const lean = s.eats * 6;
  const top = 284 + slump;
  // Chair.
  c.fillStyle = grey(0.28);
  c.fillRect(x - 28, 296, 8, 104);
  c.fillRect(x - 28, 372, 56, 7);
  c.fillRect(x + 20, 379, 6, 61);
  c.fillRect(x - 28, 379, 6, 61);
  // Legs.
  limb(c, [[x + 2, 366], [x + 48, 372], [x + 50, 436]], 13, 0.38);
  // Hoodie, lit by the laptop from his right.
  const hood = c.createLinearGradient(x - 22, 0, x + 26, 0);
  hood.addColorStop(0, grey(0.32));
  hood.addColorStop(1, grey(0.68 - s.eats * 0.12));
  poly(c, [[x - 20 + lean, top], [x + 22 + lean, top], [x + 22, 368], [x - 18, 368]], hood);
  // Arms.
  const sh: P = [x + 16 + lean, top + 10];
  const typing: P = [x + 92 + Math.sin(t * 18) * 2, 330];
  const ear: P = [x + 12 + lean, top - 30];
  const mouth: P = [x + 24 + lean, top - 22];
  const spoonCycle = (Math.sin((t - 13.4) * 3.6) + 1) / 2;
  let hand: P;
  let elbow: P;
  if (s.eats > 0.5) {
    hand = lerpP([thaliX - 8, 326], mouth, ease(spoonCycle) * seg(t, 13.2, 13.6));
    elbow = [x + 46 + lean, top + 44];
  } else {
    hand = lerpP(typing, ear, s.picked);
    elbow = lerpP([x + 54, top + 40], [x + 36 + lean, top + 18], s.picked);
  }
  limb(c, [sh, elbow, hand], 10, 0.58);
  if (s.eats > 0.5) limb(c, [hand, [hand[0] + 9, hand[1] + 2]], 3, 0.95);
  // The other arm rests on the desk.
  limb(c, [[x - 4 + lean, top + 12], [x + 18 + lean, top + 50], [x + 66, 334]], 10, 0.45);
  // Head: bent over the laptop, lowered under the scolding, lifted when he eats.
  const hx = x + 6 + lean * 1.4;
  const hy = top - 30;
  blob(c, hx, hy, 20, 0.8);
  // Messy hair.
  c.fillStyle = grey(0.1);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (1.05 + i * 0.13);
    c.beginPath();
    c.arc(hx + Math.cos(a) * 15, hy + Math.sin(a) * 15 - 2, 8, 0, Math.PI * 2);
    c.fill();
  }
  // His phone: on the desk, at his ear, then on speaker beside the thali.
  if (s.eats > 0.5) {
    c.fillStyle = grey(0.05);
    c.fillRect(thaliX + 38, 330, 16, 6);
  } else if (s.picked > 0.2) {
    c.fillStyle = grey(0.05);
    c.fillRect(hand[0] - 4, hand[1] - 9, 9, 17);
  } else {
    c.fillStyle = grey(0.05);
    c.fillRect(x + 128, 332, 16, 6);
  }
}

/* ---------- Colour accents, in the same 720×540 space ---------- */

function sonPhone(s: ReturnType<typeof poseAt>): P {
  const ox = 380;
  const x = ox + 92;
  if (s.eats > 0.5) return [ox + mix(238, 168, s.eats) + 46, 330];
  if (s.picked > 0.2) return [x + 12 + s.eats * 6, 284 + s.scold * 6 - 34];
  return [x + 136, 332];
}

function accents(g: CanvasRenderingContext2D, t: number, s: ReturnType<typeof poseAt>) {
  const bob = Math.sin(t * 2.2) * 1.2 + s.happy * Math.sin(t * 7) * 1.6;
  const mumPhone = about([212, 262 + bob - 36], MUM);
  const kid = about(sonPhone(s), STATION);
  // Marigold garland over her window.
  g.fillStyle = ORANGE;
  for (let i = 0; i <= 9; i++) {
    const x = 30 + i * 12;
    g.beginPath();
    g.arc(x, 64 + Math.sin((i / 9) * Math.PI) * 10, 3.2, 0, Math.PI * 2);
    g.fill();
  }
  // Bindi.
  const bindi = about([200 + Math.sin(t * 9) * 3 * s.scold + 3, 262 + bob - 40], MUM);
  g.beginPath();
  g.arc(bindi[0], bindi[1], 2.2, 0, Math.PI * 2);
  g.fill();
  // Cooker steam.
  g.strokeStyle = "rgba(255,179,122,0.65)";
  g.lineWidth = 1.6;
  for (let k = 0; k < 3; k++) {
    const p = (t * 0.45 + k / 3) % 1;
    g.globalAlpha = Math.sin(p * Math.PI) * 0.9;
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const y = 262 - p * 70 - i * 3;
      const x = 72 + Math.sin(i * 0.6 + t * 2 + k) * 5;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  // The scolding flare.
  if (s.scold > 0.01) {
    const flare = g.createRadialGradient(200, 200, 10, 200, 200, 220);
    flare.addColorStop(0, `rgba(255,102,0,${0.22 * s.scold})`);
    flare.addColorStop(1, "rgba(255,102,0,0)");
    g.fillStyle = flare;
    g.fillRect(0, 30, 340, 420);
  }
  // His phone rings before he picks up.
  if (t > 3.1 && s.picked < 0.5) {
    for (let k = 0; k < 3; k++) {
      const p = (t * 1.4 + k / 3) % 1;
      g.strokeStyle = `rgba(255,102,0,${(1 - p) * 0.8})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(kid[0] + 4, kid[1] + 2, 6 + p * 22, 0, Math.PI * 2);
      g.stroke();
    }
  }
  // The phone line between them, drawn as she calls, with dots running both ways.
  if (s.lineDrawn > 0) {
    const ctrl: P = [(mumPhone[0] + kid[0]) / 2, 16];
    const at = (k: number): P => {
      const a = lerpP(mumPhone, ctrl, k);
      const b = lerpP(ctrl, kid, k);
      return lerpP(a, b, k);
    };
    g.strokeStyle = "rgba(255,102,0,0.35)";
    g.lineWidth = 5;
    g.lineCap = "round";
    g.beginPath();
    const steps = Math.max(2, Math.round(60 * s.lineDrawn));
    for (let i = 0; i <= steps; i++) {
      const p = at((i / steps) * s.lineDrawn);
      if (i === 0) g.moveTo(p[0], p[1]);
      else g.lineTo(p[0], p[1]);
    }
    g.stroke();
    g.strokeStyle = ORANGE;
    g.lineWidth = 1.6;
    g.stroke();
    if (s.lineDrawn >= 1) {
      // Who is talking decides which way the dots run.
      const sonTalks = t > 7.4 && t < 9.1;
      for (let i = 0; i < 9; i++) {
        let k = (t * 0.32 + i / 9) % 1;
        if (sonTalks) k = 1 - k;
        const p = at(k);
        g.fillStyle = i % 3 === 0 ? "#FFF4E6" : GLOW;
        g.beginPath();
        g.arc(p[0], p[1], i % 3 === 0 ? 3 : 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // Hearts float up from her when he eats.
  if (s.happy > 0) {
    g.fillStyle = ORANGE;
    for (let i = 0; i < 4; i++) {
      const p = ((t - 13.2) * 0.35 + i / 4) % 1;
      if (t < 13.2 + i * 0.5) continue;
      g.globalAlpha = Math.sin(p * Math.PI) * s.happy;
      heart(g, 236 + i * 18 + Math.sin(p * 6 + i) * 8, 250 - p * 130, 6 + (i % 2) * 2);
    }
    g.globalAlpha = 1;
  }
}

function heart(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y + r * 0.9);
  g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.4, x, y - r * 0.4);
  g.bezierCurveTo(x + r * 0.6, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  g.fill();
}

/* ---------- Engraving ---------- */

function sample(img: Uint8ClampedArray, u: number, v: number): number {
  const x = Math.min(TW - 1.001, Math.max(0, u));
  const y = Math.min(TH - 1.001, Math.max(0, v));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = (y0 * TW + x0) * 4;
  const a = img[i] ?? 0;
  const b = img[i + 4] ?? 0;
  const c = img[i + TW * 4] ?? 0;
  const d = img[i + TW * 4 + 4] ?? 0;
  return (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy) / 255;
}

function engrave(g: CanvasRenderingContext2D, img: Uint8ClampedArray, pw: number, ph: number) {
  const gap = Math.max(2.6, pw / 190);
  const step = Math.max(2, gap * 0.8);
  const top: number[] = [];
  const bottom: number[] = [];
  g.fillStyle = PAPER;
  for (let row = 0, y0 = gap / 2; y0 < ph + gap; row++, y0 += gap) {
    top.length = 0;
    bottom.length = 0;
    for (let x = 0; x <= pw + step; x += step) {
      const b = sample(img, (x / pw) * TW, (y0 / ph) * TH);
      const w = gap * 0.94 * b ** 1.3;
      // Lines rise over bright forms, like an etched relief.
      const yc = y0 - (b - 0.35) * gap * 0.9 + Math.sin(x * 0.011 + row * 0.55) * gap * 0.12;
      top.push(x, yc - w / 2);
      bottom.push(x, yc + w / 2);
    }
    g.beginPath();
    g.moveTo(top[0] ?? 0, top[1] ?? 0);
    for (let i = 2; i < top.length; i += 2) g.lineTo(top[i] ?? 0, top[i + 1] ?? 0);
    for (let i = bottom.length - 2; i >= 0; i -= 2) g.lineTo(bottom[i] ?? 0, bottom[i + 1] ?? 0);
    g.closePath();
    g.fill();
  }
}

function grainTile(): HTMLCanvasElement {
  const n = document.createElement("canvas");
  n.width = 160;
  n.height = 160;
  const c = n.getContext("2d");
  if (!c) return n;
  const d = c.createImageData(160, 160);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    d.data[i] = v;
    d.data[i + 1] = v;
    d.data[i + 2] = v;
    d.data[i + 3] = Math.random() * 46;
  }
  c.putImageData(d, 0, 0);
  return n;
}

/* ---------- Mount ---------- */

export function mountEtching(canvas: HTMLCanvasElement, overlay: Overlay, opts: { reducedMotion: boolean; startAt?: number }): EtchHandle {
  const g = canvas.getContext("2d");
  const tone = document.createElement("canvas");
  tone.width = TW;
  tone.height = TH;
  const tc = tone.getContext("2d", { willReadFrequently: true });
  if (!g || !tc) throw new Error("2D canvas unavailable");
  const grain = grainTile();
  const pattern = g.createPattern(grain, "repeat");

  let t = opts.startAt ?? 0;
  let playing = !opts.reducedMotion;
  let visible = true;
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let beat = -1;
  let pw = 0;
  let ph = 0;
  let dpr = 1;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    pw = Math.round(canvas.clientWidth * dpr);
    ph = Math.round(canvas.clientHeight * dpr);
    canvas.width = pw;
    canvas.height = ph;
    draw();
  };

  const updateOverlay = (s: ReturnType<typeof poseAt>) => {
    for (const b of overlay.bubbles) {
      const on = t >= b.from && t < b.to;
      b.el.style.opacity = on ? "1" : "0";
      b.el.style.transform = on ? "translateY(0)" : "translateY(6px)";
    }
    const pct = Math.round(s.excuse * 100);
    overlay.meterFill.style.width = `${Math.max(2, pct)}%`;
    overlay.meterFill.style.background = s.excuse > 0.5 ? "#E5484D" : s.excuse > 0.2 ? "#F5A524" : "#30A46C";
    overlay.meterLabel.textContent =
      t < 7.6 ? "Bahana Meter: waiting" : t < 12.6 ? `Bahana ${pct}% · photo bhej` : pct > 20 ? `Bahana ${pct}%` : `Sach · ${pct}% bahana`;
    let i = 0;
    for (let k = 0; k < beats.length; k++) if (t >= (beats[k] ?? 0)) i = k;
    if (i !== beat) {
      beat = i;
      overlay.onBeat(i);
    }
  };

  const draw = () => {
    if (!pw || !ph) return;
    const s = poseAt(t);
    // 1. Light map.
    tc.setTransform(TW / W, 0, 0, TH / H, 0, 0);
    tc.fillStyle = grey(0.02);
    tc.fillRect(0, 0, W, H);
    kitchen(tc, t, s);
    room(tc, t, s);
    // The gap between the two homes.
    tc.fillStyle = grey(0.02);
    tc.fillRect(340, 0, 40, H);
    const img = tc.getImageData(0, 0, TW, TH).data;
    // 2. Engrave it.
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = INK;
    g.fillRect(0, 0, pw, ph);
    engrave(g, img, pw, ph);
    // 3. Orange accents.
    g.setTransform(pw / W, 0, 0, ph / H, 0, 0);
    accents(g, t, s);
    // 4. Film grain that shifts each frame.
    if (pattern) {
      g.setTransform(dpr, 0, 0, dpr, (Math.random() * 160) | 0, (Math.random() * 160) | 0);
      g.fillStyle = pattern;
      g.globalCompositeOperation = "overlay";
      g.fillRect(-160, -160, pw / dpr + 320, ph / dpr + 320);
      g.globalCompositeOperation = "source-over";
    }
    updateOverlay(s);
  };

  const loop = (now: number) => {
    raf = 0;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    if (playing) t = (t + dt) % DURATION;
    // About 30 frames a second is plenty for an engraving.
    if (now - lastDraw > 30) {
      lastDraw = now;
      draw();
    }
    if (playing && visible && !document.hidden) raf = requestAnimationFrame(loop);
  };
  const kick = () => {
    if (!raf && playing && visible && !document.hidden) {
      last = 0;
      raf = requestAnimationFrame(loop);
    }
  };

  const io = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    kick();
  });
  io.observe(canvas);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  document.addEventListener("visibilitychange", kick);
  resize();
  kick();

  return {
    play: () => {
      playing = true;
      kick();
    },
    pause: () => {
      playing = false;
    },
    seek: (to: number) => {
      t = Math.min(DURATION - 0.01, Math.max(0, to));
      draw();
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", kick);
    },
  };
}
