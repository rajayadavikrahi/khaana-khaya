/**
 * Picks the cleanest stretch of natural speech for her voice clone. Sarvam
 * recommends 10-15 s; she can talk for up to a minute, and we send the best
 * window: mostly speech, no clipping, steady loudness, starting and ending in
 * a pause so no word is cut.
 */
const FRAME_MS = 20;

type Frame = { db: number; clipped: boolean };

function frames(pcm: Uint8Array, sampleRate: number): Frame[] {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const per = Math.floor((sampleRate * FRAME_MS) / 1000);
  const n = Math.floor(pcm.byteLength / 2);
  const out: Frame[] = [];
  for (let start = 0; start + per <= n; start += per) {
    let sum = 0;
    let clipped = false;
    for (let i = 0; i < per; i++) {
      const s = view.getInt16((start + i) * 2, true);
      if (s >= 32_400 || s <= -32_400) clipped = true;
      const f = s / 32768;
      sum += f * f;
    }
    out.push({ db: 10 * Math.log10(sum / per + 1e-10), clipped });
  }
  return out;
}

export function bestWindow(pcm: Uint8Array, seconds: number, sampleRate = 16_000): { pcm: Uint8Array; startSeconds: number; voicedRatio: number } {
  const fr = frames(pcm, sampleRate);
  const win = Math.round((seconds * 1000) / FRAME_MS);
  if (fr.length <= win) return { pcm, startSeconds: 0, voicedRatio: 1 };
  const floor = [...fr].map((f) => f.db).sort((a, b) => a - b)[Math.floor(fr.length * 0.1)] ?? -60;
  const voiced = fr.map((f) => f.db > floor + 12);
  const step = Math.round(500 / FRAME_MS);
  let best = { start: 0, score: -Infinity, ratio: 0 };
  for (let start = 0; start + win <= fr.length; start += step) {
    let v = 0;
    let clips = 0;
    let sum = 0;
    let sq = 0;
    for (let i = start; i < start + win; i++) {
      const f = fr[i];
      if (!f) continue;
      if (f.clipped) clips++;
      if (voiced[i]) {
        v++;
        sum += f.db;
        sq += f.db * f.db;
      }
    }
    const ratio = v / win;
    const mean = v ? sum / v : 0;
    const spread = v ? Math.sqrt(Math.max(0, sq / v - mean * mean)) : 0;
    // Mostly speech (but with natural breaths), no clipping, steady level.
    const score = Math.min(ratio, 0.85) - clips * 0.02 - Math.max(0, spread - 8) * 0.02;
    if (score > best.score) best = { start, score, ratio };
  }
  // Move the edges into the nearest pause so no word is cut.
  const quiet = (i: number) => !voiced[i];
  let s = best.start;
  for (let k = 0; k < 25 && s > 0 && !quiet(s); k++) s--;
  let e = Math.min(fr.length, s + win);
  for (let k = 0; k < 25 && e < fr.length && !quiet(e - 1); k++) e++;
  const bytesPerFrame = Math.floor((sampleRate * FRAME_MS) / 1000) * 2;
  return { pcm: pcm.subarray(s * bytesPerFrame, e * bytesPerFrame), startSeconds: (s * FRAME_MS) / 1000, voicedRatio: best.ratio };
}
