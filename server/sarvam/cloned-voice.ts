import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { sarvam, sarvamKey } from "./client";
import { describeSarvamError, isTierLimit, type SarvamFailure } from "./errors";

type CloneLanguageCode = SarvamAI.VoiceCloningConfigureConnection.Data.TargetLanguageCode;

const cloneLanguageCodes: readonly string[] = ["as-IN", "bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"];

export function isCloneLanguageCode(code: string): code is CloneLanguageCode {
  return cloneLanguageCodes.includes(code);
}

/** Either a saved voice, or the raw clip when the account's saved-voice limit is reached. */
export type VoiceSource = { kind: "saved"; voiceId: string } | { kind: "ref_audio"; base64: string };

export type CreateVoiceResult =
  | { ok: true; voiceId: string; referenceText: string | null; noiseRemoved: boolean | null }
  | { ok: false; tierLimit: boolean; failure: SarvamFailure };

export async function createClonedVoice(input: {
  audio: Uint8Array;
  filename: string;
  contentType: string;
  name: string;
  languageCode: string;
}): Promise<CreateVoiceResult> {
  try {
    const res = await sarvam().voiceCloning.createVoice({
      file: { data: input.audio, filename: input.filename, contentType: input.contentType },
      name: input.name,
      language: input.languageCode,
      gender: "female",
      style: "conversational",
      remove_background_noise: true,
    });
    return {
      ok: true,
      voiceId: res.data.voice_id,
      referenceText: res.data.reference_text ?? null,
      noiseRemoved: res.data.background_noise_removed ?? null,
    };
  } catch (err) {
    const failure = describeSarvamError(err);
    return { ok: false, tierLimit: isTierLimit(failure), failure };
  }
}

/** Deletes the voice on Sarvam's side, then confirms it is gone. */
export async function deleteClonedVoice(voiceId: string): Promise<{ deleted: boolean; confirmedGone: boolean }> {
  await sarvam().voiceCloning.deleteVoice(voiceId);
  try {
    await sarvam().voiceCloning.getVoice(voiceId);
    return { deleted: true, confirmedGone: false };
  } catch (err) {
    const f = describeSarvamError(err);
    return { deleted: true, confirmedGone: f.status === 404 };
  }
}

export type SpeakTiming = {
  /** From sending the text to the first audio chunk. */
  firstAudioMs: number;
  /** From sending the text to the "final" event. */
  totalMs: number;
  audioBytes: number;
};

export type ClonedVoiceStream = {
  /** Speaks one line. Chunks are raw linear16 PCM at `sampleRate`. Lines must not overlap. */
  speak(text: string, onAudio: (pcm: Uint8Array) => void): Promise<SpeakTiming>;
  close(): void;
  sampleRate: number;
  /** From connect() to the socket being open and configured. */
  openMs: number;
};

export async function openClonedVoiceStream(opts: {
  source: VoiceSource;
  languageCode: CloneLanguageCode;
  speakTimeoutMs?: number;
}): Promise<ClonedVoiceStream> {
  const t0 = performance.now();
  const cfg = models.clonedVoice;
  const socket = await sarvam().voiceCloningStreaming.connect({
    "Api-Subscription-Key": sarvamKey(),
    send_completion_event: "true",
    reconnectAttempts: cfg.reconnectAttempts,
    connectionTimeoutInSeconds: cfg.connectTimeoutSeconds,
  });
  await socket.waitForOpen();
  socket.configure({
    type: "config",
    data: {
      target_language_code: opts.languageCode,
      ...(opts.source.kind === "saved" ? { voice_id: opts.source.voiceId } : { ref_audio: opts.source.base64 }),
      output_audio_codec: cfg.encoding,
      speech_sample_rate: cfg.outputSampleRate,
    },
  });
  const openMs = performance.now() - t0;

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
  let closedError: Error | null = null;

  const finish = (fn: (p: Pending) => void) => {
    const p = pending;
    if (!p) return;
    pending = null;
    clearTimeout(p.timer);
    fn(p);
  };

  socket.on("message", (msg) => {
    if (msg.type === "audio") {
      const p = pending;
      if (!p) return;
      const pcm = Uint8Array.from(Buffer.from(msg.data.audio, "base64"));
      if (p.firstAudioAt === null) p.firstAudioAt = performance.now();
      p.bytes += pcm.byteLength;
      p.onAudio(pcm);
    } else if (msg.type === "event" && msg.data.event_type === "final") {
      finish((p) =>
        p.resolve({
          firstAudioMs: (p.firstAudioAt ?? performance.now()) - p.started,
          totalMs: performance.now() - p.started,
          audioBytes: p.bytes,
        }),
      );
    } else if (msg.type === "error") {
      const code = msg.data.code === undefined ? "" : ` (${msg.data.code})`;
      finish((p) => p.reject(new Error(`Voice error${code}: ${msg.data.message}`)));
    }
  });
  socket.on("close", (ev) => {
    closedError = new Error(`Voice socket closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ""})`);
    finish((p) => p.reject(closedError ?? new Error("Voice socket closed")));
  });
  socket.on("error", (e) => finish((p) => p.reject(e)));

  return {
    sampleRate: cfg.outputSampleRate,
    openMs,
    speak(text, onAudio) {
      if (closedError) return Promise.reject(closedError);
      if (pending) return Promise.reject(new Error("speak() called while a line is still playing"));
      return new Promise<SpeakTiming>((resolve, reject) => {
        const timer = setTimeout(
          () => finish((p) => p.reject(new Error("Voice took too long"))),
          opts.speakTimeoutMs ?? 20_000,
        );
        pending = { started: performance.now(), firstAudioAt: null, bytes: 0, onAudio, resolve, reject, timer };
        socket.convert({ type: "text", data: { text } });
        socket.flush({ type: "flush" });
      });
    },
    close() {
      socket.close();
    },
  };
}
