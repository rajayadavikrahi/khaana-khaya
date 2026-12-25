import DodoPayments from "dodopayments";
import { and, eq, gte, sql } from "drizzle-orm";
import type { Context } from "hono";
import { economics, freeEntitlements, guaranteedMinutes, minCallSeconds, plusEntitlements, type Entitlements, type Interval, type Region, freeTrialDays, noEntitlements } from "../../config/plans";
import { db, schema } from "../db/client";
import { env, optionalEnv } from "../env";

let client: DodoPayments | null = null;
export function dodo(): DodoPayments {
  if (!client) {
    const e = env("billing");
    client = new DodoPayments({ bearerToken: e.DODO_API_KEY, environment: e.DODO_ENVIRONMENT, webhookKey: e.DODO_WEBHOOK_SECRET });
  }
  return client;
}

export function productId(region: Region, interval: Interval): string {
  const e = env("billing");
  return { in: { month: e.DODO_PRODUCT_IN_MONTH, year: e.DODO_PRODUCT_IN_YEAR }, intl: { month: e.DODO_PRODUCT_INTL_MONTH, year: e.DODO_PRODUCT_INTL_YEAR } }[region][interval];
}

export function productInfo(id: string): { region: Region; interval: Interval } | null {
  for (const region of ["in", "intl"] as const) for (const interval of ["month", "year"] as const) if (productId(region, interval) === id) return { region, interval };
  return null;
}

/** India for Indian IPs (Vercel sets this header and it can't be spoofed through Vercel), international otherwise. */
export function regionFromRequest(c: Context): Region {
  const country = c.req.header("x-vercel-ip-country");
  return !country || country === "IN" ? "in" : "intl";
}

export type SubscriptionRow = typeof schema.subscription.$inferSelect;

/** Paid features stay on until the end of a period the person already paid for. */
export function isPaidUp(s: SubscriptionRow | null | undefined, now = new Date()): boolean {
  if (!s) return false;
  if (s.status === "active") return true;
  return s.status === "cancelled" && s.currentPeriodEnd !== null && s.currentPeriodEnd > now;
}

export async function subscriptionOf(userId: string): Promise<SubscriptionRow | null> {
  const [s] = await db().select().from(schema.subscription).where(eq(schema.subscription.userId, userId)).limit(1);
  return s ?? null;
}

export type Trial = { endsAt: string; over: boolean; blocked: string | null };
export type PlanState = { plan: "free" | "plus"; staff: boolean; region: Region | null; entitlements: Entitlements; subscription: SubscriptionRow | null; trial: Trial | null };

/** The free trial: 2 days from sign-up, refused for a second account on the same device. */
export async function trialOf(userId: string, now = new Date()): Promise<Trial> {
  const [u] = await db().select({ createdAt: schema.user.createdAt }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
  const [p] = await db().select({ blocked: schema.profile.trialBlockedReason }).from(schema.profile).where(eq(schema.profile.userId, userId)).limit(1);
  const ends = new Date((u?.createdAt ?? now).getTime() + freeTrialDays * 86_400_000);
  const blocked = p?.blocked ?? null;
  return { endsAt: ends.toISOString(), over: blocked !== null || now >= ends, blocked };
}

export async function planOf(user: { id: string; email: string }): Promise<PlanState> {
  const sub = await subscriptionOf(user.id);
  const staff = optionalEnv().adminEmails.includes(user.email.toLowerCase());
  if (isPaidUp(sub) && sub) return { plan: "plus", staff, region: sub.region, entitlements: plusEntitlements(sub.region), subscription: sub, trial: null };
  if (staff) return { plan: "plus", staff, region: null, entitlements: plusEntitlements("intl"), subscription: sub, trial: null };
  const trial = await trialOf(user.id);
  return { plan: "free", staff, region: null, entitlements: trial.over ? noEntitlements : freeEntitlements, subscription: sub, trial };
}

/** Start of the current month in India, as a Date. */
export function monthStart(now = new Date()): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3_600_000);
}
export function nextMonthStart(now = new Date()): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1) - 5.5 * 3_600_000);
}

/** What this person's calls have cost us this month, from the cost ledger. */
export async function spentThisMonth(userId: string): Promise<number> {
  const [r] = await db()
    .select({ total: sql<string>`coalesce(sum(${schema.call.costInr}), 0)` })
    .from(schema.call)
    .where(and(eq(schema.call.userId, userId), gte(schema.call.startedAt, monthStart())));
  return Number(r?.total ?? 0);
}

export type Allowance = { spentInr: number; capInr: number; minutesLeft: number; callSeconds: number; resetsAt: Date };

/**
 * How long the next call may last: the plan's call length, but never more than
 * the money left this month buys at the worst cost per minute.
 */
export async function allowance(userId: string, ent: Entitlements, rate: { inrPerMinute: number; minSeconds: number } = { inrPerMinute: economics.worstCostInrPerMinute, minSeconds: minCallSeconds }): Promise<Allowance> {
  const spentInr = await spentThisMonth(userId);
  const left = Math.max(0, ent.spendCapInr - spentInr);
  const affordable = Math.floor((left / rate.inrPerMinute) * 60);
  const callSeconds = Math.min(ent.maxCallSeconds, affordable);
  return { spentInr, capInr: ent.spendCapInr, minutesLeft: guaranteedMinutes(left), callSeconds: callSeconds >= rate.minSeconds ? callSeconds : 0, resetsAt: nextMonthStart() };
}
