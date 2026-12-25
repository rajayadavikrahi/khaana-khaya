import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { api } from "../lib/api";

const statusSchema = z.object({
  available: z.boolean(),
  verified: z.boolean(),
  number: z.string().nullable(),
  channel: z.enum(["app", "phone"]),
  pending: z.boolean(),
  calling: z.boolean(),
});
const ok = z.object({ ok: z.literal(true) }).loose();

/** Real phone calls: verify a number with a call that reads out a code, then let reminders ring it. Hidden until the phone line is set up. */
export function PhoneCalls({ initialPhone }: { initialPhone: string }) {
  const [s, setS] = useState<z.infer<typeof statusSchema> | null>(null);
  const [num, setNum] = useState(initialPhone);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api("/api/phone/status", statusSchema);
    if (r.ok) setS(r.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!s?.available) return null;

  const run = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    setMsg(null);
    const r = await api(path, ok, { body, timeoutMs: 45_000 });
    setBusy(false);
    setMsg(r.ok ? done : r.message);
    await load();
  };

  return (
    <section className="mt-12 max-w-lg rounded-2xl border border-line-strong p-5" aria-labelledby="phone-title">
      <h2 id="phone-title" className="text-h3 font-light">
        Real phone calls
      </h2>
      <p className="mt-2 text-fg-muted">Mummy can ring your actual phone number, like a normal call, in her voice.</p>

      {!s.verified ? (
        <div className="mt-4 space-y-3">
          <label className="block">
            <span>Your mobile number</span>
            <input type="tel" inputMode="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="98765 43210" className="mt-1 block min-h-12 w-full rounded-lg border border-line-strong bg-bg px-3" />
          </label>
          <button type="button" className="btn btn-primary" disabled={busy || num.trim().length < 10} onClick={() => void run("/api/phone/verify/start", { phone: num }, "We're calling you now. Listen for the 4-digit code.")}>
            {busy ? "Calling…" : "Call me with a code"}
          </button>
          {s.pending && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span>Code from the call</span>
                <input inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="mt-1 block min-h-12 w-32 rounded-lg border border-line-strong bg-bg px-3 tracking-[0.4em]" />
              </label>
              <button type="button" className="btn btn-line" disabled={busy || code.length !== 4} onClick={() => void run("/api/phone/verify/check", { code }, "Number verified.")}>
                Verify
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <p>
            <span className="font-medium">{s.number}</span> <span className="text-fg-muted">· verified</span>
          </p>
          <fieldset>
            <legend>Reminders ring</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                [
                  ["app", "In the app"],
                  ["phone", "My phone"],
                ] as const
              ).map(([id, label]) => (
                <label key={id} className={`cursor-pointer rounded-lg border px-4 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${s.channel === id ? "border-fg bg-fg text-bg" : "border-line-strong"}`}>
                  <input type="radio" name="channel" className="sr-only" checked={s.channel === id} onChange={() => void run("/api/phone/channel", { channel: id }, id === "phone" ? "Reminders will ring your phone." : "Reminders will ring in the app.")} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={busy || s.calling} onClick={() => void run("/api/phone/call", {}, "Mummy is calling your phone.")}>
              {s.calling ? "Mummy is calling…" : "Ring my phone now"}
            </button>
            <button type="button" className="btn btn-line" disabled={busy} onClick={() => void run("/api/phone/forget", {}, "Number removed. Reminders ring in the app.")}>
              Use a different number
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p role="status" className="mt-3 border-l-4 border-haldi pl-3">
          {msg}
        </p>
      )}
      <p className="mt-4 text-small text-fg-muted">
        Phone calls go through Bolna, our phone line, and cost more than app calls, so they use more of your month. Bolna keeps a recording of phone calls on its side; we never download it. Calls in the app are never recorded.
      </p>
    </section>
  );
}
