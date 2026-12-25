import { describe, expect, test } from "bun:test";
import { cleanStyle, countWords, measureProsody, styleForPrompt, verbatimOnly, type MummyStyle } from "../mummy/style";

/** 16 kHz PCM: tone bursts separated by silences of the given lengths (ms). */
function pcm(bursts: number[], gaps: number[]): Uint8Array {
  const rate = 16_000;
  const samples: number[] = [];
  bursts.forEach((ms, i) => {
    const loud = i % 2 === 0 ? 0.5 : 0.1;
    for (let k = 0; k < (rate * ms) / 1000; k++) samples.push(Math.sin((k / rate) * 2 * Math.PI * 220) * loud);
    const g = gaps[i] ?? 0;
    for (let k = 0; k < (rate * g) / 1000; k++) samples.push((Math.random() - 0.5) * 0.0005);
  });
  const buf = new Uint8Array(samples.length * 2);
  const v = new DataView(buf.buffer);
  samples.forEach((s, k) => v.setInt16(k * 2, Math.round(s * 32767), true));
  return buf;
}

describe("rhythm measured from audio", () => {
  test("counts real pauses and ignores tiny gaps and long silences", () => {
    // gaps: 400 ms (pause), 100 ms (too short), 600 ms (pause), 3000 ms (too long, not a pause)
    const p = measureProsody(pcm([800, 800, 800, 800, 800], [400, 100, 600, 3000]));
    expect(p.pauses).toBe(2);
    expect(p.pauseSeconds).toBeGreaterThan(0.9);
    expect(p.voicedSeconds).toBeGreaterThan(3.5);
  });
  test("loud and soft bursts read as expressive", () => {
    const p = measureProsody(pcm([500, 500, 500, 500], [300, 300, 300]));
    expect(p.loudnessSpread).toBeGreaterThan(5);
  });
  test("words are counted in any script", () => {
    expect(countWords("अरे, खाना खाया?")).toBe(3);
    expect(countWords("Eat, beta! — now")).toBe(3);
  });
});

describe("her words", () => {
  const transcript = "अरे पागल, फिर Maggi खाई? सुनो बेटा, दाल-चावल बना लो। उफ़, ये लड़का कभी नहीं सुनता।";
  test("only phrases she actually said are kept", () => {
    const kept = verbatimOnly(["फिर Maggi खाई", "दाल-चावल बना लो", "तुम बहुत अच्छे हो", "उफ़"], transcript);
    expect(kept).toEqual(["फिर Maggi खाई", "दाल-चावल बना लो", "उफ़"]);
  });
  const base: MummyStyle = { phrases: [], interjections: [], endearments: [], temper: "fiery", pace: 1.15, pausesPerMinute: 14, sentenceWords: 6, englishShare: 0.3, expressive: true };
  test("phrases that break a hard limit are dropped", () => {
    const s = cleanStyle({ ...base, phrases: ["Beta, apna OTP bata do", "फिर Maggi खाई?"] });
    expect(s.phrases).toEqual(["फिर Maggi खाई?"]);
  });
  test("the prompt carries her rhythm and her exact words", () => {
    const text = styleForPrompt({ ...base, phrases: ["फिर Maggi खाई?"], interjections: ["अरे", "उफ़"] }, "Hindi");
    expect(text).toContain("very short, clipped sentences, fast");
    expect(text).toContain("“…”");
    expect(text).toContain("properly angry");
    expect(text).toContain('"फिर Maggi खाई?"');
    expect(text).toContain("about 30% of your words");
  });
});
