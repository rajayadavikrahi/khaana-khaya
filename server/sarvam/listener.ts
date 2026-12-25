import type { SarvamAI } from "sarvamai";
import { limits } from "../../config/limits";
import { models } from "../../config/models";
import { fault } from "../faults";
import { sarvam, sarvamKey } from "./client";

type SttLanguageCode = SarvamAI.SpeechToTextRealtimeStreamingLanguageCode;

export type ListenerEvents = {
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  onPartial?: (text: string) => void;
  onFinal?: (text: string) => void;
  onFatal?: (reason: string) => void;
};

export type Listener = {
  /** Raw mono linear16 PCM at 16 kHz. Split into frames under Sarvam's cap. */
  sendPcm(pcm: Uint8Array): void;
  close(): void;
  readonly openMs: number;
};

const sttLanguageCodes: readonly string[] = ["auto", "en-IN", "hi-IN", "bn-IN", "kn-IN", "ml-IN", "mr-IN", "or-IN", "pa-IN", "ta-IN", "te-IN", "gu-IN"];

export function isSttLanguageCode(code: string): code is SttLanguageCode {
  return sttLanguageCodes.includes(code);
}

/** Realtime Saaras with Sarvam's own voice activity detection. */
export async function openListener(opts: { languageCode: SttLanguageCode; events: ListenerEvents }): Promise<Listener> {
  if (fault("sarvam_down")) throw new Error("fault: Sarvam is down");
  const t0 = performance.now();
  const cfg = models.speechToText;
  const socket = await sarvam().speechToTextRealtimeStreaming.connect({
    "Api-Subscription-Key": sarvamKey(),
    language_code: opts.languageCode,
    model: cfg.model,
    mode: cfg.mode,
    stream_type: cfg.streamType,
    encoding: cfg.encoding,
    sample_rate: cfg.sampleRate,
    endpointing: "vad",
    silence_duration_ms: String(limits.call.silenceWindowMs),
    reconnectAttempts: 1,
    connectionTimeoutInSeconds: 8,
  });
  await socket.waitForOpen();

  socket.on("message", (msg) => {
    switch (msg.event) {
      case "vad.speech_start":
        opts.events.onSpeechStart?.();
        break;
      case "vad.speech_end":
        opts.events.onSpeechEnd?.();
        break;
      case "transcript.partial":
        opts.events.onPartial?.(msg.text);
        break;
      case "transcript.final":
        opts.events.onFinal?.(msg.text);
        break;
      case "error":
        if (msg.is_fatal) opts.events.onFatal?.(`${msg.code}: ${msg.message}`);
        break;
      default:
        break;
    }
  });
  socket.on("close", (ev) => opts.events.onFatal?.(`listener closed (${ev.code})`));

  const maxFrame = limits.audio.maxFrameBytes - (limits.audio.maxFrameBytes % 2);
  return {
    openMs: performance.now() - t0,
    sendPcm(pcm) {
      for (let i = 0; i < pcm.byteLength; i += maxFrame) {
        const frame = pcm.subarray(i, Math.min(i + maxFrame, pcm.byteLength));
        socket.sendRealtimeAudioInput({ event: "audio_input", audio: Buffer.from(frame).toString("base64") });
      }
    },
    close() {
      socket.close();
    },
  };
}
