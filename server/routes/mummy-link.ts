import { and, eq, gte } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { findLanguage } from "../../config/languages";
import type { MummyLang } from "../../config/mummy-copy";
import { pricingInr } from "../../config/pricing";
import { levelProblem } from "../audio/levels";
import { open, openBytes, openJson, seal, sealBytes, sealJson } from "../crypto/seal";
import { moodClip, moods } from "../../config/voices";
import { bestWindow } from "../audio/best-window";
import { pcm16ToWav } from "../audio/wav";
import { db, schema } from "../db/client";
import { allow } from "../guard/limits";
import { originAllowed } from "../guard/request";
import { spend } from "../ledger";
import { checkConsent, clearConsentPcm, consentSentence, newChallenge, takeConsentPcm } from "../mummy/consent";
import { findMummyByToken, type MummyRow } from "../mummy/link";
import { extractNotes, notesSchema } from "../mummy/notes";
import { cleanStyle, countWords, extractNewLines, extractStyle, measureProsody, mergeLines, prosodySchema, styleSchema } from "../mummy/style";
import { buildSample, cloneMummyVoice, deleteMummyVoice, previewVoice, speakWith } from "../mummy/voice";
import { transcribePcm } from "../sarvam/stt";

type Vars = { Variables: { mummy: MummyRow; childName: string; lang: MummyLang } };

export const mummyLinkRoutes = new Hono<Vars>();

const audioLimit = bodyLimit({ maxSize: 1_500_000, onError: (c) => c.json({ error: "too_large", message: "That recording is too long." }, 413) });
/** A minute of 16 kHz audio is ~2.6 MB as base64. Vercel allows 4.5 MB. */
const longAudioLimit = bodyLimit({ maxSize: 3_000_000, onError: (c) => c.json({ error: "too_large", message: "That recording is too long." }, 413) });

function decodePcm(b64: string, maxSeconds: number): Uint8Array | null {
  if (b64.length > (maxSeconds * 32_000 * 4) / 3 + 16) return null;
  const pcm = new Uint8Array(Buffer.from(b64, "base64"));
  return pcm.byteLength >= 3200 && pcm.byteLength % 2 === 0 ? pcm : null;
}

async function childNameFor(userId: string): Promise<string> {
  const [p] = await db().select({ firstName: schema.profile.firstName }).from(schema.profile).where(eq(schema.profile.userId, userId)).limit(1);
  if (p?.firstName) return p.firstName;
  const [u] = await db().select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
  return u?.name.split(" ")[0] ?? "your child";
}

mummyLinkRoutes.use("/:token/*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  const found = await findMummyByToken(c.req.param("token") ?? "");
  if (!found) return c.json({ error: "invalid_link" }, 404);
  if (found.expired) return c.json({ error: "expired_link", childName: await childNameFor(found.row.userId) }, 410);
  c.set("mummy", found.row);
  c.set("childName", await childNameFor(found.row.userId));
  c.set("lang", found.row.language === "en" ? "en" : "hi");
  await next();
});

async function state(c: Context<Vars>) {
  const m = c.get("mummy");
  let notes: unknown = null;
  if (m.notesSealed) notes = openJson(m.notesSealed);
  const moodRows = await db().select({ mood: schema.mummyMood.mood }).from(schema.mummyMood).where(eq(schema.mummyMood.mummyId, m.id));
  const style = m.styleSealed ? styleSchema.safeParse(openJson(m.styleSealed)) : null;
  return {
    moods: moodRows.map((r) => r.mood),
    phrases: style?.success ? style.data.phrases : [],
    childName: c.get("childName"),
    language: m.language,
    status: m.status,
    voiceKind: m.voiceKind,
    consentGiven: Boolean(m.consentAt),
    name: m.nameSealed ? open(m.nameSealed) : null,
    notes,
    notesConfirmed: Boolean(m.notesConfirmedAt),
    dodgeAlertAgreed: m.dodgeAlertAgreed,
  };
}

mummyLinkRoutes.get("/:token/state", async (c) => c.json(await state(c)));

mummyLinkRoutes.post("/:token/language", async (c) => {
  const body = z.object({ language: z.enum(["hi", "en"]) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  await db().update(schema.mummy).set({ language: body.data.language, updatedAt: new Date() }).where(eq(schema.mummy.id, c.get("mummy").id));
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/challenge", async (c) => {
  const body = z.object({ name: z.string().trim().min(1).max(40) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "Please write your name." }, 400);
  const code = await newChallenge(c.get("mummy").id);
  return c.json({ sentence: consentSentence(c.get("lang"), body.data.name, c.get("childName"), code) });
});

mummyLinkRoutes.post("/:token/consent", audioLimit, async (c) => {
  const body = z.object({ name: z.string().trim().min(1).max(40), pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  const pcm = body.success ? decodePcm(body.data.pcm, 25) : null;
  if (!body.success || !pcm) return c.json({ error: "invalid", message: "That recording didn't arrive. Please try again." }, 400);
  const problem = levelProblem(pcm, 3);
  if (problem) return c.json({ ok: false, advice: problem }, 422);
  const m = c.get("mummy");
  if (!(await allow("consent", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today. Please try again tomorrow." }, 429);
  const lang = findLanguage(m.language);
  const r = await checkConsent({ mummyId: m.id, lang: c.get("lang"), sttCode: lang?.sttCode ?? "hi-IN", name: body.data.name, child: c.get("childName"), pcm });
  await spend("consent", r.costInr, {}, m.userId);
  if (!r.ok) return c.json({ ok: false, advice: r.reason === "no_challenge" ? "new_code" : "not_clear" }, 422);
  await db()
    .update(schema.mummy)
    .set({ nameSealed: seal(body.data.name), consentTranscriptSealed: seal(r.transcript), consentScore: r.score.toFixed(3), consentAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.mummy.id, m.id));
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/voice", longAudioLimit, async (c) => {
  const body = z.object({ pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  // Up to a minute of natural talk; the cleanest 14 s becomes her voice.
  const pcm = body.success ? decodePcm(body.data.pcm, 62) : null;
  if (!pcm) return c.json({ error: "invalid", message: "That recording didn't arrive. Please try again." }, 400);
  const problem = levelProblem(pcm, 4);
  if (problem) return c.json({ ok: false, advice: problem }, 422);
  const m = c.get("mummy");
  if (!(await allow("clone", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today. Please try again tomorrow." }, 429);
  const consentPcm = await takeConsentPcm(m.id);
  if (!consentPcm || !m.consentAt) return c.json({ ok: false, advice: "consent_again" }, 409);
  const lang = findLanguage(m.language);
  const r = await cloneMummyVoice(m, buildSample(consentPcm, pcm), lang?.cloneCode ?? "hi-IN");
  if (!r.ok) return c.json({ ok: false, advice: r.advice }, 422);
  await clearConsentPcm(m.id);
  return c.json({ ok: true, mode: r.mode });
});

const previewText = { hi: "अरे बेटा, खाना खाया? सच बताना, मुझे सब पता चल जाता है।", en: "Did you eat, beta? Tell me the truth, I always find out." } as const;

mummyLinkRoutes.post("/:token/preview", async (c) => {
  const m = c.get("mummy");
  if (m.voiceKind !== "cloned") return c.json({ error: "no_voice" }, 409);
  if (!(await allow("preview", m.id))) return c.json({ error: "rate_limited", message: "That's enough previews for today." }, 429);
  const lang = findLanguage(m.language);
  const r = await previewVoice(m, previewText[c.get("lang")], lang?.cloneCode ?? "hi-IN");
  await spend("preview", r.costInr, {}, m.userId);
  return new Response(new Uint8Array(r.wav), { status: 200, headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
});

/* ---------- Mood clips: calm, scold, happy ---------- */

const moodSay = {
  hi: { calm: "बेटा, आराम से खाना खा लेना, मैं यहीं हूँ।", scold: "फिर से नहीं खाया? झूठ मत बोलो, अभी plate दिखाओ!", happy: "अरे वाह! खाना खा लिया? मेरा बच्चा, बहुत अच्छा!" },
  en: { calm: "Eat slowly, beta, I'm right here.", scold: "Skipped again? Don't lie to me, show me the plate right now!", happy: "Oh wow, you ate? That's my child, so good!" },
} as const;

mummyLinkRoutes.post("/:token/mood", audioLimit, async (c) => {
  const body = z.object({ mood: z.enum(moods), pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  const pcm = body.success ? decodePcm(body.data.pcm, moodClip.maxSeconds + 6) : null;
  if (!body.success || !pcm) return c.json({ error: "invalid", message: "That recording didn't arrive. Please try again." }, 400);
  const m = c.get("mummy");
  if (m.voiceKind !== "cloned") return c.json({ error: "no_voice", message: "Record your voice first." }, 409);
  const problem = levelProblem(pcm, moodClip.minSeconds);
  if (problem) return c.json({ ok: false, advice: problem }, 422);
  if (measureProsody(pcm).voicedSeconds < 3) return c.json({ ok: false, advice: "too_short" }, 422);
  if (!(await allow("mood", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today." }, 429);
  const clip = pcm.byteLength / 32_000 > moodClip.maxSeconds ? bestWindow(pcm, moodClip.maxSeconds).pcm : pcm;
  const wav = pcm16ToWav(new Uint8Array(clip), 16_000);
  const seconds = (clip.byteLength / 32_000).toFixed(1);
  await db()
    .insert(schema.mummyMood)
    .values({ mummyId: m.id, mood: body.data.mood, clipSealed: sealBytes(wav), seconds })
    .onConflictDoUpdate({ target: [schema.mummyMood.mummyId, schema.mummyMood.mood], set: { clipSealed: sealBytes(wav), seconds, createdAt: new Date() } });
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/mood-preview", async (c) => {
  const body = z.object({ mood: z.enum(moods) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const m = c.get("mummy");
  const [row] = await db().select().from(schema.mummyMood).where(and(eq(schema.mummyMood.mummyId, m.id), eq(schema.mummyMood.mood, body.data.mood))).limit(1);
  if (!row) return c.json({ error: "no_clip" }, 404);
  if (!(await allow("moodPreview", m.id))) return c.json({ error: "rate_limited", message: "That's enough previews for today." }, 429);
  const lang = findLanguage(m.language);
  const r = await speakWith({ kind: "ref_audio", base64: Buffer.from(openBytes(row.clipSealed)).toString("base64") }, moodSay[c.get("lang")][body.data.mood], lang?.cloneCode ?? "hi-IN");
  await spend("preview", r.costInr, {}, m.userId);
  return new Response(new Uint8Array(r.wav), { status: 200, headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
});

mummyLinkRoutes.post("/:token/mood-delete", async (c) => {
  const body = z.object({ mood: z.enum(moods) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  await db().delete(schema.mummyMood).where(and(eq(schema.mummyMood.mummyId, c.get("mummy").id), eq(schema.mummyMood.mood, body.data.mood)));
  return c.json({ ok: true });
});

/* ---------- New lines, any time ---------- */

mummyLinkRoutes.post("/:token/lines/listen", audioLimit, async (c) => {
  const body = z.object({ pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  const pcm = body.success ? decodePcm(body.data.pcm, 29) : null;
  if (!pcm) return c.json({ error: "invalid", message: "That recording didn't arrive. Please try again." }, 400);
  const problem = levelProblem(pcm, 2);
  if (problem) return c.json({ ok: false, advice: problem }, 422);
  const m = c.get("mummy");
  if (!(await allow("linesAdd", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today." }, 429);
  const lang = findLanguage(m.language);
  const heard = await transcribePcm(pcm, lang?.sttCode ?? "hi-IN");
  const r = heard.text.trim().length > 2 ? await extractNewLines(heard.text) : { lines: [], costInr: 0 };
  await spend("notes", (heard.seconds / 60) * pricingInr.speechToTextPerMinute + r.costInr, { sttSeconds: Math.round(heard.seconds) }, m.userId);
  return c.json({ ok: true, heard: heard.text, lines: r.lines });
});

mummyLinkRoutes.post("/:token/lines/save", async (c) => {
  const body = z.object({ lines: z.array(z.string().trim().min(1).max(80)).min(1).max(6) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const m = c.get("mummy");
  const current = m.styleSealed ? styleSchema.safeParse(openJson(m.styleSealed)) : null;
  const next = mergeLines(current?.success ? current.data : null, body.data.lines);
  await db().update(schema.mummy).set({ styleSealed: sealJson(next), updatedAt: new Date() }).where(eq(schema.mummy.id, m.id));
  return c.json({ ok: true, phrases: next.phrases });
});

mummyLinkRoutes.post("/:token/lines/remove", async (c) => {
  const body = z.object({ line: z.string().trim().min(1).max(80) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const m = c.get("mummy");
  const current = m.styleSealed ? styleSchema.safeParse(openJson(m.styleSealed)) : null;
  if (!current?.success) return c.json({ ok: true, phrases: [] });
  const next = { ...current.data, phrases: current.data.phrases.filter((p) => p !== body.data.line) };
  await db().update(schema.mummy).set({ styleSealed: sealJson(next), updatedAt: new Date() }).where(eq(schema.mummy.id, m.id));
  return c.json({ ok: true, phrases: next.phrases });
});

/* ---------- Her weekly summary (only if the child shares it) ---------- */

mummyLinkRoutes.get("/:token/summary", async (c) => {
  const m = c.get("mummy");
  const [p] = await db().select({ share: schema.profile.shareSummary, tz: schema.profile.timeZone }).from(schema.profile).where(eq(schema.profile.userId, m.userId)).limit(1);
  if (!p?.share) return c.json({ shared: false });
  const since = new Date(Date.now() - 7 * 86_400_000);
  const rows = await db()
    .select({ result: schema.call.result, dodged: schema.call.dodged, endReason: schema.call.endReason, reminderKind: schema.call.reminderKind, startedAt: schema.call.startedAt, seconds: schema.call.durationSeconds })
    .from(schema.call)
    .where(and(eq(schema.call.userId, m.userId), gte(schema.call.startedAt, since)));
  const answered = rows.filter((r) => r.endReason !== "no_answer" && (r.seconds ?? 0) > 0);
  const meals = new Set(["breakfast", "lunch", "dinner"]);
  const days = new Set(answered.filter((r) => r.result === "done").map((r) => r.startedAt.toISOString().slice(0, 10)));
  return c.json({
    shared: true,
    calls: answered.length,
    mealsEaten: answered.filter((r) => r.result === "done" && (!r.reminderKind || meals.has(r.reminderKind))).length,
    water: answered.filter((r) => r.result === "done" && r.reminderKind === "water").length,
    dodges: answered.filter((r) => r.dodged).length,
    daysWithAMeal: days.size,
    lastCall: answered.length ? answered.reduce((a, b) => (a.startedAt > b.startedAt ? a : b)).startedAt.toISOString() : null,
  });
});

mummyLinkRoutes.post("/:token/notes/chunk", audioLimit, async (c) => {
  const body = z.object({ pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  const pcm = body.success ? decodePcm(body.data.pcm, 29) : null;
  if (!pcm) return c.json({ error: "invalid" }, 400);
  const m = c.get("mummy");
  if (!(await allow("notesChunk", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today." }, 429);
  const lang = findLanguage(m.language);
  const r = await transcribePcm(pcm, lang?.sttCode ?? "hi-IN");
  await spend("notes", (r.seconds / 60) * pricingInr.speechToTextPerMinute, { sttSeconds: Math.round(r.seconds) }, m.userId);
  // Her rhythm, measured from this piece of audio. The audio itself is not kept.
  return c.json({ text: r.text, prosody: { ...measureProsody(pcm), words: countWords(r.text) } });
});

mummyLinkRoutes.post("/:token/notes/extract", async (c) => {
  const body = z
    .object({ transcript: z.string().trim().min(3).max(6000), prosody: z.array(prosodySchema).max(12).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "We didn't catch anything. Please speak again." }, 400);
  const m = c.get("mummy");
  if (!(await allow("notesExtract", m.id))) return c.json({ error: "rate_limited", message: "Too many tries today." }, 429);
  const [r, s] = await Promise.all([extractNotes(body.data.transcript, m.language), extractStyle(body.data.transcript, body.data.prosody ?? []).catch(() => null)]);
  await spend("notes", r.costInr + (s?.costInr ?? 0), { ...r.usage, styleTokens: (s?.usage.llmInputTokens ?? 0) + (s?.usage.llmOutputTokens ?? 0) }, m.userId);
  return c.json({ notes: r.notes, style: s?.style ?? null });
});

mummyLinkRoutes.post("/:token/notes/confirm", async (c) => {
  const body = z.object({ notes: notesSchema, style: styleSchema.nullable().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "Some notes are too long." }, 400);
  const m = c.get("mummy");
  const style = body.data.style ? cleanStyle(body.data.style) : null;
  await db()
    .update(schema.mummy)
    .set({
      notesSealed: sealJson(body.data.notes),
      ...(body.data.style !== undefined ? { styleSealed: style ? sealJson(style) : null } : {}),
      notesConfirmedAt: new Date(),
      status: m.voiceKind === "none" ? m.status : "active",
      voiceKind: m.voiceKind === "none" ? "stock" : m.voiceKind,
      updatedAt: new Date(),
    })
    .where(eq(schema.mummy.id, m.id));
  return c.json({ ok: true });
});

const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

mummyLinkRoutes.post("/:token/dodge-alert", async (c) => {
  const body = z.object({ agree: z.boolean(), subscription: pushSubscriptionSchema.nullable() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  await db()
    .update(schema.mummy)
    .set({
      dodgeAlertAgreed: body.data.agree,
      pushSubscriptionSealed: body.data.agree && body.data.subscription ? sealJson(body.data.subscription) : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.mummy.id, c.get("mummy").id));
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/stock", async (c) => {
  const m = c.get("mummy");
  if (m.voiceKind === "cloned") return c.json({ error: "has_voice" }, 409);
  await db().update(schema.mummy).set({ voiceKind: "stock", status: "active", updatedAt: new Date() }).where(eq(schema.mummy.id, m.id));
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/pause", async (c) => {
  const body = z.object({ paused: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  await db()
    .update(schema.mummy)
    .set({ status: body.data.paused ? "paused" : "active", updatedAt: new Date() })
    .where(eq(schema.mummy.id, c.get("mummy").id));
  return c.json({ ok: true });
});

mummyLinkRoutes.post("/:token/delete-voice", async (c) => {
  const r = await deleteMummyVoice(c.get("mummy"));
  return c.json({ ok: true, sarvamConfirmed: r.sarvamConfirmed });
});
