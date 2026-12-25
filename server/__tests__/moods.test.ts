import { describe, expect, test } from "bun:test";
import { moodProsody, moods, voiceCapabilities } from "../../config/voices";
import { bestWindow } from "../audio/best-window";
import { splitMood } from "../call/prompts";
import { cleanForSpeech } from "../call/sentences";

function pcmOf(parts: [number, number][]): Uint8Array {
  // [seconds, amplitude]; amplitude 0 = silence
  const rate = 16_000;
  const out: number[] = [];
  for (const [sec, amp] of parts) for (let k = 0; k < rate * sec; k++) out.push(amp ? Math.sin((k / rate) * 2 * Math.PI * 200) * amp : (Math.random() - 0.5) * 0.0004);
  const buf = new Uint8Array(out.length * 2);
  const v = new DataView(buf.buffer);
  out.forEach((s, i) => v.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(s * 32767))), true));
  return buf;
}

describe("mood tags", () => {
  test("the tag is read and never spoken", () => {
    expect(splitMood("[scold] झूठ मत बोलो!")).toEqual({ mood: "scold", text: "झूठ मत बोलो!" });
    expect(splitMood("[HAPPY] Wah!")).toEqual({ mood: "happy", text: "Wah!" });
    expect(splitMood("No tag here.")).toEqual({ mood: null, text: "No tag here." });
    expect(splitMood("Stray [calm] tag.").text).toBe("Stray tag.");
  });
  test("the cleaner keeps a leading tag but drops other brackets", () => {
    expect(cleanForSpeech("[happy] अरे वाह (smiles)!")).toBe("[happy] अरे वाह !");
    expect(cleanForSpeech("(sighs) [aside] Okay.")).toBe("Okay.");
  });
  test("every mood has prosody inside Sarvam's ranges", () => {
    for (const m of moods) {
      const p = moodProsody[m];
      expect(p.pitch).toBeGreaterThanOrEqual(-0.5);
      expect(p.pitch).toBeLessThanOrEqual(0.5);
      expect(p.loudness).toBeGreaterThanOrEqual(0.1);
      expect(p.loudness).toBeLessThanOrEqual(2.5);
      expect(p.pace).toBeGreaterThanOrEqual(0.5);
    }
    expect(voiceCapabilities.cloned.pitch).toBe(false);
    expect(voiceCapabilities.stock.pitch).toBe(true);
  });
});

describe("the cleanest natural window", () => {
  test("skips a long silence and a clipped stretch, lands on steady speech", () => {
    // 10 s silence, 8 s clipped shouting, 20 s steady talk with breaths, 5 s silence
    const steady: [number, number][] = [];
    for (let i = 0; i < 10; i++) steady.push([1.6, 0.3], [0.4, 0]);
    const pcm = pcmOf([[10, 0], [8, 1.2], ...steady, [5, 0]]);
    const w = bestWindow(pcm, 14);
    expect(w.startSeconds).toBeGreaterThanOrEqual(17);
    expect(w.voicedRatio).toBeGreaterThan(0.6);
    expect(w.pcm.byteLength / 32_000).toBeGreaterThanOrEqual(13.5);
  });
  test("short audio comes back whole", () => {
    const pcm = pcmOf([[8, 0.3]]);
    expect(bestWindow(pcm, 14).pcm.byteLength).toBe(pcm.byteLength);
  });
});
