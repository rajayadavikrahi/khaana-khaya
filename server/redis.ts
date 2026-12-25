import { Redis } from "@upstash/redis";
import { env } from "./env";

let cached: { url: string; redis: Redis } | null = null;

/** Throws MissingEnvError if Upstash Redis is not configured. */
export function redis(): Redis {
  const e = env("redis");
  if (cached?.url !== e.UPSTASH_REDIS_REST_URL) {
    cached = { url: e.UPSTASH_REDIS_REST_URL, redis: new Redis({ url: e.UPSTASH_REDIS_REST_URL, token: e.UPSTASH_REDIS_REST_TOKEN }) };
  }
  return cached.redis;
}

/** Today's date in India, for daily counters. */
export function istDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}
