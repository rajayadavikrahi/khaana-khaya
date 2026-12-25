import { z } from "zod";
import { limits } from "../config/limits";

/**
 * Environment variables, validated with Zod.
 *
 * The app starts even when variables are blank. Each feature asks for its own
 * group with `env("sarvam")` etc., and gets a MissingEnvError that names the
 * missing variable. Error messages never contain a value.
 */

/** Treat "" and whitespace as not set. */
const blankToUndefined = (v: unknown): unknown =>
  typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v;

const required = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema);

const nonEmpty = z.string({ error: "is not set" }).min(1, { error: "is not set" });
const httpUrl = z
  .string({ error: "is not set" })
  .refine((v) => /^https?:\/\/[^\s]+$/.test(v), { error: "must be a full http(s) URL" });
const base64Of32Bytes = z
  .string({ error: "is not set" })
  .refine((v) => Buffer.from(v, "base64").length === 32, { error: "must be 32 bytes, base64. Run: bun run setup:keys" });

const varSchemas = {
  SARVAM_API_KEY: required(nonEmpty),
  DATABASE_URL: required(
    z.string({ error: "is not set" }).refine((v) => /^postgres(ql)?:\/\//.test(v), { error: "must start with postgresql://" }),
  ),
  GOOGLE_CLIENT_ID: required(
    z.string({ error: "is not set" }).refine((v) => v.endsWith(".apps.googleusercontent.com"), {
      error: "should end with .apps.googleusercontent.com",
    }),
  ),
  GOOGLE_CLIENT_SECRET: required(nonEmpty),
  UPSTASH_REDIS_REST_URL: required(httpUrl),
  UPSTASH_REDIS_REST_TOKEN: required(nonEmpty),
  QSTASH_TOKEN: required(nonEmpty),
  QSTASH_CURRENT_SIGNING_KEY: required(nonEmpty),
  QSTASH_NEXT_SIGNING_KEY: required(nonEmpty),
  VAPID_SUBJECT: required(
    z.string({ error: "is not set" }).refine((v) => /^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(v), {
      error: "must look like mailto:you@example.com",
    }),
  ),
  APP_URL: required(httpUrl.transform((v) => v.replace(/\/+$/, ""))),
  BETTER_AUTH_SECRET: required(
    z.string({ error: "is not set" }).min(32, { error: "is too short. Run: bun run setup:keys" }),
  ),
  CALL_TICKET_SECRET: required(
    z.string({ error: "is not set" }).min(32, { error: "is too short. Run: bun run setup:keys" }),
  ),
  DATA_ENCRYPTION_KEY: required(base64Of32Bytes),
  VAPID_PUBLIC_KEY: required(nonEmpty),
  VAPID_PRIVATE_KEY: required(nonEmpty),
  CRON_SECRET: required(z.string({ error: "is not set" }).min(32, { error: "is too short. Run: bun run setup:keys" })),
  DODO_API_KEY: required(nonEmpty),
  DODO_ENVIRONMENT: required(z.enum(["test_mode", "live_mode"], { error: "must be test_mode or live_mode. Run: bun run setup:dodo" })),
  DODO_WEBHOOK_SECRET: required(z.string({ error: "is not set. Run: bun run setup:dodo" }).min(10, { error: "is too short. Run: bun run setup:dodo" })),
  DODO_PRODUCT_IN_MONTH: required(z.string({ error: "is not set. Run: bun run setup:dodo" }).startsWith("pdt_", { error: "must be a Dodo product ID. Run: bun run setup:dodo" })),
  DODO_PRODUCT_IN_YEAR: required(z.string({ error: "is not set. Run: bun run setup:dodo" }).startsWith("pdt_", { error: "must be a Dodo product ID. Run: bun run setup:dodo" })),
  DODO_PRODUCT_INTL_MONTH: required(z.string({ error: "is not set. Run: bun run setup:dodo" }).startsWith("pdt_", { error: "must be a Dodo product ID. Run: bun run setup:dodo" })),
  BOLNA_API_KEY: required(nonEmpty),
  PHONE_BRIDGE_SECRET: required(z.string({ error: "is not set" }).min(32, { error: "is too short. Run: bun run setup:keys" })),
  DODO_PRODUCT_INTL_YEAR: required(z.string({ error: "is not set. Run: bun run setup:dodo" }).startsWith("pdt_", { error: "must be a Dodo product ID. Run: bun run setup:dodo" })),
} as const;

export type EnvVarName = keyof typeof varSchemas;

/** Which variables each feature needs. */
export const envGroups = {
  sarvam: ["SARVAM_API_KEY"],
  database: ["DATABASE_URL"],
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  redis: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  qstash: ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"],
  push: ["VAPID_SUBJECT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"],
  app: ["APP_URL"],
  auth: ["BETTER_AUTH_SECRET", "APP_URL"],
  callTicket: ["CALL_TICKET_SECRET"],
  encryption: ["DATA_ENCRYPTION_KEY"],
  cron: ["CRON_SECRET"],
  phone: ["BOLNA_API_KEY", "PHONE_BRIDGE_SECRET", "APP_URL"],
  /** Only what the chat and speech endpoints Bolna calls need. */
  phoneBridge: ["PHONE_BRIDGE_SECRET", "APP_URL"],
  billing: ["DODO_API_KEY", "DODO_ENVIRONMENT", "DODO_WEBHOOK_SECRET", "DODO_PRODUCT_IN_MONTH", "DODO_PRODUCT_IN_YEAR", "DODO_PRODUCT_INTL_MONTH", "DODO_PRODUCT_INTL_YEAR"],
} as const satisfies Record<string, readonly EnvVarName[]>;

export type EnvGroup = keyof typeof envGroups;

export type GroupValues<G extends EnvGroup> = {
  [K in (typeof envGroups)[G][number]]: z.output<(typeof varSchemas)[K]>;
};

export type EnvProblem = { name: string; reason: string };

export class MissingEnvError extends Error {
  readonly problems: EnvProblem[];
  constructor(group: string, problems: EnvProblem[]) {
    const list = problems.map((p) => `${p.name} ${p.reason}`).join("; ");
    super(`Missing or invalid environment variable for "${group}": ${list}. See .env.example.`);
    this.name = "MissingEnvError";
    this.problems = problems;
  }
}

type Source = Record<string, string | undefined>;

function checkVar(name: EnvVarName, source: Source): { ok: true; value: unknown } | { ok: false; reason: string } {
  const result = varSchemas[name].safeParse(source[name]);
  if (result.success) return { ok: true, value: result.data };
  const reason = result.error.issues[0]?.message ?? "is invalid";
  // Zod's default message for a missing value says "expected string, received undefined".
  return { ok: false, reason: reason.includes("received undefined") ? "is not set" : reason };
}

/** Returns the validated variables for one feature, or throws a MissingEnvError naming what is wrong. */
export function env<G extends EnvGroup>(group: G, source: Source = process.env): GroupValues<G> {
  const values: Record<string, unknown> = {};
  const problems: EnvProblem[] = [];
  for (const name of envGroups[group]) {
    const r = checkVar(name, source);
    if (r.ok) values[name] = r.value;
    else problems.push({ name, reason: r.reason });
  }
  if (problems.length > 0) throw new MissingEnvError(group, problems);
  return values as GroupValues<G>;
}

/** Names and reasons only, never values. */
export function envProblems(source: Source = process.env): EnvProblem[] {
  const problems: EnvProblem[] = [];
  for (const name of Object.keys(varSchemas) as EnvVarName[]) {
    const r = checkVar(name, source);
    if (!r.ok) problems.push({ name, reason: r.reason });
  }
  return problems;
}

export function groupReady(group: EnvGroup, source: Source = process.env): boolean {
  return envGroups[group].every((name) => checkVar(name, source).ok);
}

const optionalPositiveInt = z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional());

/** Optional settings with safe defaults. Invalid values fall back to the default and are reported by check:env. */
export function optionalEnv(source: Source = process.env) {
  const read = (name: string, fallback: number): number => {
    const r = optionalPositiveInt.safeParse(source[name]);
    return r.success && r.data !== undefined ? r.data : fallback;
  };
  const qstashUrl = blankToUndefined(source.QSTASH_URL);
  const admins = blankToUndefined(source.ADMIN_EMAILS);
  const heedeoSecret = blankToUndefined(source.HEEDEO_SECRET_KEY);
  const heedeoPublic = blankToUndefined(source.HEEDEO_PUBLISHABLE_KEY);
  return {
    dailyCreditCap: read("DAILY_CREDIT_CAP", limits.global.dailyCreditCapDefault),
    maxCallsPerUserPerDay: read("MAX_CALLS_PER_USER_PER_DAY", limits.perUser.maxCallsPerDayDefault),
    maxConcurrentCalls: read("MAX_CONCURRENT_CALLS", limits.global.maxConcurrentCallsDefault),
    /** Only needed when the QStash console shows a non-default region URL. */
    qstashUrl: typeof qstashUrl === "string" ? qstashUrl : "https://qstash.upstash.io",
    port: read("PORT", 3001),
    /** Comma-separated emails that may open the admin page. */
    /** Heedeo (free-trial abuse checks). Optional: without it, only our own device check runs. */
    heedeoSecretKey: typeof heedeoSecret === "string" && heedeoSecret.startsWith("sk_") ? heedeoSecret : null,
    heedeoPublishableKey: typeof heedeoPublic === "string" && heedeoPublic.startsWith("pk_") ? heedeoPublic : null,
    adminEmails: typeof admins === "string" ? admins.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean) : [],
  };
}

export const optionalEnvNames = ["DAILY_CREDIT_CAP", "MAX_CALLS_PER_USER_PER_DAY", "MAX_CONCURRENT_CALLS"] as const;

export function optionalEnvProblems(source: Source = process.env): EnvProblem[] {
  return optionalEnvNames.flatMap((name) =>
    optionalPositiveInt.safeParse(source[name]).success
      ? []
      : [{ name, reason: "must be a whole number above 0; using the default" }],
  );
}
