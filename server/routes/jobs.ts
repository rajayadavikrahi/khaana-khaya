import { timingSafeEqual } from "node:crypto";
import { and, isNotNull, lt } from "drizzle-orm";
import { Hono } from "hono";
import { db, schema } from "../db/client";
import { env, groupReady } from "../env";
import { finishStalePhoneCalls } from "../phone/core";
import { logError } from "../ledger";
import { fire, fireBody, repairSchedules, verifyQstash } from "../reminders/engine";

export const jobRoutes = new Hono();

/** QStash delivers each reminder occurrence here. Signature checked before anything else. */
jobRoutes.post("/qstash/reminder", async (c) => {
  const raw = await c.req.text();
  if (!(await verifyQstash(c.req.header("upstash-signature"), raw))) return c.json({ error: "bad_signature" }, 401);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return c.json({ error: "invalid" }, 400);
  }
  const body = fireBody.safeParse(json);
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const outcome = await fire(body.data);
  return c.json({ ok: true, outcome });
});

function cronAuthorized(header: string | undefined): boolean {
  const expected = Buffer.from(`Bearer ${env("cron").CRON_SECRET}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily: repair schedules, and delete transcripts past their 30 days. */
jobRoutes.get("/cron/daily", async (c) => {
  if (!cronAuthorized(c.req.header("authorization"))) return c.json({ error: "unauthorized" }, 401);
  const result: Record<string, number> = {};
  try {
    result.repaired = await repairSchedules();
    if (groupReady("phone")) result.phoneFinished = await finishStalePhoneCalls(null);
    const cleared = await db()
      .update(schema.call)
      .set({ transcriptSealed: null, transcriptDeleteAfter: null })
      .where(and(isNotNull(schema.call.transcriptDeleteAfter), lt(schema.call.transcriptDeleteAfter, new Date())))
      .returning({ id: schema.call.id });
    result.transcriptsDeleted = cleared.length;
  } catch (err) {
    await logError("cron_daily", err instanceof Error ? err.message : String(err));
    return c.json({ ok: false, ...result }, 500);
  }
  return c.json({ ok: true, ...result });
});
