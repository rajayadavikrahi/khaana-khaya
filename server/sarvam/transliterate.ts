import { sarvam } from "./client";

const devanagari = /[ऀ-ॿ]/;

/** English calls must stay in Latin script. Turns stray Devanagari into Latin letters; keeps the text if that fails. */
export async function toLatinIfNeeded(text: string): Promise<string> {
  if (!devanagari.test(text)) return text;
  try {
    const r = await sarvam().text.transliterate(
      { input: text, source_language_code: "hi-IN", target_language_code: "en-IN" },
      { timeoutInSeconds: 3, maxRetries: 0 },
    );
    return r.transliterated_text.trim() || text;
  } catch {
    return text;
  }
}
