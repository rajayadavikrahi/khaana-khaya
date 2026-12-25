import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { Chip } from "../components/Chip";
import { api } from "../lib/api";
import { useApp } from "./AppShell";

const homeSchema = z.object({
  nextCall: z.object({ kind: z.string(), at: z.string() }).nullable(),
  checklist: z.array(z.object({ kind: z.string(), time: z.string(), status: z.string() })),
  streak: z.number(),
  callsToday: z.number(),
  dodges: z.number(),
  mummyAlerted: z.boolean(),
  mummyPhone: z.string().nullable(),
});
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
    <section aria-labelledby="sunday-title" className="mt-8 border border-line p-5">
      <h2 id="sunday-title" className="text-h3 font-light">
        Sunday note for Mummy
      </h2>
      <p className="mt-1 text-fg-muted">A 30-second update on what went well this week. Made from your call results only, never your words. You approve it before it goes.</p>
      {data.note ? (
        <>
          <label htmlFor="sunday-text" className="sr-only">
            Note text
          </label>
          <textarea id="sunday-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={800} rows={5} className="mt-4 block w-full border border-line-strong bg-bg p-3" />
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
  useEffect(() => {
    void api("/api/account/home", homeSchema).then((r) => (r.ok ? setHome(r.data) : setError(r.message)));
  }, []);
  const first = me.profile?.firstName ?? me.user.name.split(" ")[0];
  const m = me.mummy;

  return (
    <div>
      <p className="label">Home</p>
      <h1 className="mt-3 text-h2 font-light leading-tight tracking-[-0.03em]">Hi {first}.</h1>

      <div className="mt-8 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <p className="text-fg-muted">Next call</p>
          <p className="mt-1 text-lead" aria-live="polite">
            {home === null
              ? "…"
              : home.nextCall
                ? `${kindName[home.nextCall.kind] ?? home.nextCall.kind}, ${new Date(home.nextCall.at).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}`
                : "No reminders yet."}
          </p>
          {home && !home.nextCall && (
            <Link to="/app/reminders" className="mt-1 inline-block underline underline-offset-4">
              Choose when Mummy calls
            </Link>
          )}
        </div>
        <Link to="/app/call?mode=now" className="btn btn-primary min-h-14 px-6 text-lead">
          Call me now
        </Link>
      </div>

      {home && home.dodges >= 3 && (
        <section className="mt-8 border-2 border-mirchi p-5" aria-label="Dodges today">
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

      <div className="mt-8 grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="today-title" className="border border-line p-5">
          <h2 id="today-title" className="text-h3 font-light">
            Today
          </h2>
          {error && <p role="alert" className="mt-2">{error}</p>}
          {home && home.checklist.length === 0 && <p className="mt-2 text-fg-muted">Nothing scheduled today. Turn on reminders to get a checklist.</p>}
          <ul className="mt-3 divide-y divide-line">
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
        <section aria-labelledby="streak-title" className="border border-line p-5">
          <h2 id="streak-title" className="text-h3 font-light">
            Streak
          </h2>
          <p className="mt-2 text-display leading-none font-extralight tracking-[-0.05em]" aria-describedby="streak-help">
            {home?.streak ?? "–"}
          </p>
          <p id="streak-help" className="mt-2 text-small text-fg-muted">
            Days in a row with at least one honest “eaten”.
          </p>
        </section>
      </div>

      {(!m || m.voiceKind === "none") && (
        <section className="mt-8 border border-line p-5">
          <h2 className="text-h3 font-light">Mummy isn't set up yet.</h2>
          <p className="mt-2 text-fg-muted">Send her the private link, or use the stock AI voice. Calls use the stock voice until then.</p>
          <Link to="/app/mummy" className="btn btn-primary mt-4">
            Set up Mummy
          </Link>
        </section>
      )}

      <SundayNote />
    </div>
  );
}
