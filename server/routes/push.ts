import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { sealJson } from "../crypto/seal";
import { db, schema } from "../db/client";
import { env } from "../env";
import { allow } from "../guard/limits";
import { originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";
import { pushSubscriptionSchema, pushToUser } from "../push";

export const pushRoutes = new Hono<UserVars>();

/** Public VAPID key so browsers can subscribe. */
pushRoutes.get("/key", (c) => c.json({ key: env("push").VAPID_PUBLIC_KEY }));

const authed = new Hono<UserVars>();
authed.use("*", async (c, next) => {
  // Writes only: browsers send no Origin header on same-origin GET requests.
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
authed.use("*", requireUser, requireAdult);

const hashEndpoint = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

authed.post("/subscribe", async (c) => {
  const body = z.object({ subscription: pushSubscriptionSchema }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  const u = c.get("user");
  const endpointHash = hashEndpoint(body.data.subscription.endpoint);
  await db()
    .insert(schema.pushSubscription)
    .values({ id: randomUUID(), userId: u.id, endpointHash, subscriptionSealed: sealJson(body.data.subscription), userAgent: (c.req.header("user-agent") ?? "").slice(0, 120) })
    .onConflictDoUpdate({ target: schema.pushSubscription.endpointHash, set: { userId: u.id, subscriptionSealed: sealJson(body.data.subscription) } });
  return c.json({ ok: true });
});

authed.post("/unsubscribe", async (c) => {
  const body = z.object({ endpoint: z.string().max(1000) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid" }, 400);
  await db()
    .delete(schema.pushSubscription)
    .where(and(eq(schema.pushSubscription.userId, c.get("user").id), eq(schema.pushSubscription.endpointHash, hashEndpoint(body.data.endpoint))));
  return c.json({ ok: true });
});

authed.get("/devices", async (c) => {
  const rows = await db().select({ id: schema.pushSubscription.id }).from(schema.pushSubscription).where(eq(schema.pushSubscription.userId, c.get("user").id));
  return c.json({ devices: rows.length });
});

/** "Send me a test call": a real push that rings like a reminder. */
authed.post("/test-call", async (c) => {
  const u = c.get("user");
  if (!(await allow("testCall", u.id))) return c.json({ error: "rate_limited", message: "That's enough test calls for today." }, 429);
  const sent = await pushToUser(u.id, { kind: "call", title: "Mummy (AI) is calling", body: "Test call. Answer to check it works.", url: "/app/call?mode=test", tag: "kk-call-test" }, 180);
  if (sent === 0) return c.json({ error: "no_devices", message: "No device is set up for notifications yet. Turn them on first." }, 409);
  return c.json({ ok: true, devices: sent });
});

pushRoutes.route("/", authed);
