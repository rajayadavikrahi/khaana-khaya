import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { limits } from "../../config/limits";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { needsHomeScreen, pushSupported, subscribeToPush } from "../lib/push";
import { useApp } from "./AppShell";
import { applyPreset, presets, presetSummary } from "./presets";

/**
 * "Get started": five steps that check themselves. Every few seconds it asks the
 * server what is really done (devices, reminders, Mummy, calls), so the person
 * never has to tick anything off by hand.
 */
const ok = z.object({ ok: z.literal(true) }).loose();
const devicesSchema = z.object({ devices: z.number() });
const remindersSchema = z.object({ reminders: z.array(z.object({ enabled: z.boolean() })) });
const callsSchema = z.object({ calls: z.array(z.object({ endReason: z.string().nullable(), durationSeconds: z.number().nullable() })) });
const linkSchema = z.object({ url: z.string(), expiresAt: z.string() });

type StepId = "ring" | "times" | "mummy" | "first";
type Facts = { devices: number; remindersOn: number; answered: boolean };
const POLL_MS = 8000;

function shareText(url: string, lang: string): string {
  return lang === "en"
    ? `Mummy, this app can call me in your voice to remind me to eat, but only if you say yes. Open this link to see how: ${url}`
    : `मम्मी, यह app आपकी आवाज़ में मुझे खाना खाने की याद दिला सकता है, लेकिन सिर्फ़ अगर आप हाँ कहें। यह link खोलिए: ${url}`;
}

function ago(d: Date | null, now: number): string {
  if (!d) return "Checking…";
  const s = Math.round((now - d.getTime()) / 1000);
  return s < 5 ? "Checked just now" : `Checked ${s} s ago`;
}

function Mark({ state, n }: { state: "done" | "next" | "later"; n: number }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-9 shrink-0 place-items-center rounded-full text-small font-semibold ${
        state === "done" ? "bg-fg text-bg" : state === "next" ? "bg-accent text-ink" : "border border-line-strong text-fg-muted"
      }`}
    >
      {state === "done" ? <Icon name="check" size={18} /> : n}
    </span>
  );
}

function Live({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-small text-fg-muted">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-accent motion-safe:animate-pulse" />
      {children}
    </span>
  );
}

export function Setup({ onProgress }: { onProgress?: () => void }) {
  const { me, reload } = useApp();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  const check = useCallback(async () => {
    const [d, r, c] = await Promise.all([api("/api/push/devices", devicesSchema), api("/api/reminders", remindersSchema), api("/api/calls", callsSchema), reloadRef.current()]);
    setFacts((prev) => ({
      devices: d.ok ? d.data.devices : (prev?.devices ?? 0),
      remindersOn: r.ok ? r.data.reminders.filter((x) => x.enabled).length : (prev?.remindersOn ?? 0),
      answered: c.ok ? c.data.calls.some((x) => x.endReason !== "no_answer" && (x.durationSeconds ?? 0) > 0) : (prev?.answered ?? false),
    }));
    setCheckedAt(new Date());
  }, []);

  const m = me.mummy;
  const done: Record<StepId, boolean> = {
    ring: (facts?.devices ?? 0) > 0,
    times: (facts?.remindersOn ?? 0) > 0,
    mummy: Boolean(m && m.voiceKind !== "none"),
    first: facts?.answered ?? false,
  };
  const order: StepId[] = ["ring", "times", "mummy", "first"];
  const current = order.find((s) => !done[s]) ?? null;
  const allDone = facts !== null && current === null;
  const doneCount = order.filter((s) => done[s]).length;

  // Tell the page when a step finishes, so "Next call" and Today refresh too.
  const progressRef = useRef(onProgress);
  useEffect(() => {
    progressRef.current = onProgress;
  }, [onProgress]);
  const lastCount = useRef<number | null>(null);
  useEffect(() => {
    if (facts === null) return;
    if (lastCount.current !== null && lastCount.current !== doneCount) progressRef.current?.();
    lastCount.current = doneCount;
  }, [doneCount, facts]);

  // Check now, then every few seconds while the tab is visible, until everything is done.
  useEffect(() => {
    void check();
  }, [check]);
  useEffect(() => {
    if (allDone) return;
    const tick = setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === "visible") void check();
    }, POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const onVis = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(tick);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [allDone, check]);

  if (facts === null) return null;

  const run = async (id: string, fn: () => Promise<string | null>) => {
    setBusy(id);
    setMsg(null);
    const out = await fn();
    setBusy(null);
    setMsg(out);
    await check();
  };

  const turnOnCalls = () =>
    run("ring", async () => {
      const sub = await subscribeToPush();
      if (!sub) {
        return Notification.permission === "denied"
          ? "Notifications are blocked for this site. Allow them in your browser's site settings, then tap again."
          : "This browser can't take calls here. On iPhone, add the site to your Home Screen first.";
      }
      const r = await api("/api/push/subscribe", ok, { body: { subscription: sub } });
      if (!r.ok) return r.message;
      const t = await api("/api/push/test-call", ok, { body: {} });
      return t.ok ? "Calls are on. We just rang this device once so you can see how it looks." : "Calls are on for this device.";
    });

  const pickTimes = (kinds: (typeof presets)[number]["kinds"]) =>
    run("times", async () => {
      const r = await applyPreset(kinds);
      return r.ok ? (r.note ?? "Done. You can change any time on the Reminders page.") : r.message;
    });

  const makeLink = () =>
    run("mummy", async () => {
      const r = await api("/api/me/mummy-link", linkSchema, {
        body: {
          language: me.profile?.language ?? "hi",
          dodgeAlertAgreed: me.profile?.dodgeAlertAgreed ?? false,
          userPhone: me.profile?.userPhone ?? null,
          mummyPhone: me.profile?.mummyPhone ?? null,
        },
      });
      if (!r.ok) return r.message;
      setLink(r.data);
      return null;
    });

  const useStock = () =>
    run("stock", async () => {
      const r = await api("/api/me/use-stock-voice", ok, { body: {} });
      return r.ok ? "Calls will use the stock AI voice. Mummy can still add her voice later." : r.message;
    });

  const iphone = needsHomeScreen();
  const stateOf = (id: StepId): "done" | "next" | "later" => (done[id] ? "done" : id === current ? "next" : "later");
  const btn = (id: StepId) => (stateOf(id) === "next" ? "btn btn-primary" : "btn btn-line");

  const steps: { id: StepId; title: string; doneText: string; todo: ReactNode; action: ReactNode; change?: { to: string; label: string } }[] = [
    {
      id: "ring",
      title: "Let Mummy call this phone",
      doneText: `Calls ring on ${facts.devices} ${facts.devices === 1 ? "phone" : "phones"}.`,
      todo: iphone ? "First add this site to your Home Screen (Share, then Add to Home Screen), open it from there, then tap the button." : "You'll get a notification that says “Mummy (AI) is calling”. We ring you once so you can see it.",
      action: (
        <button type="button" className={btn("ring")} onClick={() => void turnOnCalls()} disabled={busy !== null || !pushSupported()}>
          <Icon name="bell" size={18} />
          {busy === "ring" ? "Turning on…" : "Turn on calls"}
        </button>
      ),
      change: { to: "/app/reminders", label: "Test it" },
    },
    {
      id: "times",
      title: "Choose when she calls",
      doneText: `${facts.remindersOn} ${facts.remindersOn === 1 ? "call" : "calls"} a day.`,
      todo: `Tap once for ${presetSummary(presets[0]?.kinds ?? []).toLowerCase()}, every day.`,
      action: (
        <span className="flex flex-wrap gap-2">
          {presets.map((p, i) => (
            <button key={p.id} type="button" className={i === 0 ? btn("times") : "btn btn-line"} onClick={() => void pickTimes(p.kinds)} disabled={busy !== null}>
              {i === 0 ? "Use meal times" : "Meals, water and sleep"}
            </button>
          ))}
        </span>
      ),
      change: { to: "/app/reminders", label: "Change times" },
    },
    {
      id: "mummy",
      title: "Add Mummy's voice",
      doneText: m?.voiceKind === "cloned" ? "Calls use her real voice." : "Calls use the AI voice. She can still add hers.",
      todo: m && !m.consentGiven ? <Live>Link sent. Waiting for Mummy to open it…</Live> : "Send her a link on WhatsApp. She records about 15 seconds on her own phone. No app, no account.",
      action: link ? (
        <span className="flex flex-wrap gap-2">
          <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(shareText(link.url, me.profile?.language ?? "hi"))}`} target="_blank" rel="noopener noreferrer">
            Open WhatsApp
          </a>
          <button type="button" className="btn btn-line" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => setCopied(false))}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className={btn("mummy")} onClick={() => void makeLink()} disabled={busy !== null}>
            {busy === "mummy" ? "Making her link…" : m ? "Send a new link" : "Send her the link"}
          </button>
          <button type="button" className="text-small text-fg-muted underline underline-offset-4 hover:text-fg" onClick={() => void useStock()} disabled={busy !== null}>
            {busy === "stock" ? "Switching…" : "Use the AI voice instead"}
          </button>
        </span>
      ),
      change: { to: "/app/mummy", label: "Manage" },
    },
    {
      id: "first",
      title: "Try your first call",
      doneText: "You've talked to her. Nice.",
      todo: `Talk for a minute and try an excuse. Up to ${Math.round(limits.call.maxSeconds / 60)} minutes, needs your microphone.`,
      action: (
        <Link to="/app/call?mode=now" className={btn("first")}>
          <Icon name="calls" size={18} />
          Call me now
        </Link>
      ),
    },
  ];
  const count = order.filter((s) => done[s]).length;

  if (allDone) {
    return (
      <section aria-labelledby="setup-title" className="mt-8 flex flex-wrap items-center gap-4 rounded-2xl border border-brand-line bg-accent-soft p-5">
        <Mark state="done" n={0} />
        <div className="min-w-0 flex-1">
          <h2 id="setup-title" className="text-lead">
            You're all set.
          </h2>
          <p className="text-small text-fg-muted">
            {steps
              .slice(0, 3)
              .map((s) => s.doneText)
              .join(" ")}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="setup-title" className="mt-8 rounded-2xl border border-line bg-bg">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="setup-title" className="text-h3 font-light">
            Set up Mummy's calls
          </h2>
          <p className="text-small text-fg-muted">
            {count} of {order.length} done · about 2 minutes
          </p>
        </div>
        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {order.map((s) => (
            <span key={s} className={`h-2 flex-1 rounded-full transition-colors duration-500 ${done[s] ? "bg-fg" : s === current ? "bg-accent" : "bg-line"}`} />
          ))}
        </div>
        <p className="mt-3 text-small text-fg-muted">This list ticks itself as you go. You don't need to refresh.</p>
      </div>

      <ol>
        {steps.map((s, i) => {
          const st = stateOf(s.id);
          return (
            <li key={s.id} aria-current={st === "next" ? "step" : undefined} className={`flex gap-4 border-b border-line p-5 last:border-b-0 sm:p-6 ${st === "next" ? "bg-accent-soft" : ""}`}>
              <Mark state={st} n={i + 1} />
              <div className="min-w-0 flex-1">
                <h3 className={`text-lead leading-snug ${st === "done" ? "text-fg-muted" : ""}`}>
                  {s.title}
                  <span className="sr-only">{st === "done" ? " (done)" : st === "next" ? " (do this next)" : ""}</span>
                </h3>
                {st === "done" ? (
                  <p className="mt-0.5 text-small text-fg-muted">
                    {s.doneText}{" "}
                    {s.change && (
                      <Link to={s.change.to} className="underline underline-offset-4 hover:text-fg">
                        {s.change.label}
                      </Link>
                    )}
                  </p>
                ) : (
                  <>
                    <p className="mt-1 max-w-[56ch] text-fg-muted">{s.todo}</p>
                    <div className="mt-4">{s.action}</div>
                    {s.id === "mummy" && m && (
                      <p className="mt-3 text-small text-fg-muted">
                        {m.consentGiven ? "✓ She said yes. " : ""}
                        {m.voiceKind === "cloned" ? "✓ Her voice is saved." : m.consentGiven ? "Waiting for her recording…" : ""}
                      </p>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-small text-fg-muted sm:px-6">
        <span role="status">{ago(checkedAt, now)}</span>
        <button type="button" className="underline underline-offset-4 hover:text-fg" onClick={() => void check()}>
          Check now
        </button>
      </div>
      {msg && (
        <p role="status" className="border-t border-line bg-accent-soft px-5 py-3 sm:px-6">
          {msg}
        </p>
      )}
    </section>
  );
}
