/**
 * bun run make:prompts
 * Records Mummy's spoken instructions (config/mummy-copy.ts) with each
 * language's stock voice into public/voice/<lang>/<key>.mp3. Run once per
 * change to the text; the files are committed.
 */
import { mkdir } from "node:fs/promises";
import type { SarvamAI } from "sarvamai";
import { findLanguage } from "../config/languages";
import { spokenPrompts, type MummyLang } from "../config/mummy-copy";
import { models } from "../config/models";
import { pricingInr } from "../config/pricing";
import { sarvam } from "../server/sarvam/client";

let chars = 0;
for (const [lang, prompts] of Object.entries(spokenPrompts) as [MummyLang, Record<string, string>][]) {
  const l = findLanguage(lang);
  if (!l?.stockSpeaker) throw new Error(`No stock speaker for ${lang}`);
  const dir = new URL(`../public/voice/${lang}/`, import.meta.url).pathname;
  await mkdir(dir, { recursive: true });
  for (const [key, text] of Object.entries(prompts)) {
    const r = await sarvam().textToSpeech.convert({
      text,
      language_code: l.cloneCode as SarvamAI.TextToSpeechLanguage,
      speaker: l.stockSpeaker as SarvamAI.TextToSpeechSpeaker,
      model: models.stockVoice.model,
      output_audio_codec: "mp3",
    });
    await Bun.write(`${dir}${key}.mp3`, Buffer.from(r.audios.join(""), "base64"));
    chars += text.length;
    console.log(`✅ ${lang}/${key}.mp3`);
  }
}
console.log(`${chars} chars ≈ ₹${((chars / 1000) * pricingInr.textToSpeechPer1000Chars).toFixed(2)}`);
