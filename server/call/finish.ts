import { and, eq } from "drizzle-orm";
import { limits } from "../../config/limits";
import { open, openJson, sealJson } from "../crypto/seal";
import { db, schema } from "../db/client";
import { logError, spend } from "../ledger";
import { pushSubscriptionSchema, sendPush } from "../push";
import { istDate, redis } from "../redis";
import { notesSchema } from "../mummy/notes";
import { shouldAlertMummy } from "./dodges";
import type { CallSummary } from "./session";

const dodgeKey = (userId: string, day: string) => `dodges:${userId}:${day}`;
export const userCallsKey = (userId: string, day: string) => `calls:user:${userId}:${day}`;

export async function dodgesToday(userId: string): Promise<number> {
  const v = await redis().get<number | string>(dodgeKey(userId, istDate()));
  return v === null ? 0 : Number(v);
}

/** Saves the finished call, its cost, and runs the dodge rule. Never throws. */
export async function recordCallEnd(s: CallSummary): Promise<void> {
  try {
    const keepTranscript = s.userId !== null && s.mode !== "demo" && s.transcript.length > 0;
    await db()
      .update(schema.call)
      .set({
        endedAt: new Date(),
        durationSeconds: s.durationSeconds,
        endReason: s.endReason,
        result: s.result,
        dodged: s.dodged,
        gentle: s.gentle,
        photoChecked: s.photoChecked,
        voiceKind: s.voiceKind,
        voiceFailed: s.voiceFailed,
        costInr: s.costInr.toFixed(4),
        medianLatencyMs: s.medianReplyLatencyMs,
        latencies: s.replyLatenciesMs,
        transcriptSealed: keepTranscript ? sealJson(s.transcript) : null,
        transcriptDeleteAfter: keepTranscript ? new Date(Date.now() + limits.retention.transcriptDays * 86_400_000) : null,
      })
      .where(eq(schema.call.id, s.callId));
    await spend(s.mode === "demo" ? "demo" : "call", s.spendInr, { ...s.usage }, s.userId);
    if (s.userId && s.endReason === "no_answer") await redis().decr(userCallsKey(s.userId, istDate()));
    // A dropped call may still resume; dodges are counted once, at the real end.
    if (s.userId && s.dodged && s.endReason !== "dropped") await countDodge(s.userId);
  } catch (err) {
    await logError("call_record", err instanceof Error ? err.message : String(err));
  }
}

async function countDodge(userId: string): Promise<void> {
  const day = istDate();
  const n = await redis().incr(dodgeKey(userId, day));
  await redis().expire(dodgeKey(userId, day), 2 * 86_400);
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, userId)).limit(1);
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
  const [sent] = await db()
    .select()
    .from(schema.dodgeAlert)
    .where(and(eq(schema.dodgeAlert.userId, userId), eq(schema.dodgeAlert.day, day)))
    .limit(1);
  if (!shouldAlertMummy({ dodgesToday: n, alreadySentToday: Boolean(sent), userAgreed: Boolean(p?.dodgeAlertAgreed), mummyAgreed: Boolean(m?.dodgeAlertAgreed) })) return;
  if (!m?.pushSubscriptionSealed) return;
  const sub = pushSubscriptionSchema.safeParse(openJson(m.pushSubscriptionSealed));
  if (!sub.success) return;

  // Claim today's alert first, so two calls ending together can't both send it.
  const claimed = await db().insert(schema.dodgeAlert).values({ userId, day }).onConflictDoNothing().returning();
  if (claimed.length === 0) return;

  const notes = m.notesSealed ? notesSchema.safeParse(openJson(m.notesSealed)) : null;
  const name = (notes?.success ? notes.data.nickname : null) ?? p?.firstName ?? "Your child";
  const phone = p?.userPhoneSealed ? open(p.userPhoneSealed) : null;
  const hindi = m.language !== "en";
  const body = hindi
    ? `${name} ने आज तीन बार टाला। एक call कर लीजिए?${phone ? ` ${phone}` : ""}`
    : `${name} dodged three times today. Call ${name}?${phone ? ` ${phone}` : ""}`;
  // One line only. Never a transcript.
  const r = await sendPush(sub.data, { kind: "dodge", title: "Khaana Khaya?", body, url: "/", tag: `kk-dodge-${day}` }, 6 * 3600);
  if (r === "gone") await db().update(schema.mummy).set({ pushSubscriptionSealed: null }).where(eq(schema.mummy.id, m.id));
}
