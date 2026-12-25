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

/**
 * Progress as a thali: five katoris around a steel plate. A finished step fills
 * its katori with orange; the next one is outlined and breathes.
 */
function ThaliDial({ states, doneCount }: { states: ("done" | "current" | "todo")[]; doneCount: number }) {
  const reduce = useReducedMotion() ?? false;
  const size = 168;
  const c = size / 2;
  const ring = 58;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`${doneCount} of 5 steps done`} className="shrink-0">
      <defs>
        <radialGradient id="kk-plate" cx="40%" cy="35%" r="75%">
          <stop offset="0%" stopColor="var(--paper)" />
          <stop offset="100%" stopColor="var(--line-strong)" />
        </radialGradient>
      </defs>
      <circle cx={c} cy={c} r={c - 4} fill="url(#kk-plate)" stroke="var(--line-strong)" strokeWidth="1.5" />
      <circle cx={c} cy={c} r={c - 14} fill="none" stroke="var(--line)" strokeWidth="1" />
      {states.map((st, i) => {
        const a = -Math.PI / 2 + (i / states.length) * Math.PI * 2;
        const x = c + Math.cos(a) * ring;
        const y = c + Math.sin(a) * ring;
        return (
          <g key={i}>
            {st === "current" && !reduce && (
              <motion.circle cx={x} cy={y} r={15} fill="none" stroke="var(--accent)" strokeWidth="2" initial={{ opacity: 0.6, scale: 1 }} animate={{ opacity: 0, scale: 1.5 }} transition={{ duration: 1.6, repeat: Infinity }} style={{ transformOrigin: `${x}px ${y}px` }} />
            )}
            <circle cx={x} cy={y} r={15} fill={st === "done" ? "var(--accent)" : "var(--paper)"} stroke={st === "todo" ? "var(--line-strong)" : "var(--accent)"} strokeWidth={st === "current" ? 2.5 : 1.5} strokeDasharray={st === "current" ? "4 3" : undefined} />
            {st === "done" ? (
              <path d={`M${x - 5.5} ${y + 0.5} l3.8 3.8 l7.2 -7.6`} fill="none" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="600" fill={st === "current" ? "var(--accent-text)" : "var(--fg-muted)"}>
                {i + 1}
              </text>
            )}
          </g>
        );
      })}
      <text x={c} y={c + 2} textAnchor="middle" fontSize="26" fontWeight="300" fill="var(--fg)">
        {doneCount}/5
      </text>
      <text x={c} y={c + 19} textAnchor="middle" fontSize="10" fill="var(--fg-muted)">
        done
      </text>
    </svg>
  );
}

function Check({ done, children, waiting = "Waiting" }: { done: boolean; children: ReactNode; waiting?: string }) {
  return (
    <li className="flex items-center gap-2.5 text-small">
      <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full ${done ? "bg-accent text-ink" : "border border-dashed border-line-strong"}`}>
        {done && <Icon name="check" size={13} />}
      </span>
      <span className={done ? "text-fg" : "text-fg-muted"}>{children}</span>
      <span className="sr-only">{done ? ": done" : `: ${waiting.toLowerCase()}`}</span>
      {!done && <span className="ml-auto text-fg-muted">{waiting}</span>}
    </li>
  );
}

export function Setup({ onProgress }: { onProgress?: () => void }) {
  const { me, reload } = useApp();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<StepId | "none" | null>(null);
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

  const steps: { id: StepId; title: string; hint: string }[] = [
    { id: "you", title: "Tell us about you", hint: "Your name, and how Mummy talks to you." },
    { id: "ring", title: "Let her call this phone", hint: "Calls arrive as a notification." },
    { id: "times", title: "Choose when she calls", hint: "Pick a set. Change it any time." },
    { id: "mummy", title: "Get Mummy's voice", hint: "She does this on her own phone." },
    { id: "first", title: "Pick up your first call", hint: "Try an excuse. See what happens." },
  ];
  const states = order.map((s) => (done[s] ? "done" : s === current ? "current" : "todo") as "done" | "current" | "todo");
  const iphone = needsHomeScreen();
  const openId = open ?? current;
  const nextTitle = steps.find((s) => s.id === current)?.title ?? "";

  const body: Partial<Record<StepId, ReactNode>> = {
    you: <p className="text-small text-fg-muted">Done when you signed up. Change your name or how she talks to you in <Link to="/app/settings" className="underline underline-offset-4">Settings</Link>.</p>,
    ring: (
      <>
        <p>Mummy's calls show up as “Mummy (AI) is calling”, with Answer and Later. Tap once and we ring you straight away, so you know what it looks like.</p>
        {iphone && (
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-small">
            <li>Tap Share in Safari, then “Add to Home Screen”.</li>
            <li>Open Khaana Khaya from your Home Screen.</li>
            <li>Come back here and tap the button.</li>
          </ol>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => void turnOnCalls()} disabled={busy !== null || !pushSupported()}>
            <Icon name="bell" size={18} />
            {busy === "ring" ? "Turning on…" : "Turn on calls"}
          </button>
          {!pushSupported() && !iphone && <span className="text-small">This browser can't get calls. Open this page in Chrome on your phone.</span>}
        </div>
        <ul className="mt-4 grid gap-2">
          <Check done={done.ring}>A phone that rings</Check>
        </ul>
      </>
    ),
    times: (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void pickTimes(p.kinds)}
              disabled={busy !== null}
              className="group rounded-xl rounded-lg border border-line-strong bg-bg p-4 text-left transition-colors hover:border-accent hover:bg-accent-soft disabled:opacity-60"
            >
              <span className="flex items-center justify-between gap-2 text-lead">
                {p.label}
                <Icon name="arrow" className="text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
              </span>
              <span className="mt-1 block text-small text-fg-muted">{presetSummary(p.kinds)}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-small">
          <Link to="/app/reminders" className="underline underline-offset-4">
            Or set each time yourself
          </Link>
        </p>
      </>
    ),
    mummy: (
      <>
        <p>
          Send her a private link on WhatsApp. She says yes out loud and talks for about 15 seconds. No account, no app. The link works for {limits.setupLink.ttlHours} hours.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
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
        <ul className="mt-4 grid gap-2">
          <Check done={Boolean(m)} waiting="Not sent">
            Link made
          </Check>
          <Check done={Boolean(m?.consentGiven)}>She said yes</Check>
          <Check done={m?.voiceKind === "cloned"}>Her voice saved</Check>
        </ul>
        <p className="mt-3 text-small text-fg-muted">
          This updates by itself when she finishes. <Link to="/app/mummy" className="underline underline-offset-4">More options</Link>
        </p>
      </>
    ),
    first: (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/app/call?mode=now" className="btn btn-primary">
            <Icon name="calls" size={18} />
            Call me now
          </Link>
          <span className="text-small text-fg-muted">Needs your microphone. Up to {Math.round(limits.call.maxSeconds / 60)} minutes.</span>
        </div>
        <ul className="mt-4 grid gap-2">
          <Check done={done.first}>A call you picked up</Check>
        </ul>
      </>
    ),
  };

  return (
    <section aria-labelledby="setup-title" className="mt-10 rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-8">
        <ThaliDial states={states} doneCount={doneCount} />
        <div className="min-w-0">
          <h2 id="setup-title" className="text-h3 font-light leading-tight">
            Let's get your thali full.
          </h2>
          <p className="mt-1 text-fg-muted">
            {doneCount} of 5 done. Next: <span className="text-fg">{nextTitle}</span>.
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-fg-muted">
            <span role="status" className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-hara motion-safe:animate-pulse" />
              {ago(checkedAt, now)}
            </span>
            <button type="button" className="underline underline-offset-4 hover:text-fg" onClick={() => void check()}>
              Check now
            </button>
          </p>
        </div>
      </div>

      <ol className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-2">
        {steps.map((s, i) => {
          const st = states[i] ?? "todo";
          const isOpen = openId === s.id;
          const panelId = `setup-step-${s.id}`;
          return (
            <li key={s.id} className={`rounded-xl border bg-bg transition-colors ${isOpen ? "border-accent" : "border-line"}`}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? "none" : s.id)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
              >
                <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-small font-semibold ${st === "done" ? "bg-accent text-ink" : st === "current" ? "border-2 border-accent text-accent-text" : "border border-line-strong text-fg-muted"}`}>
                  {st === "done" ? <Icon name="check" size={16} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block ${st === "todo" ? "text-fg-muted" : "text-fg"}`}>{s.title}</span>
                  {!isOpen && <span className="block truncate text-small text-fg-muted">{s.hint}</span>}
                </span>
                <span className={`shrink-0 text-small ${st === "done" ? "text-accent-text" : "text-fg-muted"}`}>{st === "done" ? "Done" : st === "current" ? "Next" : ""}</span>
              </button>
              {isOpen && (
                <motion.div id={panelId} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="border-t border-line px-4 pb-5 pt-4 sm:pl-[3.75rem]">
                  {body[s.id]}
                </motion.div>
              )}
            </li>
          );
        })}
      </ol>
      {msg && (
        <p role="status" className="mt-4 rounded-lg border-l-4 border-accent bg-accent-soft px-3 py-2">
          {msg}
        </p>
      )}
    </section>
  );
}
