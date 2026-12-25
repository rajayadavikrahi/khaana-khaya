import { eq } from "drizzle-orm";
import * as webpush from "web-push";
import { z } from "zod";
import { openJson } from "./crypto/seal";
import { db, schema } from "./db/client";
import { env } from "./env";

export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});
export type PushSub = z.infer<typeof pushSubscriptionSchema>;

export type PushPayload = {
  kind: "call" | "dodge" | "note" | "test";
  title: string;
  body: string;
  url: string;
  tag?: string;
  callId?: string;
  laterUrl?: string;
};

let configured = false;
function configure() {
  if (configured) return;
  const p = env("push");
  webpush.setVapidDetails(p.VAPID_SUBJECT, p.VAPID_PUBLIC_KEY, p.VAPID_PRIVATE_KEY);
  configured = true;
}

/** Returns "gone" when the browser has dropped the subscription, so callers can delete it. */
export async function sendPush(sub: PushSub, payload: PushPayload, ttlSeconds = 120): Promise<"sent" | "gone" | "failed"> {
  configure();
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: ttlSeconds, urgency: payload.kind === "call" ? "high" : "normal" });
    return "sent";
  } catch (err) {
    const status = typeof err === "object" && err !== null && "statusCode" in err ? Number((err as { statusCode: unknown }).statusCode) : 0;
    if (status === 404 || status === 410) return "gone";
    console.error(`[push] failed (${status || "network"})`);
    return "failed";
  }
}

/** Sends to every device the user subscribed. Returns how many got it. */
export async function pushToUser(userId: string, payload: PushPayload, ttlSeconds = 120): Promise<number> {
  const subs = await db().select().from(schema.pushSubscription).where(eq(schema.pushSubscription.userId, userId));
  let sent = 0;
  for (const s of subs) {
    const parsed = pushSubscriptionSchema.safeParse(openJson(s.subscriptionSealed));
    if (!parsed.success) continue;
    const r = await sendPush(parsed.data, payload, ttlSeconds);
    if (r === "sent") sent += 1;
    if (r === "gone") await db().delete(schema.pushSubscription).where(eq(schema.pushSubscription.id, s.id));
  }
  return sent;
}
