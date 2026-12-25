import { planOf } from "../billing/plan";
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { reminderDefaults, reminderOrder } from "../../config/reminders";
import { open, seal } from "../crypto/seal";
import { db, schema } from "../db/client";
import { originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { later, rescheduleAllFor, scheduleNext } from "../reminders/engine";
import { inQuietHours, parseHHMM } from "../reminders/schedule";

export const remindersRoutes = new Hono<UserVars>();
remindersRoutes.use("*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
remindersRoutes.use("*", requireUser, requireAdult);

const hhmm = z.string().refine((v) => parseHHMM(v) !== null, { error: "Use a time like 13:30." });

remindersRoutes.get("/", async (c) => {
  const u = c.get("user");
  const rows = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  return c.json({
    timeZone: p?.timeZone ?? "Asia/Kolkata",
    quietStart: p?.quietStart ?? "23:00",
    quietEnd: p?.quietEnd ?? "07:00",
    reminders: reminderOrder.map((kind) => {
      const r = rows.find((x) => x.kind === kind);
      return {
        kind,
        id: r?.id ?? null,
        enabled: r?.enabled ?? false,
        time: r?.time ?? reminderDefaults[kind].time,
        days: r?.days ?? 127,
        label: r?.labelSealed ? open(r.labelSealed) : null,
        nextRunAt: r?.nextRunAt?.toISOString() ?? null,
      };
    }),
  });
});

const putBody = z.object({
  enabled: z.boolean(),
  time: hhmm,
  days: z.number().int().min(0).max(127),
  label: z.string().trim().max(40).nullable().optional(),
});

remindersRoutes.put("/:kind", async (c) => {
  const kind = z.enum(reminderOrder).safeParse(c.req.param("kind"));
  const body = putBody.safeParse(await c.req.json().catch(() => null));
  if (!kind.success || !body.success) return c.json({ error: "invalid", message: body.success ? "Unknown reminder." : (body.error.issues[0]?.message ?? "Check the time.") }, 400);
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const t = parseHHMM(body.data.time);
  if (body.data.enabled && t && p && inQuietHours(t.hh, t.mm, p.quietStart, p.quietEnd)) {
    return c.json({ error: "quiet_hours", message: `That's inside your quiet hours (${p.quietStart}–${p.quietEnd}). Pick another time or change quiet hours.` }, 400);
  }
  if (body.data.enabled) {
    const plan = await planOf(u);
    const others = await db()
      .select({ kind: schema.reminder.kind })
      .from(schema.reminder)
      .where(and(eq(schema.reminder.userId, u.id), eq(schema.reminder.enabled, true), ne(schema.reminder.kind, kind.data)));
    if (others.length >= plan.entitlements.remindersOn) {
      return c.json({ error: "plan_limit", message: `The free plan has ${plan.entitlements.remindersOn} reminders on at a time. Turn one off, or get Plus for all six.` }, 402);
    }
  }
  const values = {
    enabled: body.data.enabled,
    time: body.data.time,
    days: body.data.days,
    labelSealed: body.data.label ? seal(body.data.label) : null,
    updatedAt: new Date(),
  };
  const [row] = await db()
    .insert(schema.reminder)
    .values({ id: randomUUID(), userId: u.id, kind: kind.data, ...values })
    .onConflictDoUpdate({ target: [schema.reminder.userId, schema.reminder.kind], set: values })
    .returning();
  if (!row) return c.json({ error: "server_error" }, 500);
  const next = await scheduleNext(row);
  return c.json({ ok: true, nextRunAt: next?.toISOString() ?? null });
});

remindersRoutes.post("/:id/later", async (c) => {
  const r = await later(c.get("user").id, c.req.param("id"));
  if (r === "not_found") return c.json({ error: "not_found" }, 404);
  if (r === "limit") return c.json({ error: "limit", message: "Mummy already gave you two chances. She'll call at the next time." }, 429);
  if (r === "quiet") return c.json({ error: "quiet_hours", message: "That would be in your quiet hours, so she'll call at the next time." }, 409);
  return c.json({ ok: true });
});

const quietBody = z.object({ quietStart: hhmm, quietEnd: hhmm, timeZone: z.string().max(64) });

remindersRoutes.put("/", async (c) => {
  const body = quietBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success || !Intl.supportedValuesOf("timeZone").includes(body.data.timeZone)) return c.json({ error: "invalid", message: "Check the times and time zone." }, 400);
  const u = c.get("user");
  await db()
    .update(schema.profile)
    .set({ quietStart: body.data.quietStart, quietEnd: body.data.quietEnd, timeZone: body.data.timeZone, updatedAt: new Date() })
    .where(eq(schema.profile.userId, u.id));
  // Reminders now inside quiet hours are switched off rather than silently skipped.
  const rows = await db().select().from(schema.reminder).where(and(eq(schema.reminder.userId, u.id), eq(schema.reminder.enabled, true)));
  for (const r of rows) {
    const t = parseHHMM(r.time);
    if (t && inQuietHours(t.hh, t.mm, body.data.quietStart, body.data.quietEnd)) {
      await db().update(schema.reminder).set({ enabled: false }).where(eq(schema.reminder.id, r.id));
    }
  }
  await rescheduleAllFor(u.id);
  return c.json({ ok: true });
});
