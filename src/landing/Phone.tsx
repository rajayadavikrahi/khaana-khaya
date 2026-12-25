import { useEffect, useState, type RefObject } from "react";
import { Connecting, EndedCall, HangUpIcon, LiveCall, PhoneFrame, PhoneIcon, RoundButton } from "../call/CallUI";
import { SampleCall } from "../call/SampleCall";
import { useCall } from "../call/useCall";
import { BrandMark } from "../components/BrandMark";

/**
 * The hero phone. It rings; "Answer" starts a real 60-second demo call with a
 * stock AI voice, no login. Everything shown inside comes from the live call.
 */
type Lang = "hi" | "en";

export function Phone({ answerRef, onMeter }: { answerRef?: RefObject<HTMLButtonElement | null>; onMeter?: (excuse: number | null) => void }) {
  const [lang, setLang] = useState<Lang>("hi");
  const { state, answer, hangup, toggleMute, reset, sendPhoto } = useCall({ kind: "demo", lang });
  const excuse = state.meter?.excuse ?? null;
  useEffect(() => {
    if (excuse !== null) onMeter?.(excuse);
  }, [excuse, onMeter]);
  const [declined, setDeclined] = useState(false);
  const ringing = state.phase === "idle" && !declined;

  // A real phone stops ringing. After 40 s it becomes a missed call.
  useEffect(() => {
    if (!ringing) return;
    const t = setTimeout(() => setDeclined(true), 40_000);
    return () => clearTimeout(t);
  }, [ringing]);

  return (
    <PhoneFrame ringing={ringing}>
      {state.phase === "idle" &&
        (declined ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">Missed call</p>
            <p className="mt-3 text-[1.75rem] font-light">Mummy (AI)</p>
            <p className="mt-2 max-w-[22ch] text-[#c9cdd2]">She will call again. She always does.</p>
            <button type="button" onClick={() => setDeclined(false)} className="btn btn-primary mt-8">
              Call her back
            </button>
          </div>
        ) : (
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
                      lang === id ? "bg-[#f2f3f5] text-ink" : "text-[#c9cdd2]"
                    }`}
                  >
                    <input type="radio" name="call-lang" value={id} checked={lang === id} onChange={() => setLang(id)} className="sr-only" />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-auto grid w-full grid-cols-2 gap-6 pt-10">
              <RoundButton label="Decline" tone="steel" icon={<HangUpIcon />} onClick={() => setDeclined(true)} ariaLabel="Decline the demo call" />
              <RoundButton
                label="Answer"
                tone="haldi"
                icon={<PhoneIcon />}
                onClick={() => void answer()}
                buttonRef={answerRef}
                ariaLabel="Answer the demo call. Uses your microphone for up to 60 seconds."
              />
            </div>
          </div>
        ))}
      {(state.phase === "connecting" || state.phase === "ringing") && <Connecting />}
      {state.phase === "live" && <LiveCall state={state} onHangup={hangup} onMute={toggleMute} onPhoto={sendPhoto} />}
      {state.phase === "ended" && state.endCode === "credit_cap" && <SampleCall text={state.endText ?? ""} />}
      {state.phase === "ended" && state.endCode !== "credit_cap" && <EndedCall state={state} onAgain={reset} />}
    </PhoneFrame>
  );
}
