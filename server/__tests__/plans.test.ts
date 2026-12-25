import { describe, expect, test } from "bun:test";
import { economics, freeEntitlements, guaranteedMinutes, plusEntitlements, prices, spendCapInr, worstCase } from "../../config/plans";
import { isPaidUp, monthStart, nextMonthStart } from "../billing/plan";

describe("plans stay profitable in the worst case", () => {
  for (const p of prices) {
    test(`${p.label} per ${p.interval} (${p.region})`, () => {
      const w = worstCase(p);
      const cap = spendCapInr(p.region);
      const profit = w.netPerMonth - cap;
      expect(profit).toBeGreaterThan(0);
      expect(profit / w.grossPerMonth).toBeGreaterThanOrEqual(economics.minMargin);
    });
  }
  test("Plus always gives more than free", () => {
    for (const r of ["in", "intl"] as const) {
      const plus = plusEntitlements(r);
      expect(plus.spendCapInr).toBeGreaterThan(freeEntitlements.spendCapInr);
      expect(plus.callsPerDay).toBeGreaterThan(freeEntitlements.callsPerDay);
      expect(guaranteedMinutes(plus.spendCapInr)).toBeGreaterThanOrEqual(15);
    }
  });
  test("a call can't outspend what's left: worst cost of the longest call fits under the cap", () => {
    const longest = (plusEntitlements("in").maxCallSeconds / 60) * economics.worstCostInrPerMinute;
    expect(longest).toBeLessThan(plusEntitlements("in").spendCapInr);
  });
});

describe("subscription status", () => {
  const base = { userId: "u", dodoSubscriptionId: "s", dodoCustomerId: "c", productId: "p", region: "in" as const, interval: "month" as const, cancelAtPeriodEnd: false, updatedAt: new Date() };
  const now = new Date("2026-12-25T10:00:00Z");
  test("active is paid up", () => expect(isPaidUp({ ...base, status: "active", currentPeriodEnd: null }, now)).toBe(true));
  test("cancelled keeps Plus until the paid period ends", () => {
    expect(isPaidUp({ ...base, status: "cancelled", currentPeriodEnd: new Date("2027-01-10T00:00:00Z") }, now)).toBe(true);
    expect(isPaidUp({ ...base, status: "cancelled", currentPeriodEnd: new Date("2026-12-20T00:00:00Z") }, now)).toBe(false);
  });
  test("failed, on hold and expired are not paid up", () => {
    for (const status of ["failed", "on_hold", "expired", "past_due", "pending"]) expect(isPaidUp({ ...base, status, currentPeriodEnd: null }, now)).toBe(false);
  });
});

describe("months follow India time", () => {
  test("31 Dec 20:00 UTC is already January in India", () => {
    const t = new Date("2026-12-31T20:00:00Z");
    expect(monthStart(t).toISOString()).toBe("2026-12-31T18:30:00.000Z");
    expect(nextMonthStart(new Date("2026-12-25T10:00:00Z")).toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
});
