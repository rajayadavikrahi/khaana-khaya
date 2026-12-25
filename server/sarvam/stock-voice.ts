import type { SarvamAI } from "sarvamai";
import { models } from "../../config/models";
import { sarvam } from "./client";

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
