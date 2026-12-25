import { useRef, type ReactNode } from "react";
import { mummyCopy, type MummyLang } from "../../config/mummy-copy";
import { useRecorder } from "./useRecorder";

/** Big, simple building blocks for Mummy's page: one action per screen, large type. */
export function Big({ children, onClick, tone = "haldi", disabled }: { children: ReactNode; onClick: () => void; tone?: "haldi" | "line"; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`btn ${tone === "haldi" ? "btn-haldi" : "btn-line"} min-h-16 w-full text-xl disabled:opacity-50`}>
      {children}
    </button>
  );
}

export function Listen({ lang, prompt }: { lang: MummyLang; prompt: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  return (
    <button
      type="button"
      className="inline-flex min-h-12 items-center gap-2 border border-line-strong px-4 text-lg"
      onClick={() => {
        audio.current?.pause();
        audio.current = new Audio(`/voice/${lang}/${prompt}.mp3`);
        void audio.current.play().catch(() => undefined);
      }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4Zm12.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4Z" />
      </svg>
      {mummyCopy[lang].listen}
    </button>
  );
}

function Level({ level, seconds, max }: { level: number; seconds: number; max: number }) {
  return (
    <div className="mt-4" aria-hidden="true">
      <div className="h-4 w-full border border-line-strong">
        <div className={`h-full ${level > 0.95 ? "bg-mirchi" : "bg-haldi"}`} style={{ width: `${Math.round(level * 100)}%` }} />
      </div>
      <p className="mt-1 font-mono text-sm tabular-nums text-fg-muted">
        {Math.floor(seconds)}s / {max}s
      </p>
    </div>
  );
}

export function RecordPanel(props: { lang: MummyLang; maxSeconds: number; onDone: (pcm: Uint8Array) => void; busy: boolean; chunkSeconds?: number; onChunk?: (pcm: Uint8Array) => void }) {
  const c = mummyCopy[props.lang];
  const rec = useRecorder({
    maxSeconds: props.maxSeconds,
    onDone: props.onDone,
    ...(props.chunkSeconds ? { chunkSeconds: props.chunkSeconds } : {}),
    ...(props.onChunk ? { onChunk: props.onChunk } : {}),
  });
  return (
    <div className="mt-6">
      {rec.state.recording ? (
        <Big onClick={() => void rec.stop()}>
          <span aria-hidden="true" className="size-3 rounded-full bg-mirchi motion-safe:animate-pulse" /> {c.stop}
        </Big>
      ) : (
        <Big onClick={() => void rec.start()} disabled={props.busy}>
          {props.busy ? c.checking : c.record}
        </Big>
      )}
      {rec.state.recording && <Level level={rec.state.level} seconds={rec.state.seconds} max={props.maxSeconds} />}
      {rec.state.error && (
        <p role="alert" className="mt-3 text-lg">
          {rec.state.error === "mic_blocked" ? c.micBlocked : "This browser can't record. Please try Chrome."}
        </p>
      )}
    </div>
  );
}

