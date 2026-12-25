import { motion, useReducedMotion } from "motion/react";
import { useCallback, useState, type FormEvent, type RefObject } from "react";
import { z } from "zod";
import { Phone } from "./Phone";
import { MummyMeter } from "./MummyMeter";

const result = z.union([
  z.object({ gentle: z.literal(false), excuse: z.number(), status: z.enum(["done", "will_do", "not_done", "dodging", "unclear"]) }),
  z.object({ gentle: z.literal(true), helpline: z.object({ name: z.string(), numbers: z.array(z.string()), description: z.string() }) }),
]);
const errorBody = z.object({ message: z.string() });

const examples = ["Haan haan, kha liya", "Abhi meeting mein hoon", "Maggi bhi khaana hai na?", "Dal chawal at 2, promise"];

/** Fixed lines keyed on the real score. Not generated. */
function verdict(v: number): string {
  if (v >= 0.7) return "Photo bhej.";
  if (v >= 0.4) return "Hmm. Thoda shak hai.";
  return "Chalo, maan liya.";
}

/**
 * The product window under the hero: the real ringing phone, and Mummy's face,
 * which follows the live call or an excuse typed here (real Prism score).
 */
export function HeroWindow({ answerRef }: { answerRef: RefObject<HTMLButtonElement | null> }) {
  const reduce = useReducedMotion() ?? false;
  const [value, setValue] = useState<number | null>(null);
  const [source, setSource] = useState<"call" | "typed" | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [gentle, setGentle] = useState<z.infer<typeof result> | null>(null);

  const onMeter = useCallback((v: number | null) => {
    setValue(v);
    setSource("call");
  }, []);

  const check = async (text: string) => {
    const t = text.trim();
    if (t.length < 2) {
      setMsg("Type an excuse first.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/bahana/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reply: t }), signal: AbortSignal.timeout(15_000) });
      const json: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const e = errorBody.safeParse(json);
        setMsg(e.success ? e.data.message : "Mummy isn't answering right now. Try again in a minute.");
        return;
      }
      const res = result.parse(json);
      if (res.gentle) {
        setGentle(res);
        setValue(null);
      } else {
        setGentle(null);
        setValue(res.excuse);
        setSource("typed");
      }
    } catch {
      setMsg("Mummy isn't answering right now. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void check(reply);
  };

  const pct = value === null ? null : Math.round(value * 100);
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 40, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.9, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative mx-auto max-w-5xl rounded-2xl border border-brand-line bg-bg shadow-[0_40px_120px_-40px_rgba(255,102,0,0.35)] overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-brand-line px-4 py-2.5">
        <p className="flex items-center gap-2 font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-fg-muted">
          <span aria-hidden="true" className="size-2 rounded-full bg-hara motion-safe:animate-pulse" />
          Live demo, a real call
        </p>
        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-fg-muted">Sarvam AI</p>
      </div>
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="border-b border-brand-line bg-accent-soft px-4 py-8 md:border-b-0 md:border-r">
          <Phone answerRef={answerRef} onMeter={onMeter} />
        </div>
        <div className="flex flex-col px-5 py-6 sm:px-8">
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-accent-text">Bahana Meter</p>
          <div className="mx-auto mt-2 w-full max-w-[360px]">
            <MummyMeter value={value} label={pct === null ? "Bahana Meter: Mummy is waiting for your answer" : `Bahana Meter at ${pct}% bahana`} />
          </div>
          <p className="min-h-14 text-center text-h3 font-light leading-tight" aria-live="polite">
            {gentle?.gentle ? (
              <span className="text-lead">That doesn't sound like a joke. {gentle.helpline.name}: {gentle.helpline.numbers.join(" or ")}</span>
            ) : pct === null ? (
              <span className="text-fg-muted">Mummy is waiting. Answer the call, or type an excuse.</span>
            ) : (
              <span className={pct >= 70 ? "text-mirchi-text" : ""}>
                {pct}% bahana. {verdict(value ?? 0)}
                <span className="block text-small text-fg-muted">{source === "call" ? "From your answer on the call" : "Scored just now by Sarvam Prism"}</span>
              </span>
            )}
          </p>
          <form onSubmit={onSubmit} className="mt-4" noValidate>
            <label htmlFor="hero-excuse" className="sr-only">
              Your excuse to “Khaana khaya?”
            </label>
            <div className="flex border border-line-strong focus-within:border-accent">
              <input
                id="hero-excuse"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                maxLength={200}
                placeholder="Khaana khaya? Type your excuse…"
                className="min-h-12 min-w-0 flex-1 bg-transparent px-3 outline-none"
              />
              <button type="submit" className="btn btn-primary min-h-12 shrink-0 px-4" disabled={busy} aria-busy={busy}>
                {busy ? "…" : "Score it"}
              </button>
            </div>
          </form>
          <div className="mt-3 flex flex-wrap gap-2" aria-label="Example excuses">
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                className="border border-line px-2.5 py-1 text-small text-fg transition-colors hover:border-accent hover:text-accent-text"
                onClick={() => {
                  setReply(ex);
                  void check(ex);
                }}
              >
                {ex}
              </button>
            ))}
          </div>
          {msg && (
            <p role="status" className="mt-3 text-small">
              {msg}
            </p>
          )}
          <p className="mt-auto pt-5 text-small text-fg-muted">Just for fun, not a lie detector. Nothing you type is saved.</p>
        </div>
      </div>
    </motion.div>
  );
}
