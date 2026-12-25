/**
 * bun run make:sample <test-call-output-dir>
 * Stitches a real test call (Mummy's turns + the caller's lines) into
 * public/sample-call.m4a with caption timings in public/sample-call.json.
 * Played on the landing page when the day's credit cap is reached, clearly
 * marked as a recording. Uses macOS afconvert for AAC.
 */
import { $ } from "bun";
import { z } from "zod";
import { pcm16ToWav } from "../server/audio/wav";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: bun run make:sample spike-output/test-call-<time>/");
  process.exit(1);
}
const rate = 22_050;
const log = z
  .object({ lang: z.string(), captions: z.array(z.object({ who: z.enum(["mummy", "you"]), text: z.string(), turn: z.number() })) })
  .parse(await Bun.file(`${dir}/captions.json`).json());

function resample16to22(pcm: Uint8Array): Int16Array {
  const src = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1);
  const out = new Int16Array(Math.floor((src.length * rate) / 16_000));
  for (let i = 0; i < out.length; i++) {
    const x = (i * 16_000) / rate;
    const a = src[Math.floor(x)] ?? 0;
    const b = src[Math.min(src.length - 1, Math.floor(x) + 1)] ?? a;
    out[i] = Math.round(a + (b - a) * (x - Math.floor(x)));
  }
  return out;
}
const gap = new Int16Array(Math.round(rate * 0.45));
const parts: Int16Array[] = [];
const cues: { start: number; who: "mummy" | "you"; text: string }[] = [];
let t = 0;
const push = (pcm: Int16Array) => {
  parts.push(pcm, gap);
  t += (pcm.length + gap.length) / rate;
};

let callerIdx = 0;
const seenTurns = new Set<number>();
for (const c of log.captions) {
  if (c.who === "mummy") {
    cues.push({ start: Number(t.toFixed(2)), who: "mummy", text: c.text });
    if (seenTurns.has(c.turn)) continue;
    seenTurns.add(c.turn);
    const f = Bun.file(`${dir}/mummy-${c.turn}.wav`);
    if (!(await f.exists())) continue;
    const bytes = new Uint8Array(await f.arrayBuffer()).subarray(44);
    // Captions for later sentences in the same turn are spread across the turn's audio.
    const turnCues = log.captions.filter((x) => x.who === "mummy" && x.turn === c.turn);
    const dur = bytes.byteLength / 2 / rate;
    turnCues.slice(1).forEach((x, i) => cues.push({ start: Number((t + ((i + 1) * dur) / turnCues.length).toFixed(2)), who: "mummy", text: x.text }));
    push(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1));
  } else {
    callerIdx += 1;
    cues.push({ start: Number(t.toFixed(2)), who: "you", text: c.text });
    const f = Bun.file(new URL(`../spike-output/fake-mic/${log.lang}-${callerIdx}.pcm`, import.meta.url).pathname);
    if (await f.exists()) push(resample16to22(new Uint8Array(await f.arrayBuffer())));
  }
}
// Captions were pushed once per sentence above; keep them in time order and unique.
const unique = [...new Map(cues.map((c) => [`${c.who}|${c.text}`, c])).values()].sort((a, b) => a.start - b.start);
const total = parts.reduce((n, p) => n + p.length, 0);
const all = new Int16Array(total);
let o = 0;
for (const p of parts) {
  all.set(p, o);
  o += p.length;
}
const wavPath = `${dir}/sample-call.wav`;
await Bun.write(wavPath, pcm16ToWav(new Uint8Array(all.buffer), rate));
const out = new URL("../public/sample-call.m4a", import.meta.url).pathname;
await $`afconvert -f m4af -d aac -b 48000 ${wavPath} ${out}`.quiet();
await Bun.write(new URL("../public/sample-call.json", import.meta.url).pathname, JSON.stringify({ lang: log.lang, seconds: Number(t.toFixed(1)), cues: unique }, null, 2));
console.log(`✅ public/sample-call.m4a (${t.toFixed(1)} s) and public/sample-call.json (${unique.length} captions)`);
