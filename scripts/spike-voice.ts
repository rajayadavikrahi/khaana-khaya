/**
 * bun run spike:voice <recording> [--other en|ta] [--keep]
 *
 * Clones a voice from a recording, speaks three lines in Hindi and three in one
 * other language over the live cloning socket, saves WAVs to spike-output/
 * (git-ignored), prints time to first audio, then deletes the clone and confirms
 * Sarvam no longer has it. If the account's saved-voice limit is reached, it
 * falls back to sending the clip as ref_audio, as the app will.
 */
import { mkdir } from "node:fs/promises";
import { basename, extname } from "node:path";
import { pricingInr } from "../config/pricing";
import { pcm16Seconds, pcm16ToWav } from "../server/audio/wav";
import {
  createClonedVoice,
  deleteClonedVoice,
  openClonedVoiceStream,
  type VoiceSource,
} from "../server/sarvam/cloned-voice";

const lines = {
  hi: {
    code: "hi-IN",
    text: [
      "मैं AI मम्मी हूँ, असली वाली से कम गुस्सा करती हूँ।",
      "अरे Chintu, खाना खाया या फिर से सिर्फ chai पी के बैठे हो?",
      "पानी पियो, एक glass अभी। मैं wait कर रही हूँ।",
    ],
  },
  en: {
    code: "en-IN",
    text: [
      "I am AI Mummy. I get less angry than the real one.",
      "Did you eat lunch, or was it chai and biscuits again?",
      "Drink one glass of water right now. I will wait.",
    ],
  },
  ta: {
    code: "ta-IN",
    text: [
      "நான் AI அம்மா. உண்மையான அம்மாவை விட குறைவாக கோபப்படுவேன்.",
      "சாப்பிட்டியா? இல்லை மறுபடியும் Maggi தானா?",
      "ஒரு glass தண்ணீர் இப்போ குடி. நான் wait பண்றேன்.",
    ],
  },
} as const;

type LineLang = keyof typeof lines;

const contentTypes: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const file = process.argv[2];
if (!file || file.startsWith("--")) {
  console.error("Usage: bun run spike:voice <recording.wav|mp3|m4a|webm> [--other en|ta] [--keep]");
  process.exit(1);
}
const otherArg = arg("--other") ?? "en";
if (!(otherArg in lines) || otherArg === "hi") {
  console.error(`--other must be one of: ${Object.keys(lines).filter((k) => k !== "hi").join(", ")}`);
  process.exit(1);
}
const other = otherArg as LineLang;
const keep = process.argv.includes("--keep");

const input = Bun.file(file);
if (!(await input.exists())) {
  console.error(`Can't find ${file}`);
  process.exit(1);
}
const audio = new Uint8Array(await input.arrayBuffer());
const ext = extname(file).toLowerCase();
const contentType = contentTypes[ext] ?? "application/octet-stream";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = new URL(`../spike-output/${stamp}/`, import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

console.log(`\n1. Cloning from ${basename(file)} (${(audio.byteLength / 1024).toFixed(0)} KB)…`);
const tClone = performance.now();
const created = await createClonedVoice({
  audio,
  filename: basename(file),
  contentType,
  name: `spike-${stamp}`,
  languageCode: "hi-IN",
});
const cloneMs = Math.round(performance.now() - tClone);

let source: VoiceSource;
let savedVoiceId: string | null = null;
if (created.ok) {
  savedVoiceId = created.voiceId;
  source = { kind: "saved", voiceId: created.voiceId };
  console.log(`   ✅ saved voice in ${cloneMs} ms · noise removed: ${created.noiseRemoved ?? "unknown"}`);
  if (created.referenceText) console.log(`   Sarvam heard: “${created.referenceText}”`);
} else if (created.tierLimit) {
  console.log(`   ⚠️  saved-voice limit reached (${created.failure.code}). Using the clip as ref_audio instead.`);
  source = { kind: "ref_audio", base64: Buffer.from(audio).toString("base64") };
} else {
  const f = created.failure;
  console.error(`   ❌ cloning failed (${f.status ?? "no status"} ${f.code ?? ""}): ${f.message}`);
  if (f.failureReasons.length) console.error(`      reasons: ${f.failureReasons.join("; ")}`);
  if (f.failedChecks.length) console.error(`      failed checks: ${f.failedChecks.join(", ")}`);
  process.exit(1);
}

type Result = { lang: string; n: number; chars: number; openMs: number; firstAudioMs: number; totalMs: number; seconds: number };
const results: Result[] = [];
let failed = false;

try {
  for (const lang of ["hi", other] as const) {
    const set = lines[lang];
    console.log(`\n2. Speaking ${set.code} over the live socket…`);
    const stream = await openClonedVoiceStream({ source, languageCode: set.code });
    console.log(`   socket open and configured in ${Math.round(stream.openMs)} ms`);
    try {
      for (const [i, text] of set.text.entries()) {
        const chunks: Uint8Array[] = [];
        try {
          const t = await stream.speak(text, (pcm) => chunks.push(pcm));
          const pcm = Buffer.concat(chunks);
          await Bun.write(`${outDir}${lang}-${i + 1}.wav`, pcm16ToWav(pcm, stream.sampleRate));
          const seconds = pcm16Seconds(pcm.byteLength, stream.sampleRate);
          results.push({ lang, n: i + 1, chars: text.length, openMs: stream.openMs, firstAudioMs: t.firstAudioMs, totalMs: t.totalMs, seconds });
          console.log(`   ✅ line ${i + 1}: first audio ${Math.round(t.firstAudioMs)} ms · done ${Math.round(t.totalMs)} ms · ${seconds.toFixed(1)} s of audio`);
        } catch (err) {
          failed = true;
          console.error(`   ❌ line ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } finally {
      stream.close();
    }
  }
} finally {
  if (savedVoiceId && !keep) {
    console.log(`\n3. Deleting the clone…`);
    const d = await deleteClonedVoice(savedVoiceId);
    console.log(d.confirmedGone ? "   ✅ deleted, and Sarvam confirms it is gone (404)" : "   ⚠️  delete sent, but Sarvam still returns the voice");
  } else if (savedVoiceId) {
    console.log(`\n3. Kept the clone (--keep). Delete it later from the app or Sarvam's dashboard.`);
  }
}

const sorted = results.map((r) => r.firstAudioMs).sort((a, b) => a - b);
const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] ?? 0 : 0;
const chars = results.reduce((s, r) => s + r.chars, 0);
const summary = {
  when: new Date().toISOString(),
  input: { name: basename(file), bytes: audio.byteLength },
  voiceSource: source.kind,
  cloneMs: created.ok ? cloneMs : null,
  results: results.map((r) => ({ ...r, openMs: Math.round(r.openMs), firstAudioMs: Math.round(r.firstAudioMs), totalMs: Math.round(r.totalMs), seconds: Number(r.seconds.toFixed(2)) })),
  medianFirstAudioMs: Math.round(median),
  estimatedCostInr: Number(((chars / 1000) * pricingInr.textToSpeechPer1000Chars).toFixed(3)),
};
await Bun.write(`${outDir}summary.json`, JSON.stringify(summary, null, 2));

console.log(`\nMedian time to first audio: ${Math.round(median)} ms over ${results.length} lines`);
console.log(`Speech cost ≈ ₹${summary.estimatedCostInr} (${chars} chars, clone fee not included)`);
console.log(`Audio and summary.json in spike-output/${stamp}/\n`);
process.exit(failed ? 1 : 0);
