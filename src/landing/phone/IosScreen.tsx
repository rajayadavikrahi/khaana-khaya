import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CameraCapture } from "../../call/CameraCapture";
import { SampleCall } from "../../call/SampleCall";
import type { CallState } from "../../call/useCall";
import { BrandMark } from "../../components/BrandMark";

/**
 * A phone-style call screen for the landing demo, with a working Dynamic Island.
 * Everything on it is the real call: buttons, captions, meter, photo.
 */
type Lang = "hi" | "en";

export type ScreenActions = {
  answer: () => void;
  hangup: () => void;
  toggleMute: () => void;
  sendPhoto: (dataUrl: string) => void;
  reset: () => void;
  decline: () => void;
  remind: () => void;
  callBack: () => void;
};

const green = "#30d158";
const red = "#ff3b30";
const font = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, var(--font-sans)`;
const wallpaper =
  "radial-gradient(120% 70% at 10% 0%, #8f2147 0%, rgba(143,33,71,0) 60%), radial-gradient(90% 60% at 100% 100%, rgba(46,59,224,0.75) 0%, rgba(46,59,224,0) 65%), radial-gradient(50% 35% at 45% 55%, rgba(245,180,0,0.16) 0%, rgba(245,180,0,0) 70%), #14070d";

function mmss(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function useClock(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/* ---------- Icons ---------- */

function PhoneGlyph({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z" />
    </svg>
  );
}
function HangGlyph({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d="M12 9c-1.6 0-3.2.3-4.6.7v3.1c0 .4-.2.7-.6.9-1 .5-1.9 1.1-2.6 1.8-.2.2-.4.3-.7.3s-.5-.1-.7-.3L.3 13c-.2-.2-.3-.4-.3-.7s.1-.5.3-.7C3.3 8.8 7.5 7 12 7s8.7 1.8 11.7 4.6c.2.2.3.4.3.7s-.1.5-.3.7l-2.5 2.5c-.2.2-.4.3-.7.3s-.5-.1-.7-.3c-.8-.7-1.7-1.3-2.6-1.8-.3-.2-.6-.5-.6-.9V9.7C15.2 9.3 13.6 9 12 9Z" />
    </svg>
  );
}
function MicGlyph({ off, size = 28 }: { off: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z" />
      {off && <path d="M4 3l17 17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />}
    </svg>
  );
}
const CameraGlyph = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <path fill="currentColor" d="M9 4 7.2 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.2L15 4H9Zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" />
  </svg>
);
const CaptionsGlyph = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <rect x="2.5" y="5" width="19" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M10.5 10.2a2.4 2.4 0 1 0 0 3.6M17 10.2a2.4 2.4 0 1 0 0 3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
const AlarmGlyph = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 9v4.2l2.6 1.6M4 5.5 6.5 3M20 5.5 17.5 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

function StatusBar({ wide }: { wide: boolean }) {
  const time = useClock();
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-[54px] items-center justify-between pl-[30px] pr-[24px] pt-[4px] text-white" aria-hidden="true">
      <span className="text-[16px] font-semibold tracking-[-0.01em]">{time}</span>
      <span className="flex items-center gap-[6px]">
        <span className={`flex items-center gap-[6px] transition-opacity duration-300 ${wide ? "opacity-0" : ""}`}>
        <svg viewBox="0 0 18 12" width="18" height="12">
          {[3, 5.5, 8, 10.5].map((h, i) => (
            <rect key={h} x={i * 4.6} y={12 - h} width="3" height={h} rx="0.8" fill="white" />
          ))}
        </svg>
        <span className="text-[13px] font-semibold">5G</span>
        </span>
        <svg viewBox="0 0 28 13" width="27" height="13">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.5" fill="none" stroke="white" strokeOpacity="0.4" />
          <rect x="2" y="2" width="17" height="9" rx="2" fill="white" />
          <path d="M25 4.5v4c.8-.3 1.5-1.1 1.5-2s-.7-1.7-1.5-2Z" fill="white" fillOpacity="0.45" />
        </svg>
      </span>
    </div>
  );
}

/* ---------- Dynamic Island ---------- */

type IslandPhase = "rest" | "ringing" | "connecting" | "live" | "ended";

function Waveform({ mode }: { mode: "speaking" | "listening" | "thinking" }) {
  const reduce = useReducedMotion() ?? false;
  const still = reduce || mode === "thinking";
  const color = mode === "listening" ? green : mode === "speaking" ? "#ffffff" : "#8e8e93";
  return (
    <span className="flex h-4 items-center gap-[2.5px]" aria-hidden="true">
      {[0.5, 0.9, 0.65, 1, 0.55].map((h, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full"
          style={{ background: color }}
          animate={still ? { height: 4 } : { height: [4, 16 * h, 6, 14 * h, 4] }}
          transition={still ? { duration: 0.2 } : { duration: mode === "listening" ? 0.8 : 1.1, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

function Avatar({ size }: { size: number }) {
  return (
    <span className="mx-auto grid shrink-0 place-items-center rounded-full bg-[#e6e8eb]" style={{ width: size, height: size }}>
      <BrandMark size={Math.round(size * 0.8)} />
    </span>
  );
}

function Island({ state, phase, onMute, onHangup }: { state: CallState; phase: IslandPhase; onMute: () => void; onHangup: () => void }) {
  const reduce = useReducedMotion() ?? false;
  const [expanded, setExpanded] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  useEffect(() => {
    if (phase !== "live") setExpanded(false);
    if (phase !== "ended") return;
    setShowEnded(true);
    const t = setTimeout(() => setShowEnded(false), 4000);
    return () => clearTimeout(t);
  }, [phase]);

  const shown: IslandPhase = phase === "ended" && !showEnded ? "rest" : phase;
  const size = expanded
    ? { width: 346, height: 172, borderRadius: 46 }
    : shown === "rest"
      ? { width: 124, height: 36, borderRadius: 20 }
      : shown === "connecting"
        ? { width: 168, height: 36, borderRadius: 20 }
        : { width: 206, height: 36, borderRadius: 20 };
  const lastMummy = state.captions.toReversed().find((c) => c.who === "mummy")?.text ?? "";
  const mode = state.live === "listening" ? "listening" : state.live === "thinking" ? "thinking" : "speaking";
  const modeText = state.muted ? "Muted" : mode === "listening" ? "Listening" : mode === "thinking" ? "Thinking" : "Speaking";

  let inner: ReactNode = null;
  if (shown === "ringing") {
    inner = (
      <span className="flex w-full items-center justify-between px-3.5">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: green }}>
          <PhoneGlyph size={15} />
          Mummy
        </span>
        <motion.span className="size-2 rounded-full" style={{ background: green }} animate={reduce ? { opacity: 1 } : { opacity: [1, 0.2, 1] }} transition={{ duration: 1, repeat: Infinity }} />
      </span>
    );
  } else if (shown === "connecting") {
    inner = (
      <span className="flex w-full items-center justify-between px-3.5 text-[13px] font-semibold text-white">
        <span>Calling</span>
        <motion.span className="size-3.5 rounded-full border-2 border-white/30 border-t-white" animate={reduce ? { rotate: 0 } : { rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }} />
      </span>
    );
  } else if (shown === "ended") {
    inner = (
      <span className="flex w-full items-center justify-between px-3.5 text-[13px] font-semibold text-white">
        <span style={{ color: red }}>Call Ended</span>
        <span className="tabular-nums text-[#8e8e93]">{mmss(state.elapsed)}</span>
      </span>
    );
  } else if (shown === "live" && !expanded) {
    inner = (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-expanded={false}
        aria-label={`Call with Mummy, ${mmss(state.elapsed)}, ${modeText}. Show call controls`}
        className="flex size-full items-center justify-between rounded-[20px] px-2.5"
      >
        <span className="flex items-center gap-1.5">
          <Avatar size={22} />
          <span className="text-[13px] font-semibold tabular-nums" style={{ color: green }}>
            {mmss(state.elapsed)}
          </span>
        </span>
        {state.muted ? <span className="text-[12px] font-semibold text-[#ff9f0a]">Muted</span> : <Waveform mode={mode} />}
      </button>
    );
  } else if (shown === "live" && expanded) {
    inner = (
      <div className="flex size-full flex-col px-4 pb-3.5 pt-3 text-left text-white">
        <button type="button" onClick={() => setExpanded(false)} aria-expanded={true} aria-label="Hide call controls" className="flex items-center gap-3 rounded-2xl text-left">
          <Avatar size={40} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Mummy (AI)</span>
            <span className="block text-[13px] tabular-nums" style={{ color: green }}>
              {mmss(state.elapsed)} · {modeText}
            </span>
          </span>
          <Waveform mode={mode} />
        </button>
        <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-[#d1d1d6]">{lastMummy || "…"}</p>
        <div className="mt-auto flex justify-end gap-2">
          <button
            type="button"
            onClick={onMute}
            className={`grid size-10 place-items-center rounded-full ${state.muted ? "bg-white text-black" : "bg-[#3a3a3c] text-white"}`}
            aria-label={state.muted ? "Unmute" : "Mute"}
            aria-pressed={state.muted}
          >
            <MicGlyph off={state.muted} size={20} />
          </button>
          <button type="button" onClick={onHangup} className="grid size-10 place-items-center rounded-full text-white" style={{ background: red }} aria-label="End call">
            <HangGlyph size={22} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-x-0 top-[11px] z-20 flex justify-center">
      <motion.div
        initial={false}
        animate={size}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
        className="flex items-center overflow-hidden bg-black"
        aria-hidden={shown === "live" ? undefined : true}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${shown}-${expanded}`}
            className="flex size-full items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: reduce ? 0 : 0.1, duration: 0.2 } }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
          >
            {inner}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/* ---------- Screen ---------- */

function RoundAction(props: {
  label: string;
  ariaLabel?: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
  tone?: "glass" | "red" | "green";
}) {
  const { label, ariaLabel, onClick, active = false, children, tone = "glass" } = props;
  const reduce = useReducedMotion() ?? false;
  const bg = tone === "red" ? red : tone === "green" ? green : active ? "#ffffff" : "rgba(255,255,255,0.16)";
  return (
    <div className="flex flex-col items-center gap-2">
      <motion.button
        type="button"
        whileTap={reduce ? { scale: 1 } : { scale: 0.9 }}
        onClick={onClick}
        aria-label={ariaLabel ?? label}
        aria-pressed={tone === "glass" ? active : undefined}
        className={`grid ${tone === "glass" ? "size-[72px]" : "size-[78px]"} place-items-center rounded-full ${active && tone === "glass" ? "text-black" : "text-white"}`}
        style={{ background: bg }}
      >
        {children}
      </motion.button>
      <span aria-hidden="true" className="text-[13px] font-medium text-white">
        {label}
      </span>
    </div>
  );
}

const meterLabel = { done: "says eaten", will_do: "will eat", not_done: "not eaten", dodging: "dodging", unclear: "unclear" } as const;

export function IosScreen(props: {
  state: CallState;
  lang: Lang;
  setLang: (l: Lang) => void;
  missed: "declined" | "remind" | null;
  remindIn: number;
  actions: ScreenActions;
  answerRef?: RefObject<HTMLButtonElement | null> | undefined;
}) {
  const { state, lang, setLang, missed, remindIn, actions } = props;
  const reduce = useReducedMotion() ?? false;
  const [captions, setCaptions] = useState(true);
  const [camera, setCamera] = useState(false);
  const captionBox = useRef<HTMLDivElement>(null);
  const captionCount = state.captions.length;
  const lastCaption = state.captions.at(-1)?.text ?? "";
  useEffect(() => {
    // Scroll only the caption box: scrollIntoView would also move the page and the 3D layer.
    const el = captionBox.current;
    if (el && (captionCount > 0 || lastCaption)) el.scrollTop = el.scrollHeight;
  }, [captionCount, lastCaption]);

  const ringing = state.phase === "idle" && !missed;
  const islandPhase: IslandPhase =
    state.phase === "live"
      ? "live"
      : state.phase === "connecting" || state.phase === "ringing"
        ? "connecting"
        : state.phase === "ended" && state.elapsed > 0
          ? "ended"
          : ringing
            ? "ringing"
            : "rest";
  const pct = state.meter ? Math.round(state.meter.excuse * 100) : null;
  const fade = { initial: reduce ? false : { opacity: 0, scale: 1.04 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.98 }, transition: { duration: 0.3 } } as const;

  return (
    <div className="relative size-full overflow-hidden text-white" style={{ fontFamily: font, background: wallpaper }}>
      <StatusBar wide={islandPhase !== "rest"} />
      <Island state={state} phase={islandPhase} onMute={actions.toggleMute} onHangup={actions.hangup} />

      <AnimatePresence mode="wait" initial={false}>
        {ringing && (
          <motion.div key="ringing" {...fade} className="absolute inset-0 flex flex-col px-7 pb-14 pt-[104px]">
            <p className="text-center text-[15px] text-white/70">Khaana Khaya · demo call</p>
            <p className="mt-1 text-center text-[40px] font-normal leading-tight tracking-[-0.02em]">Mummy (AI)</p>
            <p className="text-center text-[17px] text-white/70">stock AI voice · 60 sec</p>
            <div className="mt-9 flex justify-center">
              <div className="flex rounded-full bg-white/15 p-1" role="radiogroup" aria-label="Language for the call">
                {(
                  [
                    ["hi", "हिन्दी"],
                    ["en", "English"],
                  ] as const
                ).map(([id, name]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={lang === id}
                    onClick={() => setLang(id)}
                    className={`rounded-full px-5 py-1.5 text-[15px] font-medium transition-colors ${lang === id ? "bg-white text-black" : "text-white"}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-auto">
              <div className="mb-9 flex justify-center">
                <button type="button" onClick={actions.remind} className="flex flex-col items-center gap-1.5 text-white" aria-label="Remind me: she rings again in 30 seconds">
                  <span className="grid size-[52px] place-items-center rounded-full bg-white/15">
                    <AlarmGlyph />
                  </span>
                  <span className="text-[13px] font-medium">Remind Me</span>
                </button>
              </div>
              <div className="flex justify-between px-3">
                <RoundAction label="Decline" ariaLabel="Decline the demo call" tone="red" onClick={actions.decline}>
                  <HangGlyph />
                </RoundAction>
                <div className="relative flex flex-col items-center gap-2">
                  {!reduce && (
                    <>
                      <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 size-[78px] -translate-x-1/2 rounded-full bg-[#30d158] animate-[ring-pulse_1.6s_ease-out_infinite]" />
                      <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 size-[78px] -translate-x-1/2 rounded-full bg-[#30d158] animate-[ring-pulse_1.6s_ease-out_0.8s_infinite]" />
                    </>
                  )}
                  <motion.button
                    ref={props.answerRef}
                    type="button"
                    whileTap={reduce ? { scale: 1 } : { scale: 0.9 }}
                    onClick={actions.answer}
                    aria-label="Accept the demo call. Uses your microphone for up to 60 seconds."
                    className="relative grid size-[78px] place-items-center rounded-full text-white"
                    style={{ background: green }}
                  >
                    <PhoneGlyph />
                  </motion.button>
                  <span aria-hidden="true" className="text-[13px] font-medium">
                    Accept
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {state.phase === "idle" && missed && (
          <motion.div key="missed" {...fade} className="absolute inset-0 flex flex-col items-center px-8 pb-14 pt-[150px] text-center">
            <p className="text-[15px] font-semibold" style={{ color: red }}>
              Missed Call
            </p>
            <p className="mt-1 text-[36px] font-normal">Mummy (AI)</p>
            <p className="mt-2 text-[16px] text-white/75" aria-live="polite">
              {missed === "remind" ? `She'll ring again in ${remindIn} s.` : "She will call again. She always does."}
            </p>
            <div className="mt-auto">
              <RoundAction label="Call Back" ariaLabel="Call Mummy back now" tone="green" onClick={actions.callBack}>
                <PhoneGlyph />
              </RoundAction>
            </div>
          </motion.div>
        )}

        {(state.phase === "connecting" || state.phase === "ringing") && (
          <motion.div key="connecting" {...fade} className="absolute inset-0 flex flex-col items-center px-8 pb-14 pt-[120px] text-center" role="status">
            <Avatar size={96} />
            <p className="mt-5 text-[34px] font-normal">Mummy (AI)</p>
            <p className="mt-1 text-[17px] text-white/70">connecting…</p>
            <p className="mt-6 max-w-[26ch] text-[15px] text-white/65">If your browser asks, allow the microphone so Mummy can hear you.</p>
            <div className="mt-auto">
              <RoundAction label="End" ariaLabel="Cancel the call" tone="red" onClick={actions.reset}>
                <HangGlyph />
              </RoundAction>
            </div>
          </motion.div>
        )}

        {state.phase === "live" && (
          <motion.div key="live" {...fade} className="absolute inset-0 flex flex-col px-6 pb-10 pt-[64px]">
            <div className="text-center">
              <p className="text-[28px] font-normal leading-tight">Mummy (AI)</p>
              <p className="text-[15px] tabular-nums text-white/70">
                {mmss(state.elapsed)}
                {state.voice === "stock" ? " · AI voice" : ""}
              </p>
            </div>

            {state.gentle ? (
              <div className="mt-3 rounded-2xl bg-white/15 p-4" role="note">
                <p className="text-[15px]">Talking to someone can help. {state.gentle.name} is free support from the Government of India.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {state.gentle.numbers.map((n) => (
                    <a key={n} href={`tel:${n.replace(/[^0-9]/g, "")}`} className="rounded-full px-4 py-2 text-[15px] font-semibold text-black" style={{ background: green }}>
                      Call {n}
                    </a>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-2.5 flex justify-center">
                <div
                  role="meter"
                  aria-label="Bahana Meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct ?? 0}
                  aria-valuetext={pct === null ? "Bahana Meter, nothing measured yet" : `${pct}% bahana`}
                  className="flex items-center gap-2 rounded-full bg-black/30 py-1 pl-2 pr-3 text-[13px] font-semibold"
                >
                  <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-white/20">
                    <motion.span
                      className="absolute inset-y-0 left-0 rounded-full"
                      initial={false}
                      animate={{ width: `${pct ?? 0}%` }}
                      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 14 }}
                      style={{ background: pct !== null && pct >= 70 ? red : "#f5b400" }}
                    />
                  </span>
                  <span className={pct !== null && pct >= 70 ? "text-[#ff8a80]" : "text-white/85"}>
                    {pct === null || !state.meter ? "Bahana Meter is listening" : `Bahana ${pct}% · ${meterLabel[state.meter.status]}`}
                  </span>
                </div>
              </div>
            )}

            {state.notice && <p className="mt-2 rounded-xl bg-black/35 px-3 py-2 text-[13px] text-white/90">{state.notice}</p>}

            {state.askPhoto && (
              <motion.button
                type="button"
                initial={reduce ? false : { y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                onClick={() => setCamera(true)}
                className="mt-3 rounded-2xl bg-[#f5b400] px-4 py-3 text-left text-[15px] font-semibold text-black"
              >
                Mummy wants a photo of your plate. Tap to open the camera.
              </motion.button>
            )}
            {state.photoResult && <p className="mt-2 text-center text-[13px] text-white/80">{state.photoResult.isFood ? `Photo checked: ${state.photoResult.dish}` : "That photo isn't food"}</p>}

            <div
              ref={captionBox}
              data-no-spin
              className={`mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl bg-black/25 p-3 ${captions ? "" : "invisible"}`}
              aria-live="polite"
              aria-label="Live captions"
            >
              {state.captions.map((c) => (
                <p key={c.id} className={`mb-2 text-[15px] leading-snug ${c.who === "mummy" ? "text-white" : "text-white/65"}`}>
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-white/45">{c.who === "mummy" ? "Mummy" : "You"}</span>{" "}
                  <span className={c.final ? "" : "opacity-70"}>{c.text}</span>
                </p>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-3">
              <RoundAction label={state.muted ? "Unmute" : "Mute"} active={state.muted} onClick={actions.toggleMute}>
                <MicGlyph off={state.muted} />
              </RoundAction>
              <RoundAction label="Photo" ariaLabel="Send Mummy a photo of your plate" onClick={() => setCamera(true)}>
                <CameraGlyph />
              </RoundAction>
              <RoundAction label="Captions" active={captions} onClick={() => setCaptions((x) => !x)}>
                <CaptionsGlyph />
              </RoundAction>
            </div>
            <div className="mt-6 flex justify-center">
              <RoundAction label="End" ariaLabel="Hang up" tone="red" onClick={actions.hangup}>
                <HangGlyph />
              </RoundAction>
            </div>
            {camera && (
              <CameraCapture
                onCancel={() => setCamera(false)}
                onCapture={(d) => {
                  setCamera(false);
                  actions.sendPhoto(d);
                }}
              />
            )}
          </motion.div>
        )}

        {state.phase === "ended" && (
          <motion.div key="ended" {...fade} className="absolute inset-0 flex flex-col px-7 pb-14 pt-[96px] text-center">
            {state.endCode === "credit_cap" ? (
              <div className="min-h-0 flex-1 overflow-y-auto" data-no-spin>
                <SampleCall text={state.endText ?? ""} />
              </div>
            ) : (
              <>
                <Avatar size={80} />
                <p className="mt-4 text-[34px] font-normal">{state.elapsed > 0 ? "Call Ended" : "Call Failed"}</p>
                <p className="text-[17px] tabular-nums text-white/70">{state.elapsed > 0 ? mmss(state.elapsed) : "Mummy (AI)"}</p>
                <p className="mx-auto mt-6 max-w-[28ch] text-[16px] leading-snug text-white/90">{state.endText}</p>
                {pct !== null && !state.gentle && <p className="mt-3 text-[15px] text-white/70">Final Bahana score: {pct}%</p>}
                <div className="mt-auto flex justify-center">
                  <RoundAction label={state.endedOk ? "Call Back" : "Try Again"} ariaLabel={state.endedOk ? "Call Mummy back" : "Try the call again"} tone="green" onClick={actions.reset}>
                    <PhoneGlyph />
                  </RoundAction>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-white/80" />
    </div>
  );
}
