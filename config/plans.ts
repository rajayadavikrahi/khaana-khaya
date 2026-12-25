/**
 * Plans, prices and the worst-case maths that keeps every paid month profitable.
 *
 * Rule: we never guess usage. Each plan has a monthly cap on what a subscriber's
 * calls may cost us (measured per call by the cost ledger), and that cap is
 * computed from the price after the worst tax, the worst payment fees, FX loss,
 * a refund and dispute reserve, hosting, and a minimum margin. A unit test
 * proves every price stays profitable.
 *
 * Sources (checked 25 December 2026): Dodo Payments pricing page (India cards
 * and UPI 4% + 15c, international 4% + 40c plus 1.5%, subscriptions +0.5%,
 * refunds $1, disputes $30). Call costs from config/pricing.ts and the ledger.
 */

export type Region = "in" | "intl";
export type Interval = "month" | "year";
export type PlanId = "free" | "plus";

export const economics = {
  /**
   * Worst cost of one minute of a call, in rupees. Model: speech-to-text ₹0.49,
   * Mummy talking non-stop at the reply cap (~1,000 characters, ₹2.00), Sarvam 105B
   * with a long history (₹0.20), Prism and photo checks (₹0.07), plus a 9% buffer.
   * Measured on real calls: ₹1.43 average, ₹1.71 worst.
   */
  worstCostInrPerMinute: 3,
  /** Typical cost, only for "usually about" wording. */
  typicalCostInrPerMinute: 1.5,
  /** Rupees per dollar: low when converting our USD revenue, high when paying USD fees. */
  inrPerUsdLow: 80,
  inrPerUsdHigh: 90,
  /** Prices include tax. Worst case: the highest VAT anywhere (Hungary 27%); India GST is 18%. */
  worstTax: 0.27,
  /** Dodo: base 4%, international +1.5%, subscriptions +0.5%, fixed 40c (worst of India 15c and international 40c). */
  feePct: 0.04 + 0.015 + 0.005,
  feeFixedUsd: 0.4,
  /** Currency conversion when Dodo pays out to an Indian bank. */
  fxLoss: 0.03,
  /** Refunds ($1 each) and disputes ($30 each). */
  riskReserve: 0.03,
  /** Database, Redis, QStash, push and hosting per subscriber per month. */
  infraInrPerMonth: 5,
  /** What must be left over in the worst case, as a share of the price. */
  minMargin: 0.15,
} as const;

export type Price = { region: Region; interval: Interval; currency: "INR" | "USD"; /** Lowest unit: paise or cents. */ amount: number; label: string };

export const prices: readonly Price[] = [
  { region: "in", interval: "month", currency: "INR", amount: 299_00, label: "₹299" },
  { region: "in", interval: "year", currency: "INR", amount: 1_499_00, label: "₹1,499" },
  { region: "intl", interval: "month", currency: "USD", amount: 5_99, label: "$5.99" },
  { region: "intl", interval: "year", currency: "USD", amount: 49_00, label: "$49" },
];

export function priceFor(region: Region, interval: Interval): Price {
  const p = prices.find((x) => x.region === region && x.interval === interval);
  if (!p) throw new Error(`No price for ${region} ${interval}`);
  return p;
}

/** Worst-case money for one billing period, per month, in rupees. */
export function worstCase(p: Price): { grossPerMonth: number; netPerMonth: number; marginPerMonth: number } {
  const e = economics;
  const months = p.interval === "year" ? 12 : 1;
  const gross = p.currency === "INR" ? p.amount / 100 : (p.amount / 100) * e.inrPerUsdLow;
  const afterTax = gross / (1 + e.worstTax);
  const fees = gross * e.feePct + e.feeFixedUsd * e.inrPerUsdHigh;
  const net = afterTax - fees - afterTax * e.fxLoss - gross * e.riskReserve;
  const grossPerMonth = gross / months;
  return { grossPerMonth, netPerMonth: net / months - e.infraInrPerMonth, marginPerMonth: grossPerMonth * e.minMargin };
}

/** The most a region's subscribers' calls may cost per month: the tightest of its prices, rounded down to ₹5. */
export function spendCapInr(region: Region): number {
  const caps = prices.filter((p) => p.region === region).map((p) => {
    const w = worstCase(p);
    return w.netPerMonth - w.marginPerMonth;
  });
  return Math.max(0, Math.floor(Math.min(...caps) / 5) * 5);
}

export type Entitlements = {
  callsPerDay: number;
  maxCallSeconds: number;
  remindersOn: number;
  sundayNote: boolean;
  /** Monthly cap on what this person's calls may cost us. */
  spendCapInr: number;
};

/** Free is a short taste: 2 days from sign-up, one call a day at one reminder time. Then Plus. */
export const freeTrialDays = 2;
export const freeEntitlements: Entitlements = { callsPerDay: 1, maxCallSeconds: 120, remindersOn: 1, sundayNote: false, spendCapInr: 10 };
/** After the free days, or when the trial was refused (a second account on one device): no calls. */
export const noEntitlements: Entitlements = { callsPerDay: 0, maxCallSeconds: 0, remindersOn: 1, sundayNote: false, spendCapInr: 0 };

export function plusEntitlements(region: Region): Entitlements {
  return { callsPerDay: 4, maxCallSeconds: 180, remindersOn: 6, sundayNote: true, spendCapInr: spendCapInr(region) };
}

/** Minutes the cap always covers, even if every minute costs the worst amount. */
export function guaranteedMinutes(capInr: number): number {
  return Math.floor(capInr / economics.worstCostInrPerMinute);
}
export function typicalMinutes(capInr: number): number {
  return Math.floor(capInr / economics.typicalCostInrPerMinute);
}

/** A call shorter than this isn't worth starting. */
export const minCallSeconds = 45;
