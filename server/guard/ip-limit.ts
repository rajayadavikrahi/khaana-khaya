import { Ratelimit } from "@upstash/ratelimit";
import { createMiddleware } from "hono/factory";
import { groupReady } from "../env";
import { redis } from "../redis";
import { clientIp } from "./request";

/** Every API request counts against the caller's IP. Health, QStash and cron have their own checks. */
const exempt = /^\/api\/(health|qstash\/|cron\/)/;
let limiter: Ratelimit | null = null;

export const ipRateLimit = createMiddleware(async (c, next) => {
  if (exempt.test(new URL(c.req.url).pathname) || !groupReady("redis")) return next();
  limiter ??= new Ratelimit({ redis: redis(), limiter: Ratelimit.slidingWindow(300, "5 m"), prefix: "rl:ip", ephemeralCache: new Map() });
  const r = await limiter.limit(clientIp(c));
  if (!r.success) return c.json({ error: "rate_limited", message: "Too many requests. Please wait a minute and try again." }, 429);
  await next();
});
