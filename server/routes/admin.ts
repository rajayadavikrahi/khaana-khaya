import { timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { db, schema } from "../db/client";
import { env, envGroups, groupReady, optionalEnv, type EnvGroup } from "../env";
import { creditsSpentToday } from "../guard/credits";
import { clientIp } from "../guard/request";
import { requireUser, type UserVars } from "../guard/session";
import { istDate, redis } from "../redis";
import { sarvam } from "../sarvam/client";

export const healthRoutes = new Hono();

async function timed(fn: () => Promise<unknown>): Promise<{ ok: boolean; ms: number }> {
  const t = performance.now();
  try {
    await fn();
    return { ok: true, ms: Math.round(performance.now() - t) };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - t) };
  }
}

/** Public: configured services. With ?deep=1 and the cron secret: real checks of each service. */
healthRoutes.get("/health", async (c) => {
  const services = Object.fromEntries((Object.keys(envGroups) as EnvGroup[]).map((g) => [g, groupReady(g) ? "configured" : "not_configured"]));
  if (c.req.query("deep") !== "1") return c.json({ ok: true, services });
  const expected = Buffer.from(`Bearer ${env("cron").CRON_SECRET}`);
  const given = Buffer.from(c.req.header("authorization") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return c.json({ error: "unauthorized" }, 401);
  const checks = {
    database: await timed(() => db().execute(sql`select 1`)),
    redis: await timed(() => redis().ping()),
    sarvam: await timed(() => sarvam().voiceCloning.listVoices({ limit: 1 })),
    qstash: await timed(async () => {
      const r = await fetch(`${optionalEnv().qstashUrl}/v2/keys`, { headers: { authorization: `Bearer ${env("qstash").QSTASH_TOKEN}` } });
      if (!r.ok) throw new Error(String(r.status));
    }),
  };
  const ok = Object.values(checks).every((x) => x.ok);
  return c.json({ ok, services, checks }, ok ? 200 : 503);
});

/** The caller's own IP as the server sees it (used to check rate limits key on real client IPs). */
healthRoutes.get("/health/ip", (c) => c.json({ ip: clientIp(c) }));

export const adminRoutes = new Hono<UserVars>();
adminRoutes.use("*", requireUser, async (c, next) => {
  if (!optionalEnv().adminEmails.includes(c.get("user").email.toLowerCase())) return c.json({ error: "not_found" }, 404);
  await next();
});

function pct(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0);
}

adminRoutes.get("/summary", async (c) => {
  const day = istDate();
  const dayStart = new Date(`${day}T00:00:00+05:30`);
  const weekStart = new Date(Date.now() - 7 * 86_400_000);
  const byKind = await db()
    .select({ kind: schema.ledger.kind, inr: sql<string>`sum(${schema.ledger.costInr})`, n: sql<number>`count(*)::int` })
    .from(schema.ledger)
    .where(eq(schema.ledger.day, day))
    .groupBy(schema.ledger.kind);
  const calls = await db()
    .select({ mode: schema.call.mode, median: schema.call.medianLatencyMs, latencies: schema.call.latencies, voiceFailed: schema.call.voiceFailed, endReason: schema.call.endReason, startedAt: schema.call.startedAt })
    .from(schema.call)
    .where(gte(schema.call.startedAt, weekStart));
  const today = calls.filter((x) => x.startedAt >= dayStart);
  const allLatencies = (rows: typeof calls) => rows.flatMap((x) => x.latencies ?? []);
  const errors = await db().select().from(schema.appError).orderBy(desc(schema.appError.at)).limit(30);
  const [users] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.user);
  const alerts = await db().select({ n: sql<number>`count(*)::int` }).from(schema.dodgeAlert).where(and(eq(schema.dodgeAlert.day, day)));
  return c.json({
    day,
    credits: {
      cap: optionalEnv().dailyCreditCap,
      spentRedis: Number((await creditsSpentToday()).toFixed(2)),
      ledger: byKind.map((k) => ({ kind: k.kind, inr: Number(Number(k.inr).toFixed(2)), count: k.n })),
    },
    calls: {
      today: today.length,
      todayByMode: Object.fromEntries(["demo", "now", "scheduled", "test"].map((m) => [m, today.filter((x) => x.mode === m).length])),
      voiceFailuresToday: today.filter((x) => x.voiceFailed).length,
      errorsEndedToday: today.filter((x) => x.endReason === "error").length,
    },
    replyMs: {
      todayMedian: pct(allLatencies(today), 0.5),
      todayP90: pct(allLatencies(today), 0.9),
      weekMedian: pct(allLatencies(calls), 0.5),
      weekP90: pct(allLatencies(calls), 0.9),
      replies: allLatencies(today).length,
    },
    users: users?.n ?? 0,
    dodgeAlertsToday: alerts[0]?.n ?? 0,
    errors: errors.map((e) => ({ at: e.at.toISOString(), kind: e.kind, message: e.message })),
  });
});
