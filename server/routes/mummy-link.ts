import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { findLanguage } from "../../config/languages";
import type { MummyLang } from "../../config/mummy-copy";
import { pricingInr } from "../../config/pricing";
import { levelProblem } from "../audio/levels";
import { open, openJson, seal, sealJson } from "../crypto/seal";
import { db, schema } from "../db/client";
import { allow } from "../guard/limits";
import { originAllowed } from "../guard/request";
import { spend } from "../ledger";
import { checkConsent, clearConsentPcm, consentSentence, newChallenge, takeConsentPcm } from "../mummy/consent";
import { findMummyByToken, type MummyRow } from "../mummy/link";
import { extractNotes, notesSchema } from "../mummy/notes";
import { cleanStyle, countWords, extractStyle, measureProsody, prosodySchema, styleSchema } from "../mummy/style";
import { buildSample, cloneMummyVoice, deleteMummyVoice, previewVoice } from "../mummy/voice";
import { transcribePcm } from "../sarvam/stt";

type Vars = { Variables: { mummy: MummyRow; childName: string; lang: MummyLang } };

export const mummyLinkRoutes = new Hono<Vars>();

const audioLimit = bodyLimit({ maxSize: 1_500_000, onError: (c) => c.json({ error: "too_large", message: "That recording is too long." }, 413) });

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

function state(c: Context<Vars>) {
  const m = c.get("mummy");
  let notes: unknown = null;
  if (m.notesSealed) notes = openJson(m.notesSealed);
  return {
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

mummyLinkRoutes.get("/:token/state", (c) => c.json(state(c)));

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

mummyLinkRoutes.post("/:token/voice", audioLimit, async (c) => {
  const body = z.object({ pcm: z.string() }).safeParse(await c.req.json().catch(() => null));
  const pcm = body.success ? decodePcm(body.data.pcm, 20) : null;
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
