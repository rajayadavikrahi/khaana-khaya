import { and, eq, gte, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { SarvamAI } from "sarvamai";
import { findLanguage } from "../../config/languages";
import { models } from "../../config/models";
import { pricingInr } from "../../config/pricing";
import { moodProsody, type Mood } from "../../config/voices";
import { allowance, planOf } from "../billing/plan";
import { generateReply } from "../call/brain";
import { mummySystemPrompt, splitMood, type ReminderKind } from "../call/prompts";
import { open, openBytes, openJson, seal } from "../crypto/seal";
import { db, schema } from "../db/client";
import { allow } from "../guard/limits";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { spend } from "../ledger";
import { notesForPrompt, notesSchema } from "../mummy/notes";
import { styleForPrompt, styleSchema } from "../mummy/style";
import { speakWith, voiceSourceFor } from "../mummy/voice";
import { redis } from "../redis";
import { isCloneLanguageCode, type VoiceSource } from "../sarvam/cloned-voice";
import { sarvam } from "../sarvam/client";
import { hardLimitBroken } from "../../shared/safety";

/**
 * A missed call becomes a short voice note from Mummy: written in her style,
 * spoken in her voice (her scolding clip when she has one), only when the child
 * opens it. Nothing is stored except the text, sealed, for a day.
 */
export const voiceNoteRoutes = new Hono<UserVars>();
voiceNoteRoutes.use("*", requireUser, requireAdult);

const NOTE_TTL = 86_400;

voiceNoteRoutes.get("/:id", async (c) => {
  const u = c.get("user");
  const id = c.req.param("id");
  const [row] = await db()
    .select()
    .from(schema.call)
    .where(and(eq(schema.call.id, id), eq(schema.call.userId, u.id), eq(schema.call.endReason, "no_answer"), gte(schema.call.startedAt, new Date(Date.now() - 2 * 86_400_000))))
    .limit(1);
  if (!row) return c.json({ error: "not_found", message: "This voice note has expired." }, 404);
  const plan = await planOf(u);
  if ((await allowance(u.id, plan.entitlements)).callSeconds === 0) return c.json({ error: "plan_limit", message: "That's this month's calls, so Mummy can't leave a voice note. See the Plan page." }, 402);
  if (!(await allow("voiceNote", u.id))) return c.json({ error: "rate_limited", message: "That's enough voice notes for today." }, 429);

  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  const [p] = await db().select({ firstName: schema.profile.firstName, addressAs: schema.profile.addressAs, language: schema.profile.language }).from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const lang = findLanguage(m?.language ?? p?.language ?? "hi") ?? findLanguage("hi");
  if (!lang) return c.json({ error: "invalid_language" }, 400);

  // The words: written once, kept sealed for a day so replays say the same thing.
  let cost = 0;
  let text = "";
  let mood: Mood = "scold";
  const cached = await redis().get<string>(`note:${id}`);
  if (cached) {
    const parsed = JSON.parse(open(cached)) as { text: string; mood: Mood };
    text = parsed.text;
    mood = parsed.mood;
  } else {
    const notes = m?.notesSealed ? notesSchema.safeParse(openJson(m.notesSealed)) : null;
    const style = m?.styleSealed ? styleSchema.safeParse(openJson(m.styleSealed)) : null;
    const system = mummySystemPrompt({
      language: lang,
      nickname: (notes?.success ? notes.data.nickname : null) ?? p?.firstName ?? null,
      demo: false,
      notes: notes?.success ? notesForPrompt(notes.data) || null : null,
      style: style?.success ? styleForPrompt(style.data, lang.name) : null,
      reminderKind: (row.reminderKind as ReminderKind | null) ?? null,
      addressAs: p?.addressAs ?? "neutral",
    });
    const sentences: string[] = [];
    const r = await generateReply({
      turns: [
        { role: "system", content: system },
        { role: "user", content: `(They didn't pick up your call. Leave a short voice note: one or two sentences, under 25 words, then stop. ${lang.id === "en" ? "English, Latin script only." : ""})` },
      ],
      signal: AbortSignal.timeout(15_000),
      sessionId: `note-${id}`,
      onSentence: (s) => sentences.push(s),
    });
    cost += (r.inputTokens / 1e6) * pricingInr.chat105b.inputPerMillionTokens + (r.outputTokens / 1e6) * pricingInr.chat105b.outputPerMillionTokens;
    for (const s of sentences.slice(0, 2)) {
      const split = splitMood(s);
      if (split.mood) mood = split.mood;
      if (split.text && !hardLimitBroken(split.text)) text += `${text ? " " : ""}${split.text}`;
    }
    if (!text) return c.json({ error: "no_note", message: "Mummy couldn't leave a note this time. Call her back instead." }, 502);
    await redis().set(`note:${id}`, seal(JSON.stringify({ text, mood })), { ex: NOTE_TTL });
  }

  // The voice: her mood clip, else her saved voice, else the stock voice with mood pitch and loudness.
  let wav: Uint8Array;
  const source = m ? voiceSourceFor(m) : null;
  if (source && isCloneLanguageCode(lang.cloneCode)) {
    let voice: VoiceSource = source;
    const [clip] = await db().select().from(schema.mummyMood).where(and(eq(schema.mummyMood.mummyId, m?.id ?? ""), eq(schema.mummyMood.mood, mood))).limit(1);
    if (clip) voice = { kind: "ref_audio", base64: Buffer.from(openBytes(clip.clipSealed)).toString("base64") };
    const r = await speakWith(voice, text, lang.cloneCode);
    wav = r.wav;
    cost += r.costInr;
  } else {
    const pros = moodProsody[mood];
    const r = await sarvam().textToSpeech.convert(
      {
        text,
        language_code: lang.cloneCode as SarvamAI.TextToSpeechLanguage,
        speaker: (lang.stockSpeaker ?? "roopa_hi_companion") as SarvamAI.TextToSpeechSpeaker,
        model: models.stockVoice.model,
        pace: pros.pace,
        pitch: pros.pitch,
        loudness: pros.loudness,
      },
      { timeoutInSeconds: 20, maxRetries: 1 },
    );
    wav = Uint8Array.from(Buffer.from(r.audios.join(""), "base64"));
    cost += (text.length / 1000) * pricingInr.textToSpeechPer1000Chars;
  }
  await spend("voice_note", cost, { ttsChars: text.length }, u.id);
  // Counts toward this month's allowance, like a call.
  await db().update(schema.call).set({ costInr: sql`${schema.call.costInr} + ${cost.toFixed(4)}` }).where(eq(schema.call.id, id));
  return c.json({ text, mood, reminderKind: row.reminderKind, at: row.startedAt.toISOString(), audio: Buffer.from(wav).toString("base64") });
});
