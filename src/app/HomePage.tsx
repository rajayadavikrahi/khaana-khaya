import { useCallback, useEffect, useState } from "react";
import { TrialBanner } from "./Trial";
import { Link } from "react-router";
import { z } from "zod";
import { Chip } from "../components/Chip";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { useApp } from "./AppShell";
import { PageTitle } from "./PageTitle";
import { Setup } from "./Setup";

const homeSchema = z.object({
  nextCall: z.object({ kind: z.string(), at: z.string() }).nullable(),
  checklist: z.array(z.object({ kind: z.string(), time: z.string(), status: z.string() })),
  streak: z.number(),
  callsToday: z.number(),
  dodges: z.number(),
  mummyAlerted: z.boolean(),
  mummyPhone: z.string().nullable(),
});
const planSchema = z.object({ plan: z.enum(["free", "plus"]), usage: z.object({ minutesLeft: z.number() }) });
const sundaySchema = z.object({
  weekOf: z.string(),
  note: z.object({ id: z.string(), text: z.string(), status: z.enum(["draft", "sent"]) }).nullable(),
  canNotifyMummy: z.boolean(),
});

const kindName: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", water: "Water", medicine: "Medicine", sleep: "Sleep" };
const statusChip: Record<string, { label: string; tone: "hara" | "mirchi" | "neutral" | "haldi" }> = {
  done: { label: "Done", tone: "hara" },
  will_do: { label: "Promised", tone: "neutral" },
  not_done: { label: "Not yet", tone: "neutral" },
  dodging: { label: "Dodged", tone: "mirchi" },
  dodged: { label: "Dodged", tone: "mirchi" },
  unclear: { label: "Unclear", tone: "neutral" },
  gentle: { label: "Checked in", tone: "neutral" },
  answered: { label: "Answered", tone: "neutral" },
  missed: { label: "Missed", tone: "neutral" },
  no_call: { label: "No call", tone: "neutral" },
  later: { label: "Later today", tone: "neutral" },
};

function SundayNote() {
  const [data, setData] = useState<z.infer<typeof sundaySchema> | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api("/api/account/sunday", sundaySchema);
    if (r.ok) {
      setData(r.data);
      setText(r.data.note?.text ?? "");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return null;
  const draft = async () => {
    setBusy(true);
    setMsg(null);
    const r = await api("/api/account/sunday/draft", z.object({ note: z.object({ id: z.string(), text: z.string(), status: z.string() }) }), { body: {}, timeoutMs: 30_000 });
    setBusy(false);
    if (r.ok) {
      setText(r.data.note.text);
      await load();
    } else setMsg(r.message);
  };
  const send = async () => {
    if (!data.note) return;
    setBusy(true);
    const r = await api(`/api/account/sunday/${data.note.id}/send`, z.object({ ok: z.literal(true) }), { body: { text } });
    setBusy(false);
    setMsg(r.ok ? "Sent to Mummy's phone." : r.message);
    if (r.ok) await load();
  };
  return (
    <section aria-labelledby="sunday-title" className="mt-6 rounded-2xl border border-line p-5">
      <h2 id="sunday-title" className="text-lead">
        Sunday note for Mummy
      </h2>
      <p className="mt-1 text-fg-muted">A 30-second update on what went well this week. Made from your call results only, never your words. You approve it before it goes.</p>
      {data.note ? (
        <>
          <label htmlFor="sunday-text" className="sr-only">
            Note text
          </label>
          <textarea id="sunday-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={800} rows={5} className="mt-4 block w-full rounded-lg border border-line-strong bg-bg p-3" />
          <div className="mt-3 flex flex-wrap gap-3">
            <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
              Send on WhatsApp
            </a>
            {data.canNotifyMummy && (
              <button type="button" className="btn btn-line" onClick={() => void send()} disabled={busy || data.note.status === "sent"}>
                {data.note.status === "sent" ? "Sent to her phone" : "Send to her phone"}
              </button>
            )}
            <button type="button" className="btn btn-line" onClick={() => void draft()} disabled={busy}>
              Write it again
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-line mt-4" onClick={() => void draft()} disabled={busy}>
          {busy ? "Writing…" : "Write this week's note"}
        </button>
      )}
      {msg && (
        <p role="status" className="mt-3 border-l-4 border-haldi pl-3">
          {msg}
        </p>
      )}
    </section>
  );
}

export function HomePage() {
  const { me } = useApp();
  const [home, setHome] = useState<z.infer<typeof homeSchema> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadHome = useCallback(async () => {
    const r = await api("/api/account/home", homeSchema);
    if (r.ok) {
      setHome(r.data);
      setError(null);
    } else setError(r.message);
  }, []);
  useEffect(() => {
    void loadHome();
  }, [loadHome]);
  const [plan, setPlan] = useState<z.infer<typeof planSchema> | null>(null);
  useEffect(() => {
    void api("/api/billing", planSchema).then((r) => r.ok && setPlan(r.data));
  }, []);
  const first = me.profile?.firstName ?? me.user.name.split(" ")[0];

  const m = me.mummy;
  const nextWhen = home?.nextCall ? new Date(home.nextCall.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) : null;
  const voice = !m || m.voiceKind === "none" ? { v: "Not yet", d: "Add it in the list above." } : m.voiceKind === "cloned" ? { v: m.status === "paused" ? "Paused" : "Her voice", d: m.status === "paused" ? "She paused it. Calls use the AI voice." : "Calls sound like her." } : { v: "AI voice", d: "She can add her own any time." };

  return (
    <div>
      <PageTitle
        title={`Hi ${first}.`}
        action={
          <Link to="/app/call?mode=now" className="btn btn-primary min-h-14 px-6 text-lead">
            <Icon name="calls" />
            Call me now
          </Link>
        }
      >
        <p>Mummy checks that you eat, drink water and sleep. Here's what's happening.</p>
      </PageTitle>

      <TrialBanner />
      <Setup onProgress={() => void loadHome()} />

      {home && home.dodges >= 3 && (
        <section className="mt-6 rounded-2xl border-2 border-mirchi p-5" aria-label="Dodges today">
          <p className="text-lead">
            {home.dodges} dodges today.{home.mummyAlerted ? " The real Mummy has been told." : ""}
          </p>
          {home.mummyPhone ? (
            <a href={`tel:${home.mummyPhone.replace(/[^0-9+]/g, "")}`} className="btn btn-primary mt-3">
              Call Mummy now
            </a>
          ) : (
            <Link to="/app/settings" className="mt-2 inline-block underline underline-offset-4">
              Add Mummy's number for a one-tap call
            </Link>
          )}
        </section>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link to="/app/reminders" className="group rounded-2xl border border-line p-5 transition-colors hover:border-accent">
          <p className="flex items-center gap-2 text-small text-fg-muted">
            <Icon name="clock" size={16} /> Next call
          </p>
          <p className="mt-2 text-lead" aria-live="polite">
            {home === null ? "…" : home.nextCall ? (kindName[home.nextCall.kind] ?? home.nextCall.kind) : "None yet"}
          </p>
          <p className="text-small text-fg-muted">{nextWhen ?? "Pick times to start."}</p>
          <p className="mt-3 text-small text-accent-text group-hover:underline">Change times</p>
        </Link>
        <Link to="/app/mummy" className="group rounded-2xl border border-line p-5 transition-colors hover:border-accent">
          <p className="flex items-center gap-2 text-small text-fg-muted">
            <Icon name="heart" size={16} /> Mummy's voice
          </p>
          <p className="mt-2 text-lead">{voice.v}</p>
          <p className="text-small text-fg-muted">{voice.d}</p>
          <p className="mt-3 text-small text-accent-text group-hover:underline">Manage</p>
        </Link>
        <Link to="/app/history" className="group rounded-2xl border border-line p-5 transition-colors hover:border-accent">
          <p className="flex items-center gap-2 text-small text-fg-muted">
            <Icon name="chart" size={16} /> Streak
          </p>
          <p className="mt-2 text-lead">
            {home?.streak ?? "–"} {home?.streak === 1 ? "day" : "days"}
          </p>
          <p className="text-small text-fg-muted">In a row with an honest “eaten”.</p>
          <p className="mt-3 text-small text-accent-text group-hover:underline">See calls</p>
        </Link>
      </div>

      {plan && (
        <Link to="/app/plan" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line px-5 py-3 text-small transition-colors hover:border-accent">
          <span className="flex items-center gap-2">
            <Icon name="star" size={16} className="text-accent-text" />
            {plan.plan === "plus" ? "Plus" : "Free plan"} · at least {plan.usage.minutesLeft} minutes of calls left this month
          </span>
          <span className="text-accent-text">{plan.plan === "plus" ? "See plan" : "Get Plus"}</span>
        </Link>
      )}

      <section aria-labelledby="today-title" className="mt-6 rounded-2xl border border-line p-5">
        <h2 id="today-title" className="text-lead">
          Today
        </h2>
        {error && <p role="alert" className="mt-2">{error}</p>}
        {home && home.checklist.length === 0 && <p className="mt-1 text-fg-muted">Nothing today yet. Once you choose times, each call shows up here with what you said.</p>}
        <ul className="mt-2 divide-y divide-line">
          {home?.checklist.map((x) => {
            const chip = statusChip[x.status] ?? { label: x.status, tone: "neutral" as const };
            return (
              <li key={x.kind} className="flex items-center justify-between gap-3 py-3">
                <span>
                  {kindName[x.kind] ?? x.kind} <span className="text-fg-muted">{x.time}</span>
                </span>
                <Chip tone={chip.tone}>{chip.label}</Chip>
              </li>
            );
          })}
        </ul>
      </section>

      <SundayNote />
    </div>
  );
}
