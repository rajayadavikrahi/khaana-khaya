import { allowance, planOf } from "../billing/plan";
import { randomUUID } from "node:crypto";
import { upgradeWebSocket } from "@hono/bun";
import type { ServerWebSocket } from "bun";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { findLanguage, type LanguageConfig } from "../../config/languages";
import { limits } from "../../config/limits";
import { fixedLines } from "../../config/scripts";
import { clientMessage, type ServerMessage } from "../../shared/call-protocol";
import { buildCallContext } from "../call/context";
import { recordCallEnd, userCallsKey } from "../call/finish";
import type { ReminderKind } from "../call/prompts";
import { CallSession, loadSnapshot, type CallSnapshot, type OpenedVoice } from "../call/session";
import { sessionUser } from "../auth";
import { retrySoon } from "../reminders/engine";
import { open, openBytes, openJson } from "../crypto/seal";
import type { Mood } from "../../config/voices";
import { styleForPrompt, styleSchema } from "../mummy/style";
import { db, schema } from "../db/client";
import { optionalEnv } from "../env";
import { claimCallSlot, creditsLeftToday } from "../guard/credits";
import { allowDemoCall } from "../guard/rate-limit";
import { clientIp, originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { issueTicket, redeemTicket, type TicketPayload } from "../guard/ticket";
import { logError } from "../ledger";
import { notesForPrompt, notesSchema } from "../mummy/notes";
import { voiceSourceFor } from "../mummy/voice";
import { istDate, redis } from "../redis";
import { isCloneLanguageCode, openClonedVoiceStream, type VoiceSource } from "../sarvam/cloned-voice";
import { openStockVoiceStream } from "../sarvam/stock-voice";

type Vars = { Variables: { ticket: TicketPayload; language: LanguageConfig; releaseSlot: () => Promise<void> } };

/** A call costs about ₹1–3. Don't start one with less than this left today. */
const callReserveInr = 3;

/** A language can be used for calls only if it is enabled and has its fixed lines and a stock voice. */
function callableLanguage(id: string): LanguageConfig | null {
  const lang = findLanguage(id);
  if (!lang || !lang.enabled || !lang.stockSpeaker || !(lang.id in fixedLines)) return null;
  return lang;
}

export const callRoutes = new Hono<Vars>();

/* ---------- Demo call from the landing page: no login ---------- */

callRoutes.post("/demo-ticket", async (c) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin", message: "Open this from the Khaana Khaya website." }, 403);
  const parsed = z.object({ lang: z.string().min(2).max(5) }).safeParse(await c.req.json().catch(() => null));
  const lang = parsed.success ? callableLanguage(parsed.data.lang) : null;
  if (!lang) return c.json({ error: "invalid_language", message: "Pick Hindi or English for the demo call." }, 400);
  if ((await creditsLeftToday()) < callReserveInr) {
    return c.json({ error: "credit_cap", message: "Today's free calls are used up, so here's a recording instead. Live calls are back tomorrow." }, 503);
  }
  const limit = await allowDemoCall(clientIp(c));
  if (!limit.ok) {
    return c.json(
      { error: "demo_limit", message: `You've had your ${limits.perIp.demoCallsPerDay} free demo calls today. Come back tomorrow, or sign in to set up your own Mummy.` },
      429,
    );
  }
  const ticket = issueTicket({ kind: "demo", sub: null, lang: lang.id, mode: "demo", callId: randomUUID(), reminderId: null });
  return c.json({ ticket, maxSeconds: limits.call.demoMaxSeconds });
});

/* ---------- Calls for signed-in users ---------- */

const userTicketBody = z.object({ mode: z.enum(["now", "scheduled", "test"]), reminderId: z.string().max(64).nullable().optional() });

const userCalls = new Hono<UserVars>();
userCalls.use("*", async (c, next) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
userCalls.use("*", requireUser, requireAdult);

userCalls.post("/ticket", async (c) => {
  const body = userTicketBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const u = c.get("user");
  const [p] = await db().select({ language: schema.profile.language }).from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const lang = callableLanguage(p?.language ?? "hi") ?? callableLanguage("hi");
  if (!lang) return c.json({ error: "invalid_language" }, 400);
  if (body.data.reminderId) {
    const [r] = await db()
      .select({ id: schema.reminder.id })
      .from(schema.reminder)
      .where(and(eq(schema.reminder.id, body.data.reminderId), eq(schema.reminder.userId, u.id)))
      .limit(1);
    if (!r) return c.json({ error: "not_found" }, 404);
  }
  if ((await creditsLeftToday()) < callReserveInr) {
    return c.json({ error: "credit_cap", message: "Mummy has used up today's free calls for everyone. She'll call again tomorrow." }, 503);
  }
  const plan = await planOf(u);
  const room = await allowance(u.id, plan.entitlements);
  if (room.callSeconds === 0) {
    const when = room.resetsAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
    return c.json(
      { error: "plan_limit", message: plan.plan === "free" ? `That's this month's free calls. They come back on ${when}, or get Plus on the Plan page.` : `That's this month's calls on Plus. They come back on ${when}.` },
      402,
    );
  }
  const perDay = Math.min(plan.entitlements.callsPerDay, optionalEnv().maxCallsPerUserPerDay);
  const key = userCallsKey(u.id, istDate());
  const n = await redis().incr(key);
  await redis().expire(key, 2 * 86_400);
  if (n > perDay) {
    await redis().decr(key);
    return c.json({ error: "daily_limit", message: plan.plan === "free" ? `That's ${perDay} calls today on the free plan. Mummy will call again tomorrow, or get Plus for more.` : `That's ${perDay} calls today. Mummy will call again tomorrow.` }, 429);
  }
  const ticket = issueTicket({ kind: "user", sub: u.id, lang: lang.id, mode: body.data.mode, callId: randomUUID(), reminderId: body.data.reminderId ?? null, maxSeconds: room.callSeconds });
  return c.json({ ticket, maxSeconds: room.callSeconds });
});

callRoutes.route("/user", userCalls);

/* ---------- Reconnect a dropped call, once ---------- */

callRoutes.post("/resume", async (c) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  const body = z.object({ callId: z.string().uuid() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const snap = await loadSnapshot(body.data.callId);
  if (!snap) return c.json({ error: "gone", message: "That call can't be continued. Please call again." }, 410);
  let planSeconds: number | undefined;
  if (snap.userId) {
    const u = await sessionUser(c.req.raw.headers);
    if (!u || u.id !== snap.userId) return c.json({ error: "not_found" }, 404);
    planSeconds = (await planOf(u)).entitlements.maxCallSeconds;
  } else if (snap.ownerIp !== clientIp(c)) {
    return c.json({ error: "not_found" }, 404);
  }
  const once = await redis().set(`call:resumed:${body.data.callId}`, 1, { nx: true, ex: 15 * 60 });
  if (once !== "OK") return c.json({ error: "already_resumed", message: "That call already reconnected once. Please call again." }, 409);
  const [row] = await db().select({ mode: schema.call.mode, language: schema.call.language }).from(schema.call).where(eq(schema.call.id, body.data.callId)).limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);
  const ticket = issueTicket({ kind: snap.userId ? "user" : "demo", sub: snap.userId, lang: row.language, mode: row.mode, callId: body.data.callId, reminderId: null, resume: true, ...(planSeconds ? { maxSeconds: planSeconds } : {}) });
  return c.json({ ticket });
});

/* ---------- The call socket ---------- */

type UserContext = {
  nickname: string | null;
  notes: string | null;
  /** How she talks, ready for the prompt, or null. */
  style: string | null;
  reminderKind: ReminderKind | null;
  reminderLabel: string | null;
  addressAs: "son" | "daughter" | "neutral";
  timeZone: string;
  openVoice: () => Promise<OpenedVoice>;
};

async function userContext(userId: string, reminderId: string | null, lang: LanguageConfig, stock: () => Promise<OpenedVoice>): Promise<UserContext> {
  const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
  let nickname: string | null = null;
  let notes: string | null = null;
  if (m?.notesSealed) {
    const parsed = notesSchema.safeParse(openJson(m.notesSealed));
    if (parsed.success) {
      nickname = parsed.data.nickname;
      notes = notesForPrompt(parsed.data) || null;
    }
  }
  let style: string | null = null;
  let pace: number | undefined;
  if (m?.styleSealed) {
    const parsed = styleSchema.safeParse(openJson(m.styleSealed));
    if (parsed.success) {
      style = styleForPrompt(parsed.data, lang.name);
      pace = parsed.data.pace;
    }
  }
  const [p] = await db()
    .select({ firstName: schema.profile.firstName, addressAs: schema.profile.addressAs, timeZone: schema.profile.timeZone })
    .from(schema.profile)
    .where(eq(schema.profile.userId, userId))
    .limit(1);
  nickname ??= p?.firstName ?? null;
  const addressAs = p?.addressAs ?? "neutral";
  const timeZone = p?.timeZone ?? "Asia/Kolkata";
  let reminderKind: ReminderKind | null = null;
  let reminderLabel: string | null = null;
  if (reminderId) {
    const [r] = await db().select().from(schema.reminder).where(and(eq(schema.reminder.id, reminderId), eq(schema.reminder.userId, userId))).limit(1);
    if (r) {
      reminderKind = r.kind;
      reminderLabel = r.labelSealed ? open(r.labelSealed) : null;
    }
  }
  const source = m ? voiceSourceFor(m) : null;
  // Her mood clips become the voice for that mood. Only loaded when her voice is on.
  const moodSources: Partial<Record<Mood, VoiceSource>> = {};
  if (m && source) {
    const rows = await db().select({ mood: schema.mummyMood.mood, clip: schema.mummyMood.clipSealed }).from(schema.mummyMood).where(eq(schema.mummyMood.mummyId, m.id));
    for (const r of rows) moodSources[r.mood] = { kind: "ref_audio", base64: Buffer.from(openBytes(r.clip)).toString("base64") };
  }
  const cloneCode = lang.cloneCode;
  const openVoice = async (): Promise<OpenedVoice> => {
    if (!source || !isCloneLanguageCode(cloneCode)) return stock();
    try {
      return { speaker: await openClonedVoiceStream({ source, languageCode: cloneCode, moodSources, ...(pace ? { pace } : {}) }), kind: "cloned" };
    } catch (err) {
      await logError("cloned_voice", err instanceof Error ? err.message : String(err));
      const fallback = await stock();
      return { ...fallback, notice: "Mummy's own voice didn't load, so this call uses the AI Mummy voice." };
    }
  };
  return { nickname, notes, style, reminderKind, reminderLabel, addressAs, timeZone, openVoice };
}

callRoutes.get(
  "/ws",
  async (c, next) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ error: "expected_websocket" }, 426);
    if (!originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
    const check = await redeemTicket(c.req.query("ticket") ?? "");
    if (!check.ok) return c.json({ error: `ticket_${check.reason}`, message: "This call link has expired. Tap Answer again." }, 401);
    const lang = callableLanguage(check.payload.lang);
    if (!lang) return c.json({ error: "invalid_language" }, 400);
    const release = await claimCallSlot();
    if (!release) return c.json({ error: "server_busy", message: "Mummy is on too many calls right now. Try again in a minute." }, 503);
    c.set("ticket", check.payload);
    c.set("language", lang);
    c.set("releaseSlot", release);
    await next();
  },
  upgradeWebSocket((c) => {
    const ticket = c.get("ticket");
    const language = c.get("language");
    const releaseSlot = c.get("releaseSlot");
    const waitForAnswer = ticket.kind === "user" && c.req.query("prepare") === "1" && !ticket.resume;
    const ownerIp = clientIp(c);
    let session: CallSession | null = null;
    let raw: ServerWebSocket<unknown> | null = null;

    return {
      onOpen(_evt, ws) {
        raw = ws.raw as ServerWebSocket<unknown>;
        const isOpen = () => raw !== null && raw.readyState === 1;
        const transport = {
          json: (msg: ServerMessage) => {
            if (isOpen()) raw?.send(JSON.stringify(msg));
          },
          audio: (pcm: Uint8Array) => {
            if (isOpen()) raw?.send(pcm);
          },
          close: (code: number, reason: string) => {
            if (isOpen()) raw?.close(code, reason);
          },
        };
        const speakerCode = language.cloneCode;
        const stockSpeaker = language.stockSpeaker;
        if (!isCloneLanguageCode(speakerCode) || speakerCode === "as-IN" || !stockSpeaker) {
          transport.json({ t: "ended", reason: "error", text: "This language isn't ready yet." });
          transport.close(1011, "language");
          void releaseSlot();
          return;
        }
        const stock = async (): Promise<OpenedVoice> => ({ speaker: await openStockVoiceStream({ languageCode: speakerCode, speaker: stockSpeaker }), kind: "stock" });

        void (async () => {
          try {
            let resume: CallSnapshot | null = null;
            if (ticket.resume) {
              resume = await loadSnapshot(ticket.callId);
              if (!resume) throw new Error("resume state expired");
            } else {
              await db().insert(schema.call).values({ id: ticket.callId, userId: ticket.sub, mode: ticket.mode, language: language.id, voiceKind: "stock" });
            }
            const ctx: UserContext = ticket.sub
              ? await userContext(ticket.sub, ticket.reminderId, language, stock)
              : { nickname: null, notes: null, style: null, reminderKind: null, reminderLabel: null, addressAs: "neutral" as const, timeZone: "Asia/Kolkata", openVoice: stock };
            const maxSeconds = ticket.kind === "demo" ? limits.call.demoMaxSeconds : Math.min(limits.call.maxSeconds, ticket.maxSeconds ?? limits.call.maxSeconds);
            const context = await buildCallContext({ userId: ticket.sub, timeZone: ctx.timeZone, minutes: Math.max(1, Math.round(maxSeconds / 60)) }).catch(() => null);
            if (ctx.reminderKind) await db().update(schema.call).set({ reminderKind: ctx.reminderKind }).where(eq(schema.call.id, ticket.callId));
            if (!raw) return;
            session = new CallSession({
              callId: ticket.callId,
              mode: ticket.mode,
              userId: ticket.sub,
              language,
              nickname: ctx.nickname,
              notes: ctx.notes,
              style: ctx.style,
              reminderKind: ctx.reminderKind,
              reminderLabel: ctx.reminderLabel,
              addressAs: ctx.addressAs,
              context,
              maxSeconds,
              waitForAnswer,
              openVoice: ctx.openVoice,
              resume,
              ownerIp,
              transport,
              onEnd: (summary) => {
                // One line per call: numbers only, no transcript or personal data.
                console.log(
                  `[call] ${JSON.stringify({ mode: summary.mode, lang: summary.language, voice: summary.voiceKind, end: summary.endReason, s: summary.durationSeconds, turns: summary.userTurns, latencyMs: summary.replyLatenciesMs, median: summary.medianReplyLatencyMs, inr: summary.costInr, blocked: summary.blockedSentences, moods: summary.moods })}`,
                );
                void recordCallEnd(summary).finally(() => void releaseSlot());
              },
            });
            await session.start();
          } catch (err) {
            await logError("call_start", err instanceof Error ? err.message : String(err));
            // Sarvam (or something else) is down: apologise, and for a scheduled call, ring again in 15 minutes.
            const retry = ticket.mode === "scheduled" && ticket.reminderId !== null;
            if (retry && ticket.reminderId) await retrySoon(ticket.reminderId, 15);
            transport.json({
              t: "ended",
              reason: "error",
              text: retry ? "Sorry, Mummy couldn't connect right now. She'll call again in 15 minutes." : "Sorry, Mummy couldn't connect right now. Please try again in 15 minutes.",
            });
            transport.close(1011, "start_failed");
            if (session) session.disconnected();
            else void releaseSlot();
          }
        })();
      },
      onMessage(evt) {
        if (!session) return;
        const data = evt.data;
        if (typeof data === "string") {
          if (data.length > 720_000) return;
          let json: unknown;
          try {
            json = JSON.parse(data);
          } catch {
            return;
          }
          const msg = clientMessage.safeParse(json);
          if (!msg.success) return;
          switch (msg.data.t) {
            case "playback_done":
              session.onPlaybackDone();
              break;
            case "hangup":
              session.hangup();
              break;
            case "answer":
              session.answer();
              break;
            case "barge_in":
              session.onBargeIn(msg.data.heard);
              break;
            case "photo":
              void session.onPhoto(msg.data.data);
              break;
          }
          return;
        }
        if (data instanceof Blob) return;
        const pcm = new Uint8Array(data);
        if (pcm.byteLength === 0 || pcm.byteLength > limits.call.maxClientFrameBytes || pcm.byteLength % 2 !== 0) return;
        session.onClientAudio(pcm);
      },
      onClose(evt) {
        if (session) session.disconnected(evt.code);
        else void releaseSlot();
        raw = null;
      },
    };
  }),
);
