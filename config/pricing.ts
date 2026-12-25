/**
 * Sarvam prices in Indian rupees, used by the credit guard and the cost ledger.
 * Source: the project brief, checked 25 December 2026.
 */
export const pricingInr = {
  speechToTextPerMinute: 0.49,
  /** Cloned voice and Bulbul cost the same. */
  textToSpeechPer1000Chars: 2,
  chat105b: {
    inputPerMillionTokens: 10,
    outputPerMillionTokens: 25,
  },
  prismPerMillionTokens: 4,
} as const;

export type Pricing = typeof pricingInr;
