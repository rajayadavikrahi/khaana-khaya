import type { Mood } from "../../config/voices";
import type { SarvamAI } from "sarvamai";

/**
 * Shared speaking logic for Sarvam's voice sockets. The cloned-voice socket and
 * the Bulbul socket send the same messages: base64 `audio`, an `event` with
 * `event_type: "final"` when a flushed line is done, and `error`.
 */
export type SpeakTiming = {
  /** From sending the text to the first audio chunk. */
  firstAudioMs: number;
  /** From sending the text to the "final" event. */
  totalMs: number;
  audioBytes: number;
};

export type Speaker = {
  /** Speaks one line. Chunks are raw linear16 PCM at `sampleRate`. Lines must not overlap. */
  speak(text: string, onAudio: (pcm: Uint8Array) => void): Promise<SpeakTiming>;
  /** Stops waiting for the current line (for interruptions). Late audio for it is dropped. */
  cancel(): void;
  close(): void;
  readonly sampleRate: number;
  /** From connect() to the socket being open and configured. */
  readonly openMs: number;
  /** Changes how the next line sounds (her mood clip, pitch, loudness, pace). Call between lines only. */
  setMood?: (mood: Mood) => void;
};

type VoiceMessage = SarvamAI.AudioOutput | SarvamAI.EventResponse | SarvamAI.ErrorResponse;

type SocketLike = {
  on(event: "message", cb: (m: VoiceMessage) => void): void;
  on(event: "close", cb: (e: { code: number; reason: string }) => void): void;
  on(event: "error", cb: (e: Error) => void): void;
  close(): void;
};

export function makeSpeaker(opts: {
  socket: SocketLike;
  sendLine: (text: string) => void;
  sampleRate: number;
  openMs: number;
  speakTimeoutMs?: number;
}): Speaker {
  type Pending = {
    started: number;
    firstAudioAt: number | null;
    bytes: number;
    onAudio: (pcm: Uint8Array) => void;
    resolve: (t: SpeakTiming) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  };
  let pending: Pending | null = null;
  /** After cancel(), audio and the "final" for the cancelled line are ignored, for up to 2 s. */
  let draining = false;
  let drainWaiters: (() => void)[] = [];
  let drainTimer: ReturnType<typeof setTimeout> | undefined;
  const endDrain = () => {
    draining = false;
    clearTimeout(drainTimer);
    const waiters = drainWaiters;
    drainWaiters = [];
    for (const w of waiters) w();
  };
  const waitForDrain = () => (draining ? new Promise<void>((r) => drainWaiters.push(r)) : Promise.resolve());
  let closedError: Error | null = null;

  const finish = (fn: (p: Pending) => void) => {
    const p = pending;
    if (!p) return;
    pending = null;
    clearTimeout(p.timer);
    fn(p);
  };

  opts.socket.on("message", (msg) => {
    if (msg.type === "audio") {
      const p = pending;
      if (!p || draining) return;
      const pcm = Uint8Array.from(Buffer.from(msg.data.audio, "base64"));
      if (p.firstAudioAt === null) p.firstAudioAt = performance.now();
      p.bytes += pcm.byteLength;
      p.onAudio(pcm);
    } else if (msg.type === "event" && msg.data.event_type === "final") {
      if (draining) {
        endDrain();
        return;
      }
      finish((p) =>
        p.resolve({
          firstAudioMs: (p.firstAudioAt ?? performance.now()) - p.started,
          totalMs: performance.now() - p.started,
          audioBytes: p.bytes,
        }),
      );
    } else if (msg.type === "error") {
      const code = msg.data.code === undefined ? "" : ` (${msg.data.code})`;
      if (draining) {
        endDrain();
        return;
      }
      finish((p) => p.reject(new Error(`Voice error${code}: ${msg.data.message}`)));
    }
  });
  opts.socket.on("close", (ev) => {
    closedError = new Error(`Voice socket closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ""})`);
    endDrain();
    finish((p) => p.reject(closedError ?? new Error("Voice socket closed")));
  });
  opts.socket.on("error", (e) => finish((p) => p.reject(e)));

  return {
    sampleRate: opts.sampleRate,
    openMs: opts.openMs,
    async speak(text, onAudio) {
      await waitForDrain();
      if (closedError) throw closedError;
      if (pending) throw new Error("speak() called while a line is still playing");
      return new Promise<SpeakTiming>((resolve, reject) => {
        const timer = setTimeout(() => finish((p) => p.reject(new Error("Voice took too long"))), opts.speakTimeoutMs ?? 20_000);
        pending = { started: performance.now(), firstAudioAt: null, bytes: 0, onAudio, resolve, reject, timer };
        opts.sendLine(text);
      });
    },
    cancel() {
      if (!pending) return;
      draining = true;
      drainTimer = setTimeout(endDrain, 2000);
      finish((p) => p.resolve({ firstAudioMs: (p.firstAudioAt ?? performance.now()) - p.started, totalMs: performance.now() - p.started, audioBytes: p.bytes }));
    },
    close() {
      opts.socket.close();
    },
  };
}
