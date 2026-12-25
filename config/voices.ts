/**
 * Stock "AI Mummy" voice candidates (bulbul:v4-flash). Sarvam's Voices guide gives
 * no age or tone for any speaker, so these are shortlisted by name and style and
 * chosen by ear: `bun run spike:stock` renders each one. The chosen speaker per
 * language goes into config/languages.ts as `stockSpeaker`.
 * Source: docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices (read 25 Dec 2026).
 */
export const stockVoiceCandidates = {
  hi: ["roopa_hi_companion", "suman_hi_companion", "ritu_hi_customer_warm", "aparna_hi_customer", "shalini_hi_companion"],
  en: ["aparna_en_companion", "sanchita_en_companion", "roopa_en_conversational", "shalini_en_companion"],
  te: ["kavitha_te_conversation", "pooja_te_conversation"],
  mr: ["ishita_mr_conversational", "neha_mr_narration"],
  gu: ["pooja_gu_conversational"],
  bn: ["roopa_bn_conversational"],
} as const;
