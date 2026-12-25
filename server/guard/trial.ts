import { createHmac } from "node:crypto";
import { Heedeo } from "@heedeo/sdk";
import { and, eq, ne, or } from "drizzle-orm";
import { db, schema } from "../db/client";
import { env, optionalEnv } from "../env";
import { logError } from "../ledger";

/**
 * One free trial per person. Two checks, both on our server:
 *  1. Our own: a random id this browser keeps. A second account on the same
 *     device gets no free days.
 *  2. Heedeo (when HEEDEO_SECRET_KEY is set): recognises the device even after
 *     cookies are cleared or in another browser, and flags sign-up farms.
 * Heedeo fails open (an outage never blocks anyone). Plus is never affected.
 */

let client: Heedeo | null = null;
/** Our Hono app is served under /api, so Heedeo's proxy lives at /api/hd. */
export const heedeoPath = "/api/hd";

export function heedeo(): Heedeo | null {
  const key = optionalEnv().heedeoSecretKey;
  if (!key) return null;
  client ??= new Heedeo({
    secretKey: key,
    path: heedeoPath,
    // Vercel sets x-real-ip / x-forwarded-for itself.
    clientIp: (req) =>
      req.headers.get("x-real-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      // Local development only: Vite's proxy sets no client address.
      (/localhost|127\.0\.0\.1/.test(env("app").APP_URL) ? "127.0.0.1" : null),
  });
  return client;
}

const deviceHashOf = (id: string) => createHmac("sha256", env("encryption").DATA_ENCRYPTION_KEY).update(`device:${id}`).digest("hex");

/** Heedeo reasons that mean "this person already had a trial" or "this is not a person". */
const repeatReasons = ["probable_match", "many_identities", "repeat_action", "alias_of_existing", "related_identities", "confirmed_abuse", "listed_block", "disposable_email", "automation"] as const;

export type TrialCheck = { blocked: string | null; checked: boolean };

export async function checkTrial(opts: { user: { id: string; email: string }; deviceId: string | null; token: string | null; request: Request }): Promise<TrialCheck> {
  const [p] = await db().select().from(schema.profile).where(eq(schema.profile.userId, opts.user.id)).limit(1);
  if (!p) return { blocked: null, checked: false };
  if (p.trialBlockedReason) return { blocked: p.trialBlockedReason, checked: true };

  const deviceHash = opts.deviceId ? deviceHashOf(opts.deviceId) : p.deviceHash;
  let visitorId = p.heedeoVisitorId;
  let blocked: string | null = null;

  // Heedeo: is this a trial being started again by someone who already had one?
  const h = heedeo();
  if (h && opts.token && !p.trialCheckedAt) {
    const v = await h.evaluate({ token: opts.token, action: "trial_start", email: opts.user.email, userId: opts.user.id, request: opts.request });
    if (v.error) await logError("heedeo", `${v.error.code}${v.error.apiCode ? ` ${v.error.apiCode}` : ""}`);
    visitorId = v.visitorId ?? visitorId;
    // Refuse the trial for a repeat person or a bot, never for a VPN or network alone.
    if (v.flagged && !v.trusted && v.has(...repeatReasons)) blocked = "heedeo";
    console.log(`[trial] ${JSON.stringify(v.toLog())}`);
  }

  // Our own check: another account already on this device (or this Heedeo visitor).
  if (!blocked && (deviceHash || visitorId)) {
    const conds = [deviceHash ? eq(schema.profile.deviceHash, deviceHash) : undefined, visitorId ? eq(schema.profile.heedeoVisitorId, visitorId) : undefined].filter((c) => c !== undefined);
    const [other] = await db()
      .select({ userId: schema.profile.userId })
      .from(schema.profile)
      .where(and(ne(schema.profile.userId, opts.user.id), conds.length === 1 ? conds[0] : or(...conds)))
      .limit(1);
    if (other) blocked = "same_device";
  }

  await db()
    .update(schema.profile)
    .set({ deviceHash: deviceHash ?? null, heedeoVisitorId: visitorId ?? null, trialCheckedAt: p.trialCheckedAt ?? new Date(), trialBlockedReason: blocked, updatedAt: new Date() })
    .where(eq(schema.profile.userId, opts.user.id));
  return { blocked, checked: true };
}
