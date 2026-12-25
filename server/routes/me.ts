import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { findLanguage } from "../../config/languages";
import { open, seal } from "../crypto/seal";
import { db, schema } from "../db/client";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { originAllowed } from "../guard/request";
import { createMummyLink, hashToken } from "../mummy/link";

export const meRoutes = new Hono<UserVars>();

meRoutes.use("*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
meRoutes.use("*", requireUser);

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{8,20}$/, { error: "Enter a phone number with digits only, like +91 98765 43210." })
  .nullable();

export async function loadMe(userId: string) {
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, userId)).limit(1);
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
  return { profile: p ?? null, mummy: m ?? null };
}

meRoutes.get("/", async (c) => {
  const u = c.get("user");
  const { profile, mummy } = await loadMe(u.id);
  return c.json({
    user: { name: u.name, email: u.email, image: u.image },
    adultConfirmed: Boolean(profile?.adultConfirmedAt),
    profile: profile && {
      firstName: profile.firstName,
      addressAs: profile.addressAs,
      language: profile.language,
      timeZone: profile.timeZone,
      quietStart: profile.quietStart,
      quietEnd: profile.quietEnd,
      dodgeAlertAgreed: profile.dodgeAlertAgreed,
      shareSummary: profile.shareSummary,
      userPhone: profile.userPhoneSealed ? open(profile.userPhoneSealed) : null,
      mummyPhone: profile.mummyPhoneSealed ? open(profile.mummyPhoneSealed) : null,
    },
    mummy: mummy && {
      status: mummy.status,
      voiceKind: mummy.voiceKind,
      language: mummy.language,
      consentGiven: Boolean(mummy.consentAt),
      notesConfirmed: Boolean(mummy.notesConfirmedAt),
      dodgeAlertAgreed: mummy.dodgeAlertAgreed,
      linkExpiresAt: mummy.linkExpiresAt.toISOString(),
    },
  });
});

const adultBody = z.object({
  confirm: z.literal(true),
  firstName: z.string().trim().min(1).max(40),
  addressAs: z.enum(["son", "daughter", "neutral"]).default("neutral"),
  timeZone: z.string().max(64).optional(),
  language: z.string().max(5).optional(),
});

meRoutes.post("/adult", async (c) => {
  const body = adultBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "Confirm you are 18 or older and tell us your first name." }, 400);
  const u = c.get("user");
  const tz = body.data.timeZone && Intl.supportedValuesOf("timeZone").includes(body.data.timeZone) ? body.data.timeZone : "Asia/Kolkata";
  const lang = body.data.language && findLanguage(body.data.language)?.enabled ? body.data.language : "hi";
  await db()
    .insert(schema.profile)
    .values({ userId: u.id, adultConfirmedAt: new Date(), firstName: body.data.firstName, addressAs: body.data.addressAs, timeZone: tz, language: lang })
    .onConflictDoUpdate({ target: schema.profile.userId, set: { adultConfirmedAt: new Date(), firstName: body.data.firstName, addressAs: body.data.addressAs, timeZone: tz, updatedAt: new Date() } });
  return c.json({ ok: true });
});

const linkBody = z.object({
  language: z.string().max(5),
  dodgeAlertAgreed: z.boolean(),
  userPhone: phone,
  mummyPhone: phone,
});

meRoutes.post("/mummy-link", requireAdult, async (c) => {
  const body = linkBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: body.error.issues[0]?.message ?? "Check the form." }, 400);
  const lang = findLanguage(body.data.language);
  if (!lang?.enabled) return c.json({ error: "invalid_language", message: "Pick one of the live languages." }, 400);
  const u = c.get("user");
  await db()
    .update(schema.profile)
    .set({
      dodgeAlertAgreed: body.data.dodgeAlertAgreed,
      userPhoneSealed: body.data.userPhone ? seal(body.data.userPhone) : null,
      mummyPhoneSealed: body.data.mummyPhone ? seal(body.data.mummyPhone) : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.profile.userId, u.id));
  const link = await createMummyLink(u.id, lang.id);
  return c.json({ url: link.url, expiresAt: link.expiresAt.toISOString() });
});

/** If Mummy can't or won't record, use the stock AI Mummy voice. Everything else works the same. */
meRoutes.post("/use-stock-voice", requireAdult, async (c) => {
  const u = c.get("user");
  const [m] = await db().select({ id: schema.mummy.id, voiceKind: schema.mummy.voiceKind }).from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  if (m?.voiceKind === "cloned") return c.json({ error: "has_voice", message: "Mummy has recorded her voice. Only she can delete it, from her link." }, 409);
  if (m) {
    await db().update(schema.mummy).set({ voiceKind: "stock", status: "active", updatedAt: new Date() }).where(eq(schema.mummy.id, m.id));
  } else {
    const token = randomBytes(24).toString("base64url");
    await db().insert(schema.mummy).values({
      id: randomUUID(),
      userId: u.id,
      linkTokenHash: hashToken(token),
      linkExpiresAt: new Date(),
      voiceKind: "stock",
      status: "active",
    });
  }
  return c.json({ ok: true });
});
