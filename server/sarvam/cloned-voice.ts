import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { moodProsody, voiceCapabilities, type Mood } from "../../config/voices";
import { sarvam, sarvamKey } from "./client";
import { describeSarvamError, isTierLimit, type SarvamFailure } from "./errors";
import { fault } from "../faults";
import { makeSpeaker, type Speaker } from "./speaker";

export type { Speaker, SpeakTiming } from "./speaker";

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

export async function openClonedVoiceStream(opts: {
  source: VoiceSource;
  languageCode: CloneLanguageCode;
  speakTimeoutMs?: number;
  /** Her speaking speed, learned from her recordings (0.85 to 1.25). */
  pace?: number;
  /** Her own clip for each mood; a mood without a clip keeps the main voice. */
  moodSources?: Partial<Record<Mood, VoiceSource>>;
}): Promise<Speaker> {
  if (fault("cloned_voice") || fault("all_voices")) throw new Error("fault: cloned voice down");
  const t0 = performance.now();
  const cfg = models.clonedVoice;
  const socket = await sarvam().voiceCloningStreaming.connect({
    "Api-Subscription-Key": sarvamKey(),
    send_completion_event: "true",
    reconnectAttempts: cfg.reconnectAttempts,
    connectionTimeoutInSeconds: cfg.connectTimeoutSeconds,
  });
  await socket.waitForOpen();
  const basePace = opts.pace ?? 1;
  const configure = (source: VoiceSource, mood: Mood) =>
    socket.configure({
      type: "config",
      data: {
        target_language_code: opts.languageCode,
        ...(source.kind === "saved" ? { voice_id: source.voiceId } : { ref_audio: source.base64 }),
        output_audio_codec: cfg.encoding,
        speech_sample_rate: cfg.outputSampleRate,
        ...(voiceCapabilities.cloned.pace ? { pace: Math.min(1.35, Math.max(0.8, basePace * moodProsody[mood].pace)) } : {}),
      },
    });
  configure(opts.source, "calm");
  // Measured: switching the clip mid-stream works and adds ~150 ms to that line's first audio.
  let current: { source: VoiceSource; mood: Mood } = { source: opts.source, mood: "calm" };
  const setMood = (mood: Mood) => {
    const source = (voiceCapabilities.cloned.moodClips ? opts.moodSources?.[mood] : undefined) ?? opts.source;
    if (source === current.source && mood === current.mood) return;
    if (source === current.source && moodProsody[mood].pace === moodProsody[current.mood].pace) {
      current = { source, mood };
      return;
    }
    configure(source, mood);
    current = { source, mood };
  };
  const speaker = makeSpeaker({
    socket,
    sendLine: (text) => {
      socket.convert({ type: "text", data: { text } });
      socket.flush({ type: "flush" });
    },
    sampleRate: cfg.outputSampleRate,
    openMs: performance.now() - t0,
    ...(opts.speakTimeoutMs === undefined ? {} : { speakTimeoutMs: opts.speakTimeoutMs }),
  });
  return { ...speaker, setMood };
}
