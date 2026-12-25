import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { pcm16ToWav } from "../audio/wav";
import { sarvam } from "./client";

/** One-shot transcription of up to ~30 s of 16 kHz mono PCM. */
export async function transcribePcm(pcm: Uint8Array, languageCode: string): Promise<{ text: string; seconds: number }> {
  const wav = pcm16ToWav(pcm, 16_000);
  const res = await sarvam().speechToText.transcribe(
    {
      file: { data: wav, filename: "audio.wav", contentType: "audio/wav" },
      model: models.speechToText.model as SarvamAI.SpeechToTextModel,
      mode: "codemix",
      language_code: languageCode as SarvamAI.SpeechToTextLanguage,
    },
    { timeoutInSeconds: 30, maxRetries: 1 },
  );
  return { text: res.transcript.trim(), seconds: pcm.byteLength / 2 / 16_000 };
}
