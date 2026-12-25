import { Ratelimit } from "@upstash/ratelimit";
import { limits } from "../../config/limits";
import { redis } from "../redis";

const day = "1 d" as const;

let demo: Ratelimit | null = null;
let bahana: Ratelimit | null = null;

export async function allowDemoCall(ip: string): Promise<{ ok: boolean; reset: number }> {
  demo ??= new Ratelimit({ redis: redis(), limiter: Ratelimit.fixedWindow(limits.perIp.demoCallsPerDay, day), prefix: "rl:demo" });
  const r = await demo.limit(ip);
  return { ok: r.success, reset: r.reset };
}

export async function allowBahanaCheck(ip: string): Promise<{ ok: boolean; reset: number }> {
  bahana ??= new Ratelimit({ redis: redis(), limiter: Ratelimit.fixedWindow(limits.perIp.bahanaChecksPerDay, day), prefix: "rl:bahana" });
  const r = await bahana.limit(ip);
  return { ok: r.success, reset: r.reset };
}
