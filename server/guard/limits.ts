import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "../redis";

/** Named daily limits for costly actions. Keys are per user, per Mummy link or per IP. */
const perDay = {
  consent: 12,
  clone: 6,
  preview: 15,
  notesChunk: 20,
  /** Her mood clips: three moods, a few re-records each. */
  mood: 12,
  moodPreview: 12,
  /** New lines from her page, any day. */
  linesAdd: 10,
  /** Missed-call voice notes per child per day. */
  voiceNote: 6,
  /** "Did that sound like Mummy?" */
  rating: 20,
  /** Verification calls that read out a code. */
  phoneVerify: 3,
  /** Code guesses. */
  phoneCheck: 12,
  /** "Ring my phone now". */
  phoneCall: 10,
  notesExtract: 8,
  photo: 10,
  testCall: 5,
  apiPerIp: 600,
} as const;

const cache = new Map<string, Ratelimit>();

export async function allow(name: keyof typeof perDay, key: string): Promise<boolean> {
  let rl = cache.get(name);
  if (!rl) {
    rl = new Ratelimit({ redis: redis(), limiter: Ratelimit.fixedWindow(perDay[name], "1 d"), prefix: `rl:${name}` });
    cache.set(name, rl);
  }
  return (await rl.limit(key)).success;
}
