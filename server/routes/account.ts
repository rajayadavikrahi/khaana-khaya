import { planOf } from "../billing/plan";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { findLanguage, languages } from "../../config/languages";
import { models } from "../../config/models";
import { pricingInr } from "../../config/pricing";
import { reminderOrder } from "../../config/reminders";
import { dodgesToday } from "../call/finish";
import { open, openJson, seal } from "../crypto/seal";
import { db, schema } from "../db/client";
import { originAllowed } from "../guard/request";
import { checkTrial, heedeoPath } from "../guard/trial";
import { optionalEnv } from "../env";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { logError, spend } from "../ledger";
import { notesSchema } from "../mummy/notes";
import { deleteMummyVoice } from "../mummy/voice";
import { pushSubscriptionSchema, sendPush } from "../push";
import { istDate } from "../redis";
import { cancelAllFor, rescheduleAllFor } from "../reminders/engine";
import { localParts } from "../reminders/schedule";
import { sarvam } from "../sarvam/client";

export const accountRoutes = new Hono<UserVars>();
accountRoutes.use("*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
accountRoutes.use("*", requireUser, requireAdult);

const dayKey = (d: Date, tz: string) => {
  const p = localParts(d, tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};

/** Consecutive days (ending today or yesterday) with at least one honest "done". */
export function streakFrom(doneDays: Set<string>, today: string): number {
  const step = (k: string) => {
    const d = new Date(`${k}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  let k = doneDays.has(today) ? today : step(today);
  let n = 0;
  while (doneDays.has(k)) {
    n += 1;
    k = step(k);
  }
  return n;
}

/* ---------- One free trial per person ---------- */

accountRoutes.get("/trial", async (c) => {
  const u = c.get("user");
  const plan = await planOf(u);
  const [p] = await db().select({ checked: schema.profile.trialCheckedAt }).from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  return c.json({ plan: plan.plan, trial: plan.trial, checked: Boolean(p?.checked), heedeoKey: optionalEnv().heedeoPublishableKey, heedeoPath });
});

accountRoutes.post("/trial", async (c) => {
  const u = c.get("user");
  const body = z.object({ deviceId: z.string().regex(/^[A-Za-z0-9-]{16,64}$/).nullable(), token: z.string().max(4000).nullable() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const r = await checkTrial({ user: u, deviceId: body.data.deviceId, token: body.data.token, request: c.req.raw });
  const plan = await planOf(u);
  return c.json({ ok: true, blocked: r.blocked, trial: plan.trial });
});

accountRoutes.get("/home", async (c) => {
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const tz = p?.timeZone ?? "Asia/Kolkata";
  const reminders = await db().select().from(schema.reminder).where(and(eq(schema.reminder.userId, u.id), eq(schema.reminder.enabled, true)));
  const since = new Date(Date.now() - 60 * 86_400_000);
  const calls = await db()
    .select({ startedAt: schema.call.startedAt, result: schema.call.result, reminderKind: schema.call.reminderKind, dodged: schema.call.dodged, endReason: schema.call.endReason })
    .from(schema.call)
    .where(and(eq(schema.call.userId, u.id), gte(schema.call.startedAt, since)))
    .orderBy(desc(schema.call.startedAt));
  const today = dayKey(new Date(), tz);
  const todays = calls.filter((x) => dayKey(x.startedAt, tz) === today);
  const doneDays = new Set(calls.filter((x) => x.result === "done").map((x) => dayKey(x.startedAt, tz)));
  const next = reminders.filter((r) => r.nextRunAt).sort((a, b) => (a.nextRunAt?.getTime() ?? 0) - (b.nextRunAt?.getTime() ?? 0))[0];
  const now = localParts(new Date(), tz);
  const nowMin = now.hh * 60 + now.mm;
  const checklist = reminderOrder
    .map((kind) => reminders.find((r) => r.kind === kind))
    .filter((r): r is NonNullable<typeof r> => Boolean(r) && ((r?.days ?? 0) & (1 << now.weekday)) !== 0)
    .map((r) => {
      const call = todays.find((x) => x.reminderKind === r.kind);
      const [hh, mm] = r.time.split(":").map(Number);
      const due = (hh ?? 0) * 60 + (mm ?? 0) <= nowMin;
      const status = call ? (call.endReason === "no_answer" ? "missed" : call.dodged ? "dodged" : (call.result ?? "answered")) : due ? "no_call" : "later";
      return { kind: r.kind, time: r.time, status };
    });
  const [alert] = await db().select().from(schema.dodgeAlert).where(and(eq(schema.dodgeAlert.userId, u.id), eq(schema.dodgeAlert.day, istDate()))).limit(1);
  return c.json({
    nextCall: next?.nextRunAt ? { kind: next.kind, at: next.nextRunAt.toISOString() } : null,
    checklist,
    streak: streakFrom(doneDays, today),
    callsToday: todays.length,
    dodges: await dodgesToday(u.id),
    mummyAlerted: Boolean(alert),
    mummyPhone: p?.mummyPhoneSealed ? open(p.mummyPhoneSealed) : null,
  });
});

const phone = z.string().trim().regex(/^\+?[0-9 ()-]{8,20}$/, { error: "Enter a phone number with digits only, like +91 98765 43210." }).nullable();
const settingsBody = z.object({
  firstName: z.string().trim().min(1).max(40),
  addressAs: z.enum(["son", "daughter", "neutral"]),
  language: z.string().max(5),
  dodgeAlertAgreed: z.boolean(),
  userPhone: phone,
  mummyPhone: phone,
  shareSummary: z.boolean().optional(),
});

accountRoutes.put("/settings", async (c) => {
  const body = settingsBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: body.error.issues[0]?.message ?? "Check the form." }, 400);
  if (!findLanguage(body.data.language)?.enabled) return c.json({ error: "invalid_language", message: "Pick one of the live languages." }, 400);
  const u = c.get("user");
  await db()
    .update(schema.profile)
    .set({
      firstName: body.data.firstName,
      addressAs: body.data.addressAs,
      language: body.data.language,
      dodgeAlertAgreed: body.data.dodgeAlertAgreed,
      ...(body.data.shareSummary === undefined ? {} : { shareSummary: body.data.shareSummary }),
      userPhoneSealed: body.data.userPhone ? seal(body.data.userPhone) : null,
      mummyPhoneSealed: body.data.mummyPhone ? seal(body.data.mummyPhone) : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.profile.userId, u.id));
  await rescheduleAllFor(u.id);
  return c.json({ ok: true });
});

const transcriptSchema = z.array(z.object({ who: z.string(), text: z.string() }));

/** Everything we hold about the user, decrypted, as a JSON download. Mummy's voice recording is hers and isn't included. */
accountRoutes.get("/export", async (c) => {
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  const reminders = await db().select().from(schema.reminder).where(eq(schema.reminder.userId, u.id));
  const calls = await db().select().from(schema.call).where(eq(schema.call.userId, u.id)).orderBy(desc(schema.call.startedAt));
  const notes = await db().select().from(schema.sundayNote).where(eq(schema.sundayNote.userId, u.id));
  const data = {
    exportedAt: new Date().toISOString(),
    account: { name: u.name, email: u.email },
    profile: p && {
      firstName: p.firstName,
      language: p.language,
      timeZone: p.timeZone,
      quietHours: `${p.quietStart}-${p.quietEnd}`,
      dodgeAlertAgreed: p.dodgeAlertAgreed,
      yourPhone: p.userPhoneSealed ? open(p.userPhoneSealed) : null,
      mummyPhone: p.mummyPhoneSealed ? open(p.mummyPhoneSealed) : null,
      adultConfirmedAt: p.adultConfirmedAt,
    },
    mummy: m && {
      voice: m.voiceKind,
      status: m.status,
      consentGivenAt: m.consentAt,
      notes: m.notesSealed ? notesSchema.safeParse(openJson(m.notesSealed)).data ?? null : null,
      dodgeAlertAgreedByMummy: m.dodgeAlertAgreed,
    },
    reminders: reminders.map((r) => ({ kind: r.kind, time: r.time, days: r.days, enabled: r.enabled, label: r.labelSealed ? open(r.labelSealed) : null })),
    calls: calls.map((x) => ({
      startedAt: x.startedAt,
      mode: x.mode,
      reminder: x.reminderKind,
      durationSeconds: x.durationSeconds,
      result: x.result,
      dodged: x.dodged,
      costInr: Number(x.costInr),
      transcript: x.transcriptSealed ? (transcriptSchema.safeParse(openJson(x.transcriptSealed)).data ?? []) : [],
    })),
    sundayNotes: notes.map((n) => ({ weekOf: n.weekOf, status: n.status, text: open(n.textSealed) })),
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="khaana-khaya-export-${istDate()}.json"`, "cache-control": "no-store" },
  });
});

/** Deletes Mummy's cloned voice on Sarvam, cancels scheduled calls, then every row about the user. */
accountRoutes.post("/delete", async (c) => {
  const body = z.object({ confirm: z.literal("DELETE") }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: 'Type DELETE to confirm.' }, 400);
  const u = c.get("user");
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  let voiceDeleted: boolean | null = null;
  if (m?.sarvamVoiceIdSealed) {
    try {
      voiceDeleted = (await deleteMummyVoice(m)).sarvamConfirmed;
    } catch (err) {
      await logError("account_delete_voice", err instanceof Error ? err.message : String(err));
      return c.json({ error: "voice_delete_failed", message: "We couldn't delete Mummy's voice from Sarvam just now, so nothing was deleted. Please try again in a few minutes." }, 502);
    }
  }
  await cancelAllFor(u.id);
  await db().delete(schema.user).where(eq(schema.user.id, u.id));
  return c.json({ ok: true, voiceDeleted });
});

/* ---------- Sunday note ---------- */

/** Words for each reminder topic, to drop sentences about topics the week's facts don't cover. */
const topicWords: Record<(typeof reminderOrder)[number], RegExp> = {
  breakfast: /breakfast|नाश्त|न्याहारी/i,
  lunch: /lunch|दोपहर का खाना|दुपारचं जेवण/i,
  dinner: /dinner|रात का खाना|रात्रीचं जेवण/i,
  water: /water|पानी|पाणी/i,
  medicine: /medicine|दवा|दवाई|औषध/i,
  sleep: /sleep|नींद|सोना|सोने|झोप/i,
};

export function dropOffTopic(text: string, allowed: readonly (typeof reminderOrder)[number][]): string {
  const banned = reminderOrder.filter((k) => !allowed.includes(k)).map((k) => topicWords[k]);
  const sentences = text.match(/[^.!?।]+[.!?।]?/g) ?? [text];
  return sentences
    .filter((s) => !banned.some((re) => re.test(s)))
    .join("")
    .trim();
}

const weekOf = (tz: string) => {
  const p = localParts(new Date(), tz);
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
  d.setUTCDate(d.getUTCDate() - p.weekday);
  return d.toISOString().slice(0, 10);
};

accountRoutes.get("/sunday", async (c) => {
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const week = weekOf(p?.timeZone ?? "Asia/Kolkata");
  const [n] = await db().select().from(schema.sundayNote).where(and(eq(schema.sundayNote.userId, u.id), eq(schema.sundayNote.weekOf, week))).limit(1);
  const [m] = await db().select({ push: schema.mummy.pushSubscriptionSealed }).from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  return c.json({ weekOf: week, note: n ? { id: n.id, text: open(n.textSealed), status: n.status } : null, canNotifyMummy: Boolean(m?.push) });
});

accountRoutes.post("/sunday/draft", async (c) => {
  const u = c.get("user");
  if (!(await planOf(u)).entitlements.sundayNote) return c.json({ error: "plan_limit", message: "The Sunday note comes with Plus. See the Plan page." }, 402);
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const tz = p?.timeZone ?? "Asia/Kolkata";
  const week = weekOf(tz);
  const calls = await db()
    .select({ result: schema.call.result, reminderKind: schema.call.reminderKind, dodged: schema.call.dodged, endReason: schema.call.endReason })
    .from(schema.call)
    .where(and(eq(schema.call.userId, u.id), gte(schema.call.startedAt, new Date(Date.now() - 7 * 86_400_000))));
  const summary = {
    calls: calls.length,
    answered: calls.filter((x) => x.endReason !== "no_answer").length,
    ateOrDid: calls.filter((x) => x.result === "done").length,
    dodged: calls.filter((x) => x.dodged).length,
    byReminder: Object.fromEntries(reminderOrder.map((k) => [k, calls.filter((x) => x.reminderKind === k && x.result === "done").length])),
  };
  if (summary.answered === 0) {
    return c.json({ error: "no_calls", message: "No answered calls this week yet, so there's nothing true to tell Mummy. Try again after a few calls." }, 409);
  }
  const lang = findLanguage(p?.language ?? "hi") ?? languages[0];
  // Facts are written by code from counts only, never transcripts; the model may only rephrase them warmly.
  const kinds = reminderOrder.filter((k) => (summary.byReminder[k] ?? 0) > 0).map((k) => `${k}: ${summary.byReminder[k]} times`);
  const facts = [
    `This week I got ${summary.calls} reminder calls from the app and answered ${summary.answered}.`,
    `I honestly said I had eaten or done it ${summary.ateOrDid} times.`,
    `I dodged ${summary.dodged} times.`,
    kinds.length ? `Done by reminder: ${kinds.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const doneKinds = reminderOrder.filter((k) => (summary.byReminder[k] ?? 0) > 0);
  const topics = doneKinds.length ? doneKinds : ["meals in general"];
  const res = await sarvam().chat.completionsV2({
    model: models.conversation.model,
    max_tokens: 220,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content: `Rewrite the facts below as a short, warm weekly note from ${p?.firstName ?? "your child"} to their mother, readable aloud in about 30 seconds (50 to 70 words). Topics you may mention: ${topics.join(", ")}. Mention no other topic at all, and never say that something wasn't mentioned. Do not mention work, studies, friends or anything else, and add no numbers or events. Mention dodges lightly and honestly, then end with love. Write it as a natural message, not a report. Write in ${lang.name}${lang.id === "en" ? "" : ` in ${lang.script} script, with English words in Latin script`}. No emoji.`,
      },
      { role: "user", content: facts },
    ],
  });
  const text = dropOffTopic((res.choices[0]?.message?.content ?? "").trim(), doneKinds).slice(0, 800);
  if (!text) return c.json({ error: "empty", message: "Couldn't write the note right now. Try again in a minute." }, 502);
  const cost = ((res.usage?.prompt_tokens ?? 0) / 1e6) * pricingInr.chat105b.inputPerMillionTokens + ((res.usage?.completion_tokens ?? 0) / 1e6) * pricingInr.chat105b.outputPerMillionTokens;
  await spend("sunday", cost, {}, u.id);
  const [row] = await db()
    .insert(schema.sundayNote)
    .values({ id: randomUUID(), userId: u.id, weekOf: week, textSealed: seal(text), status: "draft" })
    .onConflictDoUpdate({ target: [schema.sundayNote.userId, schema.sundayNote.weekOf], set: { textSealed: seal(text), status: "draft", sentAt: null } })
    .returning();
  return c.json({ note: { id: row?.id ?? "", text, status: "draft" as const } });
});

accountRoutes.post("/sunday/:id/send", async (c) => {
  const body = z.object({ text: z.string().trim().min(10).max(800) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "The note is empty or too long." }, 400);
  const u = c.get("user");
  const [n] = await db().select().from(schema.sundayNote).where(and(eq(schema.sundayNote.id, c.req.param("id")), eq(schema.sundayNote.userId, u.id))).limit(1);
  if (!n) return c.json({ error: "not_found" }, 404);
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, u.id)).limit(1);
  const sub = m?.pushSubscriptionSealed ? pushSubscriptionSchema.safeParse(openJson(m.pushSubscriptionSealed)) : null;
  if (!sub?.success) return c.json({ error: "no_device", message: "Mummy hasn't turned on notifications. Send it on WhatsApp instead." }, 409);
  const r = await sendPush(sub.data, { kind: "note", title: "Sunday note", body: body.data.text, url: "/", tag: `kk-note-${n.weekOf}` }, 24 * 3600);
  if (r !== "sent") return c.json({ error: "send_failed", message: "Couldn't reach Mummy's phone. Send it on WhatsApp instead." }, 502);
  await db().update(schema.sundayNote).set({ textSealed: seal(body.data.text), status: "sent", sentAt: new Date() }).where(eq(schema.sundayNote.id, n.id));
  return c.json({ ok: true });
});
