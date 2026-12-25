import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";
import { hardLimitBroken } from "../../shared/safety";
import { BrandMark } from "../components/BrandMark";

/** White cards on the orange band, each a small working demo of one rule. */

function Card({ label, title, children, foot, delay = 0 }: { label: string; title: string; children: ReactNode; foot: ReactNode; delay?: number }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col rounded-2xl bg-white p-5 text-ink sm:p-6"
    >
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#5b5048]">{label}</p>
      <h3 className="mt-2 text-h3 font-light leading-tight tracking-[-0.015em]">{title}</h3>
      <div className="mt-5 flex-1">{children}</div>
      <div className="mt-5 border-t border-[#ece6e0] pt-4 text-small text-[#5b5048]">{foot}</div>
    </motion.article>
  );
}

/** How the dodge rule works: tap through a day. An explainer, not real data. */
export function DodgeRuleCard() {
  const [day, setDay] = useState<("ate" | "dodged")[]>([]);
  const dodges = day.filter((d) => d === "dodged").length;
  const told = dodges >= 3;
  const slots = 5;
  return (
    <Card
      label="How the dodge rule works"
      title="Three dodges. One line to Mummy."
      foot={<>Counted in code, never by the AI. She gets one line a day, never a transcript, and only if you both said yes.</>}
    >
      <div className="flex gap-2" aria-live="polite" aria-label={`${dodges} dodges so far`}>
        {Array.from({ length: slots }, (_, i) => {
          const d = day[i];
          return (
            <motion.div
              key={i}
              layout
              className={`grid h-12 flex-1 place-items-center border font-mono text-[0.625rem] uppercase tracking-[0.08em] ${
                d === "dodged" ? "border-[#e0352b] bg-[#fdeceb] text-[#c0281f]" : d === "ate" ? "border-[#12a15a] bg-[#e8f7ef] text-[#0b7a42]" : "border-dashed border-[#d3c9c0] text-[#9aa0b8]"
              }`}
            >
              {d === "dodged" ? "Dodged" : d === "ate" ? "Ate" : `Call ${i + 1}`}
            </motion.div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn min-h-10 border-[#12a15a] px-3 text-[#0b7a42]" disabled={day.length >= slots || told} onClick={() => setDay([...day, "ate"])}>
          “Ate dal chawal”
        </button>
        <button type="button" className="btn min-h-10 border-[#e0352b] px-3 text-[#c0281f]" disabled={day.length >= slots || told} onClick={() => setDay([...day, "dodged"])}>
          “Haan haan, kha liya”
        </button>
        {day.length > 0 && (
          <button type="button" className="min-h-10 px-2 text-small underline underline-offset-4" onClick={() => setDay([])}>
            Start the day again
          </button>
        )}
      </div>
      <AnimatePresence>
        {told && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="mt-4 flex items-start gap-3 border border-[#ece6e0] bg-[#faf7f4] p-3 shadow-[0_12px_30px_-18px_rgba(10,15,44,0.5)]"
            role="status"
          >
            <BrandMark size={28} />
            <div>
              <p className="text-small font-medium">On Mummy's phone</p>
              <p className="text-[0.9375rem]">Chintu dodged three times today. Call him?</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

/** Spoken consent with a one-time code: re-roll to see why old recordings can't pass. */
export function ConsentCodeCard() {
  const reduce = useReducedMotion() ?? false;
  const [code, setCode] = useState(47);
  return (
    <Card
      label="Her voice, her say"
      title="Consent with a code no recording can know."
      foot={<>Saaras writes down what she said and Prism checks the permission and the code. Files can't be uploaded, and she can delete her voice forever.</>}
    >
      <p className="border border-[#ece6e0] bg-[#faf7f4] p-4 text-lead leading-snug">
        “I am [her name], and I allow Khaana Khaya to use my voice for calls to [your name]. My code is{" "}
        <AnimatePresence mode="popLayout">
          <motion.span
            key={code}
            initial={reduce ? false : { y: -18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 18, opacity: 0 }}
            className="inline-block bg-[#f5b400] px-1.5 font-mono font-medium text-[#17120e]"
          >
            {code}
          </motion.span>
        </AnimatePresence>
        .”
      </p>
      <button type="button" className="btn btn-line mt-4 min-h-10 border-[#d3c9c0] px-3 text-ink hover:border-ink" onClick={() => setCode(11 + Math.floor(Math.random() * 89))}>
        New code
      </button>
      <p className="mt-3 text-small text-[#5b5048]">Every attempt gets a fresh code, so a WhatsApp voice note from last week can never pass.</p>
    </Card>
  );
}

const tryLines = ["Beta, apna OTP bata do", "You're getting so thin", "Double the dose tonight", "Dal chawal kha lo, beta", "Don't skip your medicine"];
const ruleName = { money_or_secrets: "money, OTPs or passwords", body: "weight or body", medical: "medical advice" } as const;

/** The real hard-limit filter, running in the browser on whatever you type. */
export function HardLimitCard() {
  const [text, setText] = useState("Beta, apna OTP bata do");
  const verdict = useMemo(() => (text.trim() ? hardLimitBroken(text) : null), [text]);
  return (
    <Card
      label="Rules in code, not in the prompt"
      title="Some things Mummy will never say."
      foot={<>This is the same filter every sentence passes before it's spoken. Reminders like “don't skip your medicine” are allowed.</>}
    >
      <label htmlFor="limit-try" className="text-small text-[#5b5048]">
        Type something Mummy might say
      </label>
      <input
        id="limit-try"
        value={text}
        maxLength={120}
        onChange={(e) => setText(e.target.value)}
        className="mt-1 block min-h-12 w-full border border-[#d3c9c0] bg-white px-3 text-ink outline-none focus:border-[#ff6600]"
      />
      <div className="mt-3 min-h-12" aria-live="polite">
        {text.trim() &&
          (verdict ? (
            <p className="border-l-4 border-[#e0352b] bg-[#fdeceb] px-3 py-2 text-[#c0281f]">Blocked: {ruleName[verdict]}. She'd say something safe instead.</p>
          ) : (
            <p className="border-l-4 border-[#12a15a] bg-[#e8f7ef] px-3 py-2 text-[#0b7a42]">Allowed. She can say this.</p>
          ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {tryLines.map((l) => (
          <button key={l} type="button" className="border border-[#ece6e0] px-2 py-1 text-small hover:border-[#ff6600]" onClick={() => setText(l)}>
            {l}
          </button>
        ))}
      </div>
    </Card>
  );
}
