/** Loudness of 16-bit mono PCM: RMS and peak in dBFS, and the share of clipped samples. */
export function pcmLevels(pcm: Uint8Array): { rmsDb: number; peakDb: number; clippedRatio: number; seconds: number } {
  const n = Math.floor(pcm.byteLength / 2);
  const view = new DataView(pcm.buffer, pcm.byteOffset, n * 2);
  let sum = 0;
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < n; i++) {
    const s = view.getInt16(i * 2, true) / 32768;
    sum += s * s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
    if (a > 0.98) clipped += 1;
  }
  const db = (x: number) => (x <= 0 ? -120 : 20 * Math.log10(x));
  return { rmsDb: db(Math.sqrt(sum / Math.max(1, n))), peakDb: db(peak), clippedRatio: clipped / Math.max(1, n), seconds: n / 16_000 };
}

export type LevelProblem = "too_quiet" | "too_loud" | "too_short";

export function levelProblem(pcm: Uint8Array, minSeconds: number): LevelProblem | null {
  const l = pcmLevels(pcm);
  if (l.seconds < minSeconds) return "too_short";
  if (l.rmsDb < -48) return "too_quiet";
  if (l.clippedRatio > 0.01) return "too_loud";
  return null;
}
