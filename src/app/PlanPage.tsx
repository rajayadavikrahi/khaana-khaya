import { useCallback, useEffect, useState } from "react";
import { freeTrialDays } from "../../config/plans";
import { z } from "zod";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { PageTitle } from "./PageTitle";

const ent = z.object({ callsPerDay: z.number(), maxCallSeconds: z.number(), remindersOn: z.number(), sundayNote: z.boolean(), spendCapInr: z.number() });
const meSchema = z.object({
  plan: z.enum(["free", "plus"]),
  staff: z.boolean(),
  region: z.enum(["in", "intl"]),
  entitlements: ent,
  usage: z.object({ spentInr: z.number(), capInr: z.number(), minutesLeft: z.number(), minutesTotal: z.number(), resetsAt: z.string() }),
  subscription: z.object({ status: z.string(), interval: z.enum(["month", "year"]), region: z.enum(["in", "intl"]), cancelAtPeriodEnd: z.boolean(), currentPeriodEnd: z.string().nullable() }).nullable(),
});
export const pricesSchema = z.object({
  region: z.enum(["in", "intl"]),
  prices: z.array(z.object({ region: z.enum(["in", "intl"]), interval: z.enum(["month", "year"]), label: z.string(), perMonth: z.string(), saving: z.number() })),
  plans: z.object({
    free: ent.extend({ minutes: z.number(), typicalMinutes: z.number() }),
    plus: z.object({ in: ent.extend({ minutes: z.number(), typicalMinutes: z.number() }), intl: ent.extend({ minutes: z.number(), typicalMinutes: z.number() }) }),
  }),
});
export type Prices = z.infer<typeof pricesSchema>;

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** The free vs Plus comparison, shared with the landing page. */
export function Compare({ p, region }: { p: Prices; region: "in" | "intl" }) {
  const f = p.plans.free;
  const plus = p.plans.plus[region];
  const rows: [string, string, string][] = [
    ["How long", `${freeTrialDays} days`, "As long as you like"],
    ["Calls a day", `${f.callsPerDay}, at your reminder time`, String(plus.callsPerDay)],
    ["Longest call", `${f.maxCallSeconds / 60} min`, `${plus.maxCallSeconds / 60} min`],
    ["Talk time a month", "–", `at least ${plus.minutes} min, usually about ${plus.typicalMinutes}`],
    ["Reminders on at once", String(f.remindersOn), `All ${plus.remindersOn}`],
    ["Sunday note for Mummy", "–", "Yes"],
    ["Her own voice, Bahana Meter, dodge rule", "Yes", "Yes"],
  ];
  return (
    <table className="w-full text-left">
      <caption className="sr-only">What Free and Plus include</caption>
      <thead>
        <tr className="border-b border-line text-small text-fg-muted">
          <th scope="col" className="py-2 font-normal">
            <span className="sr-only">Feature</span>
          </th>
          <th scope="col" className="py-2 font-normal">
            Free
          </th>
          <th scope="col" className="py-2 font-medium text-accent-text">
            Plus
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, a, b]) => (
          <tr key={k} className="border-b border-line last:border-b-0">
            <th scope="row" className="py-3 pr-3 font-normal">
              {k}
            </th>
            <td className="py-3 pr-3 text-fg-muted">{a}</td>
            <td className="py-3">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-line-strong p-1">
      {options.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={`rounded-full px-4 py-1.5 text-small transition-colors ${value === id ? "bg-fg text-bg" : "text-fg-muted hover:text-fg"}`}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function PlanPage() {
  const [me, setMe] = useState<z.infer<typeof meSchema> | null>(null);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [region, setRegion] = useState<"in" | "intl">("in");
  const [interval, setInterval_] = useState<"month" | "year">("year");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(() => new URLSearchParams(window.location.search).get("checkout") === "done");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api("/api/billing", meSchema), api("/api/billing/prices", pricesSchema)]);
    if (a.ok) setMe(a.data);
    else setMsg(a.message);
    if (b.ok) {
      setPrices(b.data);
      setRegion((r) => (a.ok ? a.data.region : b.data.region) ?? r);
    }
    return a.ok ? a.data.plan : null;
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Back from checkout: ask the server to re-read the subscription, then wait for it.
  useEffect(() => {
    if (!confirming) return;
    let stop = false;
    void (async () => {
      await api("/api/billing/refresh", z.object({ ok: z.literal(true) }), { body: {} });
      for (let i = 0; i < 24 && !stop; i++) {
        if ((await load()) === "plus") {
          setConfirming(false);
          setMsg("Payment received. Welcome to Plus.");
          history.replaceState(null, "", "/app/plan");
          return;
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
      if (!stop) {
        setConfirming(false);
        setMsg("We haven't heard back from the payment yet. If you paid, this page will show Plus within a few minutes.");
      }
    })();
    return () => {
      stop = true;
    };
  }, [confirming, load]);

  const checkout = async () => {
    setBusy(true);
    setMsg(null);
    const r = await api("/api/billing/checkout", z.object({ url: z.string().url() }), { body: { region, interval }, timeoutMs: 30_000 });
    if (r.ok) window.location.href = r.data.url;
    else {
      setBusy(false);
      setMsg(r.message);
    }
  };
  const portal = async () => {
    setBusy(true);
    const r = await api("/api/billing/portal", z.object({ url: z.string().url() }), { body: {} });
    setBusy(false);
    if (r.ok) window.location.href = r.data.url;
    else setMsg(r.message);
  };

  const price = prices?.prices.find((p) => p.region === region && p.interval === interval);
  const yearSaving = prices?.prices.find((p) => p.region === region && p.interval === "year")?.saving ?? 0;
  const s = me?.subscription;
  const used = me ? Math.max(0, me.usage.minutesTotal - me.usage.minutesLeft) : 0;

  return (
    <div>
      <PageTitle title="Your plan">
        <p>{me ? (me.plan === "plus" ? (me.staff && !s ? "Plus (staff account, for testing)." : "You're on Plus. Thank you.") : "You're on the free plan.") : "…"}</p>
      </PageTitle>

      {confirming && (
        <p role="status" className="mt-6 rounded-2xl border border-brand-line bg-accent-soft p-4">
          Confirming your payment with Dodo Payments…
        </p>
      )}

      {me && (
        <section aria-labelledby="usage-title" className="mt-8 rounded-2xl border border-line p-5 sm:p-6">
          <h2 id="usage-title" className="text-lead">
            This month
          </h2>
          <p className="mt-1 text-fg-muted">
            At least <span className="text-fg">{me.usage.minutesLeft} minutes</span> of calls left. Resets on {fmtDate(me.usage.resetsAt)}.
          </p>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-line" role="meter" aria-label="Talk time used this month" aria-valuemin={0} aria-valuemax={me.usage.minutesTotal} aria-valuenow={used}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${me.usage.minutesTotal ? Math.min(100, (used / me.usage.minutesTotal) * 100) : 0}%` }} />
          </div>
          <ul className="mt-4 grid gap-1 text-small text-fg-muted sm:grid-cols-3">
            <li>{me.entitlements.callsPerDay} calls a day</li>
            <li>Up to {me.entitlements.maxCallSeconds / 60} minutes a call</li>
            <li>{me.entitlements.remindersOn} reminders on at once</li>
          </ul>
        </section>
      )}

      {me?.plan === "plus" && s && (
        <section aria-labelledby="sub-title" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line p-5 sm:p-6">
          <div>
            <h2 id="sub-title" className="text-lead">
              Plus, {s.interval === "year" ? "yearly" : "monthly"}
            </h2>
            <p className="text-fg-muted">
              {s.currentPeriodEnd ? (s.cancelAtPeriodEnd || s.status === "cancelled" ? `Ends on ${fmtDate(s.currentPeriodEnd)}. You keep Plus until then.` : `Renews on ${fmtDate(s.currentPeriodEnd)}.`) : "Active."}
            </p>
          </div>
          <button type="button" className="btn btn-line" onClick={() => void portal()} disabled={busy}>
            Manage or cancel
            <Icon name="external" size={16} />
          </button>
        </section>
      )}

      {me?.plan === "free" && prices && (
        <section aria-labelledby="up-title" className="mt-6 overflow-hidden rounded-2xl border border-accent">
          <div className="bg-accent-soft p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="up-title" className="text-h3 font-light">
                Get Plus
              </h2>
              <div className="flex flex-wrap gap-2">
                <Toggle label="Where you pay from" value={region} onChange={setRegion} options={[["in", "India ₹"], ["intl", "Other countries $"]]} />
                <Toggle label="Billing" value={interval} onChange={setInterval_} options={[["month", "Monthly"], ["year", yearSaving ? `Yearly · save ${yearSaving}%` : "Yearly"]]} />
              </div>
            </div>
            {price && (
              <p className="mt-4">
                <span className="text-h2 font-light tracking-[-0.03em]">{price.label}</span>
                <span className="text-fg-muted"> / {interval}</span>
                {interval === "year" && <span className="ml-2 text-small text-fg-muted">({price.perMonth} a month)</span>}
              </p>
            )}
            <button type="button" className="btn btn-primary mt-4 min-h-12 px-6" onClick={() => void checkout()} disabled={busy || !price}>
              {busy ? "Opening checkout…" : `Get Plus for ${price?.label ?? ""}`}
            </button>
            <p className="mt-3 max-w-[62ch] text-small text-fg-muted">
              Price includes taxes. Secure checkout by Dodo Payments{region === "in" ? ", with UPI and cards" : ""}. Cancel any time from this page; Plus stays on until the end of what you paid for.
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <Compare p={prices} region={region} />
          </div>
        </section>
      )}

      {msg && (
        <p role="status" className="mt-6 rounded-xl border-l-4 border-accent bg-accent-soft px-4 py-3">
          {msg}
        </p>
      )}
    </div>
  );
}
