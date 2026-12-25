import { useState } from "react";
import { z } from "zod";
import { api } from "../lib/api";

/**
 * "Did that sound like Mummy?" after a call. Tags nudge her learned style a
 * little (speed, temper, how often her phrases come up), within safe bounds.
 */
const tags = [
  ["too_fast", "Too fast"],
  ["too_slow", "Too slow"],
  ["too_harsh", "Too harsh"],
  ["too_soft", "Too soft"],
  ["not_her_words", "Not her words"],
  ["more_her_words", "More of her words"],
] as const;
type Tag = (typeof tags)[number][0];

export function RateCall({ callId }: { callId: string }) {
  const [good, setGood] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<Tag[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (g: boolean, t: Tag[]) => {
    setBusy(true);
    const r = await api(`/api/calls/${callId}/rating`, z.object({ ok: z.literal(true), changed: z.array(z.string()) }), { body: { good: g, tags: t } });
    setBusy(false);
    setDone(r.ok ? (r.data.changed.length ? `Thanks. Next calls: ${r.data.changed.join(", ")}.` : "Thanks, noted.") : r.message);
  };

  if (done)
    return (
      <p role="status" className="mt-6 text-[#c9cdd2]">
        {done}
      </p>
    );
  return (
    <div className="mt-6 w-full border border-[#3d4148] p-4 text-left">
      <p id="rate-q">Did that sound like Mummy?</p>
      <div className="mt-3 flex gap-2" role="group" aria-labelledby="rate-q">
        <button
          type="button"
          className={`min-h-11 flex-1 border px-3 ${good === true ? "border-[#f2f3f5] bg-[#f2f3f5] text-ink" : "border-[#3d4148]"}`}
          aria-pressed={good === true}
          disabled={busy}
          onClick={() => {
            setGood(true);
            void send(true, []);
          }}
        >
          Yes, just like her
        </button>
        <button
          type="button"
          className={`min-h-11 flex-1 border px-3 ${good === false ? "border-[#f2f3f5] bg-[#f2f3f5] text-ink" : "border-[#3d4148]"}`}
          aria-pressed={good === false}
          disabled={busy}
          onClick={() => setGood(false)}
        >
          Not quite
        </button>
      </div>
      {good === false && (
        <>
          <p className="mt-4 text-small text-[#c9cdd2]">What was off? Tap any.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {tags.map(([id, label]) => {
              const on = picked.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(on ? picked.filter((x) => x !== id) : [...picked, id])}
                  className={`min-h-10 border px-3 text-small ${on ? "border-[#f5b400] bg-[#f5b400] text-ink" : "border-[#3d4148]"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn btn-primary mt-4 w-full" disabled={busy} onClick={() => void send(false, picked)}>
            {busy ? "Saving…" : "Send"}
          </button>
        </>
      )}
    </div>
  );
}
