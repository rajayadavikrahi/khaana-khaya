import { and, desc, eq, gte } from "drizzle-orm";
import { Hono } from "hono";
import { groupReady } from "../env";
import { finishStalePhoneCalls } from "../phone/core";
import { z } from "zod";
import { limits } from "../../config/limits";
import { dodgesToday } from "../call/finish";
import { open, openJson, sealJson } from "../crypto/seal";
import { allow } from "../guard/limits";
import { neutralStyle, styleSchema, tuneStyle } from "../mummy/style";
import { db, schema } from "../db/client";
import { originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { istDate } from "../redis";

export const callsRoutes = new Hono<UserVars>();
callsRoutes.use("*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
callsRoutes.use("*", requireUser, requireAdult);

/** Start of today in India, as a Date. */
function istDayStart(): Date {
  return new Date(`${istDate()}T00:00:00+05:30`);
}

/** Today: dodges, whether Mummy was told, and the one-tap number. */
callsRoutes.get("/today", async (c) => {
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const [alert] = await db()
    .select()
    .from(schema.dodgeAlert)
    .where(and(eq(schema.dodgeAlert.userId, u.id), eq(schema.dodgeAlert.day, istDate())))
    .limit(1);
  const today = await db()
    .select({ result: schema.call.result, reminderKind: schema.call.reminderKind, mode: schema.call.mode, startedAt: schema.call.startedAt, endReason: schema.call.endReason })
    .from(schema.call)
    .where(and(eq(schema.call.userId, u.id), gte(schema.call.startedAt, istDayStart())))
    .orderBy(desc(schema.call.startedAt));
  return c.json({
    dodges: await dodgesToday(u.id),
    dodgeLimit: limits.dodges.perDayBeforeAlert,
    mummyAlerted: Boolean(alert),
    mummyPhone: p?.mummyPhoneSealed ? open(p.mummyPhoneSealed) : null,
    calls: today.map((x) => ({ ...x, startedAt: x.startedAt.toISOString() })),
  });
});

callsRoutes.get("/", async (c) => {
  const u = c.get("user");
  // Phone calls whose end we haven't heard about yet: ask Bolna.
  if (groupReady("phone")) await finishStalePhoneCalls(u.id).catch(() => 0);
  const rows = await db()
    .select({
      id: schema.call.id,
      mode: schema.call.mode,
      reminderKind: schema.call.reminderKind,
      startedAt: schema.call.startedAt,
      durationSeconds: schema.call.durationSeconds,
      endReason: schema.call.endReason,
      result: schema.call.result,
      dodged: schema.call.dodged,
      gentle: schema.call.gentle,
      costInr: schema.call.costInr,
      medianLatencyMs: schema.call.medianLatencyMs,
      voiceKind: schema.call.voiceKind,
      channel: schema.call.channel,
      hasTranscript: schema.call.transcriptSealed,
    })
    .from(schema.call)
    .where(eq(schema.call.userId, u.id))
    .orderBy(desc(schema.call.startedAt))
    .limit(100);
  return c.json({
    calls: rows.map((r) => ({ ...r, startedAt: r.startedAt.toISOString(), costInr: Number(r.costInr), hasTranscript: Boolean(r.hasTranscript) })),
  });
});

const transcriptSchema = z.array(z.object({ who: z.enum(["you", "mummy"]), text: z.string() }));

callsRoutes.get("/:id", async (c) => {
  const u = c.get("user");
  const [row] = await db()
    .select()
    .from(schema.call)
    .where(and(eq(schema.call.id, c.req.param("id")), eq(schema.call.userId, u.id)))
    .limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);
  const t = row.transcriptSealed ? transcriptSchema.safeParse(openJson(row.transcriptSealed)) : null;
  return c.json({
    id: row.id,
    startedAt: row.startedAt.toISOString(),
    result: row.result,
    dodged: row.dodged,
    gentle: row.gentle,
    costInr: Number(row.costInr),
    medianLatencyMs: row.medianLatencyMs,
    transcript: t?.success ? t.data : [],
    transcriptDeleteAfter: row.transcriptDeleteAfter?.toISOString() ?? null,
  });
});

const ratingBody = z.object({
  good: z.boolean(),
  tags: z.array(z.enum(["too_fast", "too_slow", "too_harsh", "too_soft", "not_her_words", "more_her_words"])).max(6).default([]),
});

/** "Did that sound like Mummy?" Saves the answer and nudges her learned style. */
callsRoutes.post("/:id/rating", async (c) => {
  const body = ratingBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const u = c.get("user");
  const [row] = await db().select({ id: schema.call.id }).from(schema.call).where(and(eq(schema.call.id, c.req.param("id")), eq(schema.call.userId, u.id))).limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);
  if (!(await allow("rating", u.id))) return c.json({ error: "rate_limited", message: "Thanks, that's plenty for today." }, 429);
  await db().update(schema.call).set({ rating: body.data.good ? 1 : -1, ratingTags: body.data.tags.join(",") || null }).where(eq(schema.call.id, row.id));
  let changed: string[] = [];
  if (body.data.tags.length) {
    const [m] = await db().select({ id: schema.mummy.id, style: schema.mummy.styleSealed }).from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
    if (m) {
      const current = m.style ? styleSchema.safeParse(openJson(m.style)) : null;
      const tuned = tuneStyle(current?.success ? current.data : neutralStyle, body.data.tags);
      changed = tuned.changed;
      if (changed.length) await db().update(schema.mummy).set({ styleSealed: sealJson(tuned.style), updatedAt: new Date() }).where(eq(schema.mummy.id, m.id));
    }
  }
  return c.json({ ok: true, changed });
});

callsRoutes.delete("/:id", async (c) => {
  const u = c.get("user");
  const r = await db()
    .delete(schema.call)
    .where(and(eq(schema.call.id, c.req.param("id")), eq(schema.call.userId, u.id)))
    .returning({ id: schema.call.id });
  return r.length ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
});

