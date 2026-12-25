import { useEffect, useRef, useState, type RefObject } from "react";
import { useCall, type CallState, type Meter } from "../call/useCall";
import { BrandMark } from "../components/BrandMark";
import { ThaliMeter } from "../components/ThaliMeter";

/**
 * The hero phone. It rings; "Answer" starts a real 60-second demo call with a
 * stock AI voice, no login. Everything shown inside comes from the live call.
 */
type Lang = "hi" | "en";

function mmss(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const statusText: Record<Meter["status"], { label: string; tone: "hara" | "mirchi" | "neutral" }> = {
  done: { label: "Says eaten", tone: "hara" },
  will_do: { label: "Will eat, apparently", tone: "neutral" },
  not_done: { label: "Not eaten", tone: "neutral" },
  dodging: { label: "Dodging", tone: "mirchi" },
  unclear: { label: "Unclear", tone: "neutral" },
};

const liveText = { mummy: "Mummy is speaking", listening: "Listening to you", thinking: "Thinking…" } as const;

export function Phone({ answerRef }: { answerRef?: RefObject<HTMLButtonElement | null> }) {
  const { state, answer, hangup, toggleMute, reset } = useCall();
  const [lang, setLang] = useState<Lang>("hi");
  const [declined, setDeclined] = useState(false);
  const ringing = state.phase === "idle" && !declined;

  // A real phone stops ringing. After 40 s it becomes a missed call.
  useEffect(() => {
    if (!ringing) return;
    const t = setTimeout(() => setDeclined(true), 40_000);
    return () => clearTimeout(t);
  }, [ringing]);

  return (
    <div className="relative mx-auto w-full max-w-[320px]">
      {/* Ring pulses behind the phone (decorative) */}
      {ringing && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-24 mx-auto size-56">
          <span className="absolute inset-0 rounded-full border border-haldi/60 motion-safe:animate-[ring-pulse_1.8s_ease-out_infinite]" />
          <span className="absolute inset-0 rounded-full border border-haldi/40 motion-safe:animate-[ring-pulse_1.8s_ease-out_0.6s_infinite]" />
        </div>
      )}
      <div
        className={`relative rounded-[46px] border border-[#2b2e33] bg-[#0b0c0d] p-2.5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] ${
          ringing ? "motion-safe:animate-[ring-shake_2.4s_ease-in-out_infinite]" : ""
        }`}
      >
        <div className="relative flex min-h-[560px] flex-col overflow-hidden rounded-[38px] bg-[#16181b] px-5 pb-6 pt-10 text-[#f2f3f5]">
          <div aria-hidden="true" className="absolute left-1/2 top-3 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />
          {state.phase === "idle" &&
            (declined ? (
              <Missed onCallBack={() => setDeclined(false)} />
            ) : (
              <Ringing
                lang={lang}
                setLang={setLang}
                onAnswer={() => void answer(lang)}
                onDecline={() => setDeclined(true)}
                answerRef={answerRef}
              />
            ))}
          {state.phase === "connecting" && <Connecting />}
          {state.phase === "live" && <Live state={state} onHangup={hangup} onMute={toggleMute} />}
          {state.phase === "ended" && <Ended state={state} onAgain={reset} />}
        </div>
      </div>
    </div>
  );
}

function Ringing(props: {
  lang: Lang;
  setLang: (l: Lang) => void;
  onAnswer: () => void;
  onDecline: () => void;
  answerRef?: RefObject<HTMLButtonElement | null> | undefined;
}) {
  return (
    <div className="flex flex-1 flex-col items-center text-center">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">Incoming call</p>
      <div className="mt-8 rounded-full bg-[#e6e8eb] p-3">
        <BrandMark size={72} />
      </div>
      <p className="mt-5 text-[2rem] font-light leading-tight tracking-[-0.02em]">Mummy (AI)</p>
      <p className="mt-1 text-[0.9375rem] text-[#a8adb5]">Demo call with a stock AI voice</p>

      <fieldset className="mt-7">
        <legend className="sr-only">Language for the call</legend>
        <div className="flex border border-[#3d4148]">
          {(
            [
              ["hi", "हिन्दी"],
              ["en", "English"],
            ] as const
          ).map(([id, name]) => (
            <label
              key={id}
              className={`cursor-pointer px-4 py-2 text-[0.9375rem] has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-haldi ${
                props.lang === id ? "bg-[#f2f3f5] text-ink" : "text-[#c9cdd2]"
              }`}
            >
              <input type="radio" name="call-lang" value={id} checked={props.lang === id} onChange={() => props.setLang(id)} className="sr-only" />
              {name}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-auto grid w-full grid-cols-2 gap-6 pt-10">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={props.onDecline}
            className="flex size-16 items-center justify-center rounded-full bg-[#e6e8eb] text-ink hover:bg-white"
            aria-label="Decline the demo call"
          >
            <HangUpIcon />
          </button>
          <span aria-hidden="true" className="text-sm text-[#c9cdd2]">Decline</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button
            ref={props.answerRef}
            type="button"
            onClick={props.onAnswer}
            className="flex size-16 items-center justify-center rounded-full bg-haldi text-ink hover:bg-[#ffc21a]"
            aria-label="Answer the demo call. Uses your microphone for up to 60 seconds."
          >
            <PhoneIcon />
          </button>
          <span aria-hidden="true" className="text-sm text-[#c9cdd2]">Answer</span>
        </div>
      </div>
    </div>
  );
}

function Missed({ onCallBack }: { onCallBack: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">Missed call</p>
      <p className="mt-3 text-[1.75rem] font-light">Mummy (AI)</p>
      <p className="mt-2 max-w-[22ch] text-[#c9cdd2]">She will call again. She always does.</p>
      <button type="button" onClick={onCallBack} className="btn btn-haldi mt-8">
        Call her back
      </button>
    </div>
  );
}

function Connecting() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
      <div className="rounded-full bg-[#e6e8eb] p-3">
        <BrandMark size={56} />
      </div>
      <p className="mt-5 text-xl font-light">Connecting…</p>
      <p className="mt-2 max-w-[24ch] text-sm text-[#a8adb5]">If your browser asks, allow the microphone so Mummy can hear you.</p>
    </div>
  );
}

function Live({ state, onHangup, onMute }: { state: CallState; onHangup: () => void; onMute: () => void }) {
  const captionsEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    captionsEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [state.captions]);
  const meter = state.meter;
  const status = meter ? statusText[meter.status] : null;
  const left = Math.max(0, state.maxSeconds - state.elapsed);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between">
        <span className="font-mono text-sm tabular-nums" aria-label={`${left} seconds left`}>
          {mmss(state.elapsed)} <span className="text-[#7d838c]">/ {mmss(state.maxSeconds)}</span>
        </span>
        <span className="flex items-center gap-1.5 border border-[#3d4148] px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-[#c9cdd2]">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${state.live === "listening" ? "bg-haldi" : "bg-[#7d838c]"}`} />
          {state.muted && state.live === "listening" ? "Muted" : liveText[state.live]}
        </span>
      </div>
      <p className="mt-3 text-center text-lg font-light">Mummy (AI)</p>

      {state.gentle ? (
        <div className="mt-4 border border-[#3d4148] bg-[#1f2124] p-4 text-left" role="note">
          <p className="text-[0.9375rem]">Talking to someone can help. {state.gentle.name} is free support from the Government of India.</p>
          <p className="mt-3 flex flex-wrap gap-2">
            {state.gentle.numbers.map((n) => (
              <a key={n} href={`tel:${n.replace(/[^0-9]/g, "")}`} className="btn btn-haldi min-h-11 px-3 text-base">
                Call {n}
              </a>
            ))}
          </p>
        </div>
      ) : (
        <div className="mt-2 flex flex-col items-center">
          <ThaliMeter value={meter?.excuse ?? null} size={150} />
          <p className="-mt-1 h-6 text-sm" aria-live="polite">
            {status ? (
              <span className={status.tone === "mirchi" ? "text-[#ff7a6e]" : status.tone === "hara" ? "text-[#4cc98a]" : "text-[#c9cdd2]"}>
                {status.label}
              </span>
            ) : (
              <span className="text-[#7d838c]">Bahana Meter, just for fun</span>
            )}
          </p>
        </div>
      )}

      {state.notice && <p className="mt-2 border-l-2 border-haldi pl-2 text-sm text-[#e6e8eb]">{state.notice}</p>}

      <div className="mt-3 max-h-40 min-h-28 flex-1 overflow-y-auto pr-1" aria-live="polite" aria-label="Live captions">
        {state.captions.map((c) => (
          <p key={c.id} className={`mb-2 text-[0.9375rem] leading-snug ${c.who === "mummy" ? "text-[#f2f3f5]" : "text-[#a8adb5]"}`}>
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-[#7d838c]">{c.who === "mummy" ? "Mummy" : "You"} </span>
            <span className={c.final ? "" : "opacity-70"}>{c.text}</span>
          </p>
        ))}
        <div ref={captionsEnd} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-6">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onMute}
            aria-pressed={state.muted}
            className={`flex size-14 items-center justify-center rounded-full border ${state.muted ? "border-white bg-white text-ink" : "border-[#3d4148] text-white"}`}
            aria-label={state.muted ? "Unmute microphone" : "Mute microphone"}
          >
            <MicIcon off={state.muted} />
          </button>
          <span aria-hidden="true" className="text-xs text-[#c9cdd2]">{state.muted ? "Unmute" : "Mute"}</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onHangup}
            className="flex size-14 items-center justify-center rounded-full bg-[#e6e8eb] text-ink hover:bg-white"
            aria-label="Hang up"
          >
            <HangUpIcon />
          </button>
          <span aria-hidden="true" className="text-xs text-[#c9cdd2]">Hang up</span>
        </div>
      </div>
    </div>
  );
}

function Ended({ state, onAgain }: { state: CallState; onAgain: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">
        {state.elapsed > 0 ? `Call ended, ${mmss(state.elapsed)}` : "Call didn't start"}
      </p>
      <p className="mt-4 max-w-[26ch] text-lg font-light leading-snug">{state.endText}</p>
      {state.meter && !state.gentle && (
        <div className="mt-4">
          <ThaliMeter value={state.meter.excuse} size={120} />
        </div>
      )}
      <button type="button" onClick={onAgain} className="btn btn-haldi mt-8">
        {state.endedOk ? "Back to the start" : "Try again"}
      </button>
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        fill="currentColor"
        d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z"
      />
    </svg>
  );
}

function HangUpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 9c-1.6 0-3.2.3-4.6.7v3.1c0 .4-.2.7-.6.9-1 .5-1.9 1.1-2.6 1.8-.2.2-.4.3-.7.3s-.5-.1-.7-.3L.3 13c-.2-.2-.3-.4-.3-.7s.1-.5.3-.7C3.3 8.8 7.5 7 12 7s8.7 1.8 11.7 4.6c.2.2.3.4.3.7s-.1.5-.3.7l-2.5 2.5c-.2.2-.4.3-.7.3s-.5-.1-.7-.3c-.8-.7-1.7-1.3-2.6-1.8-.3-.2-.6-.5-.6-.9V9.7C15.2 9.3 13.6 9 12 9Z"
      />
    </svg>
  );
}

function MicIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z" />
      {off && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}
