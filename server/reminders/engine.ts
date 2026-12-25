import { randomUUID } from "node:crypto";
import { Client, Receiver } from "@upstash/qstash";
import { and, eq, gte, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/client";
import { env, groupReady, optionalEnv } from "../env";
import { logError } from "../ledger";
import { pushToUser } from "../push";
import { planOf } from "../billing/plan";
import { startPhoneCall } from "../phone/core";
import { redis } from "../redis";
import { localParts, nextRun, inQuietHours, snoozeUntil } from "./schedule";

/**
 * One QStash message per reminder, for its next occurrence. When it fires we
 * verify the signature, push "Mummy (AI) is calling", and schedule the next.
 * A deduplication ID per occurrence and a Redis marker mean nothing rings twice.
 * A daily cron repairs anything missed.
 */
export const firePath = "/api/qstash/reminder";

export const fireBody = z.object({
  reminderId: z.string().max(64),
  runAt: z.iso.datetime(),
  snooze: z.boolean().optional(),
  /** A follow-up a few minutes after a ring: was it answered? If not, Mummy leaves a voice note. */
  missedCheck: z.iso.datetime().optional(),
});

/** How long after a ring we decide it was missed. The ring itself expires after 3 minutes. */
export const missedAfterMinutes = 6;
export type FireBody = z.infer<typeof fireBody>;

type ReminderRow = typeof schema.reminder.$inferSelect;
type ProfileRow = typeof schema.profile.$inferSelect;

function qstash(): Client {
  const q = env("qstash");
  return new Client({ token: q.QSTASH_TOKEN, baseUrl: optionalEnv().qstashUrl });
}

/** QStash can't reach localhost, so local dev skips publishing (use `bun run reminders:fire`). */
function publicAppUrl(): string | null {
  const url = env("app").APP_URL;
  return /localhost|127\.0\.0\.1/.test(url) ? null : url;
}

async function publish(body: FireBody, at: Date, dedupe: string): Promise<string | null> {
  const base = publicAppUrl();
  if (!base) return null;
  const r = await qstash().publishJSON({
    url: `${base}${firePath}`,
    body,
    notBefore: Math.floor(at.getTime() / 1000),
    deduplicationId: dedupe,
    retries: 2,
  });
  return r.messageId;
}

async function cancel(messageId: string | null): Promise<void> {
  if (!messageId) return;
  try {
    await qstash().messages.delete(messageId);
  } catch {
    // Already delivered or gone.
  }
}

async function profileFor(userId: string): Promise<ProfileRow | null> {
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, userId)).limit(1);
  return p ?? null;
}

/** (Re)schedules one reminder's next occurrence. Cancels its previous message. */
export async function scheduleNext(r: ReminderRow, after = new Date()): Promise<Date | null> {
  const p = await profileFor(r.userId);
  await cancel(r.qstashMessageId);
  const at = r.enabled && p ? nextRun({ time: r.time, days: r.days, timeZone: p.timeZone, quietStart: p.quietStart, quietEnd: p.quietEnd, after }) : null;
  let messageId: string | null = null;
  if (at) {
    try {
      messageId = await publish({ reminderId: r.id, runAt: at.toISOString() }, at, `${r.id}-${at.getTime()}`);
    } catch (err) {
      await logError("qstash_publish", err instanceof Error ? err.message : String(err));
    }
  }
  await db().update(schema.reminder).set({ nextRunAt: at, qstashMessageId: messageId, updatedAt: new Date() }).where(eq(schema.reminder.id, r.id));
  return at;
}

export async function rescheduleAllFor(userId: string): Promise<void> {
  const rows = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, userId));
  for (const r of rows) await scheduleNext(r);
}

export async function cancelAllFor(userId: string): Promise<void> {
  const rows = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, userId));
  for (const r of rows) await cancel(r.qstashMessageId);
}

export async function verifyQstash(signature: string | undefined, rawBody: string): Promise<boolean> {
  if (!signature) return false;
  const q = env("qstash");
  const receiver = new Receiver({ currentSigningKey: q.QSTASH_CURRENT_SIGNING_KEY, nextSigningKey: q.QSTASH_NEXT_SIGNING_KEY });
  try {
    const ok = await receiver.verify({ signature, body: rawBody, url: `${env("app").APP_URL}${firePath}`, clockTolerance: 5 });
    if (!ok) return false;
  } catch {
    return false;
  }
  // A signature is valid for 5 minutes; refuse a replay of the same one.
  const fresh = await redis().set(`qstash:sig:${signature.slice(-64)}`, 1, { nx: true, ex: 6 * 60 });
  return fresh === "OK";
}

const titles: Record<ReminderRow["kind"], { en: string; hi: string }> = {
  breakfast: { en: "Breakfast time. Khaana khaya?", hi: "नाश्ते का time. Khaana khaya?" },
  lunch: { en: "Lunch time. Khaana khaya?", hi: "Lunch का time. Khaana khaya?" },
  dinner: { en: "Dinner time. Khaana khaya?", hi: "Dinner का time. Khaana khaya?" },
  water: { en: "Paani piya?", hi: "पानी पिया?" },
  medicine: { en: "Medicine time.", hi: "दवा का time." },
  sleep: { en: "Phone neeche. Sone ka time.", hi: "Phone नीचे रखो, सोने का time." },
};

export type FireOutcome = "trial_over" | "phoned" | "rang" | "no_devices" | "stale" | "duplicate" | "quiet" | "disabled" | "answered" | "missed" | "missed_note";

/** Handles one delivered occurrence (or a Later). Rings at most once per occurrence. */
export async function fire(body: FireBody): Promise<FireOutcome> {
  const [r] = await db().select().from(schema.reminder).where(eq(schema.reminder.id, body.reminderId)).limit(1);
  if (!r || !r.enabled) return "disabled";
  if (body.missedCheck) return checkMissed(r, new Date(body.missedCheck));
  // An old message for a time that was since changed must not ring.
  if (!body.snooze && r.nextRunAt?.toISOString() !== body.runAt) return "stale";
  const once = await redis().set(`fired:${r.id}:${body.runAt}`, 1, { nx: true, ex: 2 * 86_400 });
  if (once !== "OK") return "duplicate";

  const p = await profileFor(r.userId);
  if (!body.snooze) await scheduleNext(r, new Date(new Date(body.runAt).getTime() + 60_000));
  if (!p) return "disabled";
  const local = localParts(new Date(), p.timeZone);
  if (inQuietHours(local.hh, local.mm, p.quietStart, p.quietEnd)) return "quiet";

  await db().update(schema.reminder).set({ lastFiredAt: new Date() }).where(eq(schema.reminder.id, r.id));
  // Free plan: 2 days, then Plus. After that, tell them once instead of ringing.
  const [owner] = await db().select({ id: schema.user.id, email: schema.user.email }).from(schema.user).where(eq(schema.user.id, r.userId)).limit(1);
  if (owner) {
    const plan = await planOf(owner);
    if (plan.trial?.over) {
      const first = await redis().set(`trial-over-note:${r.userId}`, 1, { nx: true, ex: 7 * 86_400 });
      if (first === "OK") {
        await pushToUser(r.userId, { kind: "note", title: "Mummy's free days are over", body: "Get Plus to keep her calling.", url: "/app/plan", tag: "kk-trial-over" }, 12 * 3600).catch(() => 0);
      }
      return "trial_over";
    }
  }
  // Reminders can ring the real phone. If the phone line can't start, the app rings instead.
  if (p.callChannel === "phone" && groupReady("phone")) {
    const [u] = await db().select({ id: schema.user.id, email: schema.user.email }).from(schema.user).where(eq(schema.user.id, r.userId)).limit(1);
    if (u) {
      const started = await startPhoneCall(u, "scheduled", r.id);
      if (started.ok) return "phoned";
      await logError("phone_reminder", `${started.error}: ${started.message}`);
    }
  }
  const lang = p.language === "en" ? "en" : "hi";
  const sent = await pushToUser(
    r.userId,
    {
      kind: "call",
      title: "Mummy (AI) is calling",
      body: titles[r.kind][lang],
      url: `/app/call?mode=scheduled&reminder=${r.id}&kind=${r.kind}`,
      laterUrl: `/api/reminders/${r.id}/later`,
      tag: `kk-call-${r.id}`,
    },
    // A call that is 3 minutes late is a missed call.
    180,
  );
  if (sent > 0) {
    const rangAt = new Date();
    const at = new Date(rangAt.getTime() + missedAfterMinutes * 60_000);
    try {
      await publish({ reminderId: r.id, runAt: body.runAt, missedCheck: rangAt.toISOString() }, at, `${r.id}-missed-${rangAt.getTime()}`);
    } catch (err) {
      await logError("qstash_publish", err instanceof Error ? err.message : String(err));
    }
  }
  return sent > 0 ? "rang" : "no_devices";
}

/**
 * A few minutes after a ring: if no call started, it was missed. We log it
 * (so Calls shows "Missed") and tell the child Mummy left a voice note. The
 * note is written and spoken only when they open it.
 */
export async function checkMissed(r: typeof schema.reminder.$inferSelect, rangAt: Date): Promise<FireOutcome> {
  const once = await redis().set(`missed:${r.id}:${rangAt.toISOString()}`, 1, { nx: true, ex: 2 * 86_400 });
  if (once !== "OK") return "duplicate";
  const [answered] = await db()
    .select({ id: schema.call.id })
    .from(schema.call)
    .where(and(eq(schema.call.userId, r.userId), gte(schema.call.startedAt, new Date(rangAt.getTime() - 30_000))))
    .limit(1);
  if (answered) return "answered";
  const p = await profileFor(r.userId);
  const id = randomUUID();
  await db().insert(schema.call).values({ id, userId: r.userId, mode: "scheduled", reminderKind: r.kind, language: p?.language ?? "hi", voiceKind: "stock", startedAt: rangAt, endedAt: rangAt, durationSeconds: 0, endReason: "no_answer" });
  const lang = p?.language === "en" ? "en" : "hi";
  const sent = await pushToUser(r.userId, { kind: "note", title: lang === "en" ? "Mummy left you a voice note" : "मम्मी ने voice note छोड़ा है", body: lang === "en" ? "You missed her call. Tap to listen." : "आपने call नहीं उठाया। सुनने के लिए tap करें।", url: `/app/note/${id}`, tag: `kk-note-${id}` }, 6 * 3600);
  return sent > 0 ? "missed_note" : "missed";
}

/** "Later": ring again in 10 minutes (at most twice a day per reminder). */
export async function later(userId: string, reminderId: string): Promise<"ok" | "not_found" | "limit" | "quiet"> {
  const [r] = await db().select().from(schema.reminder).where(and(eq(schema.reminder.id, reminderId), eq(schema.reminder.userId, userId))).limit(1);
  if (!r) return "not_found";
  const p = await profileFor(userId);
  if (!p) return "not_found";
  const count = await redis().incr(`later:${r.id}:${localParts(new Date(), p.timeZone).d}`);
  await redis().expire(`later:${r.id}:${localParts(new Date(), p.timeZone).d}`, 86_400);
  if (count > 2) return "limit";
  const at = snoozeUntil({ now: new Date(), minutes: 10, timeZone: p.timeZone, quietStart: p.quietStart, quietEnd: p.quietEnd });
  if (!at) return "quiet";
  try {
    await publish({ reminderId: r.id, runAt: at.toISOString(), snooze: true }, at, `${r.id}-later-${at.getTime()}`);
  } catch (err) {
    await logError("qstash_publish", err instanceof Error ? err.message : String(err));
  }
  return "ok";
}

/** Sarvam was down when a scheduled call started: ring again in `minutes`. */
export async function retrySoon(reminderId: string, minutes: number): Promise<void> {
  const at = new Date(Date.now() + minutes * 60_000);
  try {
    await publish({ reminderId, runAt: at.toISOString(), snooze: true }, at, `${reminderId}-retry-${Math.floor(at.getTime() / 60_000)}`);
  } catch (err) {
    await logError("qstash_publish", err instanceof Error ? err.message : String(err));
  }
}

/** Daily cron: reschedule anything that missed its time or was never scheduled. */
export async function repairSchedules(): Promise<number> {
  const stale = await db()
    .select()
    .from(schema.reminder)
    .where(and(eq(schema.reminder.enabled, true), or(isNull(schema.reminder.nextRunAt), lt(schema.reminder.nextRunAt, new Date(Date.now() - 5 * 60_000)))));
  for (const r of stale) await scheduleNext(r);
  return stale.length;
}
