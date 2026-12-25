import { useEffect, useState } from "react";
import { z } from "zod";
import { api } from "../lib/api";

const summarySchema = z.object({
  day: z.string(),
  credits: z.object({ cap: z.number(), spentRedis: z.number(), ledger: z.array(z.object({ kind: z.string(), inr: z.number(), count: z.number() })) }),
  calls: z.object({ today: z.number(), todayByMode: z.record(z.string(), z.number()), voiceFailuresToday: z.number(), errorsEndedToday: z.number() }),
  replyMs: z.object({ todayMedian: z.number().nullable(), todayP90: z.number().nullable(), weekMedian: z.number().nullable(), weekP90: z.number().nullable(), replies: z.number() }),
  users: z.number(),
  dodgeAlertsToday: z.number(),
  errors: z.array(z.object({ at: z.string(), kind: z.string(), message: z.string() })),
});

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border border-line p-4">
      <p className="label">{label}</p>
      <p className="mt-2 text-h3 font-light tabular-nums">{value}</p>
      {note && <p className="mt-1 text-small text-fg-muted">{note}</p>}
    </div>
  );
}

const ms = (v: number | null) => (v === null ? "–" : `${(v / 1000).toFixed(2)} s`);

/** Private: today's credits, errors and reply times. Only emails in ADMIN_EMAILS can open it. */
export function AdminPage() {
  const [data, setData] = useState<z.infer<typeof summarySchema> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api("/api/admin/summary", summarySchema).then((r) => (r.ok ? setData(r.data) : setError(r.status === 404 ? "This page is private." : r.message)));
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading…</p>;
  const spent = data.credits.ledger.reduce((s, k) => s + k.inr, 0);
  return (
    <div>
      <p className="label">Admin · {data.day}</p>
      <h1 className="mt-3 text-h2 font-light leading-tight tracking-[-0.03em]">Today.</h1>
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Credits today" value={`₹${spent.toFixed(2)}`} note={`cap ₹${data.credits.cap}, guard ₹${data.credits.spentRedis.toFixed(2)}`} />
        <Stat label="Calls today" value={String(data.calls.today)} note={Object.entries(data.calls.todayByMode).map(([k, v]) => `${k} ${v}`).join(", ")} />
        <Stat label="Reply median" value={ms(data.replyMs.todayMedian)} note={`p90 ${ms(data.replyMs.todayP90)}, ${data.replyMs.replies} replies`} />
        <Stat label="7-day median" value={ms(data.replyMs.weekMedian)} note={`p90 ${ms(data.replyMs.weekP90)}`} />
        <Stat label="Voice failures" value={String(data.calls.voiceFailuresToday)} />
        <Stat label="Calls ended by errors" value={String(data.calls.errorsEndedToday)} />
        <Stat label="Users" value={String(data.users)} />
        <Stat label="Dodge alerts today" value={String(data.dodgeAlertsToday)} />
      </div>
      <section className="mt-10" aria-labelledby="ledger-title">
        <h2 id="ledger-title" className="text-h3 font-light">
          Ledger by kind
        </h2>
        {data.credits.ledger.length === 0 ? (
          <p className="mt-2 text-fg-muted">Nothing spent today.</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                <th className="py-2 font-normal text-fg-muted">Kind</th>
                <th className="py-2 font-normal text-fg-muted">Count</th>
                <th className="py-2 text-right font-normal text-fg-muted">₹</th>
              </tr>
            </thead>
            <tbody>
              {data.credits.ledger.map((k) => (
                <tr key={k.kind} className="border-b border-line">
                  <td className="py-2">{k.kind}</td>
                  <td className="py-2 tabular-nums">{k.count}</td>
                  <td className="py-2 text-right tabular-nums">{k.inr.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="mt-10" aria-labelledby="errors-title">
        <h2 id="errors-title" className="text-h3 font-light">
          Recent errors
        </h2>
        {data.errors.length === 0 ? (
          <p className="mt-2 text-fg-muted">No errors recorded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {data.errors.map((e) => (
              <li key={`${e.at}-${e.kind}`} className="py-2 text-small">
                <span className="font-mono text-fg-muted">{new Date(e.at).toLocaleTimeString()}</span> <span className="font-medium">{e.kind}</span> {e.message}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
