import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThaliMeter } from "../components/ThaliMeter";
import { CameraCapture } from "./CameraCapture";
import type { CallState, Meter } from "./useCall";

/** Shared pieces of the call screen, used by the landing demo and real calls. */

export function mmss(s: number): string {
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

export function PhoneFrame({ ringing, children, full = false }: { ringing: boolean; children: ReactNode; full?: boolean }) {
  return (
    <div className={`relative mx-auto w-full ${full ? "max-w-[420px]" : "max-w-[320px]"}`}>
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
        <div className={`relative flex ${full ? "min-h-[calc(100dvh-7rem)] sm:min-h-[640px]" : "min-h-[560px]"} flex-col overflow-hidden rounded-[38px] bg-[#16181b] px-5 pb-6 pt-10 text-[#f2f3f5]`}>
          <div aria-hidden="true" className="absolute left-1/2 top-3 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />
          {children}
        </div>
      </div>
    </div>
  );
}

export function RoundButton(props: { label: string; onClick: () => void; tone: "haldi" | "steel"; icon: ReactNode; buttonRef?: RefObject<HTMLButtonElement | null> | undefined; ariaLabel?: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        ref={props.buttonRef}
        type="button"
        onClick={props.onClick}
        className={`flex size-16 items-center justify-center rounded-full ${props.tone === "haldi" ? "bg-haldi text-ink hover:bg-[#ffc21a]" : "bg-[#e6e8eb] text-ink hover:bg-white"}`}
        aria-label={props.ariaLabel ?? props.label}
      >
        {props.icon}
      </button>
      <span aria-hidden="true" className="text-sm text-[#c9cdd2]">
        {props.label}
      </span>
    </div>
  );
}

export function Connecting({ text = "Connecting…" }: { text?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
      <div className="rounded-full bg-[#e6e8eb] p-3">
        <BrandMark size={56} />
      </div>
      <p className="mt-5 text-xl font-light">{text}</p>
      <p className="mt-2 max-w-[24ch] text-sm text-[#a8adb5]">If your browser asks, allow the microphone so Mummy can hear you.</p>
    </div>
  );
}

export function LiveCall({ state, onHangup, onMute, onPhoto }: { state: CallState; onHangup: () => void; onMute: () => void; onPhoto: (dataUrl: string) => void }) {
  const captionsEnd = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState(false);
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
      <p className="mt-3 text-center text-lg font-light">
        Mummy (AI){state.voice === "stock" ? <span className="ml-2 text-sm text-[#a8adb5]">AI voice</span> : null}
      </p>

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
            {state.photoResult ? (
              <span className={state.photoResult.isFood ? "text-[#4cc98a]" : "text-[#ff7a6e]"}>
                {state.photoResult.isFood ? `Photo: ${state.photoResult.dish}` : "That photo isn't food"}
              </span>
            ) : status ? (
              <span className={status.tone === "mirchi" ? "text-[#ff7a6e]" : status.tone === "hara" ? "text-[#4cc98a]" : "text-[#c9cdd2]"}>{status.label}</span>
            ) : (
              <span className="text-[#7d838c]">Bahana Meter, just for fun</span>
            )}
          </p>
        </div>
      )}

      {state.notice && <p className="mt-2 border-l-2 border-haldi pl-2 text-sm text-[#e6e8eb]">{state.notice}</p>}

      {state.askPhoto && (
        <button type="button" className="btn btn-haldi mt-3 w-full" onClick={() => setCamera(true)}>
          Send Mummy a photo of your plate
        </button>
      )}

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
          <span aria-hidden="true" className="text-xs text-[#c9cdd2]">
            {state.muted ? "Unmute" : "Mute"}
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={onHangup} className="flex size-14 items-center justify-center rounded-full bg-[#e6e8eb] text-ink hover:bg-white" aria-label="Hang up">
            <HangUpIcon />
          </button>
          <span aria-hidden="true" className="text-xs text-[#c9cdd2]">
            Hang up
          </span>
        </div>
      </div>

      {camera && (
        <CameraCapture
          onCancel={() => setCamera(false)}
          onCapture={(d) => {
            setCamera(false);
            onPhoto(d);
          }}
        />
      )}
    </div>
  );
}

export function EndedCall({ state, onAgain, againLabel, extra }: { state: CallState; onAgain: () => void; againLabel?: string; extra?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#a8adb5]">{state.elapsed > 0 ? `Call ended, ${mmss(state.elapsed)}` : "Call didn't start"}</p>
      <p className="mt-4 max-w-[26ch] text-lg font-light leading-snug">{state.endText}</p>
      {state.meter && !state.gentle && (
        <div className="mt-4">
          <ThaliMeter value={state.meter.excuse} size={120} />
        </div>
      )}
      {extra}
      <button type="button" onClick={onAgain} className="btn btn-haldi mt-8">
        {againLabel ?? (state.endedOk ? "Back to the start" : "Try again")}
      </button>
    </div>
  );
}

export function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        fill="currentColor"
        d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z"
      />
    </svg>
  );
}

export function HangUpIcon() {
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
