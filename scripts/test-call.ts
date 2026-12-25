/**
 * bun run test:call <base-url> [--lang hi|en] [--origin <url>]
 *
 * A fake caller for the demo call. Makes the caller's lines with Bulbul
 * (cached in spike-output/fake-mic/), gets a demo ticket, opens the call
 * socket, speaks each line in real time when Mummy is listening, and prints
 * captions plus the wait from the caller's last word to Mummy's first audio.
 * Mummy's audio is saved as WAV in spike-output/test-call-<time>/.
 *
 * Locally it sends a random x-real-ip so test runs don't use up the per-IP
 * demo limit. On Vercel that header is set by the edge and can't be faked.
 */
import { mkdir } from "node:fs/promises";
import type { SarvamAI } from "sarvamai";
import { serverMessage } from "../shared/call-protocol";
import { pcm16ToWav } from "../server/audio/wav";
import { sarvam } from "../server/sarvam/client";

const callerLines = {
  hi: {
    code: "hi-IN",
    speaker: "aditya_hi_conversational",
    lines: ["हाँ हाँ मम्मी, खा लिया मैंने।", "अरे बस Maggi खाई थी, time नहीं था।", "ठीक है, अभी पानी पीता हूँ।"],
  },
  en: {
    code: "en-IN",
    speaker: "dev_en_conversational",
    lines: ["Yes yes Mummy, I already ate.", "Just some Maggi, I had no time.", "Okay okay, I will drink water now."],
  },
} as const;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const base = process.argv[2];
if (!base || base.startsWith("--")) {
  console.error("Usage: bun run test:call http://localhost:5173 [--lang hi|en] [--origin http://localhost:5173]");
  process.exit(1);
}
const langArg = arg("--lang") ?? "hi";
if (langArg !== "hi" && langArg !== "en") {
  console.error("--lang must be hi or en");
  process.exit(1);
}
const set = callerLines[langArg];
const origin = arg("--origin") ?? new URL(base).origin;
const isLocal = /localhost|127\.0\.0\.1/.test(base);
const fakeIp = isLocal ? `test-${crypto.randomUUID().slice(0, 8)}` : undefined;

// --- 1. Caller audio, 16 kHz linear16, cached ---
const micDir = new URL("../spike-output/fake-mic/", import.meta.url).pathname;
await mkdir(micDir, { recursive: true });
async function callerPcm(text: string, i: number): Promise<Uint8Array> {
  const path = `${micDir}${langArg}-${i + 1}.pcm`;
  const cached = Bun.file(path);
  if (await cached.exists()) return new Uint8Array(await cached.arrayBuffer());
  const res = await sarvam().textToSpeech.convert({
    text,
    language_code: set.code,
    speaker: set.speaker as SarvamAI.TextToSpeechSpeaker,
    model: "bulbul:v4-flash",
    speech_sample_rate: 16_000,
    output_audio_codec: "linear16",
  });
  const pcm = Uint8Array.from(Buffer.from(res.audios.join(""), "base64"));
  await Bun.write(path, pcm);
  return pcm;
}
const utterances = await Promise.all(set.lines.map((t, i) => callerPcm(t, i)));

// --- 2. Ticket ---
const headers: Record<string, string> = { "content-type": "application/json", origin };
if (fakeIp) headers["x-real-ip"] = fakeIp;
const ticketRes = await fetch(new URL("/api/call/demo-ticket", base), { method: "POST", headers, body: JSON.stringify({ lang: langArg }) });
const ticketJson = (await ticketRes.json()) as { ticket?: string; message?: string; error?: string };
if (!ticketRes.ok || !ticketJson.ticket) {
  console.error(`❌ ticket refused (${ticketRes.status}): ${ticketJson.message ?? ticketJson.error ?? "unknown"}`);
  process.exit(1);
}
console.log(`✅ ticket issued`);

// --- 3. Call ---
const outDir = new URL(`../spike-output/test-call-${new Date().toISOString().replace(/[:.]/g, "-")}/`, import.meta.url).pathname;
await mkdir(outDir, { recursive: true });
const wsUrl = new URL(`/api/call/ws?ticket=${encodeURIComponent(ticketJson.ticket)}`, base);
wsUrl.protocol = wsUrl.protocol === "https:" ? "wss:" : "ws:";
const wsHeaders: Record<string, string> = { origin };
if (fakeIp) wsHeaders["x-real-ip"] = fakeIp;

const t0 = performance.now();
const ws = new WebSocket(wsUrl.toString(), { headers: wsHeaders });
ws.binaryType = "arraybuffer";

let turn = 0;
let sampleRate = 22_050;
let mummyAudio: Uint8Array[] = [];
let mummyTurn = 0;
let lastWordAt: number | null = null;
const latencies: number[] = [];
let streaming = false;
const silence = new Uint8Array(3200); // 100 ms at 16 kHz

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function speakLine(pcm: Uint8Array): Promise<void> {
  streaming = true;
  const frame = 3200;
  for (let i = 0; i < pcm.byteLength; i += frame) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(pcm.slice(i, i + frame));
    await sleep(100);
  }
  lastWordAt = performance.now();
  // Keep sending silence until Mummy starts thinking, like a real open mic.
  while (streaming && ws.readyState === WebSocket.OPEN) {
    ws.send(silence);
    await sleep(100);
  }
}

function saveMummyTurn(): void {
  if (mummyAudio.length === 0) return;
  const pcm = Buffer.concat(mummyAudio);
  void Bun.write(`${outDir}mummy-${++mummyTurn}.wav`, pcm16ToWav(pcm, sampleRate));
  mummyAudio = [];
}

ws.onopen = () => console.log(`✅ socket open after ${Math.round(performance.now() - t0)} ms`);
ws.onmessage = (e) => {
  if (e.data instanceof ArrayBuffer) {
    if (lastWordAt !== null) {
      latencies.push(performance.now() - lastWordAt);
      lastWordAt = null;
    }
    mummyAudio.push(new Uint8Array(e.data));
    return;
  }
  const parsed = serverMessage.safeParse(JSON.parse(String(e.data)));
  if (!parsed.success) return console.log(`? ${String(e.data)}`);
  const m = parsed.data;
  const at = `${((performance.now() - t0) / 1000).toFixed(1)}s`.padStart(6);
  switch (m.t) {
    case "connected":
      console.log(`${at}  connected · ${m.voice} voice · ${m.maxSeconds}s cap`);
      break;
    case "speak_start":
      sampleRate = m.sampleRate;
      console.log(`${at}  Mummy: ${m.text}`);
      break;
    case "speak_end":
      saveMummyTurn();
      ws.send(JSON.stringify({ t: "playback_done" }));
      break;
    case "listening": {
      const pcm = utterances[turn];
      if (!pcm) {
        console.log(`${at}  (no more lines, hanging up)`);
        ws.send(JSON.stringify({ t: "hangup" }));
        break;
      }
      console.log(`${at}  You:   ${set.lines[turn]}`);
      turn += 1;
      void speakLine(pcm);
      break;
    }
    case "you_final":
      console.log(`${at}  heard: ${m.text}`);
      break;
    case "thinking":
      streaming = false;
      break;
    case "notice":
      console.log(`${at}  ⚠️  ${m.text}`);
      break;
    case "ended":
      console.log(`${at}  ended (${m.reason}): ${m.text}`);
      break;
    default:
      break;
  }
};
ws.onclose = (e) => {
  saveMummyTurn();
  const sorted = [...latencies].sort((a, b) => a - b);
  const med = sorted.length ? Math.round(sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) : null;
  console.log(`\nclosed (${e.code}) · replies ${latencies.length} · last word → first audio: ${latencies.map((l) => Math.round(l)).join(", ")} ms · median ${med ?? "n/a"} ms`);
  console.log(`Mummy's audio in ${outDir.replace(/.*spike-output/, "spike-output")}`);
  process.exit(latencies.length > 0 ? 0 : 1);
};
