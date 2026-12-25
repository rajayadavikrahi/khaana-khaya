/**
 * bun run test:call <base-url> [--lang hi|en] [--origin <url>] [--user] [--notes] [--prepare] [--photo <jpg>] [--barge]
 *
 * --user     signed-in call as a throwaway test user (removed afterwards)
 * --notes    give that user Mummy's notes (nickname Chintu)
 * --prepare  ring first, answer after "ready" (tests prepare-while-ringing)
 * --photo    send this JPEG when Mummy asks for a plate photo
 * --barge    talk over Mummy's second sentence (tests interruption)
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
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { serverMessage } from "../shared/call-protocol";
import { pcm16ToWav } from "../server/audio/wav";
import { seal, sealJson } from "../server/crypto/seal";
import { db, schema } from "../server/db/client";
import { sarvam } from "../server/sarvam/client";
import { createTestUser, type TestUser } from "./lib/test-user";

const callerLines = {
  hi: {
    code: "hi-IN",
    speaker: "aditya_hi_conversational",
    lines: ["हाँ हाँ मम्मी, खा लिया मैंने।", "अरे बस Maggi खाई थी, time नहीं था।", "ठीक है, अभी पानी पीता हूँ।"],
  },
  mr: {
    code: "mr-IN",
    speaker: "nilesh_mr_conversation",
    lines: ["हो हो आई, जेवण झालं माझं.", "अगं फक्त Maggi खाल्ली, वेळच नव्हता.", "बरं बरं, आत्ता पाणी पितो."],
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
if (langArg !== "hi" && langArg !== "en" && langArg !== "mr") {
  console.error("--lang must be hi, en or mr");
  process.exit(1);
}
const set = callerLines[langArg];
const origin = arg("--origin") ?? new URL(base).origin;
const isLocal = /localhost|127\.0\.0\.1/.test(base);
const fakeIp = isLocal ? `test-${crypto.randomUUID().slice(0, 8)}` : undefined;
const asUser = process.argv.includes("--user");
const withNotes = process.argv.includes("--notes");
/** Give the test user a (fake) cloned voice, to test the fallback when it fails to load. */
const fakeClone = process.argv.includes("--fake-clone");
const prepare = process.argv.includes("--prepare");
const barge = process.argv.includes("--barge");
const photoPath = arg("--photo");
const drop = process.argv.includes("--drop");
let dropped = false;
let callId: string | null = null;
let testUser: TestUser | null = null;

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
if (asUser) {
  testUser = await createTestUser({ firstName: "Rohan" });
  headers.cookie = testUser.cookie;
  await db().update(schema.profile).set({ language: langArg }).where(eq(schema.profile.userId, testUser.id));
  if (fakeClone) {
    await db().insert(schema.mummy).values({ id: randomUUID(), userId: testUser.id, linkTokenHash: randomUUID(), linkExpiresAt: new Date(), status: "active", voiceKind: "cloned", language: langArg, sarvamVoiceIdSealed: seal("svc-test-not-real") });
  }
  if (withNotes) {
    await db()
      .insert(schema.mummy)
      .values({
        id: randomUUID(),
        userId: testUser.id,
        linkTokenHash: randomUUID(),
        linkExpiresAt: new Date(),
        status: "active",
        voiceKind: "stock",
        language: langArg,
        notesSealed: sealJson({ nickname: "Chintu", foodsLoved: ["rajma chawal"], foodsAvoided: ["karela"], habits: ["never drinks water"], reminderTimes: ["1:30 pm"], scoldings: ["Phone neeche rakh!"], neverSay: [] }),
        notesConfirmedAt: new Date(),
      });
  }
}
const ticketRes = await fetch(new URL(asUser ? "/api/call/user/ticket" : "/api/call/demo-ticket", base), {
  method: "POST",
  headers,
  body: JSON.stringify(asUser ? { mode: "now" } : { lang: langArg }),
});
const ticketJson = (await ticketRes.json()) as { ticket?: string; message?: string; error?: string };
if (!ticketRes.ok || !ticketJson.ticket) {
  console.error(`❌ ticket refused (${ticketRes.status}): ${ticketJson.message ?? ticketJson.error ?? "unknown"}`);
  await testUser?.remove();
  process.exit(1);
}
console.log(`✅ ticket issued${asUser ? " (signed-in user)" : ""}`);
callId = (JSON.parse(Buffer.from((ticketJson.ticket.split(".")[0] ?? ""), "base64url").toString()) as { callId: string }).callId;

// --- 3. Call ---
const outDir = new URL(`../spike-output/test-call-${new Date().toISOString().replace(/[:.]/g, "-")}/`, import.meta.url).pathname;
await mkdir(outDir, { recursive: true });
const wsUrl = new URL(`/api/call/ws?ticket=${encodeURIComponent(ticketJson.ticket)}${prepare ? "&prepare=1" : ""}`, base);
wsUrl.protocol = wsUrl.protocol === "https:" ? "wss:" : "ws:";
const wsHeaders: Record<string, string> = { origin };
if (fakeIp) wsHeaders["x-real-ip"] = fakeIp;
let sentencesThisTurn = 0;
/** For the sample recording: Mummy turns (by file index) and caller lines, in order. */
const captionLog: { who: "mummy" | "you"; text: string; turn: number }[] = [];
let barged = false;

const t0 = performance.now();
/** Bun's WebSocket takes headers; the DOM type in this tsconfig doesn't know that. */
const BunWebSocket = WebSocket as unknown as new (url: string, opts: { headers: Record<string, string> }) => WebSocket;
let ws = new BunWebSocket(wsUrl.toString(), { headers: wsHeaders });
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

const handleOpen = () => console.log(`✅ socket open after ${Math.round(performance.now() - t0)} ms`);
const handleMessage = (e: MessageEvent) => {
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
    case "ready":
      console.log(`${at}  ringing and ready; answering in 1.5 s`);
      setTimeout(() => {
        lastWordAt = performance.now();
        ws.send(JSON.stringify({ t: "answer" }));
      }, 1500);
      break;
    case "speak_start":
      sampleRate = m.sampleRate;
      sentencesThisTurn += 1;
      console.log(`${at}  Mummy: ${m.text}${m.interruptible ? "" : "  (can't be interrupted)"}`);
      captionLog.push({ who: "mummy", text: m.text, turn: mummyTurn + 1 });
      if (barge && !barged && m.interruptible && turn >= 1 && sentencesThisTurn >= 2) {
        barged = true;
        console.log(`${at}  (caller talks over Mummy; 1 sentence heard)`);
        ws.send(JSON.stringify({ t: "barge_in", heard: 1 }));
      }
      break;
    case "ask_photo":
      console.log(`${at}  📷 Mummy asked for a photo`);
      if (photoPath) {
        void Bun.file(photoPath)
          .arrayBuffer()
          .then((b) => ws.send(JSON.stringify({ t: "photo", data: `data:image/jpeg;base64,${Buffer.from(b).toString("base64")}` })));
      }
      break;
    case "photo_result":
      console.log(`${at}  📷 photo checked: ${m.isFood ? "food" : "not food"} (${m.dish})`);
      break;
    case "meter":
      console.log(`${at}  meter: ${Math.round(m.excuse * 100)}% bahana, ${m.status}`);
      break;
    case "gentle":
      console.log(`${at}  gentle mode: ${m.helplineName} ${m.numbers.join(" / ")}`);
      break;
    case "speak_end":
      saveMummyTurn();
      ws.send(JSON.stringify({ t: "playback_done" }));
      break;
    case "listening": {
      sentencesThisTurn = 0;
      if (drop && !dropped && turn === 1) {
        dropped = true;
        console.log(`${at}  ✂️  simulating a dropped network`);
        ws.close(4000, "test drop");
        void reconnect();
        break;
      }
      const pcm = utterances[turn];
      if (!pcm) {
        console.log(`${at}  (no more lines, hanging up)`);
        ws.send(JSON.stringify({ t: "hangup" }));
        break;
      }
      console.log(`${at}  You:   ${set.lines[turn]}`);
      captionLog.push({ who: "you", text: set.lines[turn] ?? "", turn });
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
const handleClose = async (e: CloseEvent) => {
  if (e.code === 4000) return; // our simulated drop
  saveMummyTurn();
  await Bun.write(`${outDir}captions.json`, JSON.stringify({ lang: langArg, captions: captionLog }, null, 2));
  if (testUser) {
    await new Promise((r) => setTimeout(r, 1500));
    const [row] = await db().select().from(schema.call).where(eq(schema.call.userId, testUser.id));
    console.log(`saved call: result ${row?.result ?? "?"}, dodged ${row?.dodged}, median ${row?.medianLatencyMs ?? "?"} ms, ₹${row?.costInr}, transcript kept: ${Boolean(row?.transcriptSealed)}`);
    await testUser.remove();
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const med = sorted.length ? Math.round(sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) : null;
  console.log(`\nclosed (${e.code}) · replies ${latencies.length} · last word → first audio: ${latencies.map((l) => Math.round(l)).join(", ")} ms · median ${med ?? "n/a"} ms`);
  console.log(`Mummy's audio in ${outDir.replace(/.*spike-output/, "spike-output")}`);
  process.exit(latencies.length > 0 ? 0 : 1);
};

function attach(w: WebSocket): void {
  w.binaryType = "arraybuffer";
  w.onopen = handleOpen;
  w.onmessage = handleMessage;
  w.onclose = (e) => void handleClose(e);
}

async function reconnect(): Promise<void> {
  const r = await fetch(new URL("/api/call/resume", base), { method: "POST", headers, body: JSON.stringify({ callId }) });
  const j = (await r.json()) as { ticket?: string; message?: string };
  if (!r.ok || !j.ticket) {
    console.error(`❌ resume refused (${r.status}): ${j.message ?? ""}`);
    process.exit(1);
  }
  console.log("✅ resume ticket issued; reconnecting");
  const u = new URL(`/api/call/ws?ticket=${encodeURIComponent(j.ticket)}`, base);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  ws = new BunWebSocket(u.toString(), { headers: wsHeaders });
  attach(ws);
}

attach(ws);
