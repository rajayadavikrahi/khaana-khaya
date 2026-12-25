import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull, isNull, lt } from "drizzle-orm";
import { phone, bolnaLanguage } from "../../config/phone";
import { fixedLines } from "../../config/scripts";
import { moods, type Mood } from "../../config/voices";
import type { LanguageConfig } from "../../config/languages";
import { allowance, planOf } from "../billing/plan";
import { generateReply } from "../call/brain";
import { buildCallContext } from "../call/context";
import { emptyUsage } from "../call/cost";
import { callResult, callWasDodge, type AnswerScore } from "../call/dodges";
import { recordCallEnd, userCallsKey } from "../call/finish";
import { mummySystemPrompt, openerFor, splitMood } from "../call/prompts";
import { hardLimitBroken } from "../call/safety";
import type { CallSummary } from "../call/session";
import { callableLanguage, loadUserCallData } from "../call/user-context";
import { open, seal } from "../crypto/seal";
import { db, schema } from "../db/client";
import { env, optionalEnv } from "../env";
import { creditsLeftToday } from "../guard/credits";
import { logError } from "../ledger";
import { pushToUser } from "../push";
import { istDate, redis } from "../redis";
import { isCloneLanguageCode } from "../sarvam/cloned-voice";
import { pricingInr } from "../../config/pricing";
import { bolna, BolnaError, type Execution } from "./bolna";

/* ---------- Numbers ---------- */

/** Indian mobile numbers only, as +91XXXXXXXXXX. */
export function normalizePhone(raw: string): string | null {
  const d = raw.replace(/[\s\-().]/g, "");
  const m = /^(?:\+91|0091|91|0)?([6-9]\d{9})$/.exec(d);
  return m?.[1] ? `+91${m[1]}` : null;
}

export function phoneHash(e164: string): string {
  return createHmac("sha256", env("encryption").DATA_ENCRYPTION_KEY).update(`phone:${e164}`).digest("hex");
}

export function maskPhone(e164: string): string {
  return `${e164.slice(0, 3)} ${"•".repeat(6)}${e164.slice(-4)}`;
}

/** The child's verified number, or null. Verified only while the saved number is the one that answered. */
export function verifiedPhone(p: { userPhoneSealed: string | null; phoneVerifiedHash: string | null }): string | null {
  if (!p.userPhoneSealed || !p.phoneVerifiedHash) return null;
  const n = normalizePhone(open(p.userPhoneSealed));
  return n && phoneHash(n) === p.phoneVerifiedHash ? n : null;
}

/* ---------- Tokens between Bolna and us ---------- */

function sig(kind: string, id: string): string {
  return createHmac("sha256", env("phoneBridge").PHONE_BRIDGE_SECRET).update(`${kind}:${id}`).digest("base64url").slice(0, 24);
}

export const bridgeToken = (kind: "call" | "user", id: string) => `${id}.${sig(kind, id)}`;

export function readBridgeToken(kind: "call" | "user", token: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const id = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const want = Buffer.from(sig(kind, id));
  return given.length === want.length && timingSafeEqual(given, want) ? id : null;
}

/** Bolna sends our bridge secret as a bearer token on every chat and speech request. */
export function bridgeKeyOk(header: string | undefined): boolean {
  const given = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(env("phoneBridge").PHONE_BRIDGE_SECRET);
  return given.length === want.length && timingSafeEqual(given, want);
}

/* ---------- Per-call state (Redis, sealed) ---------- */

export type PhoneCtx = {
  callId: string;
  userId: string;
  mode: "now" | "scheduled";
  reminderKind: string | null;
  languageId: string;
  system: string;
  gentle: boolean;
  voice: "cloned" | "stock";
  pace: number | null;
  maxSeconds: number;
};

const ctxKey = (id: string) => `phone:ctx:${id}`;
const activeKey = (userId: string) => `phone:active:${userId}`;
const answersKey = (id: string) => `phone:answers:${id}`;
const costKey = (id: string) => `phone:cost:${id}`;
const blockedKey = (id: string) => `phone:blocked:${id}`;
const moodCountKey = (id: string) => `phone:moods:${id}`;
const lineKey = (id: string, text: string) => `phone:line:${id}:${createHash("sha1").update(text.trim()).digest("hex").slice(0, 16)}`;
const TTL = 3 * 3600;

export async function saveCtx(ctx: PhoneCtx): Promise<void> {
  await redis().set(ctxKey(ctx.callId), seal(JSON.stringify(ctx)), { ex: TTL });
}

export async function loadCtx(callId: string): Promise<PhoneCtx | null> {
  const v = await redis().get<string>(ctxKey(callId));
  if (!v) return null;
  try {
    return JSON.parse(open(v)) as PhoneCtx;
  } catch {
    return null;
  }
}

export async function activeCallOf(userId: string): Promise<string | null> {
  return (await redis().get<string>(activeKey(userId))) ?? null;
}

/** Remembers the mood of a line Mummy is about to say, so the speech request can use her clip for it. */
export async function rememberLine(callId: string, text: string, mood: Mood): Promise<void> {
  await Promise.all([redis().set(lineKey(callId, text), mood, { ex: 900 }), redis().set(`phone:mood:${callId}`, mood, { ex: TTL }), redis().hincrby(moodCountKey(callId), mood, 1)]);
}

export async function moodForLine(callId: string, text: string): Promise<Mood> {
  const exact = await redis().get<string>(lineKey(callId, text));
  const v = exact ?? (await redis().get<string>(`phone:mood:${callId}`));
  return (moods as readonly string[]).includes(v ?? "") ? (v as Mood) : "calm";
}

export async function addCost(callId: string, inr: number): Promise<void> {
  if (!(inr > 0)) return;
  await redis().incrbyfloat(costKey(callId), inr);
  await redis().expire(costKey(callId), TTL);
}

export async function addAnswer(callId: string, a: AnswerScore): Promise<void> {
  await redis().rpush(answersKey(callId), JSON.stringify(a));
  await redis().expire(answersKey(callId), TTL);
}

export async function countBlocked(callId: string): Promise<void> {
  await redis().incr(blockedKey(callId));
  await redis().expire(blockedKey(callId), TTL);
}

/* ---------- Bolna agents ---------- */

function agentBody(o: { name: string; languageId: string; maxSeconds: number; prompt: string; voiceExtra: Record<string, string>; silenceSeconds: number }) {
  const app = env("phone").APP_URL;
  const io = { provider: phone.telephony, format: "wav" };
  return {
    agent_config: {
      agent_name: o.name,
      // Filled per call from user_data, so the fixed AI line is always first.
      agent_welcome_message: "{welcome}",
      webhook_url: `${app}/api/phone/webhook`,
      tasks: [
        {
          task_type: "conversation",
          toolchain: { execution: "parallel", pipelines: [["transcriber", "llm", "synthesizer"]] },
          tools_config: {
            llm_agent: {
              agent_type: "simple_llm_agent",
              agent_flow_type: "streaming",
              llm_config: { provider: "custom", model: phone.customModelName, base_url: `${app}/api/phone/v1`, family: phone.customModelFamily, max_tokens: 200, temperature: 0.7 },
            },
            synthesizer: { provider: "custom", provider_config: { voice: phone.customVoiceName, model: "custom", extra_body: o.voiceExtra }, stream: true, buffer_size: 250, audio_format: "wav" },
            transcriber: { provider: phone.transcriber.provider, model: phone.transcriber.model, language: bolnaLanguage(o.languageId), stream: true, encoding: "linear16", sampling_rate: 16_000, endpointing: 250 },
            input: io,
            output: io,
          },
          task_config: {
            hangup_after_silence: o.silenceSeconds,
            call_terminate: o.maxSeconds,
            number_of_words_for_interruption: 2,
            voicemail: false,
            backchanneling: false,
            ambient_noise: false,
            check_if_user_online: true,
          },
        },
      ],
    },
    agent_prompts: { task_1: { system_prompt: o.prompt } },
  };
}

/** Each child has one Mummy agent at Bolna; it is refreshed before every call (language, call length). */
async function ensureMummyAgent(userId: string, languageId: string, maxSeconds: number, existing: string | null): Promise<string> {
  const body = agentBody({
    name: `khaana-khaya-${userId.slice(0, 8)}`,
    languageId,
    maxSeconds,
    // Our chat endpoint reads the call token and builds the real prompt on our side.
    prompt: "kk-call:{call}",
    voiceExtra: { kk: bridgeToken("user", userId) },
    silenceSeconds: phone.hangupAfterSilenceSeconds,
  });
  if (existing) {
    try {
      await bolna.updateAgent(existing, body);
      return existing;
    } catch (err) {
      if (!(err instanceof BolnaError && err.status === 404)) throw err;
    }
  }
  const { agent_id } = await bolna.createAgent(body);
  await db().update(schema.profile).set({ bolnaAgentId: agent_id }).where(eq(schema.profile.userId, userId));
  return agent_id;
}

const VERIFY_AGENT_KEY = "phone:verify-agent:v1";

export async function ensureVerifyAgent(): Promise<string> {
  const cached = await redis().get<string>(VERIFY_AGENT_KEY);
  if (cached) return cached;
  const { agent_id } = await bolna.createAgent(
    agentBody({ name: "khaana-khaya-verify", languageId: "hi", maxSeconds: phone.verification.callSeconds, prompt: "kk-verify", voiceExtra: { kk: "verify" }, silenceSeconds: 6 }),
  );
  await redis().set(VERIFY_AGENT_KEY, agent_id);
  return agent_id;
}

function friendlyBolnaError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/trial/i.test(msg) && /verified/i.test(msg)) return "Our phone line is on a trial plan and can only call numbers added in its dashboard. Ask the app owner to add yours.";
  if (/balance|wallet|credit/i.test(msg)) return "The phone line is out of credit right now. Calls in the app still work.";
  return "The phone line didn't connect. Try again in a minute, or answer in the app.";
}

/* ---------- Verifying a number with a call ---------- */

const codeKey = (userId: string) => `phone:code:${userId}`;

export async function startVerification(userId: string, e164: string, languageId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const code = String(randomInt(0, 10 ** phone.verification.digits)).padStart(phone.verification.digits, "0");
  await redis().set(codeKey(userId), seal(JSON.stringify({ phone: e164, code: createHash("sha256").update(code).digest("hex"), tries: 0 })), { ex: phone.verification.ttlSeconds });
  const spaced = code.split("").join(", ");
  const welcome =
    languageId === "en"
      ? `Hello, this is Khaana Khaya. Your code is ${spaced}. Again: ${spaced}. Goodbye.`
      : `नमस्ते, यह Khaana Khaya है। आपका code है ${spaced}। फिर से: ${spaced}। धन्यवाद।`;
  try {
    const agentId = await ensureVerifyAgent();
    await bolna.call({ agent_id: agentId, recipient_phone_number: e164, user_data: { welcome, lang: languageId } });
    return { ok: true };
  } catch (err) {
    await logError("phone_verify", err instanceof Error ? err.message : String(err));
    return { ok: false, message: friendlyBolnaError(err) };
  }
}

export async function checkVerification(userId: string, code: string): Promise<"ok" | "wrong" | "expired" | "too_many"> {
  const v = await redis().get<string>(codeKey(userId));
  if (!v) return "expired";
  const state = JSON.parse(open(v)) as { phone: string; code: string; tries: number };
  if (state.tries >= phone.verification.maxChecks) return "too_many";
  const given = Buffer.from(createHash("sha256").update(code.trim()).digest("hex"));
  if (!timingSafeEqual(given, Buffer.from(state.code))) {
    await redis().set(codeKey(userId), seal(JSON.stringify({ ...state, tries: state.tries + 1 })), { keepTtl: true });
    return "wrong";
  }
  await redis().del(codeKey(userId));
  await db()
    .update(schema.profile)
    .set({ userPhoneSealed: seal(state.phone), phoneVerifiedHash: phoneHash(state.phone), phoneVerifiedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.profile.userId, userId));
  return "ok";
}

/* ---------- Placing a call ---------- */

export type StartResult = { ok: true; callId: string; maxSeconds: number } | { ok: false; status: 400 | 402 | 409 | 429 | 502 | 503; error: string; message: string };

export async function startPhoneCall(user: { id: string; email: string }, mode: "now" | "scheduled", reminderId: string | null): Promise<StartResult> {
  env("phone");
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, user.id)).limit(1);
  if (!p) return { ok: false, status: 400, error: "no_profile", message: "Finish setting up first." };
  const number = verifiedPhone(p);
  if (!number) return { ok: false, status: 400, error: "phone_not_verified", message: "Verify your phone number in Settings first." };
  const lang = callableLanguage(p.language) ?? callableLanguage("hi");
  if (!lang) return { ok: false, status: 400, error: "invalid_language", message: "Pick a call language in Settings." };
  if ((await creditsLeftToday()) < 5) return { ok: false, status: 503, error: "credit_cap", message: "Mummy has used up today's calls for everyone. She'll call again tomorrow." };

  const plan = await planOf(user);
  if (plan.trial?.over) return { ok: false, status: 402, error: "trial_over", message: "Your free days are over. Get Plus to keep Mummy calling." };
  const room = await allowance(user.id, plan.entitlements, { inrPerMinute: phone.worstCostInrPerMinute, minSeconds: phone.minSeconds });
  if (room.callSeconds === 0) {
    return { ok: false, status: 402, error: "plan_limit", message: "There isn't enough left this month for a phone call. Calls in the app cost less, or see the Plan page." };
  }
  const perDay = Math.min(plan.entitlements.callsPerDay, optionalEnv().maxCallsPerUserPerDay);
  const dayKey = userCallsKey(user.id, istDate());
  const n = await redis().incr(dayKey);
  await redis().expire(dayKey, 2 * 86_400);
  if (n > perDay) {
    await redis().decr(dayKey);
    return { ok: false, status: 429, error: "daily_limit", message: `That's ${perDay} calls today. Mummy will call again tomorrow.` };
  }
  const callId = randomUUID();
  const claimed = await redis().set(activeKey(user.id), callId, { nx: true, ex: room.callSeconds + 600 });
  if (claimed !== "OK") {
    await redis().decr(dayKey);
    return { ok: false, status: 409, error: "already_calling", message: "Mummy is already calling your phone." };
  }

  try {
    const data = await loadUserCallData(user.id, reminderId, lang, { moodClips: false });
    const context = await buildCallContext({ userId: user.id, timeZone: data.timeZone, minutes: Math.max(1, Math.round(room.callSeconds / 60)) }).catch(() => null);
    const system = mummySystemPrompt({
      language: lang,
      nickname: data.nickname,
      demo: false,
      notes: data.notes,
      style: data.style,
      reminderKind: data.reminderKind,
      reminderLabel: data.reminderLabel,
      addressAs: data.addressAs,
      context,
    });
    const voice = data.source && isCloneLanguageCode(lang.cloneCode) ? "cloned" : "stock";
    await saveCtx({ callId, userId: user.id, mode, reminderKind: data.reminderKind, languageId: lang.id, system, gentle: false, voice, pace: data.pace ?? null, maxSeconds: room.callSeconds });

    // Her first words: the fixed AI line from code, then her opener, written now so the call starts at once.
    const lines = fixedLines[lang.id as keyof typeof fixedLines] ?? fixedLines.hi;
    if (!lines) throw new Error("No fixed lines for this language");
    const opener = await writeOpener(callId, lang, system, data.reminderKind);
    const welcome = opener.text ? `${lines.aiDisclosure} ${opener.text}` : lines.aiDisclosure;
    await rememberLine(callId, lines.aiDisclosure, "calm");
    await rememberLine(callId, welcome, opener.mood);

    await db().insert(schema.call).values({ id: callId, userId: user.id, mode, reminderKind: data.reminderKind, language: lang.id, voiceKind: voice, channel: "phone" });
    const agentId = await ensureMummyAgent(user.id, lang.id, room.callSeconds, p.bolnaAgentId);
    const placed = await bolna.call({ agent_id: agentId, recipient_phone_number: number, user_data: { call: bridgeToken("call", callId), welcome } });
    await db().update(schema.call).set({ providerCallId: placed.execution_id }).where(eq(schema.call.id, callId));
    return { ok: true, callId, maxSeconds: room.callSeconds };
  } catch (err) {
    await redis().del(activeKey(user.id));
    await redis().decr(dayKey);
    await db().update(schema.call).set({ endedAt: new Date(), endReason: "error", durationSeconds: 0 }).where(and(eq(schema.call.id, callId), isNull(schema.call.endedAt)));
    await logError("phone_call", err instanceof Error ? err.message : String(err));
    return { ok: false, status: 502, error: "phone_failed", message: friendlyBolnaError(err) };
  }
}

async function writeOpener(callId: string, lang: LanguageConfig, system: string, kind: Parameters<typeof openerFor>[0]): Promise<{ text: string; mood: Mood }> {
  const sentences: string[] = [];
  const r = await generateReply({
    turns: [
      { role: "system", content: system },
      { role: "user", content: openerFor(kind, lang.id) },
    ],
    signal: AbortSignal.timeout(12_000),
    sessionId: callId,
    onSentence: (s) => sentences.push(s),
  });
  await addCost(callId, (r.inputTokens / 1e6) * pricingInr.chat105b.inputPerMillionTokens + (r.outputTokens / 1e6) * pricingInr.chat105b.outputPerMillionTokens);
  let mood: Mood = "calm";
  const kept: string[] = [];
  for (const s of sentences.slice(0, 2)) {
    const split = splitMood(s);
    if (split.mood) mood = split.mood;
    if (split.text && !hardLimitBroken(split.text)) kept.push(split.text);
  }
  return { text: kept.join(" "), mood };
}

/* ---------- When a call ends ---------- */

function endReasonOf(e: Execution): CallSummary["endReason"] {
  if (["no-answer", "busy", "canceled"].includes(e.status)) return "no_answer";
  if (["failed", "error", "balance-low", "stopped"].includes(e.status)) return "error";
  if (e.termination_reason === "max_duration_reached") return "time_up";
  return "hangup";
}

function parseTranscript(raw: string | null | undefined): CallSummary["transcript"] {
  if (!raw) return [];
  const out: CallSummary["transcript"] = [];
  for (const line of raw.split("\n")) {
    const m = /^\s*(assistant|user)\s*:\s*(.+)$/i.exec(line);
    if (!m?.[2]) continue;
    const text = splitMood(m[2].trim()).text;
    if (text) out.push({ who: m[1]?.toLowerCase() === "user" ? "you" : "mummy", text });
  }
  return out;
}

/** Reads the call back from Bolna and, once it has ended, saves it like any other call. Safe to run twice. */
export async function finishPhoneCall(executionId: string): Promise<"pending" | "done" | "unknown"> {
  const [row] = await db().select().from(schema.call).where(eq(schema.call.providerCallId, executionId)).limit(1);
  if (!row || !row.userId) return "unknown";
  if (row.endedAt) return "done";
  const e = await bolna.execution(executionId);
  if (!(phone.terminalStatuses as readonly string[]).includes(e.status)) return "pending";
  // "call-disconnected" comes before the final numbers; wait for "completed" unless it never arrives.
  if (e.status === "call-disconnected" && Date.now() - row.startedAt.getTime() < 15 * 60_000) return "pending";
  const once = await redis().set(`phone:finished:${row.id}`, 1, { nx: true, ex: 86_400 });
  if (once !== "OK") return "done";

  const ctx = await loadCtx(row.id);
  const answersRaw = await redis().lrange<string>(answersKey(row.id), 0, -1);
  const answers = answersRaw.map((a) => (typeof a === "string" ? (JSON.parse(a) as AnswerScore) : (a as AnswerScore)));
  const ourCost = Number((await redis().get<string | number>(costKey(row.id))) ?? 0);
  const bolnaCost = ((e.total_cost ?? 0) / 100) * phone.inrPerUsd;
  const costInr = ourCost + bolnaCost;
  const moodCounts = (await redis().hgetall<Record<string, number>>(moodCountKey(row.id))) ?? {};
  const blocked = Number((await redis().get<number>(blockedKey(row.id))) ?? 0);
  const duration = Math.round(e.conversation_duration ?? Number(e.telephony_data?.duration ?? 0));
  const endReason = endReasonOf(e);
  const gentle = ctx?.gentle ?? false;
  const flags = { gentle, foodPhotoVerified: false };
  const summary: CallSummary = {
    callId: row.id,
    mode: row.mode,
    userId: row.userId,
    language: row.language,
    voiceKind: row.voiceKind === "cloned" ? "cloned" : "stock",
    endReason,
    durationSeconds: endReason === "no_answer" ? 0 : duration,
    userTurns: 0,
    replyLatenciesMs: [],
    medianReplyLatencyMs: null,
    usage: emptyUsage(),
    visionCostInr: 0,
    costInr,
    spendInr: costInr,
    voiceFailed: false,
    answers,
    gentle,
    foodPhotoVerified: false,
    photoChecked: false,
    dodged: callWasDodge(answers, flags),
    result: endReason === "no_answer" ? null : callResult(answers, flags),
    blockedSentences: blocked,
    moods: { calm: Number(moodCounts.calm ?? 0), scold: Number(moodCounts.scold ?? 0), happy: Number(moodCounts.happy ?? 0) },
    transcript: parseTranscript(e.transcript),
  };
  summary.userTurns = summary.transcript.filter((l) => l.who === "you").length;
  await recordCallEnd(summary);
  console.log(`[phone] ${JSON.stringify({ status: e.status, end: endReason, s: summary.durationSeconds, inr: Number(costInr.toFixed(3)), bolnaInr: Number(bolnaCost.toFixed(3)), moods: summary.moods, blocked })}`);
  if ((await redis().get<string>(activeKey(row.userId))) === row.id) await redis().del(activeKey(row.userId));

  // The phone line failed on a reminder: ring the installed app instead, so the reminder still reaches them.
  if (endReason === "error" && row.mode === "scheduled") {
    await pushToUser(row.userId, { kind: "call", title: "Mummy (AI) is calling", body: "Khaana khaya?", url: `/app/call?mode=scheduled&kind=${row.reminderKind ?? "lunch"}`, tag: `kk-call-retry-${row.id}` }, 180).catch(() => 0);
  }
  // A missed reminder call becomes a voice note, like in the app.
  if (endReason === "no_answer" && row.mode === "scheduled") {
    const [p] = await db().select({ language: schema.profile.language }).from(schema.profile).where(eq(schema.profile.userId, row.userId)).limit(1);
    const en = p?.language === "en";
    await pushToUser(
      row.userId,
      { kind: "note", title: en ? "Mummy left you a voice note" : "मम्मी ने voice note छोड़ा है", body: en ? "You missed her call. Tap to listen." : "आपने call नहीं उठाया। सुनने के लिए tap करें।", url: `/app/note/${row.id}`, tag: `kk-note-${row.id}` },
      6 * 3600,
    ).catch(() => 0);
  }
  return "done";
}

/** Phone calls whose webhook never came: read them from Bolna. Runs when the call list is opened, and daily. */
export async function finishStalePhoneCalls(userId: string | null): Promise<number> {
  const cutoff = new Date(Date.now() - 90_000);
  const where = userId
    ? and(eq(schema.call.userId, userId), eq(schema.call.channel, "phone"), isNull(schema.call.endedAt), isNotNull(schema.call.providerCallId), lt(schema.call.startedAt, cutoff))
    : and(eq(schema.call.channel, "phone"), isNull(schema.call.endedAt), isNotNull(schema.call.providerCallId), lt(schema.call.startedAt, cutoff));
  const rows = await db().select({ id: schema.call.providerCallId }).from(schema.call).where(where).limit(10);
  let done = 0;
  for (const r of rows) {
    if (!r.id) continue;
    try {
      if ((await finishPhoneCall(r.id)) === "done") done += 1;
    } catch (err) {
      await logError("phone_finish", err instanceof Error ? err.message : String(err));
    }
  }
  return done;
}
