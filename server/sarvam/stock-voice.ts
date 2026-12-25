import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { moodProsody, voiceCapabilities, type Mood } from "../../config/voices";
import { sarvam, sarvamKey } from "./client";
import { fault } from "../faults";
import { makeSpeaker, type Speaker } from "./speaker";

/** One-shot Bulbul synthesis (REST). Returns a WAV file. Used for samples, not live calls. */
export async function synthesizeStockWav(input: {
  text: string;
  languageCode: SarvamAI.TextToSpeechLanguage;
  speaker: string;
}): Promise<Uint8Array> {
  const res = await sarvam().textToSpeech.convert({
    text: input.text,
    language_code: input.languageCode,
    // Speaker IDs are plain strings in the v4 catalog; the SDK enum lags behind new voices.
    speaker: input.speaker as SarvamAI.TextToSpeechSpeaker,
    model: models.stockVoice.model,
    output_audio_codec: "wav",
  });
  const first = res.audios[0];
  if (!first) throw new Error("Sarvam returned no audio");
  return Uint8Array.from(Buffer.from(res.audios.join(""), "base64"));
}

type StockLanguageCode = SarvamAI.ConfigureConnection.Data.LanguageCode;
type StockSpeakerId = SarvamAI.ConfigureConnection.Data.Speaker;

/** Live Bulbul voice over the streaming socket, same interface as the cloned voice. */
export async function openStockVoiceStream(opts: {
  languageCode: StockLanguageCode;
  speaker: string;
  speakTimeoutMs?: number;
}): Promise<Speaker> {
  if (fault("all_voices")) throw new Error("fault: stock voice down");
  const t0 = performance.now();
  const cfg = models.stockVoice;
  const socket = await sarvam().textToSpeechStreaming.connect({
    model: cfg.model,
    send_completion_event: "true",
    "Api-Subscription-Key": sarvamKey(),
    reconnectAttempts: cfg.reconnectAttempts,
  });
  await socket.waitForOpen();
  const configure = (mood: Mood) => {
    const m = moodProsody[mood];
    const caps = voiceCapabilities.stock;
    socket.configureConnection({
      type: "config",
      data: {
        model: cfg.model,
        language_code: opts.languageCode,
        // The v4 catalog grows faster than the SDK's enum; Sarvam rejects unknown IDs with a clear error.
        speaker: opts.speaker as StockSpeakerId,
        output_audio_codec: "linear16",
        speech_sample_rate: cfg.outputSampleRate,
        ...(caps.pace ? { pace: m.pace } : {}),
        ...(caps.pitch ? { pitch: m.pitch } : {}),
        ...(caps.loudness ? { loudness: m.loudness } : {}),
      },
    });
  };
  configure("calm");
  let current: Mood = "calm";
  const setMood = (mood: Mood) => {
    if (mood === current) return;
    configure(mood);
    current = mood;
  };
  const speaker = makeSpeaker({
    socket,
    sendLine: (text) => {
      socket.convert(text);
      socket.flush();
    },
    sampleRate: cfg.outputSampleRate,
    openMs: performance.now() - t0,
    ...(opts.speakTimeoutMs === undefined ? {} : { speakTimeoutMs: opts.speakTimeoutMs }),
  });
  return { ...speaker, setMood };
}
