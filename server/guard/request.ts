import type { Context } from "hono";
import { getConnInfo } from "@hono/bun";
import { env } from "../env";

/** Client IP. On Vercel the edge sets x-real-ip; locally fall back to the socket address. */
export function clientIp(c: Context): string {
  const real = c.req.header("x-real-ip");
  if (real) return real.trim();
  const fwd = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
  if (fwd) return fwd;
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Origins allowed to call the API: APP_URL plus this Vercel deployment's own URLs. */
export function allowedOrigins(): Set<string> {
  const origins = new Set<string>([new URL(env("app").APP_URL).origin]);
  for (const v of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
    if (v) origins.add(`https://${v}`);
  }
  return origins;
}

export function originAllowed(c: Context): boolean {
  const origin = c.req.header("origin");
  return origin !== undefined && allowedOrigins().has(origin);
}
