/**
 * bun run spike:stock [--reference]
 *
 * Renders one short line for each stock "AI Mummy" voice candidate so they can be
 * picked by ear. With --reference, also makes a ~12 s Hindi clip from a stock voice,
 * used to test the cloning pipeline before a real recording exists.
 * Output goes to spike-output/ (git-ignored).
 */
import { mkdir } from "node:fs/promises";
import type { SarvamAI } from "sarvamai";
import { stockVoiceCandidates } from "../config/voices";
import { describeSarvamError } from "../server/sarvam/errors";
import { synthesizeStockWav } from "../server/sarvam/stock-voice";

const sampleLines: Record<keyof typeof stockVoiceCandidates, { code: SarvamAI.TextToSpeechLanguage; text: string }> = {
  hi: { code: "hi-IN", text: "अरे बेटा, खाना खाया? सच बताना, फिर से सिर्फ chai पी के बैठे हो ना?" },
  en: { code: "en-IN", text: "Did you eat lunch, beta? Tell me the truth, not just chai and biscuits again." },
  te: { code: "te-IN", text: "అన్నం తిన్నావా నాన్నా? నిజం చెప్పు, మళ్ళీ chai తాగి కూర్చున్నావా?" },
  mr: { code: "mr-IN", text: "बाळा, जेवलास का? खरं सांग, पुन्हा फक्त chai पिऊन बसलास ना?" },
  gu: { code: "gu-IN", text: "બેટા, જમ્યો કે નહીં? સાચું કહેજે, ફરી ફક્ત chai પીને બેઠો છે ને?" },
  bn: { code: "bn-IN", text: "বাবু, খেয়েছিস? সত্যি বল, আবার শুধু chai খেয়ে বসে আছিস না তো?" },
};

const referenceText =
  "नमस्ते, मैं आज आपको हमारे घर के खाने के बारे में बताती हूँ। सुबह हम पोहा बनाते हैं, दोपहर में दाल, चावल और सब्ज़ी, " +
  "और रात को गरम गरम रोटी। बच्चे हमेशा कहते हैं कि माँ के हाथ का खाना सबसे अच्छा होता है।";

const outDir = new URL("../spike-output/stock/", import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

let chars = 0;
for (const [lang, speakers] of Object.entries(stockVoiceCandidates) as [keyof typeof stockVoiceCandidates, readonly string[]][]) {
  const line = sampleLines[lang];
  for (const speaker of speakers) {
    const t0 = performance.now();
    try {
      const wav = await synthesizeStockWav({ text: line.text, languageCode: line.code, speaker });
      chars += line.text.length;
      await Bun.write(`${outDir}${speaker}.wav`, wav);
      console.log(`✅ ${speaker.padEnd(28)} ${Math.round(performance.now() - t0)} ms`);
    } catch (err) {
      const f = describeSarvamError(err);
      console.log(`❌ ${speaker.padEnd(28)} ${f.status ?? ""} ${f.message}`);
    }
  }
}

if (process.argv.includes("--reference")) {
  const wav = await synthesizeStockWav({ text: referenceText, languageCode: "hi-IN", speaker: "roopa_hi_companion" });
  chars += referenceText.length;
  const path = new URL("../spike-output/reference-hi-stock.wav", import.meta.url).pathname;
  await Bun.write(path, wav);
  console.log(`\nReference clip for pipeline tests: spike-output/reference-hi-stock.wav`);
}

console.log(`\n${chars} characters ≈ ₹${((chars / 1000) * 2).toFixed(2)}. Files in spike-output/stock/`);
