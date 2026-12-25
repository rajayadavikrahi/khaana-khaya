/**
 * bun run tests/qstash-live.ts https://khaana-khaya.vercel.app
 * End to end on production: a reminder ~2 minutes ahead must be delivered by
 * QStash (signature verified), fired, and rescheduled for the next day.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../server/db/client";
import { localParts } from "../server/reminders/schedule";
import { createTestUser } from "./lib/test-user";

const base = process.argv[2] ?? "https://khaana-khaya.vercel.app";
const u = await createTestUser({ firstName: "Rohan", base });
const headers = { cookie: u.cookie, origin: new URL(base).origin, "content-type": "application/json" };
try {
  const at = new Date(Date.now() + 2 * 60_000 + 30_000);
  const p = localParts(at, "Asia/Kolkata");
  const time = `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
  const r = await fetch(`${base}/api/reminders/water`, { method: "PUT", headers, body: JSON.stringify({ enabled: true, time, days: 127 }) });
  const j = (await r.json()) as { nextRunAt?: string };
  console.log(`scheduled water reminder for ${time} IST → ${j.nextRunAt} (${r.status})`);
  const [row] = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
  console.log(`QStash message: ${row?.qstashMessageId ? "published" : "MISSING"}`);
  const deadline = Date.now() + 5 * 60_000;
  let fired = false;
  while (Date.now() < deadline) {
    await Bun.sleep(10_000);
    const [now] = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
    if (now?.lastFiredAt) {
      const late = (now.lastFiredAt.getTime() - new Date(j.nextRunAt ?? 0).getTime()) / 1000;
      console.log(`✅ fired ${late.toFixed(1)} s after its time; next run ${now.nextRunAt?.toISOString()}`);
      fired = true;
      break;
    }
    process.stdout.write(".");
  }
  if (!fired) console.log("\n❌ not fired within 5 minutes");
  process.exitCode = fired ? 0 : 1;
} finally {
  await u.remove();
}
