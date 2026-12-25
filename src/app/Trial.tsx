import { useEffect, useState } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { freeTrialDays } from "../../config/plans";
import { api } from "../lib/api";

const trialSchema = z.object({ endsAt: z.string(), over: z.boolean(), blocked: z.string().nullable() }).nullable();
const stateSchema = z.object({ plan: z.enum(["free", "plus"]), trial: trialSchema, checked: z.boolean(), heedeoKey: z.string().nullable(), heedeoPath: z.string() });
const postSchema = z.object({ ok: z.literal(true), blocked: z.string().nullable(), trial: trialSchema });

const DEVICE_KEY = "kk-device";

/** A random id this browser keeps, so a second account on the same device doesn't get a second free trial. */
function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Runs the one-time free-trial check for this account, then shows where the trial stands. */
export function TrialBanner() {
  const [trial, setTrial] = useState<z.infer<typeof trialSchema>>(null);
  const [plan, setPlan] = useState<"free" | "plus" | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await api("/api/account/trial", stateSchema);
      if (!s.ok || cancelled) return;
      setPlan(s.data.plan);
      setTrial(s.data.trial);
      if (s.data.plan !== "free" || s.data.checked) return;
      let token: string | null = null;
      if (s.data.heedeoKey) {
        const { createHeedeo } = await import("@heedeo/sdk/browser");
        const h = createHeedeo({ publishableKey: s.data.heedeoKey, path: s.data.heedeoPath });
        const r = await h.identify();
        token = r.data?.token ?? null;
      }
      const r = await api("/api/account/trial", postSchema, { body: { deviceId: deviceId(), token } });
      if (r.ok && !cancelled) setTrial(r.data.trial);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (plan !== "free" || !trial) return null;
  const ends = new Date(trial.endsAt);
  const left = Math.max(0, Math.ceil((ends.getTime() - now) / 86_400_000));
  if (trial.over) {
    return (
      <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-fg p-4" aria-label="Free plan">
        <p>{trial.blocked ? "This device already had its free days on another account." : `Your ${freeTrialDays} free days with Mummy are over.`} Get Plus to keep her calling.</p>
        <Link to="/app/plan" className="btn btn-primary min-h-11">
          See Plus
        </Link>
      </section>
    );
  }
  return (
    <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-line bg-accent-soft p-4" aria-label="Free plan">
      <p>
        Free: one call a day for {freeTrialDays} days.{" "}
        <span className="text-fg-muted">
          {left <= 1 ? "Last day" : `${left} days left`}, until {ends.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.
        </span>
      </p>
      <Link to="/app/plan" className="btn btn-line min-h-11">
        Get Plus
      </Link>
    </section>
  );
}
