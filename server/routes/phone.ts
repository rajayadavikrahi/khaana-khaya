import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { SarvamAI } from "sarvamai";
import { z } from "zod";
import { models } from "../../config/models";
import { phone } from "../../config/phone";
import { pricingInr } from "../../config/pricing";
import { fixedLines } from "../../config/scripts";
import { moodProsody, type Mood } from "../../config/voices";
import { scoreReply } from "../bahana/meter";
import { generateReply, type ChatTurn } from "../call/brain";
import { gentleRule, splitMood } from "../call/prompts";
import { hardLimitBroken, soundsLikeGentle } from "../call/safety";
import { callableLanguage } from "../call/user-context";
import { openBytes } from "../crypto/seal";
import { db, schema } from "../db/client";
import { groupReady } from "../env";
import { allow } from "../guard/limits";
import { originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { logError } from "../ledger";
import { voiceSourceFor } from "../mummy/voice";
import { rescheduleAllFor } from "../reminders/engine";
import { redis } from "../redis";
import { isCloneLanguageCode } from "../sarvam/cloned-voice";
import { sarvam } from "../sarvam/client";
import { toLatinIfNeeded } from "../sarvam/transliterate";
import {
  activeCallOf,
  addAnswer,
  addCost,
  bridgeKeyOk,
  checkVerification,
  countBlocked,
  finishPhoneCall,
  loadCtx,
  maskPhone,
  moodForLine,
  normalizePhone,
  readBridgeToken,
  rememberLine,
  saveCtx,
  startPhoneCall,
  startVerification,
  verifiedPhone,
} from "../phone/core";

/**
 * Real phone calls.
 *  - /api/phone/*        the child's own settings: verify a number, choose the phone for reminders, ring now
 *  - /api/phone/v1/*     what Bolna calls during a call: our chat (Sarvam 105B) and speech (her cloned voice)
 *  - /api/phone/webhook  Bolna says a call changed; we re-read it from Bolna's API before trusting anything
 */
export const phoneRoutes = new Hono();

/* ---------- The child's settings ---------- */

const user = new Hono<UserVars>();
user.use("*", async (c, next) => {
  if (!originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
user.use("*", requireUser, requireAdult);

user.get("/status", async (c) => {
  const u = c.get("user");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const number = p ? verifiedPhone(p) : null;
  const pending = Boolean(await redis().get(`phone:code:${u.id}`));
  const active = await activeCallOf(u.id);
  return c.json({
    available: groupReady("phone"),
    verified: number !== null,
    number: number ? maskPhone(number) : null,
    channel: number ? (p?.callChannel ?? "app") : "app",
    pending,
    calling: active !== null,
  });
});

user.post("/verify/start", async (c) => {
  const u = c.get("user");
  const body = z.object({ phone: z.string().min(6).max(20) }).safeParse(await c.req.json().catch(() => null));
  const number = body.success ? normalizePhone(body.data.phone) : null;
  if (!number) return c.json({ error: "invalid_phone", message: "Enter an Indian mobile number, like 98765 43210." }, 400);
  if (!(await allow("phoneVerify", u.id))) return c.json({ error: "rate_limited", message: "That's 3 verification calls today. Try again tomorrow." }, 429);
  const [p] = await db().select({ language: schema.profile.language }).from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  const r = await startVerification(u.id, number, p?.language === "en" ? "en" : "hi");
  if (!r.ok) return c.json({ error: "phone_failed", message: r.message }, 502);
  return c.json({ ok: true, number: maskPhone(number) });
});

user.post("/verify/check", async (c) => {
  const u = c.get("user");
  const body = z.object({ code: z.string().regex(/^\d{4}$/, { error: "Enter the 4-digit code." }) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "Enter the 4-digit code." }, 400);
  if (!(await allow("phoneCheck", u.id))) return c.json({ error: "rate_limited", message: "Too many tries today." }, 429);
  const r = await checkVerification(u.id, body.data.code);
  if (r === "ok") return c.json({ ok: true });
  const message = r === "wrong" ? "That code doesn't match. Check the call and try again." : r === "expired" ? "That code has expired. Get a new call." : "Too many wrong codes. Get a new call.";
  return c.json({ error: r, message }, 400);
});

user.post("/channel", async (c) => {
  const u = c.get("user");
  const body = z.object({ channel: z.enum(["app", "phone"]) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, u.id)).limit(1);
  if (!p) return c.json({ error: "no_profile" }, 400);
  if (body.data.channel === "phone" && !verifiedPhone(p)) return c.json({ error: "phone_not_verified", message: "Verify your number first." }, 400);
  await db().update(schema.profile).set({ callChannel: body.data.channel, updatedAt: new Date() }).where(eq(schema.profile.userId, u.id));
  return c.json({ ok: true, channel: body.data.channel });
});

user.post("/forget", async (c) => {
  const u = c.get("user");
  await db().update(schema.profile).set({ phoneVerifiedHash: null, phoneVerifiedAt: null, callChannel: "app", updatedAt: new Date() }).where(eq(schema.profile.userId, u.id));
  await rescheduleAllFor(u.id).catch(() => undefined);
  return c.json({ ok: true });
});

user.post("/call", async (c) => {
  const u = c.get("user");
  const body = z.object({ reminderId: z.string().max(64).nullable().optional() }).safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  if (!(await allow("phoneCall", u.id))) return c.json({ error: "rate_limited", message: "That's enough phone calls for today." }, 429);
  const r = await startPhoneCall(u, "now", body.data.reminderId ?? null);
  if (!r.ok) return c.json({ error: r.error, message: r.message }, r.status);
  return c.json({ ok: true, callId: r.callId, maxSeconds: r.maxSeconds });
});


/* ---------- What Bolna calls during a call ---------- */

const bridge = new Hono();
bridge.use("*", async (c, next) => {
  if (!groupReady("phoneBridge")) return c.json({ error: "phone_not_configured" }, 503);
  if (!bridgeKeyOk(c.req.header("authorization"))) return c.json({ error: { message: "Invalid API key", type: "invalid_request_error" } }, 401);
  await next();
});

bridge.get("/models", (c) => c.json({ object: "list", data: [{ id: phone.customModelName, object: "model", owned_by: "khaana-khaya" }] }));

const contentPart = z.object({ type: z.string(), text: z.string().optional() }).loose();
const chatBody = z
  .object({
    model: z.string().max(200).optional(),
    messages: z
      .array(z.object({ role: z.string().max(20), content: z.union([z.string(), z.array(contentPart), z.null()]).optional() }).loose())
      .min(1)
      .max(300),
    stream: z.boolean().optional(),
  })
  .loose();

const textOf = (c: string | z.infer<typeof contentPart>[] | null | undefined): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => p.text ?? "").join("") : "");

type Emit = (text: string) => Promise<void>;

/** Streams OpenAI-style chunks; `produce` emits text as it is ready. */
function completion(model: string, stream: boolean, produce: (emit: Emit) => Promise<void>): Response {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  if (!stream) {
    return new Response(
      new ReadableStream({
        async start(controller) {
          let all = "";
          try {
            await produce(async (t) => {
              all += t;
            });
          } catch (err) {
            await logError("phone_llm", err instanceof Error ? err.message : String(err));
          }
          controller.enqueue(
            new TextEncoder().encode(
              JSON.stringify({ id, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: all.trim() }, finish_reason: "stop" }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }),
            ),
          );
          controller.close();
        },
      }),
      { headers: { "content-type": "application/json" } },
    );
  }
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        const chunk = (delta: Record<string, string>, finish: string | null) =>
          controller.enqueue(enc.encode(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`));
        chunk({ role: "assistant", content: "" }, null);
        try {
          await produce(async (t) => chunk({ content: t }, null));
        } catch (err) {
          await logError("phone_llm", err instanceof Error ? err.message : String(err));
        }
        chunk({}, "stop");
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } },
  );
}

bridge.post("/chat/completions", async (c) => {
  const parsed = chatBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: { message: "Invalid request", type: "invalid_request_error" } }, 400);
  const { messages } = parsed.data;
  const model = parsed.data.model ?? phone.customModelName;
  const stream = parsed.data.stream ?? false;
  const system = messages.filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n");
  const convo: ChatTurn[] = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: textOf(m.content) }))
    .filter((m) => m.content.trim().length > 0);

  // The verification call has nothing to say after the code.
  if (/kk-verify/.test(system)) return completion(model, stream, async (emit) => emit(/[ऀ-ॿ]/.test(convo[0]?.content ?? "") ? "धन्यवाद, bye." : "Thank you, bye."));

  const token = /kk-call:([A-Za-z0-9_.-]+)/.exec(system)?.[1];
  const callId = token ? readBridgeToken("call", token) : null;
  // Anything else (Bolna's own checks, like "has the call ended?") goes to Sarvam 105B as it is.
  if (!callId) {
    return completion(model, stream, async (emit) => {
      const sentences: string[] = [];
      await generateReply({ turns: [{ role: "system", content: system || "Answer briefly." }, ...convo], signal: AbortSignal.timeout(15_000), sessionId: `bolna-${randomUUID()}`, onSentence: (s) => sentences.push(s) });
      await emit(sentences.map((s) => splitMood(s).text || s).join(" "));
    });
  }

  return completion(model, stream, async (emit) => {
    const ctx = await loadCtx(callId);
    const lang = callableLanguage(ctx?.languageId ?? "hi") ?? callableLanguage("hi");
    const lines = lang ? fixedLines[lang.id as keyof typeof fixedLines] : undefined;
    if (!ctx || !lang || !lines) {
      await emit(lines?.safeFallback ?? "Khaana khaya?");
      return;
    }
    const lastUser = [...convo].reverse().find((m) => m.role === "user")?.content ?? "";
    if (lastUser && !ctx.gentle && soundsLikeGentle(lastUser)) {
      ctx.gentle = true;
      await saveCtx(ctx);
    }
    // The Bahana Meter scores their answer alongside the reply. Counted in code, never by the model.
    let meter: Promise<void> = Promise.resolve();
    if (lastUser && !ctx.gentle) {
      const asked = [...convo].reverse().find((m) => m.role === "assistant")?.content || "Khaana khaya?";
      meter = scoreReply({ question: asked, reply: lastUser })
        .then(async (r) => {
          await addCost(callId, (r.inputTokens / 1e6) * pricingInr.prismPerMillionTokens);
          if (r.gentle) {
            ctx.gentle = true;
            await saveCtx(ctx);
          } else await addAnswer(callId, { excuse: r.excuse, status: r.status });
        })
        .catch(() => undefined);
    }
    const steer = lang.id === "en" ? "\n\n(Reply in English, Latin script only.)" : "";
    const turns: ChatTurn[] = [{ role: "system", content: ctx.gentle ? `${ctx.system}\n\n${gentleRule}` : ctx.system }, ...convo];
    const last = turns[turns.length - 1];
    if (last?.role === "user") turns[turns.length - 1] = { ...last, content: `${last.content}${steer}` };
    if (last?.role !== "user") turns.push({ role: "user", content: `(They're quiet. Say one short line.)${steer}` });

    const stop = new AbortController();
    let chain = Promise.resolve();
    let said = 0;
    let chars = 0;
    let capped = false;
    let turnMood: Mood = "calm";
    const r = await generateReply({
      turns,
      signal: AbortSignal.any([AbortSignal.timeout(20_000), stop.signal]),
      sessionId: callId,
      onSentence: (raw) => {
        if (capped) return;
        const split = splitMood(raw);
        if (split.mood) turnMood = split.mood;
        if (!split.text) return;
        said += 1;
        chars += split.text.length;
        // Short replies are enforced in code, as on app calls.
        if (said >= models.conversation.maxSentencesPerReply || chars >= models.conversation.maxCharsPerReply) {
          capped = true;
          queueMicrotask(() => stop.abort());
        }
        const mood: Mood = ctx.gentle ? "calm" : turnMood;
        chain = chain.then(async () => {
          const text = lang.id === "en" ? await toLatinIfNeeded(split.text) : split.text;
          // Hard limits are checked in code before anything is spoken.
          if (hardLimitBroken(text)) {
            await countBlocked(callId);
            said -= 1;
            return;
          }
          await rememberLine(callId, text, mood);
          await emit(`${text} `);
        });
      },
    });
    await chain;
    await addCost(callId, (r.inputTokens / 1e6) * pricingInr.chat105b.inputPerMillionTokens + (r.outputTokens / 1e6) * pricingInr.chat105b.outputPerMillionTokens);
    if (said <= 0) {
      await rememberLine(callId, lines.safeFallback, "calm");
      await emit(lines.safeFallback);
    }
    await meter;
  });
});

const speechBody = z
  .object({
    model: z.string().max(200).optional(),
    voice: z.string().max(200).optional(),
    input: z.string().min(1).max(2000),
    response_format: z.string().max(10).optional(),
    speed: z.number().optional(),
    kk: z.string().max(200).optional(),
  })
  .loose();

bridge.post("/audio/speech", async (c) => {
  const parsed = speechBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: { message: "Invalid request" } }, 400);
  const text = splitMood(parsed.data.input).text || parsed.data.input;
  const userId = parsed.data.kk && parsed.data.kk !== "verify" ? readBridgeToken("user", parsed.data.kk) : null;
  const callId = userId ? await activeCallOf(userId) : null;
  const ctx = callId ? await loadCtx(callId) : null;
  const langId = ctx?.languageId ?? (/[ऀ-ॿ]/.test(text) ? "hi" : "en");
  const lang = callableLanguage(langId) ?? callableLanguage("hi");
  if (!lang) return c.json({ error: { message: "No language" } }, 500);
  const mood: Mood = callId && ctx && !ctx.gentle ? await moodForLine(callId, text) : "calm";
  const pros = moodProsody[mood];

  let audio: Uint8Array<ArrayBuffer> | null = null;
  // Her own voice (her clip for this mood when she recorded one).
  if (ctx?.voice === "cloned" && userId && isCloneLanguageCode(lang.cloneCode)) {
    try {
      const [m] = await db().select().from(schema.mummy).where(eq(schema.mummy.userId, userId)).limit(1);
      const source = m ? voiceSourceFor(m) : null;
      if (m && source) {
        const [clip] = await db().select().from(schema.mummyMood).where(and(eq(schema.mummyMood.mummyId, m.id), eq(schema.mummyMood.mood, mood))).limit(1);
        const ref = clip ? Buffer.from(openBytes(clip.clipSealed)) : source.kind === "ref_audio" ? Buffer.from(source.base64, "base64") : null;
        const pace = Math.min(2, Math.max(0.5, (ctx.pace ?? 1) * pros.pace));
        const res = await sarvam().voiceCloning.convert(
          {
            text,
            language_code: lang.cloneCode as SarvamAI.VoiceCloningLanguage,
            output_audio_codec: "mp3",
            speech_sample_rate: phone.ttsSampleRate,
            pace,
            ...(ref ? { ref_audio: { data: ref, filename: "ref.wav", contentType: "audio/wav" } } : source.kind === "saved" ? { voice_id: source.voiceId } : {}),
          },
          { timeoutInSeconds: 15, maxRetries: 1 },
        );
        audio = Uint8Array.from(Buffer.from(res.audio_b64 || res.audio, "base64"));
      }
    } catch (err) {
      await logError("phone_voice", err instanceof Error ? err.message : String(err));
    }
  }
  // The stock voice, with pitch and loudness for her mood.
  if (!audio) {
    try {
      const res = await sarvam().textToSpeech.convert(
        {
          text,
          language_code: lang.cloneCode as SarvamAI.TextToSpeechLanguage,
          speaker: (lang.stockSpeaker ?? "roopa_hi_companion") as SarvamAI.TextToSpeechSpeaker,
          model: models.stockVoice.model,
          pace: pros.pace,
          pitch: pros.pitch,
          loudness: pros.loudness,
          output_audio_codec: "mp3",
          speech_sample_rate: phone.ttsSampleRate,
        },
        { timeoutInSeconds: 15, maxRetries: 1 },
      );
      audio = Uint8Array.from(Buffer.from(res.audios.join(""), "base64"));
    } catch (err) {
      await logError("phone_voice", err instanceof Error ? err.message : String(err));
      return c.json({ error: { message: "Speech failed" } }, 502);
    }
  }
  if (callId) await addCost(callId, (text.length / 1000) * pricingInr.textToSpeechPer1000Chars);
  return new Response(audio, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
});


/* ---------- Bolna's call updates ---------- */

phoneRoutes.post("/webhook", async (c) => {
  if (!groupReady("phone")) return c.json({ ok: true });
  const body = z.object({ id: z.string().max(80).optional(), execution_id: z.string().max(80).optional() }).loose().safeParse(await c.req.json().catch(() => null));
  const id = body.success ? (body.data.execution_id ?? body.data.id) : undefined;
  if (!id || !/^[A-Za-z0-9-]+$/.test(id)) return c.json({ ok: true });
  // Nothing in the body is trusted: the call is read back from Bolna with our key.
  try {
    const r = await finishPhoneCall(id);
    return c.json({ ok: true, state: r });
  } catch (err) {
    await logError("phone_webhook", err instanceof Error ? err.message : String(err));
    return c.json({ ok: false }, 500);
  }
});

// Bolna's paths first: the child's routes check the browser origin and session, which Bolna doesn't have.
phoneRoutes.route("/v1", bridge);
phoneRoutes.route("/", user);
