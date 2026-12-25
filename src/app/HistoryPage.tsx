import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { limits } from "../../config/limits";
import { Chip } from "../components/Chip";
import { api } from "../lib/api";

const listSchema = z.object({
  calls: z.array(
    z.object({
      id: z.string(),
      mode: z.string(),
      reminderKind: z.string().nullable(),
      startedAt: z.string(),
      durationSeconds: z.number().nullable(),
      endReason: z.string().nullable(),
      result: z.string().nullable(),
      dodged: z.boolean(),
      gentle: z.boolean(),
      costInr: z.number(),
      medianLatencyMs: z.number().nullable(),
      hasTranscript: z.boolean(),
      channel: z.string().optional(),
    }),
  ),
});
const detailSchema = z.object({ transcript: z.array(z.object({ who: z.enum(["you", "mummy"]), text: z.string() })), transcriptDeleteAfter: z.string().nullable() });

const resultChip = (r: string | null, dodged: boolean, end: string | null) => {
  if (end === "no_answer") return { label: "Missed", tone: "neutral" as const };
  if (dodged) return { label: "Dodged", tone: "mirchi" as const };
  if (r === "done") return { label: "Eaten", tone: "hara" as const };
  if (r === "gentle") return { label: "Checked in", tone: "neutral" as const };
  return { label: r ? r.replace("_", " ") : "No answer recorded", tone: "neutral" as const };
};

export function HistoryPage() {
  const [calls, setCalls] = useState<z.infer<typeof listSchema>["calls"] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, z.infer<typeof detailSchema>>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api("/api/calls", listSchema);
    if (r.ok) setCalls(r.data.calls);
    else setMsg(r.message);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (id: string) => {
    if (open === id) {
      setOpen(null);
      return;
    }
    setOpen(id);
    if (!detail[id]) {
      const r = await api(`/api/calls/${id}`, detailSchema);
      if (r.ok) setDetail((d) => ({ ...d, [id]: r.data }));
    }
  };

  const remove = async (id: string) => {
    const r = await api(`/api/calls/${id}`, z.object({ ok: z.literal(true) }), { method: "DELETE" });
    setMsg(r.ok ? "Call deleted." : r.message);
    if (r.ok) await load();
  };

  return (
    <div>
      <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">Every call, and what you said.</h1>
      <p className="mt-3 max-w-[56ch] text-fg-muted">
        Call audio is never stored. Transcripts are encrypted, only you can see them, and they're deleted after {limits.retention.transcriptDays} days.
      </p>
      {calls?.length === 0 && <p className="mt-8 rounded-2xl border border-line p-5 text-fg-muted">No calls yet. Tap “Call me now” on Home to have your first one.</p>}
      <ul className="mt-8 border-t border-line">
        {calls?.map((c) => {
          const chip = resultChip(c.result, c.dodged, c.endReason);
          return (
            <li key={c.id} className="border-b border-line py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p>
                    {new Date(c.startedAt).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    <span className="text-fg-muted"> · {c.reminderKind ?? (c.mode === "now" ? "You called" : c.mode)}{c.channel === "phone" ? " · phone" : ""}</span>
                  </p>
                  <p className="text-small text-fg-muted">
                    {c.durationSeconds ? `${Math.round(c.durationSeconds)} s` : "–"} · ₹{c.costInr.toFixed(2)}
                    {c.medianLatencyMs ? ` · replies in ${(c.medianLatencyMs / 1000).toFixed(1)} s` : ""}
                  </p>
                </div>
                <Chip tone={chip.tone}>{chip.label}</Chip>
              </div>
              <div className="mt-2 flex gap-4 text-small">
                {c.hasTranscript && (
                  <button type="button" className="underline underline-offset-4" aria-expanded={open === c.id} onClick={() => void toggle(c.id)}>
                    {open === c.id ? "Hide transcript" : "Show transcript"}
                  </button>
                )}
                <button type="button" className="underline underline-offset-4" onClick={() => void remove(c.id)}>
                  Delete
                </button>
              </div>
              {open === c.id && detail[c.id] && (
                <div className="mt-3 border-l-2 border-line-strong pl-3">
                  {detail[c.id]?.transcript.map((t, i) => (
                    <p key={`${c.id}-${i}`} className={t.who === "you" ? "text-fg-muted" : ""}>
                      <span className="label">{t.who === "you" ? "You" : "Mummy"} </span>
                      {t.text}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {msg && (
        <p role="status" className="mt-4">
          {msg}
        </p>
      )}
    </div>
  );
}
