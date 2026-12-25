import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Chip } from "../components/Chip";
import { ThaliMeter } from "../components/ThaliMeter";

/** "Try the Bahana Meter": a real Sarvam Prism score for any excuse. */
const result = z.union([
  z.object({ gentle: z.literal(false), excuse: z.number(), status: z.enum(["done", "will_do", "not_done", "dodging", "unclear"]) }),
  z.object({ gentle: z.literal(true), helpline: z.object({ name: z.string(), numbers: z.array(z.string()), description: z.string() }) }),
]);
type Result = z.infer<typeof result>;
const errorBody = z.object({ message: z.string() });

const examples = ["Haan haan, kha liya", "Abhi meeting mein hoon, baad mein", "Maggi bhi toh khaana hai na?", "Had dal chawal at 2, promise"];

/** Fixed lines keyed on the real score. Not generated. */
function verdict(excuse: number): string {
  if (excuse >= 0.7) return "Photo bhej.";
  if (excuse >= 0.4) return "Hmm. Thoda shak hai.";
  return "Chalo, maan liya.";
}

const statusLabel = {
  done: "Says eaten",
  will_do: "Promises to eat",
  not_done: "Admits not eaten",
  dodging: "Dodging",
  unclear: "Unclear",
} as const;

export function BahanaTry() {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setError("Type a reply first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/bahana/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reply: trimmed }),
        signal: AbortSignal.timeout(15_000),
      });
      const json: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const e = errorBody.safeParse(json);
        setError(e.success ? e.data.message : "The meter isn't answering right now. Try again in a minute.");
        return;
      }
      setRes(result.parse(json));
    } catch {
      setError("The meter isn't answering right now. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void check(reply);
  };

  const score = res && !res.gentle ? res : null;

  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start">
      <form onSubmit={onSubmit} className="border border-line p-5 sm:p-6" noValidate>
        <p className="text-fg-muted">Mummy asks:</p>
        <p className="mt-1 text-h3 font-light tracking-[-0.01em]">Khaana khaya?</p>
        <label htmlFor="bahana-reply" className="label mt-6 block">
          Your reply
        </label>
        <textarea
          id="bahana-reply"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          maxLength={200}
          rows={3}
          className="mt-2 block w-full resize-none border border-line-strong bg-bg p-3 text-body text-fg placeholder:text-fg-muted focus-visible:border-fg"
          placeholder="Type it the way you'd say it to her"
          aria-describedby="bahana-help"
        />
        <p id="bahana-help" className="mt-2 text-small text-fg-muted">
          Any language. Up to 200 characters. Nothing you type is saved.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Example excuses">
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              className="border border-line px-2.5 py-1.5 text-small text-fg hover:border-fg"
              onClick={() => {
                setReply(ex);
                void check(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>
        <button type="submit" className="btn btn-haldi mt-6 w-full sm:w-auto" disabled={busy} aria-busy={busy}>
          {busy ? "Checking…" : "Check my excuse"}
        </button>
        {error && (
          <p className="mt-3 text-small text-fg" role="alert">
            {error}
          </p>
        )}
      </form>

      <div className="flex flex-col items-center text-center" aria-live="polite">
        {res?.gentle ? (
          <div className="w-full border border-line-strong bg-paper p-6 text-left">
            <p className="text-lead">That doesn't sound like a joke, so the meter is off.</p>
            <p className="mt-3 text-fg-muted">
              If things feel heavy, please talk to someone you trust. {res.helpline.name} is {res.helpline.description.toLowerCase()}.
            </p>
            <p className="mt-4 flex flex-wrap gap-2">
              {res.helpline.numbers.map((n) => (
                <a key={n} href={`tel:${n.replace(/[^0-9]/g, "")}`} className="btn btn-haldi">
                  Call {n}
                </a>
              ))}
            </p>
          </div>
        ) : (
          <>
            <ThaliMeter value={score?.excuse ?? null} size={260} className="max-w-full" />
            {score ? (
              <>
                <p className={`mt-2 text-h3 font-light ${score.excuse >= 0.7 ? "text-mirchi-text" : ""}`}>
                  {Math.round(score.excuse * 100)}% bahana. {verdict(score.excuse)}
                </p>
                <p className="mt-3">
                  <Chip tone={score.status === "dodging" ? "mirchi" : score.status === "done" ? "hara" : "neutral"} dot>
                    {statusLabel[score.status]}
                  </Chip>
                </p>
              </>
            ) : (
              <p className="mt-2 text-fg-muted">Empty thali. Type a reply to see the needle move.</p>
            )}
            <p className="mt-6 max-w-[40ch] text-small text-fg-muted">Just for fun, not a lie detector. Scored by Sarvam Prism.</p>
          </>
        )}
      </div>
    </div>
  );
}
