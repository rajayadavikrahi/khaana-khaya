import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { reminderOrder } from "../../config/reminders";
import { api } from "../lib/api";
import { needsHomeScreen, pushSupported, subscribeToPush } from "../lib/push";
import { applyPreset, presets, presetSummary } from "./presets";

const reminderSchema = z.object({
  kind: z.enum(reminderOrder),
  id: z.string().nullable(),
  enabled: z.boolean(),
  time: z.string(),
  days: z.number(),
  label: z.string().nullable(),
  nextRunAt: z.string().nullable(),
});
const listSchema = z.object({ timeZone: z.string(), quietStart: z.string(), quietEnd: z.string(), reminders: z.array(reminderSchema) });
type Reminder = z.infer<typeof reminderSchema>;
const ok = z.object({ ok: z.literal(true) }).loose();

const names: Record<Reminder["kind"], string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  water: "Water",
  medicine: "Medicine",
  sleep: "Sleep",
};
const dayNames = ["S", "M", "T", "W", "T", "F", "S"];
const dayFull = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function NotificationSetup() {
  const [devices, setDevices] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const iphone = typeof navigator !== "undefined" && needsHomeScreen();

  const load = useCallback(async () => {
    const r = await api("/api/push/devices", z.object({ devices: z.number() }));
    if (r.ok) setDevices(r.data.devices);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const enable = async () => {
    setBusy(true);
    setMsg(null);
    const sub = await subscribeToPush();
    if (!sub) {
      setBusy(false);
      setMsg(
        Notification.permission === "denied"
          ? "Notifications are blocked for this site. Allow them in your browser's site settings, then try again."
          : "This browser can't take notifications here. On iPhone, add the site to your Home Screen first.",
      );
      return;
    }
    const r = await api("/api/push/subscribe", ok, { body: { subscription: sub } });
    setBusy(false);
    setMsg(r.ok ? "This device will now get Mummy's calls." : r.message);
    await load();
  };

  const test = async () => {
    setBusy(true);
    const r = await api("/api/push/test-call", ok, { body: {} });
    setBusy(false);
    setMsg(r.ok ? "Test call sent. It should ring within a few seconds." : r.message);
  };

  return (
    <section aria-labelledby="notif-title" className="rounded-2xl border border-line p-5">
      <h2 id="notif-title" className="text-h3 font-light">
        How Mummy calls you
      </h2>
      <p className="mt-2 text-fg-muted">
        A website can't ring like a real phone call. At each reminder you get a notification that says “Mummy (AI) is calling”, with Answer and Later. If this page is open, it rings full
        screen.
      </p>
      {iphone && (
        <ol className="mt-4 list-decimal space-y-1 pl-5">
          <li>Tap the Share button in Safari.</li>
          <li>Choose “Add to Home Screen”.</li>
          <li>Open Khaana Khaya from your Home Screen and turn on notifications there.</li>
        </ol>
      )}
      <p className="mt-4 text-small text-fg-muted" role="status">
        {devices === null ? "Checking…" : devices === 0 ? "No device gets calls yet." : `${devices} device${devices === 1 ? "" : "s"} will ring.`}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={() => void enable()} disabled={busy || !pushSupported()}>
          Turn on calls on this device
        </button>
        <button type="button" className="btn btn-line" onClick={() => void test()} disabled={busy || !devices}>
          Send me a test call
        </button>
      </div>
      {!pushSupported() && !iphone && <p className="mt-3 text-small">This browser doesn't support notifications. Try Chrome on Android.</p>}
      {msg && (
        <p role="status" className="mt-3 border-l-4 border-haldi pl-3">
          {msg}
        </p>
      )}
    </section>
  );
}

function ReminderRow({ r, onSaved }: { r: Reminder; onSaved: (msg: string) => void }) {
  const [enabled, setEnabled] = useState(r.enabled);
  const [time, setTime] = useState(r.time);
  const [days, setDays] = useState(r.days);
  const [label, setLabel] = useState(r.label ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = enabled !== r.enabled || time !== r.time || days !== r.days || (label || null) !== r.label;

  const save = async (next: { enabled: boolean }) => {
    setBusy(true);
    const res = await api(`/api/reminders/${r.kind}`, z.object({ ok: z.literal(true), nextRunAt: z.string().nullable() }), {
      method: "PUT",
      body: { enabled: next.enabled, time, days, label: r.kind === "medicine" ? label.trim() || null : null },
    });
    setBusy(false);
    if (!res.ok) {
      onSaved(res.message);
      setEnabled(r.enabled);
      return;
    }
    onSaved(
      next.enabled && res.data.nextRunAt
        ? `${names[r.kind]}: next call ${new Date(res.data.nextRunAt).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}.`
        : `${names[r.kind]} reminder is off.`,
    );
  };

  const id = `rem-${r.kind}`;
  return (
    <li className="border-b border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor={`${id}-on`} className="flex items-center gap-3 text-lead">
          <input
            id={`${id}-on`}
            type="checkbox"
            role="switch"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked);
              void save({ enabled: e.target.checked });
            }}
            className="size-5 accent-[#f5b400]"
          />
          {names[r.kind]}
        </label>
        <label className="flex items-center gap-2">
          <span className="sr-only">{names[r.kind]} time</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="min-h-11 rounded-lg border border-line-strong bg-bg px-2" />
        </label>
      </div>
      <fieldset className="mt-3">
        <legend className="sr-only">{names[r.kind]} days</legend>
        <div className="flex gap-1.5">
          {dayNames.map((d, i) => {
            const on = (days & (1 << i)) !== 0;
            return (
              <label key={dayFull[i]} className={`flex size-9 cursor-pointer items-center justify-center border text-small has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${on ? "border-fg bg-fg text-bg" : "border-line-strong text-fg-muted"}`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setDays(days ^ (1 << i))} aria-label={dayFull[i]} />
                {d}
              </label>
            );
          })}
        </div>
      </fieldset>
      {r.kind === "medicine" && (
        <label className="mt-3 block">
          <span className="text-small text-fg-muted">Medicine name (Mummy only reminds; she never advises)</span>
          <input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3" />
        </label>
      )}
      {dirty && (
        <button type="button" className="btn btn-line mt-3" disabled={busy} onClick={() => void save({ enabled })}>
          {busy ? "Saving…" : "Save"}
        </button>
      )}
    </li>
  );
}

export function RemindersPage() {
  const [data, setData] = useState<z.infer<typeof listSchema> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [quiet, setQuiet] = useState({ quietStart: "23:00", quietEnd: "07:00" });
  const [error, setError] = useState<string | null>(null);
  const [presetBusy, setPresetBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api("/api/reminders", listSchema);
    if (r.ok) {
      setData(r.data);
      setQuiet({ quietStart: r.data.quietStart, quietEnd: r.data.quietEnd });
    } else setError(r.message);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const saveQuiet = async () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const r = await api("/api/reminders", ok, { method: "PUT", body: { ...quiet, timeZone: data?.timeZone ?? tz } });
    setMsg(r.ok ? "Quiet hours saved. Reminders inside them were switched off." : r.message);
    if (r.ok) await load();
  };

  return (
    <div>
      <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">When should Mummy call?</h1>
      <p className="mt-2 max-w-[60ch] text-fg-muted">Pick a set in one tap, or change each one below. Times are in your time zone.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2" role="group" aria-label="Quick sets">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={presetBusy}
            onClick={() => {
              setPresetBusy(true);
              void applyPreset(p.kinds).then(async (r) => {
                setPresetBusy(false);
                setMsg(r.ok ? `${p.label}: on, every day.` : r.message);
                await load();
              });
            }}
            className="rounded-xl border border-line-strong p-4 text-left transition-colors hover:border-accent disabled:opacity-60"
          >
            <span className="block text-lead">{p.label}</span>
            <span className="mt-1 block text-small text-fg-muted">{presetSummary(p.kinds)}</span>
          </button>
        ))}
      </div>
      <div className="mt-8">
        <NotificationSetup />
      </div>
      {error && <p role="alert" className="mt-6">{error}</p>}
      {data && (
        <>
          <ul className="mt-8 border-t border-line">
            {data.reminders.map((r) => (
              <ReminderRow key={`${r.kind}-${r.enabled}-${r.time}-${r.days}`} r={r} onSaved={(m) => {
                setMsg(m);
                void load();
              }} />
            ))}
          </ul>
          <section aria-labelledby="quiet-title" className="mt-8 rounded-2xl border border-line p-5">
            <h2 id="quiet-title" className="text-h3 font-light">
              Quiet hours
            </h2>
            <p className="mt-1 text-fg-muted">No calls in this window. Time zone: {data.timeZone}.</p>
            <div className="mt-4 flex flex-wrap items-end gap-4">
              <label>
                <span className="block text-small text-fg-muted">From</span>
                <input type="time" value={quiet.quietStart} onChange={(e) => setQuiet({ ...quiet, quietStart: e.target.value })} className="min-h-11 rounded-lg border border-line-strong bg-bg px-2" />
              </label>
              <label>
                <span className="block text-small text-fg-muted">To</span>
                <input type="time" value={quiet.quietEnd} onChange={(e) => setQuiet({ ...quiet, quietEnd: e.target.value })} className="min-h-11 rounded-lg border border-line-strong bg-bg px-2" />
              </label>
              <button type="button" className="btn btn-line" onClick={() => void saveQuiet()}>
                Save quiet hours
              </button>
            </div>
          </section>
        </>
      )}
      {msg && (
        <p role="status" aria-live="polite" className="fixed inset-x-4 bottom-4 z-20 mx-auto max-w-md border border-fg bg-bg p-3 shadow-lg">
          {msg}
        </p>
      )}
    </div>
  );
}
