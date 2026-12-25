/**
 * bun run check:env
 *
 * Makes the smallest real call to each service and prints ✅ or ❌ beside each
 * variable name. Never prints a value.
 */
import { neon } from "@neondatabase/serverless";
import { Redis } from "@upstash/redis";
import { SarvamAIClient } from "sarvamai";
import * as webpush from "web-push";
import { z } from "zod";
import { env, envGroups, envProblems, optionalEnv, optionalEnvProblems, type EnvGroup, type GroupValues } from "../server/env";

const TIMEOUT_MS = 12_000;

type Row = { names: string[]; ok: boolean; note: string };
const rows: Row[] = [];

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`no answer after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS)),
  ]);
}

/** Strip anything that could echo a secret back: keep the first line, cut long tokens. */
function safeReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.split("\n")[0]!.replace(/[A-Za-z0-9_\-+/=.]{24,}/g, "…").slice(0, 160);
}

async function check<G extends EnvGroup>(
  group: G,
  names: string[],
  probe: (values: GroupValues<G>) => Promise<string>,
): Promise<void> {
  let values: GroupValues<G>;
  try {
    values = env(group);
  } catch {
    const problems = envProblems().filter((p) => names.includes(p.name));
    for (const p of problems) rows.push({ names: [p.name], ok: false, note: p.reason });
    const okNames = names.filter((n) => !problems.some((p) => p.name === n));
    const groupNames: readonly string[] = envGroups[group];
    const waitingOn = envProblems()
      .filter((p) => groupNames.includes(p.name))
      .map((p) => p.name)
      .join(", ");
    for (const n of okNames) rows.push({ names: [n], ok: false, note: `set · tested once ${waitingOn} is set` });
    return;
  }
  try {
    const note = await withTimeout(probe(values));
    rows.push({ names, ok: true, note });
  } catch (err) {
    rows.push({ names, ok: false, note: safeReason(err) });
  }
}

// --- Sarvam: list saved voices (free, read-only) ---
await check("sarvam", ["SARVAM_API_KEY"], async (v) => {
  const client = new SarvamAIClient({ apiSubscriptionKey: v.SARVAM_API_KEY });
  const res = await client.voiceCloning.listVoices({ limit: 1 });
  return `key works · ${res.data.total} saved voice(s) on this account`;
});

// --- Neon: SELECT 1 ---
await check("database", ["DATABASE_URL"], async (v) => {
  const sql = neon(v.DATABASE_URL);
  const rows = await sql`select 1 as ok`;
  if (rows[0]?.ok !== 1) throw new Error("unexpected answer from the database");
  return "connected";
});

// --- Google: exchange a fake code. "invalid_grant" means the client ID and secret are right. ---
await check(
  "google",
  ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  async (v) => {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: v.GOOGLE_CLIENT_ID,
        client_secret: v.GOOGLE_CLIENT_SECRET,
        code: "check-env-fake-code",
        grant_type: "authorization_code",
        redirect_uri: "http://localhost:5173/api/auth/callback/google",
      }),
    });
    const body = z.object({ error: z.string().optional() }).parse(await res.json());
    if (body.error === "invalid_grant") return "client ID and secret accepted by Google";
    if (body.error === "invalid_client" || body.error === "unauthorized_client")
      throw new Error("Google rejected the client ID or secret");
    throw new Error(`unexpected answer from Google (${body.error ?? res.status})`);
  },
);

// --- Upstash Redis: PING ---
await check(
  "redis",
  ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  async (v) => {
    const redis = new Redis({ url: v.UPSTASH_REDIS_REST_URL, token: v.UPSTASH_REDIS_REST_TOKEN });
    const pong = await redis.ping();
    if (pong !== "PONG") throw new Error("unexpected answer from Redis");
    return "PING answered";
  },
);

// --- QStash: fetch signing keys with the token, then compare with ours ---
await check(
  "qstash",
  ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"],
  async (v) => {
    const { qstashUrl } = optionalEnv();
    const res = await fetch(`${qstashUrl}/v2/keys`, { headers: { authorization: `Bearer ${v.QSTASH_TOKEN}` } });
    if (res.status === 401 || res.status === 403)
      throw new Error("QStash rejected the token (if your QStash is not in the EU region, add QSTASH_URL to .env)");
    if (!res.ok) throw new Error(`QStash answered ${res.status}`);
    const keys = z.object({ current: z.string(), next: z.string() }).parse(await res.json());
    const currentOk = keys.current === v.QSTASH_CURRENT_SIGNING_KEY;
    const nextOk = keys.next === v.QSTASH_NEXT_SIGNING_KEY;
    if (!currentOk || !nextOk) {
      const wrong = [!currentOk && "QSTASH_CURRENT_SIGNING_KEY", !nextOk && "QSTASH_NEXT_SIGNING_KEY"].filter(Boolean);
      throw new Error(`token works, but ${wrong.join(" and ")} do not match the console`);
    }
    return "token works, signing keys match";
  },
);

// --- Web push: the key pair and subject must be accepted by web-push ---
await check(
  "push",
  ["VAPID_SUBJECT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"],
  async (v) => {
    webpush.setVapidDetails(v.VAPID_SUBJECT, v.VAPID_PUBLIC_KEY, v.VAPID_PRIVATE_KEY);
    return "key pair and subject accepted";
  },
);

// --- Format-only checks for values we make or that have no service to call ---
await check("app", ["APP_URL"], async (v) =>
  v.APP_URL.startsWith("http://localhost") ? "local URL (change to your Vercel URL when you deploy)" : "set",
);
await check("auth", ["BETTER_AUTH_SECRET"], async () => "set");
await check("callTicket", ["CALL_TICKET_SECRET"], async () => "set");
await check("encryption", ["DATA_ENCRYPTION_KEY"], async () => "32-byte key");
await check("cron", ["CRON_SECRET"], async () => "set");
await check("billing", [...envGroups.billing], async (v) => {
  const { default: DodoPayments } = await import("dodopayments");
  const dodo = new DodoPayments({ bearerToken: v.DODO_API_KEY, environment: v.DODO_ENVIRONMENT, maxRetries: 0 });
  const ids = [v.DODO_PRODUCT_IN_MONTH, v.DODO_PRODUCT_IN_YEAR, v.DODO_PRODUCT_INTL_MONTH, v.DODO_PRODUCT_INTL_YEAR];
  await withTimeout(Promise.all(ids.map((id) => dodo.products.retrieve(id))));
  return `${v.DODO_ENVIRONMENT === "live_mode" ? "live" : "test"} mode, 4 products found`;
});

// --- Print ---
console.log("\nKhaana Khaya · environment check\n");
for (const row of rows) {
  for (const name of row.names) console.log(`${row.ok ? "✅" : "❌"} ${name.padEnd(28)} ${row.note}`);
}

const optionalIssues = optionalEnvProblems();
const opt = optionalEnv();
console.log("\nOptional (blank means default):");
console.log(`   DAILY_CREDIT_CAP            ${opt.dailyCreditCap}`);
console.log(`   MAX_CALLS_PER_USER_PER_DAY  ${opt.maxCallsPerUserPerDay}`);
console.log(`   MAX_CONCURRENT_CALLS        ${opt.maxConcurrentCalls}`);
for (const issue of optionalIssues) console.log(`⚠️  ${issue.name} ${issue.reason}`);

const failed = rows.filter((r) => !r.ok).flatMap((r) => r.names);
console.log(failed.length === 0 ? "\nAll good.\n" : `\n${failed.length} to fix: ${failed.join(", ")}\n`);
process.exit(failed.length === 0 ? 0 : 1);
