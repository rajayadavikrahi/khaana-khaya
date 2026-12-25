/**
 * bun run test:mummy-flow [base-url]
 *
 * Runs Mummy's whole setup through the real API with a synthetic voice:
 * consent (with the code), voice clone, preview, notes, dodge alert, delete
 * (confirmed on Sarvam), then removes the test user. Costs about ₹1.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { SarvamAI } from "sarvamai";
import { db, schema } from "../server/db/client";
import { createMummyLink } from "../server/mummy/link";
import { sarvam } from "../server/sarvam/client";

const base = process.argv[2] ?? "http://localhost:5173";
const origin = new URL(base).origin;
const headers = { "content-type": "application/json", origin, "x-real-ip": `mummy-test-${randomUUID().slice(0, 6)}` };

async function say(text: string, speaker = "roopa_hi_companion"): Promise<string> {
  const r = await sarvam().textToSpeech.convert({
    text,
    language_code: "hi-IN",
    speaker: speaker as SarvamAI.TextToSpeechSpeaker,
    model: "bulbul:v4-flash",
    speech_sample_rate: 16_000,
    output_audio_codec: "linear16",
  });
  return Buffer.from(r.audios.join(""), "base64").toString("base64");
}

async function post(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const r = await fetch(`${base}/api/m/${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, json: type.includes("json") ? await r.json() : { bytes: (await r.arrayBuffer()).byteLength } };
}

const userId = `test-${randomUUID()}`;
let failed = false;
const check = (ok: boolean, label: string, extra?: unknown) => {
  console.log(`${ok ? "✅" : "❌"} ${label}${extra === undefined ? "" : ` ${JSON.stringify(extra).slice(0, 200)}`}`);
  if (!ok) failed = true;
};

await db().insert(schema.user).values({ id: userId, name: "Rohan Test", email: `${userId}@example.invalid`, emailVerified: true });
await db().insert(schema.profile).values({ userId, adultConfirmedAt: new Date(), firstName: "Rohan" });
try {
  const link = await createMummyLink(userId, "hi");
  const token = link.url.split("/m/")[1] ?? "";
  check(token.length > 20, "private link created");

  const st = await fetch(`${base}/api/m/${token}/state`, { headers });
  check(st.status === 200, "state loads", await st.json());

  const ch = await post(`${token}/challenge`, { name: "सुनीता" });
  const sentence = (ch.json as { sentence?: string }).sentence ?? "";
  check(ch.status === 200 && /\d\d/.test(sentence), "challenge with a code", sentence);

  // A wrong code must fail.
  const wrong = await post(`${token}/consent`, { name: "सुनीता", pcm: await say(sentence.replace(/\d\d/, "12")) });
  check(wrong.status === 422, "consent with the wrong code is refused", wrong.json);

  const ch2 = await post(`${token}/challenge`, { name: "सुनीता" });
  const sentence2 = (ch2.json as { sentence?: string }).sentence ?? "";
  const ok = await post(`${token}/consent`, { name: "सुनीता", pcm: await say(sentence2) });
  check(ok.status === 200, "consent with the right code passes", ok.json);

  const lines = await say("बेटा, आज मैंने राजमा चावल बनाया है। तुम भी time पे खाना खाया करो, और पानी पीना मत भूलना। मैं रोज़ याद दिलाऊँगी।");
  const voice = await post(`${token}/voice`, { pcm: lines });
  check(voice.status === 200, "voice cloned", voice.json);

  const preview = await post(`${token}/preview`, {});
  check(preview.status === 200 && ((preview.json as { bytes?: number }).bytes ?? 0) > 10_000, "preview audio", preview.json);

  const talk = await say("उसको हम चिंटू बुलाते हैं। वो पानी बिल्कुल नहीं पीता, और नाश्ता छोड़ देता है। राजमा चावल बहुत पसंद है, करेला नहीं खाता। दोपहर डेढ़ बजे याद दिलाना। मैं उससे बोलती हूँ, अरे पागल, पानी पी ले!");
  const chunk = await post(`${token}/notes/chunk`, { pcm: talk });
  const cj = chunk.json as { text?: string; prosody?: { voicedSeconds: number; words: number } };
  const text = cj.text ?? "";
  check(chunk.status === 200 && text.length > 10, "notes transcribed", text);
  check(Boolean(cj.prosody && cj.prosody.voicedSeconds > 2 && cj.prosody.words > 5), "her rhythm measured from the audio", cj.prosody);
  const ex = await post(`${token}/notes/extract`, { transcript: text, prosody: cj.prosody ? [cj.prosody] : [] });
  const exj = ex.json as { notes: unknown; style?: { phrases: string[]; pace: number } | null };
  check(ex.status === 200, "notes extracted", exj.notes);
  check(Boolean(exj.style && exj.style.pace >= 0.85 && exj.style.pace <= 1.25), "her style learned", exj.style);
  const conf = await post(`${token}/notes/confirm`, { notes: exj.notes, style: exj.style ?? null });
  check(conf.status === 200, "notes and style confirmed");

  // Mood clips: her scolding voice becomes the voice for scolding lines.
  const angry = await say("फिर से नहीं खाया? झूठ मत बोलो मुझसे, अभी के अभी plate की photo भेजो, समझे? बहुत हो गया अब!");
  const mood = await post(`${token}/mood`, { mood: "scold", pcm: angry });
  check(mood.status === 200, "scolding clip saved", mood.json);
  const mp = await fetch(`${base}/api/m/${token}/mood-preview`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ mood: "scold" }) });
  const mpBytes = (await mp.arrayBuffer()).byteLength;
  check(mp.status === 200 && mpBytes > 10_000, "scolding preview in her mood voice", { bytes: mpBytes });
  const moodState = await fetch(`${base}/api/m/${token}/state`).then((r) => r.json() as Promise<{ moods: string[] }>);
  check(moodState.moods.includes("scold"), "state lists her moods", moodState.moods);

  // New lines any time, from a short voice note.
  const note = await say("दिवाली पे घर आ जाना बेटा। और सुनो, रात को जल्दी सो जाना।");
  const heard = await post(`${token}/lines/listen`, { pcm: note });
  const newLines = (heard.json as { lines?: string[] }).lines ?? [];
  check(heard.status === 200 && newLines.length > 0, "new lines heard, word for word", newLines);
  const saved = await post(`${token}/lines/save`, { lines: newLines });
  check(saved.status === 200 && ((saved.json as { phrases?: string[] }).phrases ?? []).includes(newLines[0] ?? "-"), "new lines saved first", saved.json);

  // Her weekly summary stays private until the child shares it.
  const sum = await fetch(`${base}/api/m/${token}/summary`).then((r) => r.json() as Promise<{ shared: boolean }>);
  check(sum.shared === false, "summary hidden until the child shares it");

  const dodge = await post(`${token}/dodge-alert`, { agree: true, subscription: null });
  check(dodge.status === 200, "dodge alert agreed");

  const pause = await post(`${token}/pause`, { paused: true });
  check(pause.status === 200, "voice paused");

  const del = await post(`${token}/delete-voice`, {});
  check(del.status === 200 && (del.json as { sarvamConfirmed?: boolean }).sarvamConfirmed === true, "voice deleted, Sarvam confirms 404", del.json);
  const [after] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId));
  check(after?.sarvamVoiceIdSealed === null && after.voiceSampleSealed === null, "voice and sample gone from our database");
  const moodsLeft = after ? await db().select().from(schema.mummyMood).where(eq(schema.mummyMood.mummyId, after.id)) : [];
  check(moodsLeft.length === 0, "mood clips gone with her voice");

  const bad = await fetch(`${base}/api/m/not-a-real-token-xxxxxxxxxxxx/state`);
  check(bad.status === 404, "unknown link is refused");
} finally {
  await db().delete(schema.user).where(eq(schema.user.id, userId));
  console.log("🧹 test user removed");
}
process.exit(failed ? 1 : 0);
