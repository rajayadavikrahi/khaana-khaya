import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { freeEntitlements, guaranteedMinutes, plusEntitlements, prices, typicalMinutes, worstCase } from "../../config/plans";
import { allowance, dodo, planOf, productId, productInfo, regionFromRequest } from "../billing/plan";
import { db, schema } from "../db/client";
import { env } from "../env";
import { originAllowed } from "../guard/request";
import { requireAdult, requireUser, type UserVars } from "../guard/session";

/**
 * Plus subscriptions through Dodo Payments (merchant of record, handles tax).
 * Checkout and the customer portal are Dodo's hosted pages; the webhook keeps
 * our copy of the subscription in sync, and we re-read it from Dodo every time.
 */
export const billingRoutes = new Hono<UserVars>();

/** Public: prices and what each plan includes, for the landing page and the plan page. */
billingRoutes.get("/prices", (c) => {
  const region = regionFromRequest(c);
  return c.json({
    region,
    prices: prices.map((p) => ({ region: p.region, interval: p.interval, label: p.label, perMonth: p.interval === "year" ? (p.currency === "INR" ? `₹${Math.round(p.amount / 1200)}` : `$${(p.amount / 1200).toFixed(2)}`) : p.label, saving: p.interval === "year" ? Math.round((1 - worstCase(p).grossPerMonth / worstCase(prices.find((x) => x.region === p.region && x.interval === "month") ?? p).grossPerMonth) * 100) : 0 })),
    plans: {
      free: { ...freeEntitlements, minutes: guaranteedMinutes(freeEntitlements.spendCapInr), typicalMinutes: typicalMinutes(freeEntitlements.spendCapInr) },
      plus: Object.fromEntries((["in", "intl"] as const).map((r) => { const e = plusEntitlements(r); return [r, { ...e, minutes: guaranteedMinutes(e.spendCapInr), typicalMinutes: typicalMinutes(e.spendCapInr) }]; })),
    },
  });
});

/* ---------- Webhook (no session, signed by Dodo) ---------- */

const eventSchema = z.object({ type: z.string(), data: z.object({ subscription_id: z.string().optional() }).loose() }).loose();

billingRoutes.post("/webhook", async (c) => {
  const body = await c.req.text();
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((v, k) => {
    headers[k] = v;
  });
  try {
    dodo().webhooks.unwrap(body, { headers });
  } catch {
    return c.json({ error: "bad_signature" }, 401);
  }
  const ev = eventSchema.safeParse(JSON.parse(body));
  if (!ev.success || !ev.data.type.startsWith("subscription.") || !ev.data.data.subscription_id) return c.json({ ok: true, ignored: true });
  await syncSubscription(ev.data.data.subscription_id);
  return c.json({ ok: true });
});

/** Re-reads a subscription from Dodo and stores it against our user. */
export async function syncSubscription(subscriptionId: string): Promise<"saved" | "unknown_user" | "unknown_product"> {
  const s = await dodo().subscriptions.retrieve(subscriptionId);
  const info = productInfo(s.product_id);
  if (!info) return "unknown_product";
  let userId = typeof s.metadata.kk_user === "string" ? s.metadata.kk_user : null;
  if (!userId) {
    const [u] = await db().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, s.customer.email)).limit(1);
    userId = u?.id ?? null;
  }
  if (!userId) return "unknown_user";
  const row = {
    dodoSubscriptionId: s.subscription_id,
    dodoCustomerId: s.customer.customer_id,
    productId: s.product_id,
    region: info.region,
    interval: info.interval,
    status: s.status,
    cancelAtPeriodEnd: s.cancel_at_next_billing_date,
    currentPeriodEnd: s.next_billing_date ? new Date(s.next_billing_date) : null,
    updatedAt: new Date(),
  };
  await db().insert(schema.subscription).values({ userId, ...row }).onConflictDoUpdate({ target: schema.subscription.userId, set: row });
  return "saved";
}

/* ---------- Signed-in ---------- */

const authed = new Hono<UserVars>();
authed.use("*", async (c, next) => {
  if (c.req.method !== "GET" && !originAllowed(c)) return c.json({ error: "forbidden_origin" }, 403);
  await next();
});
authed.use("*", requireUser, requireAdult);

authed.get("/", async (c) => {
  const u = c.get("user");
  const p = await planOf(u);
  const a = await allowance(u.id, p.entitlements);
  const s = p.subscription;
  return c.json({
    plan: p.plan,
    staff: p.staff,
    region: p.region ?? regionFromRequest(c),
    entitlements: p.entitlements,
    trial: p.trial,
    usage: { spentInr: Math.round(a.spentInr * 100) / 100, capInr: a.capInr, minutesLeft: a.minutesLeft, minutesTotal: guaranteedMinutes(a.capInr), resetsAt: a.resetsAt.toISOString() },
    subscription: s ? { status: s.status, interval: s.interval, region: s.region, cancelAtPeriodEnd: s.cancelAtPeriodEnd, currentPeriodEnd: s.currentPeriodEnd?.toISOString() ?? null } : null,
  });
});

authed.post("/checkout", async (c) => {
  const body = z.object({ region: z.enum(["in", "intl"]), interval: z.enum(["month", "year"]) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid", message: "Pick a plan." }, 400);
  const u = c.get("user");
  const p = await planOf(u);
  if (p.plan === "plus" && p.subscription) return c.json({ error: "already_plus", message: "You already have Plus. Manage it from this page." }, 409);
  const app = env("app").APP_URL;
  const session = await dodo().checkoutSessions.create({
    product_cart: [{ product_id: productId(body.data.region, body.data.interval), quantity: 1 }],
    customer: { email: u.email, name: u.name },
    metadata: { kk_user: u.id },
    return_url: `${app}/app/plan?checkout=done`,
    cancel_url: `${app}/app/plan`,
  });
  if (!session.checkout_url) return c.json({ error: "checkout_failed", message: "Payments aren't available right now. Please try again." }, 502);
  return c.json({ url: session.checkout_url });
});

/** Called after the checkout redirects back, so the page doesn't wait for the webhook. */
authed.post("/refresh", async (c) => {
  const u = c.get("user");
  const [s] = await db().select({ id: schema.subscription.dodoSubscriptionId }).from(schema.subscription).where(eq(schema.subscription.userId, u.id)).limit(1);
  if (s) await syncSubscription(s.id);
  else {
    // Find a subscription Dodo made for this person's email in the last day.
    for await (const item of dodo().subscriptions.list({ page_size: 50, created_at_gte: new Date(Date.now() - 86_400_000).toISOString() })) {
      if (item.customer.email.toLowerCase() === u.email.toLowerCase()) {
        await syncSubscription(item.subscription_id);
        break;
      }
    }
  }
  return c.json({ ok: true });
});

authed.post("/portal", async (c) => {
  const u = c.get("user");
  const p = await planOf(u);
  if (!p.subscription) return c.json({ error: "no_subscription", message: "There's no subscription to manage yet." }, 404);
  const portal = await dodo().customers.customerPortal.create(p.subscription.dodoCustomerId);
  return c.json({ url: portal.link });
});

billingRoutes.route("/", authed);
