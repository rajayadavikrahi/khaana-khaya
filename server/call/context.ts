import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "../db/client";
import { localParts } from "../reminders/schedule";
import { streakFrom } from "../routes/account";
import { dodgesToday } from "./finish";
import type { CallContext } from "./prompts";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function partOfDay(hh: number): CallContext["partOfDay"] {
  if (hh < 5) return "late night";
  if (hh < 8) return "early morning";
  if (hh < 12) return "morning";
  if (hh < 17) return "afternoon";
  if (hh < 21) return "evening";
  return hh < 23 ? "night" : "late night";
}

function clock(hh: number, mm: number): string {
  const h = hh % 12 === 0 ? 12 : hh % 12;
  return `${h}:${String(mm).padStart(2, "0")} ${hh < 12 ? "am" : "pm"}`;
}

const dayKey = (d: Date, tz: string) => {
  const p = localParts(d, tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};

const resultWords: Record<string, string> = {
  done: "said they had",
  will_do: "promised to",
  not_done: "admitted they hadn't",
  dodging: "dodged",
  unclear: "gave an unclear answer about",
  gentle: "didn't seem okay; you checked in about",
};

/** The moment as plain facts: time where they are, what happened today, streak, last call. */
export async function buildCallContext(opts: { userId: string | null; timeZone: string; minutes: number }): Promise<CallContext> {
  const now = new Date();
  const p = localParts(now, opts.timeZone);
  const base: CallContext = {
    weekday: weekdays[p.weekday] ?? "today",
    localTime: clock(p.hh, p.mm),
    partOfDay: partOfDay(p.hh),
    today: [],
    dodgesToday: 0,
    streakDays: 0,
    lastCall: null,
    minutes: opts.minutes,
  };
  if (!opts.userId) return base;

  const since = new Date(now.getTime() - 30 * 86_400_000);
  const calls = await db()
    .select({ startedAt: schema.call.startedAt, result: schema.call.result, kind: schema.call.reminderKind, dodged: schema.call.dodged, endReason: schema.call.endReason })
    .from(schema.call)
    .where(and(eq(schema.call.userId, opts.userId), gte(schema.call.startedAt, since)))
    .orderBy(desc(schema.call.startedAt));
  const answered = calls.filter((c) => c.endReason && c.endReason !== "no_answer" && c.result);
  const today = dayKey(now, opts.timeZone);
  base.today = answered
    .filter((c) => dayKey(c.startedAt, opts.timeZone) === today)
    .slice(0, 5)
    .reverse()
    .map((c) => `${resultWords[c.result ?? ""] ?? "talked about"} ${c.kind ?? "food"}`);
  base.dodgesToday = await dodgesToday(opts.userId);
  base.streakDays = streakFrom(new Set(answered.filter((c) => c.result === "done").map((c) => dayKey(c.startedAt, opts.timeZone))), today);
  const last = answered[0];
  if (last) {
    const lp = localParts(last.startedAt, opts.timeZone);
    const pod = partOfDay(lp.hh);
    const when = dayKey(last.startedAt, opts.timeZone) === today ? (pod === "night" || pod === "late night" ? "tonight" : `this ${pod.replace("early ", "")}`) : `${weekdays[lp.weekday] ?? "earlier"} ${pod}`;
    base.lastCall = `${when}, ${resultWords[last.result ?? ""] ?? "talked about"} ${last.kind ?? "food"}`;
  }
  return base;
}
