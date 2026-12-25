import { pricingInr } from "../../config/pricing";

export type Usage = {
  sttSeconds: number;
  ttsChars: number;
  llmInputTokens: number;
  llmOutputTokens: number;
  prismTokens: number;
};

export const emptyUsage = (): Usage => ({ sttSeconds: 0, ttsChars: 0, llmInputTokens: 0, llmOutputTokens: 0, prismTokens: 0 });

export function costInr(u: Usage): number {
  return (
    (u.sttSeconds / 60) * pricingInr.speechToTextPerMinute +
    (u.ttsChars / 1000) * pricingInr.textToSpeechPer1000Chars +
    (u.llmInputTokens / 1e6) * pricingInr.chat105b.inputPerMillionTokens +
    (u.llmOutputTokens / 1e6) * pricingInr.chat105b.outputPerMillionTokens +
    (u.prismTokens / 1e6) * pricingInr.prismPerMillionTokens
  );
}
