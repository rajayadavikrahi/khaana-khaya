import { motion, useReducedMotion } from "motion/react";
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

type StepId = "you" | "ring" | "times" | "mummy" | "first";
type Facts = { devices: number; remindersOn: number; answered: boolean };
const POLL_MS = 8000;
const SEGMENTS = 10;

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

function Bar({ state }: { state: "done" | "current" | "todo" }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <span aria-hidden="true" className="flex gap-[3px]">
      {Array.from({ length: SEGMENTS }, (_, i) => {
        const filled = state === "done" || (state === "current" && i < 4);
        return (
          <motion.span
            key={i}
            className={`h-2.5 flex-1 ${filled ? "bg-accent" : state === "current" ? "bg-accent/25" : "bg-line"}`}
            initial={reduce ? false : { scaleY: 0.3, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            transition={{ delay: i * 0.02, duration: 0.25 }}
          />
        );
      })}
    </span>
  );
}

function Row({ done, children, waiting = "Waiting" }: { done: boolean; children: ReactNode; waiting?: string }) {
  return (
    <li className="flex items-center gap-3 border-t border-line px-5 py-3.5">
      <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center border ${done ? "border-accent bg-accent text-white" : "border-dashed border-line-strong"}`}>
        {done && <Icon name="check" size={16} />}
      </span>
      <span className="flex-1">{children}</span>
      <span className={`text-small ${done ? "text-accent-text" : "text-fg-muted"}`}>{done ? "Done" : waiting}</span>
    </li>
  );
}

function Panel({ title, sub, children }: { title: string; sub: ReactNode; children: ReactNode }) {
  return (
    <section className="border border-line">
      <div className="bg-accent-soft px-5 py-4">
        <h3 className="text-lead">{title}</h3>
        <p className="mt-0.5 text-small text-fg-muted">{sub}</p>
      </div>
      {children}
    </section>
  );
}

export function Setup({ onProgress }: { onProgress?: () => void }) {
  const { me, reload } = useApp();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showAll, setShowAll] = useState(false);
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
    you: me.adultConfirmed,
    ring: (facts?.devices ?? 0) > 0,
    times: (facts?.remindersOn ?? 0) > 0,
    mummy: Boolean(m && m.voiceKind !== "none"),
    first: facts?.answered ?? false,
  };
  const order: StepId[] = ["you", "ring", "times", "mummy", "first"];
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

  if (facts === null || allDone) return null;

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
      return r.ok ? "Done. You can change any time on the Reminders page." : r.message;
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

  const steps: { id: StepId; title: string }[] = [
    { id: "you", title: "You" },
    { id: "ring", title: "Turn on calls" },
    { id: "times", title: "Pick times" },
    { id: "mummy", title: "Mummy's voice" },
    { id: "first", title: "First call" },
  ];
  const visible = (id: StepId) => showAll || id === current;
  const iphone = needsHomeScreen();

  return (
    <section aria-labelledby="setup-title" className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="setup-title" className="text-h3 font-light">
          Get started <span className="text-fg-muted">· {doneCount} of 5 done</span>
        </h2>
        <button type="button" className="text-small text-fg-muted underline underline-offset-4 hover:text-fg" onClick={() => setShowAll((x) => !x)} aria-pressed={showAll}>
          {showAll ? "Show one step at a time" : "Show all steps"}
        </button>
      </div>

      <ol className="mt-5 grid grid-cols-5 gap-2 sm:gap-3">
        {steps.map((s) => {
          const state = done[s.id] ? "done" : s.id === current ? "current" : "todo";
          return (
            <li key={s.id} aria-current={state === "current" ? "step" : undefined}>
              <Bar state={state} />
              <p className={`mt-2 flex items-center gap-1 text-[0.75rem] leading-tight sm:text-small ${state === "todo" ? "text-fg-muted" : "text-fg"}`}>
                {state === "done" && <Icon name="check" size={14} className="hidden text-accent-text sm:block" />}
                <span>{s.title}</span>
                <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (next)" : ""}</span>
              </p>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 grid gap-4" aria-live="polite">
        {visible("ring") && (
          <Panel title="Turn on calls on this phone" sub="Mummy's calls arrive as a notification that says “Mummy (AI) is calling”. One tap, and we ring you once to show you.">
            {iphone && (
              <ol className="list-decimal space-y-1 border-t border-line px-5 py-4 pl-10 text-small">
                <li>Tap Share in Safari, then “Add to Home Screen”.</li>
                <li>Open Khaana Khaya from your Home Screen.</li>
                <li>Come back to this page and tap the button below.</li>
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
              <button type="button" className="btn btn-primary" onClick={() => void turnOnCalls()} disabled={busy !== null || !pushSupported()}>
                <Icon name="bell" size={18} />
                {busy === "ring" ? "Turning on…" : "Turn on calls"}
              </button>
              {!pushSupported() && !iphone && <p className="text-small">This browser can't get calls. Open this page in Chrome on your phone.</p>}
            </div>
            <ul>
              <Row done={done.ring}>A device that rings</Row>
            </ul>
          </Panel>
        )}

        {visible("times") && (
          <Panel title="Pick when she calls" sub="Choose a set. Every day, at the usual times. You can change any of them later.">
            <div className="grid gap-3 border-t border-line px-5 py-4 sm:grid-cols-2">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void pickTimes(p.kinds)}
                  disabled={busy !== null}
                  className="group border border-line-strong p-4 text-left transition-colors hover:border-accent disabled:opacity-60"
                >
                  <span className="flex items-center justify-between gap-2 text-lead">
                    {p.label}
                    <Icon name="arrow" className="text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
                  </span>
                  <span className="mt-1 block text-small text-fg-muted">{presetSummary(p.kinds)}</span>
                </button>
              ))}
            </div>
            <p className="border-t border-line px-5 py-3 text-small">
              <Link to="/app/reminders" className="underline underline-offset-4">
                Or choose your own times
              </Link>
            </p>
            <ul>
              <Row done={done.times}>At least one reminder on</Row>
            </ul>
          </Panel>
        )}

        {visible("mummy") && (
          <Panel
            title="Get Mummy's voice"
            sub={`Send her a private link on WhatsApp. She says yes out loud and talks for about 15 seconds. No account. The link works for ${limits.setupLink.ttlHours} hours.`}
          >
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
              {link ? (
                <>
                  <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(shareText(link.url, me.profile?.language ?? "hi"))}`} target="_blank" rel="noopener noreferrer">
                    Send on WhatsApp
                  </a>
                  <button type="button" className="btn btn-line" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => setCopied(false))}>
                    {copied ? "Copied" : "Copy link"}
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => void makeLink()} disabled={busy !== null}>
                  {busy === "mummy" ? "Making her link…" : m ? "Make a fresh link" : "Make her link"}
                </button>
              )}
              <button type="button" className="text-small text-fg-muted underline underline-offset-4 hover:text-fg" onClick={() => void useStock()} disabled={busy !== null}>
                {busy === "stock" ? "Switching…" : "Use the stock AI voice for now"}
              </button>
            </div>
            <ul>
              <Row done={Boolean(m)} waiting="Not sent">
                Link made
              </Row>
              <Row done={Boolean(m?.consentGiven)}>She said yes</Row>
              <Row done={m?.voiceKind === "cloned"}>Her voice saved</Row>
            </ul>
            <p className="border-t border-line px-5 py-3 text-small text-fg-muted">
              This page updates by itself when she finishes. <Link to="/app/mummy" className="underline underline-offset-4">More options</Link>
            </p>
          </Panel>
        )}

        {visible("first") && (
          <Panel title="Take your first call" sub="Talk for a minute. Try an excuse and watch the Bahana Meter.">
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
              <Link to="/app/call?mode=now" className="btn btn-primary">
                <Icon name="calls" size={18} />
                Call me now
              </Link>
              <span className="text-small text-fg-muted">Needs your microphone. Up to {Math.round(limits.call.maxSeconds / 60)} minutes.</span>
            </div>
            <ul>
              <Row done={done.first}>A call you answered</Row>
            </ul>
          </Panel>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-small text-fg-muted">
        <span role="status">{ago(checkedAt, now)}</span>
        <button type="button" className="btn btn-line min-h-10 px-3 text-small" onClick={() => void check()}>
          Check now
        </button>
      </div>
      {msg && (
        <p role="status" className="mt-3 border-l-4 border-haldi pl-3">
          {msg}
        </p>
      )}
    </section>
  );
}
